// 🐞 버그 제보 (2026-11-24) — F9 또는 Tab 메뉴 › 🐞 버그
//  · 누르는 순간의 화면(캡처)과 상황(위치·지면·길·높이·탈것·속도·카메라·주변 차·진행 중인 일·최근 오류)을 자동으로 기록하고, 분류와 코멘트를 붙여 보낸다
//  · 개발 서버(devserver.js)가 한 건씩 버그리포트/BUG-000N.json (+ .jpg) 로 저장하고 목록.md 체크리스트를 갱신한다
//  · 서버에 못 보내면(파이썬 서버·오프라인) 이 브라우저에 모아 두었다가 다음에 서버가 있을 때 올린다
//  · 관리: 버그리포트.html (해결 체크·처리 메모·지우기), 게임 안 Tab › 🐞 버그 탭(간단 목록·해결 체크·경유지로)
const Bug = (() => {
  const X = {};
  const OUTBOX = 'rider24_bug_outbox';
  const CATS = ['🗺 지형·도로', '🚗 차·교통', '🏢 건물·충돌', '🧍 사람·NPC', '❗ 퀘스트·이벤트', '🖥 화면·UI', '💥 멈춤·오류', '기타'];
  let el = null, open = false, prevMode = null, cap = null, cat = CATS[0];
  // 최근 오류 (console.error·window error) — 제보에 같이 붙인다
  const errs = [];
  const push = t => { errs.push(new Date().toTimeString().slice(0, 8) + ' ' + String(t).slice(0, 400)); if (errs.length > 20) errs.shift(); };
  const oe = console.error; console.error = function (...a) { try { push(a.map(v => v && v.stack ? v.stack : typeof v === 'object' ? JSON.stringify(v) : String(v)).join(' ')); } catch (e) { /* 무시 */ } return oe.apply(console, a); };
  window.addEventListener('error', e => push(`error: ${e.message} @ ${(e.filename || '').split('/').pop()}:${e.lineno}`));
  window.addEventListener('unhandledrejection', e => push('promise: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));
  const r1 = v => Math.round(v * 10) / 10;
  const lt = (iso, sec) => { if (!iso) return ''; const d = new Date(iso), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}${sec ? ':' + p(d.getSeconds()) : ''}`; };
  const ver = () => { for (const s of document.scripts) { const m = /game\.js\?v=(\d+)/.exec(s.src); if (m) return +m[1]; } return null; };

  /* ---------- 상황 기록 ---------- */
  function capture() {
    const G = Game.G, P = Game.P, D = Game.D, S = Game.S;
    const g = { mode: G.mode };
    try {
      const x = P.x, z = P.z;
      Object.assign(g, { x: r1(x), z: r1(z), onBike: !!P.onBike, kmh: Math.round(Math.abs(P.v || 0) * 3.6), yaw: r1(P.yaw || 0), footYaw: r1(P.footYaw || 0),
        bike: { x: r1(P.bx || 0), z: r1(P.bz || 0) }, ySurf: r1(P.ySurf || 0), terrain: r1(Terrain.h(x, z)), up: !!P.up, slab: !!World.onSlab(x, z), ground: World.groundAt ? World.groundAt(x, z) : '' });
      if (P.upE) g.upEdge = { id: P.upE.id, name: P.upE.name, kind: P.upE.kind };
      const ne = World.nearestEdge(x, z, 80);
      if (ne) { g.road = { id: ne.e.id, name: ne.e.name || '골목', kind: ne.e.kind, d: r1(ne.d), u: r1(ne.u), len: r1(ne.e.len), a: ne.e.a, b: ne.e.b, deck: !!ne.e.deck, under: !!ne.e.under }; g.where = ne.e.name || '골목'; }
      const pl = World.places.filter(p => Math.hypot(p.x - x, p.z - z) < 40).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
      if (pl) g.place = pl.name;
      const cw = new THREE.Vector3(); Game.camera.getWorldPosition(cw);
      g.cam = { x: r1(cw.x), y: r1(cw.y), z: r1(cw.z), camYaw: r1(G.camYaw || 0), camPitch: r1(G.camPitch || 0), lookYaw: r1(P.lookYaw || 0), lookPitch: r1(P.lookPitch || 0) };
      g.cars = Traffic.cars.filter(c => c.active && Math.hypot(c.x - x, c.z - z) < 45).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, 10)
        .map(c => ({ x: r1(c.x), z: r1(c.z), v: r1(c.v || 0), type: c.type && c.type.id, e: c.e && c.e.id, road: c.e && c.e.name, mode: c.mode, plan: c.plan, why: c.why || '', ay: c.ay != null ? r1(c.ay) : null }));
    } catch (e) { g.captureError = String(e.message || e); }
    try {
      if (S) Object.assign(g, { day: S.day, money: S.money, bikeId: S.bike });
      if (D && D.prem !== undefined) Object.assign(g, { time: fmtTime(D.time), timeMin: r1(D.time), weather: D.weather, hp: Math.round(D.hp), event: D.eventOn && D.event ? D.event.name : '' });
      g.orders = (G.active || []).map(o => ({ id: o.id, state: o.state, kind: o.kind || 'food', rest: o.rest && o.rest.name, dest: o.dest && o.dest.name }));
      g.wanted = Game.Wd.stars; g.chase = !!Game.Wd.chase;
      if (Side.active()) g.quest = Side.cur().id; if (Secret.active()) g.secretJob = true;
      if (G.shopIn) g.shop = G.shopIn.name || '';
    } catch (e) { g.captureError2 = String(e.message || e); }
    return {
      game: g,
      env: { ver: ver(), ua: navigator.userAgent, view: `${innerWidth}x${innerHeight}`, dpr: devicePixelRatio, quality: UI.set && UI.set.quality, url: location.pathname },
      errors: errs.slice(),
    };
  }
  function grab(info) {
    let c; try { c = Game.shot(800); } catch (e) { return null; }
    // 아래쪽에 상황 한 줄을 적어 둔다 (나중에 사진만 봐도 어디인지)
    const g = c.getContext('2d'), gi = info.game, h = 22;
    g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(0, c.height - h, c.width, h);
    g.fillStyle = '#fff'; g.font = '12px sans-serif'; g.textBaseline = 'middle';
    g.fillText(`🐞 ${gi.day || '-'}일차 ${gi.time || ''} · ${gi.where || ''} (${gi.x}, ${gi.z}) · ${gi.ground || ''}${gi.up ? ' · 다리/고가 위' : ''} · ${gi.onBike ? '오토바이 ' + gi.kmh + 'km/h' : '도보'} · v${info.env.ver}`, 8, c.height - h / 2);
    return c.toDataURL('image/jpeg', 0.78);
  }

  /* ---------- 제보 창 ---------- */
  const esc = t => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  X.open = function () {
    if (open) return;
    const info = capture(), shot = grab(info);
    cap = { info, shot };
    if (document.pointerLockElement) document.exitPointerLock();
    const G = Game.G; prevMode = G.mode; if (G.mode === 'play' || G.mode === 'map') { G.mode = 'modal'; G.keys = {}; }
    if (!el) {
      el = document.createElement('div'); el.id = 'bugUI'; el.innerHTML = '<div class="panel" id="bugPanel"></div>'; document.body.appendChild(el);
      el.addEventListener('click', e => {
        const c = e.target.closest('[data-bcat]'); if (c) { cat = c.dataset.bcat; for (const b of el.querySelectorAll('.bcat')) b.classList.toggle('on', b === c); return; }
        const a = e.target.closest('[data-bact]'); if (!a) return;
        if (a.dataset.bact === 'cancel') X.close(); else if (a.dataset.bact === 'send') send();
      });
    }
    const gi = info.game;
    el.querySelector('#bugPanel').innerHTML = `<h1>🐞 버그 제보</h1><div class="sub">이 순간의 화면과 상황이 자동으로 기록됐습니다. 무엇이 이상한지 적어 주세요.</div>
      ${shot ? `<img class="shot" src="${shot}">` : ''}
      <div class="auto">📍 <b>${esc(gi.where || '-')}</b>${gi.place ? ' · ' + esc(gi.place) : ''} (${gi.x}, ${gi.z}) · 지면 ${esc(gi.ground || '-')}${gi.slab ? ' · 보도판' : ''}${gi.up ? ' · 다리/고가 위' : ''} · 높이 ${gi.ySurf}m<br>
        🏍 ${gi.onBike ? '오토바이 ' + gi.kmh + 'km/h' : '도보'} · 🕐 ${gi.day || '-'}일차 ${esc(gi.time || '')} ${esc(gi.weather || '')} · 화면 ${esc(gi.mode)} · 주변 차 ${(gi.cars || []).length}대${gi.orders && gi.orders.length ? ' · 배달 ' + gi.orders.length + '건' : ''}${info.errors.length ? ` · <span style="color:#ff8a7a">최근 오류 ${info.errors.length}건</span>` : ''}</div>
      <div class="cats">${CATS.map(c => `<button class="bcat${c === cat ? ' on' : ''}" data-bcat="${esc(c)}">${c}</button>`).join('')}</div>
      <textarea id="bugTxt" placeholder="무슨 일이 있었나요? (예: 이 다리 끝에서 오토바이가 안 넘어가요 / 보도블럭이 차도로 튀어나와 있어요)"></textarea>
      <div class="foot"><a class="btn" href="버그리포트.html" target="_blank" style="text-decoration:none;margin-right:auto">📋 버그 목록</a><button class="btn" data-bact="cancel">취소 (Esc)</button><button class="btn pri" data-bact="send">📨 제보하기 (Ctrl+Enter)</button></div>`;
    el.style.display = 'flex'; open = true;
    setTimeout(() => { const t = el.querySelector('#bugTxt'); if (t) t.focus(); }, 30);
  };
  X.close = function () {
    if (!el) return;
    el.style.display = 'none'; open = false; cap = null;
    const G = Game.G; if (G.mode === 'modal' && prevMode) G.mode = prevMode; G.keys = {};
  };
  X.uiOpen = () => open;
  X.key = function (e) {
    if (e.code === 'Escape') { e.preventDefault(); X.close(); return; }
    if (e.code === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); }
    // 나머지 키는 글자 입력으로 (게임 조작 안 함)
  };
  async function post(rep) {
    const r = await fetch('/__bugs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rep) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return (await r.json()).id;
  }
  async function send() {
    if (!cap) return;
    const txt = (el.querySelector('#bugTxt').value || '').trim();
    const rep = Object.assign({ category: cat, comment: txt, at: new Date().toISOString() }, cap.info, { shot: cap.shot });
    X.close();
    try { const id = await post(rep); UI.toast(`🐞 ${id} 제보 완료 — 버그리포트 폴더에 저장됐다`, 'good'); Fx.sfx('ok'); flush(); }
    catch (e) {
      const box = readBox(); box.push(rep);
      while (box.length > 30) box.shift();
      if (!writeBox(box)) { rep.shot = null; box[box.length - 1] = rep; writeBox(box); }
      UI.toast('🐞 제보를 이 브라우저에 모아 뒀다 — 개발 서버(devserver.js)가 켜져 있을 때 자동으로 올라간다', 'gold');
    }
  }
  const readBox = () => { try { return JSON.parse(localStorage.getItem(OUTBOX)) || []; } catch (e) { return []; } };
  const writeBox = b => { try { if (b.length) localStorage.setItem(OUTBOX, JSON.stringify(b)); else localStorage.removeItem(OUTBOX); return true; } catch (e) { return false; } };
  // 모아 둔 제보 올리기
  async function flush() {
    const box = readBox(); if (!box.length) return 0;
    let n = 0;
    while (box.length) { try { await post(box[0]); box.shift(); n++; } catch (e) { break; } }
    writeBox(box);
    if (n) UI.toast(`🐞 모아 둔 버그 제보 ${n}건을 올렸다`, 'good');
    return n;
  }
  X.flush = flush;
  X.init = function () { setTimeout(flush, 3000); };

  /* ---------- Tab 메뉴 › 🐞 버그 ---------- */
  let pageEl = null, list = null, filt = 'open';
  X.renderPage = async function (pe) {
    pageEl = pe;
    if (!pe._wired) {
      pe._wired = true;
      pe.addEventListener('click', async e => {
        const a = e.target.closest('[data-bp]'); if (!a) return;
        const k = a.dataset.bp, id = a.dataset.id;
        if (k === 'new') { Game.toggleMap(); setTimeout(() => X.open(), 60); }
        else if (k === 'filt') { filt = a.dataset.f; draw(); }
        else if (k === 'wp') { const b = list.find(q => q.id === id); if (b && b.game && b.game.x != null) { Game.addWp(b.game.x, b.game.z); UI.mapChanged && UI.mapChanged(); UI.toast(`📍 ${id} 위치를 경유지로 찍었다`); } }
        else if (k === 'flush') { await flush(); X.renderPage(pe); }
      });
      pe.addEventListener('change', async e => {
        const c = e.target.closest('[data-bdone]'); if (!c) return;
        const id = c.dataset.bdone;
        try { const r = await fetch('/__bugs/' + id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ resolved: c.checked }) }); const b = await r.json(); const i = list.findIndex(q => q.id === id); if (i >= 0) list[i] = b; draw(); }
        catch (err) { UI.toast('서버에 연결하지 못했다', 'bad'); c.checked = !c.checked; }
      });
    }
    pe.innerHTML = '<h1>🐞 버그 제보</h1><div class="sub">불러오는 중…</div>';
    try { const r = await fetch('/__bugs', { cache: 'no-store' }); if (!r.ok) throw 0; list = await r.json(); }
    catch (e) { list = null; }
    draw();
  };
  function draw() {
    const pe = pageEl; if (!pe) return;
    const box = readBox();
    let h = `<h1>🐞 버그 제보</h1><div class="sub">게임 중 이상한 곳에서 <kbd>F9</kbd> — 그 순간 화면·위치·상황이 기록되고 코멘트를 남길 수 있습니다. 한 건씩 <b>버그리포트</b> 폴더에 저장돼요.</div>
      <div class="foot" style="justify-content:flex-start;margin:12px 0"><button class="btn pri" data-bp="new">🐞 지금 화면 제보하기 (F9)</button><a class="btn" href="버그리포트.html" target="_blank" style="text-decoration:none">📋 전체 관리 화면 열기</a></div>`;
    if (box.length) h += `<div class="sl-warn">📦 서버에 아직 안 올라간 제보 ${box.length}건 <button class="btn" data-bp="flush" style="margin-left:8px">지금 올리기</button></div>`;
    if (!list) { pe.innerHTML = h + '<p>⚠️ 개발 서버(devserver.js)에 연결하지 못해 목록을 볼 수 없습니다. 제보는 이 브라우저에 모아 둡니다.</p>'; return; }
    const open = list.filter(b => !b.resolved), done = list.filter(b => b.resolved);
    h += `<div class="seg" style="margin-bottom:10px">${[['open', `미해결 ${open.length}`], ['done', `해결 ${done.length}`], ['all', `전체 ${list.length}`]].map(([f, l]) => `<button data-bp="filt" data-f="${f}" class="${filt === f ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    const show = (filt === 'open' ? open : filt === 'done' ? done : list).slice().reverse();
    if (!show.length) h += '<p style="color:var(--dim)">없음</p>';
    for (const b of show) {
      const g = b.game || {};
      h += `<div class="bugrow${b.resolved ? ' done' : ''}"><input type="checkbox" data-bdone="${b.id}" ${b.resolved ? 'checked' : ''} title="해결됨"><div class="bid">${b.id}</div>
        <div class="bmain"><div>${esc(b.category || '')} · ${esc(b.comment || '(코멘트 없음)')}</div>
        <div class="bsub">${lt(b.at)} · 📍 ${esc(g.where || '')} (${g.x}, ${g.z})${g.day ? ` · ${g.day}일차 ${esc(g.time || '')}` : ''}</div>
        ${b.fixNote ? `<div class="bfix">✅ ${esc(b.fixNote)}</div>` : ''}</div>
        ${g.x != null ? `<button class="btn" data-bp="wp" data-id="${b.id}">📍 경유지로</button>` : ''}</div>`;
    }
    pe.innerHTML = h;
  }
  return X;
})();
