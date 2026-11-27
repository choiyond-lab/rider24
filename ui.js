'use strict';
/* 라이더 24시 — HUD, 거치대 폰(배달 앱·내비), 전체 지도, 창, 미니게임 화면 */

const UI = (function () {
  const $ = id => document.getElementById(id);
  const U = {};
  let el = {}, cur = null, open = false, tA = 0, tB = 0, warnT = 0, miniType = null;
  let navBase = null, navAng = 0, mapOpen = false;
  const SX = World.SX, SZ = World.SZ, NS = 1.6;   // 내비용 바탕 지도: 1m = 1.6px
  // 설정 (이 브라우저에 저장)
  const SET_KEY = 'rider24_settings_v1';
  // 📱 휴대폰(window.TOUCH, index.html 에서 판정)은 처음부터 그래픽 낮음·사이드미러 끔 (버벅임 방지)
  const DEF_SET = { sound: true, vol: 70, quality: window.TOUCH ? 'low' : 'mid', mirrors: !window.TOUCH, fps: window.TOUCH ? 30 : 0, fov: 74, navNorth: false, keys: true, notif: 15 };
  U.set = Object.assign({}, DEF_SET);
  try { Object.assign(U.set, JSON.parse(localStorage.getItem(SET_KEY)) || {}); } catch (e) { /* 저장된 설정 없음 */ }
  // 지도 표시 필터 (켜고 끄기, 설정과 함께 저장)
  const LAYERS = [
    ['terrain', '⛰ 고저·등고선'], ['names', '🏷 지명·도로명'], ['place', '🚇 역·공원'], ['rest', '🍜 음식점'], ['fac', '🏪 시설'],
    ['mega', '🏬 대형 건물'], ['cplx', '🏢 아파트 단지'], ['calls', '📦 콜·주문'], ['route', '🧭 경로'], ['wp', '🚩 경유지'], ['events', '🚧 통제·검문'],
    ['school', '🏫 학교·보호구역'], ['bus', '🚌 버스 노선·정류장'],
  ];
  // 처음엔 등고선·버스 노선·음식점은 꺼 둔다 (지도가 너무 복잡해서). 예전 저장 설정도 한 번만 이 기본값으로 맞춘다
  const LAYER_OFF = ['terrain', 'bus', 'rest'];
  if ((U.set.layVer || 0) < 2) { U.set.layers = Object.assign(U.set.layers || {}, Object.fromEntries(LAYER_OFF.map(k => [k, false]))); U.set.layVer = 2; }
  U.set.layers = Object.assign(Object.fromEntries(LAYERS.map(l => [l[0], !LAYER_OFF.includes(l[0])])), U.set.layers || {});
  const LY = k => U.set.layers[k] !== false;
  if (![10, 15, 20].includes(U.set.notif)) U.set.notif = 15;   // 예전 설정값(5·7초)은 새 기본값으로
  function saveSet() { try { localStorage.setItem(SET_KEY, JSON.stringify(U.set)); } catch (e) { /* 저장 불가 */ } }
  U.applySettings = function () {
    Fx.setVolume(U.set.sound ? U.set.vol / 100 : 0);
    CFG.NOTIF_SEC = U.set.notif;
    if (el.keys) el.keys.style.display = U.set.keys ? '' : 'none';
    Game.applyGfx();
  };
  U.toggleSound = function () { U.set.sound = !U.set.sound; saveSet(); U.applySettings(); return !U.set.sound; };
  const disp = m => { const k = Game.km(m); return k >= 1 ? k.toFixed(1) + 'km' : Math.max(10, Math.round(k * 100) * 10) + 'm'; };

  U.init = function () {
    for (const id of ['hud', 'clock', 'dayw', 'money', 'rating', 'wanted', 'bSlot', 'bTraffic', 'bEvent', 'toasts', 'warn', 'hint', 'speed', 'fuelT', 'fuelB', 'heatG', 'heatT', 'heatB',
      'nitroG', 'nitroB', 'partsW', 'insT', 'overlay', 'panel', 'mg', 'mgPanel', 'title', 'titleBtns', 'fade',
      'hpT', 'hpB', 'hpG', 'frT', 'frB', 'frG', 'fuG', 'mapTip', 'bigZoom', 'phone', 'phTime', 'phSig', 'phToday', 'phTurn', 'navCv', 'phTarget', 'pgNav', 'pgOrders', 'phNotif', 'tabNav', 'tabOrd', 'bigmap', 'bigCv', 'keys', 'deliv', 'pgMap', 'pgStatus', 'pgBag', 'pgStats', 'pgSettings', 'pgSave', 'pgBug', 'pgInvest', 'ordList', 'wpBox']) el[id] = $(id);
    el.panel.addEventListener('click', e => {
      const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
      Game.act(b.dataset.act, b.dataset.arg);
      if (open && cur) el.panel.innerHTML = cur.render();
    });
    el.mgPanel.addEventListener('click', e => { const b = e.target.closest('[data-door]'); if (b) Game.doorChoose(+b.dataset.door); else Game.doorNext(); });
    el.titleBtns.addEventListener('click', e => {
      Fx.initAudio();
      const sb = e.target.closest('[data-sact]'); if (sb) { slotClick(sb, 'title'); return; }
      const u = e.target.closest('[data-ui]'); if (u) { armed = null; Fx.sfx('step'); if (u.dataset.ui === 'slots') U.titleSlots(); else U.title(...titleArgs); return; }
      const b = e.target.closest('[data-act]'); if (b) Game.act(b.dataset.act);
    });
    el.phone.addEventListener('click', e => {
      // 📱 휴대폰: 폰 어디를 톡 해도 지도(주문 목록)가 열린다 — 폰 안 버튼은 손가락엔 너무 작다
      if (window.TOUCH) { Fx.initAudio(); if (Game.G.mode === 'play') { Game.toggleMap(); U.menuPage('map'); } return; }
      const b = e.target.closest('[data-ph]'); if (!b) return;
      Fx.initAudio();
      if (b.dataset.ph === 'accept') Game.acceptId(+b.dataset.id);
      else if (b.dataset.ph === 'reject') Game.rejectId(+b.dataset.id);
      else if (b.dataset.ph === 'pgNav' || b.dataset.ph === 'pgOrders') Game.setPage(b.dataset.ph === 'pgNav' ? 'nav' : 'orders');
      else if (b.dataset.ph === 'sel') Game.selectNav(+b.dataset.id);
      else if (b.dataset.ph === 'invest') { Market.dismissNote(); if (Game.G.mode === 'play') { Game.toggleMap(); U.menuPage('invest'); } }
      else if (b.dataset.ph === 'map') Game.toggleMap();
    });
    initMenuInput();
    initMapInput();
    navBase = document.createElement('canvas'); navBase.width = Math.ceil(SX * NS); navBase.height = Math.ceil(SZ * NS);
    drawBase(navBase.getContext('2d'), NS, false);
    U.resize();
  };
  U.resize = function () {
    const s = clamp(window.innerHeight * 0.42 / 400, 0.55, 0.92);
    document.documentElement.style.setProperty('--phs', s.toFixed(3));
  };

  /* ---------- 바탕 지도 (도로·블록·공원·하천) ---------- */
  const polyPath = (g, P, s, close = true) => { g.beginPath(); g.moveTo(P[0][0] * s, P[0][1] * s); for (let i = 1; i < P.length; i++) g.lineTo(P[i][0] * s, P[i][1] * s); if (close) g.closePath(); };
  function drawBase(g, s, labels) {
    g.fillStyle = '#5c6670'; g.fillRect(0, 0, SX * s, SZ * s);
    // 보도 판(블록): 공원·하천은 초록, 단지는 짙은 초록
    const SC = { park: '#2f6a3a', stream: '#2f6a3a', apt: '#26402f', school: '#6a5a2e', plaza: '#2a323c', lot: '#222a33', campus: '#4a3a34', depot: '#30343a' };
    for (const b of World.slabs) { g.fillStyle = SC[b.kind] || '#222a33'; polyPath(g, b.poly, s); g.fill(); }
    g.fillStyle = '#9a7a4a'; for (const f of World.M.fields) { polyPath(g, f.poly, s); g.fill(); }
    g.fillStyle = '#3f7a3a'; for (const f of World.M.lawns || []) { polyPath(g, f.poly, s); g.fill(); }
    // 하천 물길
    g.strokeStyle = '#2c6187'; g.lineWidth = 22 * s; g.lineJoin = 'round'; g.lineCap = 'butt'; polyPath(g, World.M.stream, s, false); g.stroke();
    // 도로: 간선마다 폭대로 (작은 길 먼저)
    const RC = { A: '#8d99a6', B: '#76828f', C: '#59636e' };
    g.lineCap = 'round';
    for (const t of ['C', 'B', 'A']) for (const e of World.edges) {
      if (e.t !== t) continue;
      g.strokeStyle = RC[t]; g.lineWidth = Math.max(1, e.hw * 2 * s); polyPath(g, e.pts, s, false); g.stroke();
    }
    // 어린이보호구역(붉게), 지하차도(가운데 짙은 점선)
    g.lineCap = 'butt';
    for (const e of World.edges) {
      if (e.zone) for (const [a, b] of e.zone) {
        const P = []; for (let u = a; u <= b; u += 4) { const A = World.ept(e, Math.min(u, b)); P.push([A[0], A[1]]); }
        g.strokeStyle = 'rgba(214,74,60,.75)'; g.lineWidth = Math.max(1, e.hw * 2 * s); polyPath(g, P, s, false); g.stroke();
      }
      if (e.under) { g.setLineDash([5 * s, 4 * s]); g.strokeStyle = '#2a3038'; g.lineWidth = Math.max(1, e.hw * 1.6 * s); polyPath(g, e.pts, s, false); g.stroke(); g.setLineDash([]); }
    }
    g.lineCap = 'round';
    g.fillStyle = '#323c48';
    for (const B of World.buildings) if (!B.unit && B.poly) { polyPath(g, B.poly, s); g.fill(); }
    // 지형 높낮이: 고지대는 따뜻한 색, 저지대는 푸른색으로 살짝 덮고, 3m마다 등고선
    if (LY('terrain')) {
      const C = 8, hs = [];
      for (let z = 0; z < SZ; z += C) { const row = []; for (let x = 0; x < SX; x += C) row.push(Terrain.h(x + C / 2, z + C / 2)); hs.push(row); }
      hs.forEach((row, zi) => row.forEach((h, xi) => {
        if (Math.abs(h) < 0.3) return;
        g.fillStyle = h > 0 ? `rgba(255,190,110,${(h / Terrain.HIGH * 0.24).toFixed(3)})` : `rgba(90,150,255,${(-h / Terrain.LOW * 0.28).toFixed(3)})`;
        g.fillRect(xi * C * s, zi * C * s, C * s + 0.5, C * s + 0.5);
      }));
      g.fillStyle = 'rgba(255,255,255,.3)';
      const lv = h => Math.floor(h / 3);
      hs.forEach((row, zi) => row.forEach((h, xi) => {
        if (xi + 1 < row.length && lv(row[xi + 1]) !== lv(h)) g.fillRect((xi + 1) * C * s - 0.5, zi * C * s, 1, C * s);
        if (zi + 1 < hs.length && lv(hs[zi + 1][xi]) !== lv(h)) g.fillRect(xi * C * s, (zi + 1) * C * s - 0.5, C * s, 1);
      }));
    }
    if (LY('mega')) for (const B of World.megas || []) { g.strokeStyle = B.megaKind === 'mall' ? 'rgba(255,170,90,.55)' : 'rgba(150,190,255,.55)'; g.lineWidth = 1.5; polyPath(g, B.poly, s); g.stroke(); }
    if (!labels && LY('names')) {
      g.font = `bold ${Math.round(5.5 * s)}px "Malgun Gothic", sans-serif`; g.fillStyle = 'rgba(255,255,255,.55)'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const L of roadLabels(260)) {
        g.save(); g.translate(L.x * s, L.z * s); g.rotate(L.ang); g.fillText(L.name, 0, 0); g.restore();
      }
    }
  }
  // 도로 이름표 자리: 이름 있는 길(골목 제외)의 긴 간선 가운데, 서로 gap 이상 떨어지게
  function roadLabels(gap) {
    const out = [], by = {};
    for (const e of World.edges) if (e.name && e.t !== 'C' && e.len > 50) (by[e.name] = by[e.name] || []).push(e);
    for (const nm in by) {
      const used = [];
      for (const e of by[nm].sort((a, b) => b.len - a.len)) {
        const A = World.ept(e, e.len / 2);
        if (used.some(u => Math.hypot(u[0] - A[0], u[1] - A[1]) < gap)) continue;
        used.push([A[0], A[1]]);
        let ang = Math.atan2(A[3], A[2]); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
        out.push({ name: nm, x: A[0], z: A[1], ang });
      }
    }
    return out;
  }

  /* ---------- 타이틀 ---------- */
  let titleArgs = [false, 1, null];
  U.title = function (hasSave, day, info) {
    titleArgs = [hasSave, day, info];
    el.title.style.display = 'flex';
    const when = info && info.time != null ? `${day}일차 ${fmtTime(info.time)}` : `${day}일차 아침`;
    let anySlot = false; for (let n = 1; n <= Game.SLOTS; n++) if (Game.slotInfo(n)) anySlot = true;
    el.titleBtns.innerHTML = (hasSave ? `<button class="btn pri" data-act="continue">이어하기 (${when})</button>` : '')
      + (anySlot ? '<button class="btn" data-ui="slots">📂 불러오기</button>' : '')
      + `<button class="btn ${hasSave ? '' : 'pri'}" data-act="new">${hasSave ? '처음부터 새로 시작' : '출근하기'}</button>`;
  };
  // 타이틀의 불러오기 목록
  U.titleSlots = function () {
    let h = '<div class="slots tslots">';
    for (let n = 1; n <= Game.SLOTS; n++) h += slotCard(n, Game.slotInfo(n), 'title');
    el.titleBtns.innerHTML = h + '</div><button class="btn" data-ui="back">← 돌아가기</button>';
  };
  /* ---------- 💾 저장 칸 ---------- */
  const WICON = { clear: '☀️', rain: '🌧', snow: '❄️', heat: '🥵' };
  const ago = t => { if (!t) return ''; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? '방금' : m < 60 ? m + '분 전' : m < 1440 ? Math.round(m / 60) + '시간 전' : Math.round(m / 1440) + '일 전'; };
  let armed = null;   // 덮어쓰기·불러오기·지우기는 한 번 더 눌러야 (실수 방지)
  function slotCard(n, info, where) {
    const nm = n ? n + '번 칸' : '자동 저장';
    const btn = (act, label, cls, dis) => {
      const k = act + n, on = armed === k;
      return `<button class="btn ${cls || ''}${on ? ' armed' : ''}" data-sact="${act}" data-n="${n}"${dis ? ' disabled' : ''}>${on ? (act === 'slotDel' ? '정말 지우기?' : act === 'slotSave' ? '덮어쓰기?' : '지금 진행 버리고 불러오기?') : label}</button>`;
    };
    let body;
    if (!info) body = '<div class="sl-empty">비어 있음</div>';
    else body = `<div class="sl-main">${info.day}일차 · ${info.time != null ? fmtTime(info.time) : '아침 출근 전'} ${info.weather ? WICON[info.weather] || '' : ''}</div>
      <div class="sl-sub">💰 ${fmtWon(info.money || 0)}${info.where ? ' · 📍 ' + info.where : ''}${info.active ? ' · 📦 진행 중 ' + info.active + '건' : ''}</div>
      <div class="sl-at">${ago(info.at)}</div>`;
    let bt = '';
    if (where === 'menu' && n) bt += btn('slotSave', '💾 여기에 저장', 'pri');
    if (info) bt += btn('slotLoad', '📂 불러오기', where === 'title' ? 'pri' : '');
    if (info && n) bt += btn('slotDel', '🗑', 'del');
    return `<div class="slot${n ? '' : ' auto'}"><div class="sl-nm">${n ? '💾' : '🔄'} ${nm}</div><div class="sl-body">${body}</div><div class="sl-bt">${bt}</div></div>`;
  }
  function saveHtml() {
    const why = Game.saveBlock();
    let h = `<h1>💾 저장</h1><div class="sub">배달을 한 건 마칠 때마다(가게·집에서 볼일을 볼 때도) 자동으로 저장됩니다. 시작 화면의 <b>이어하기</b>는 자동 저장에서 이어집니다.</div>
      <h2>🔄 자동 저장</h2><div class="slots">${slotCard(0, Game.slotInfo(0), 'menu')}</div>
      <h2>💾 저장 슬롯</h2><div class="sub" style="margin-bottom:8px">원하는 때 따로 저장해 두고 나중에 그 자리로 돌아올 수 있습니다. 진행 중인 배달·시간·위치·오늘 기록까지 저장됩니다 (퀵·손님 태우기 특별 의뢰는 저장되지 않아요).</div>`;
    if (why) h += `<div class="sl-warn">⚠️ ${why}</div>`;
    h += '<div class="slots">';
    for (let n = 1; n <= Game.SLOTS; n++) h += slotCard(n, Game.slotInfo(n), 'menu');
    return h + '</div>';
  }
  U.refreshSave = function () { armed = null; if (mapOpen && menuPage === 'save') el.pgSave.innerHTML = saveHtml(); };
  // 자동 저장 표시 (오른쪽 위에 잠깐)
  let savedT = 0;
  U.saved = function () {
    const e = document.getElementById('saveInd'); if (!e) return;
    e.classList.remove('on'); void e.offsetWidth; e.classList.add('on');
    clearTimeout(savedT); savedT = setTimeout(() => e.classList.remove('on'), 1800);
  };
  function slotClick(b, where) {
    const act = b.dataset.sact, n = +b.dataset.n, k = act + n;
    // 빈 칸에 저장은 바로, 그 밖에는 한 번 더 눌러야
    const needArm = !(act === 'slotSave' && !Game.slotInfo(n)) && !(act === 'slotLoad' && where === 'title');
    if (needArm && armed !== k) { armed = k; Fx.sfx('step'); if (where === 'title') U.titleSlots(); else el.pgSave.innerHTML = saveHtml(); return; }
    armed = null;
    if (act === 'slotLoad' && where === 'menu') Game.toggleMap();
    Game.act(act, n);
    if (where === 'title' && act === 'slotDel') U.titleSlots();
  }
  U.hideTitle = () => { el.title.style.display = 'none'; };

  /* ---------- 알림 ---------- */
  U.toast = function (msg, cls) {
    const d = document.createElement('div'); d.className = 'toast ' + (cls || ''); d.textContent = msg;
    el.toasts.appendChild(d);
    while (el.toasts.children.length > 4) el.toasts.removeChild(el.toasts.firstChild);
    setTimeout(() => { d.style.transition = 'opacity .4s'; d.style.opacity = '0'; setTimeout(() => d.remove(), 420); }, 3600);
  };
  U.warn = function (msg) { el.warn.textContent = msg; el.warn.style.display = 'block'; warnT = 1.4; };
  U.fade = function () { el.fade.style.transition = 'none'; el.fade.style.opacity = '0.85'; requestAnimationFrame(() => { el.fade.style.transition = 'opacity .3s'; el.fade.style.opacity = '0'; }); };

  /* ---------- 창 ---------- */
  function show(render, closable) { cur = { render, closable }; open = true; el.panel.innerHTML = render(); el.overlay.style.display = 'flex'; el.panel.scrollTop = 0; }
  U.close = function () { open = false; cur = null; el.overlay.style.display = 'none'; if (typeof AccUI !== 'undefined' && AccUI.isOpen()) AccUI.close(); };
  U.tryClose = function () { if (open && cur && cur.closable) Game.act('close'); };
  U.primary = function () { const b = el.panel.querySelector('.btn.pri:not([disabled])'); if (b) b.click(); };
  const condBar = c => `<div class="cond"><i style="width:${Math.round(clamp(c, 0, 1) * 100)}%;background:${c > 0.5 ? '#6ad98a' : c > 0.2 ? '#ffb03a' : '#ff5a4a'}"></i></div>`;
  const stat = (k, v) => `<div class="stat"><small>${k}</small><b>${v}</b></div>`;
  const won = n => `<span style="color:${n < 0 ? '#ff7a6a' : 'inherit'}">${fmtWon(n)}</span>`;

  U.brief = function () {
    show(() => {
      const S = Game.S, D = Game.D, w = WEATHER[D.weather], b = Game.bike(), ev = D.event;
      const low = PARTS.filter(p => S.broken[p.id] || S.parts[p.id] < 0.25).map(p => p.icon + p.name);
      const st = Game.stats();
      return `<h1>${S.day}일차 출근 ${w.icon}</h1><div class="sub">영업 시간 ${fmtTime(CFG.DAY_START)} ~ ${CFG.DAY_END >= 1440 ? '24:00' : fmtTime(CFG.DAY_END)} · 가상 도시 은하시 · 하루 수입으로 순위가 매겨집니다</div>
        <div class="grid">${stat('오늘 날씨', `${w.icon} ${w.name}${w.bonus ? ` <small style="display:inline;color:#ffd24a">+${(w.bonus * ECON.PAY_MUL).toLocaleString()}원/건</small>` : ''}`)}${stat('보유금', won(S.money))}${stat('라이더 별점', '⭐ ' + Game.rating().toFixed(2))}${stat('오토바이', `${b.icon} ${b.name}`)}</div>
        ${rankStrip(S)}
        <p style="margin-top:10px">${w.note}${D.weather === 'heat' ? ' <b style="color:#ff8a7a">체력도 빨리 닳는다!</b>' : ''}</p>
        <p style="margin-top:6px;color:#9aa6b2">🛡 오늘 유상운송 보험료 <b style="color:#eef2f6">${fmtWon(D.prem)}</b> 자동 납부 (보험 등급 ×${S.ins.grade.toFixed(2)}${S.ins.grade > 1 ? ' — 사고 이력으로 할증 중' : ''})</p>
        <h2>🚦 오늘의 교통 정보</h2>
        <p>${ev ? `<b style="color:#ff8a7a">${fmtTime(ev.start)}~${fmtTime(ev.end)} ${ev.name}</b> — ${ev.where} 통제. 내비가 자동으로 돌아갑니다. 인파를 치면 큰일 납니다.` : '특별한 교통 통제는 없습니다.'}<br>
        출근 여파(~09:40)와 <b>퇴근 시간(17:30~19:30)</b>에는 은하대로·중앙로가 꽉 막힙니다. 차 사이·골목·인도로 빠져나가세요.<br>
        길이 뚫린 시간엔 <b>난폭운전 차량</b>(급차선변경·신호위반)이 종종 나타납니다. 오늘 어딘가에서 경찰 <b>검문</b>과 밤 8시 이후 <b>음주단속</b>이 있습니다.</p>
        <h2>📈 콜 시간표</h2>
        <p>점심 <b>11~14시</b>(배달료 ×1.2), 저녁 <b>17~20시</b>(×1.4)에 콜이 몰립니다. 15~16시와 21시 이후는 한산하지만 심야엔 할증(×1.3)이 붙습니다.</p>
        ${S.day === 1 ? `<h2>🎮 조작법</h2><p><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 주행 · <kbd>Space</kbd> 급브레이크 · <kbd>Q</kbd> 경적 · <kbd>E</kbd> 내리기/타기 · <kbd>F</kbd> 시설 이용 · <kbd>Shift</kbd> 달리기(도보)<br>
        핸들 폰 상단에 콜 알림이 뜨면 <kbd>Y</kbd> 수락 / <kbd>N</kbd> 거절, <kbd>O</kbd> 주문확인에서 콜 목록을 자세히 · <kbd>M</kbd> 전체 지도 · <kbd>Z</kbd> 목적지 전환 · <kbd>Tab</kbd> 지도·상태·통계·설정 메뉴<br>
        <kbd>1</kbd>~<kbd>7</kbd> 가방 음식 먹기(멈춘 뒤)</p>
        <p style="margin-top:8px">📘 화면 위쪽 <b style="color:#ffd24a">튜토리얼</b>을 하나씩 따라 하면 콜·픽업·배달·체력·주유·정비·장거리 콜·특별 의뢰를 차례로 배웁니다. 하나 끝낼 때마다 보상!</p>` : ''}
        ${low.length ? `<p style="color:#ffb03a;margin-top:10px">⚠ 점검 필요: ${low.join(', ')} — 센터(🔧)에 들르세요.</p>` : ''}
        ${S.fuel < st.tank * 0.25 ? `<p style="color:#ffb03a">⚠ 연료가 얼마 없습니다 (${S.fuel.toFixed(1)}L) — 주유소(⛽)부터 가세요.</p>` : ''}
        <div class="foot"><button class="btn pri" data-act="go">출근! (Enter)</button></div>`;
    }, false);
  };

  U.service = function (kind) {
    show(() => {
      const S = Game.S, D = Game.D, st = Game.stats();
      const head = t => `<div style="display:flex;justify-content:space-between;align-items:center"><h1>${t}</h1><b style="color:#ffd24a;font-size:18px">💰 ${won(S.money)}</b></div>`;
      const foot = `<div class="foot"><button class="btn pri" data-act="close">나가기 (Esc)</button></div>`;
      // 먹을 것: 사서 가방에 넣는다 (멈춘 뒤 숫자 키로 꺼내 먹기)
      const foodRows = shop => {
        const full = Game.bagCount() >= Game.bagCap();
        return `<h2>🎒 가방에 넣기 <small style="color:#9aa6b2;font-weight:600">${Game.bagCount()} / ${Game.bagCap()}칸 · 멈춘 뒤 숫자 키로 꺼내 먹기</small></h2>` +
          Game.FOODS.map((f, i) => f.shop !== shop ? '' : `<div class="row"><div class="nm">${f.icon} ${f.name} <small style="color:#9aa6b2">[${i + 1}] · ${S.inv[f.id] || 0}개 있음</small></div><div class="ds">${f.note}</div><div class="pr">${fmtWon(f.price)}</div><button class="btn sm pri" data-act="buyFood" data-arg="${f.id}" ${full || S.money < f.price ? 'disabled' : ''}>사기</button></div>`).join('');
      };
      if (kind === 'gas') {
        const need = st.tank - S.fuel, cost = Math.ceil(need * CFG.FUEL_PRICE / 100) * 100;
        return head('⛽ 주유소') + `<div class="sub">휘발유 리터당 ${fmtWon(CFG.FUEL_PRICE)} · 이 오토바이 연비 ${st.kmpl.toFixed(0)}km/L</div>
          <div class="row"><div class="nm">연료</div>${condBar(S.fuel / st.tank)}<div class="ds">${S.fuel.toFixed(1)} / ${st.tank.toFixed(1)}L · 약 ${(S.fuel * st.kmpl).toFixed(0)}km 주행 가능</div></div>
          <div class="row"><div class="nm">가득 채우기</div><div class="ds">${need.toFixed(1)}L</div><div class="pr">${fmtWon(cost)}</div><button class="btn sm" data-act="fuelFull" ${need < 0.05 ? 'disabled' : ''}>주유</button></div>
          <div class="row"><div class="nm">5,000원어치</div><div class="ds">${(5000 / CFG.FUEL_PRICE).toFixed(1)}L</div><div class="pr">5,000원</div><button class="btn sm" data-act="fuel5000" ${need < 0.05 ? 'disabled' : ''}>주유</button></div>` + foot;
      }
      if (kind === 'cvs') {
        return head('🏪 편의점') + `<div class="sub">에어컨 바람이 시원하다.</div>
          ${D.weather === 'heat' ? `<div class="row"><div class="nm">현재 체온 게이지</div>${condBar(1 - D.heat / 100)}<div class="ds">${Math.round(D.heat)}% — 100%가 되면 열사병으로 쓰러집니다</div></div>` : ''}
          <div class="row"><div class="nm">❤️ 현재 체력</div>${condBar(D.hp / 100)}<div class="ds">${Math.ceil(D.hp)} / 100 — 0이 되면 쓰러져 병원으로 실려 간다</div></div>
          ${foodRows('cvs')}
          <div class="row"><div class="nm">🥤 이온음료 (바로 마시기)</div><div class="ds">체온 게이지 -70</div><div class="pr">2,000원</div><button class="btn sm" data-act="drink">구입</button></div>
          <div class="row"><div class="nm">🪑 잠깐 쉬기</div><div class="ds">10분 경과, 체력 +20, 체온 게이지 -45</div><div class="pr">무료</div><button class="btn sm" data-act="restCvs">쉬기</button></div>` + foot;
      }
      if (kind === 'cloth' || kind === 'gear') {   // 옷가게 · 고급 바이크 장비 매장
        const G = Game.G, eq = S.gear.eq, own = S.gear.own, nm = G.place ? G.place.name : (kind === 'gear' ? '바이크 장비 매장' : '옷가게');
        let h = head((kind === 'gear' ? '🏍 ' : '👕 ') + nm) + `<div class="sub">${kind === 'gear' ? '라이더 장비는 사고 때 체력이 덜 깎인다 (보호력 합 최대 60%).' : '평범한 옷과 헬멧. 산 옷은 가방에 들어가고, Tab › 🎒 가방에서 갈아입는다.'} · 지금 보호력 ${Math.round(Game.gearDef() * 100)}% · 가방 ${Game.bagCount()}/${Game.bagCap()}칸</div>`;
        for (const [slot, sname, sic] of GEAR_SLOTS) {
          const list = GEAR.filter(g => g.slot === slot && g.shop.includes(kind)); if (!list.length) continue;
          h += `<h2>${sic} ${sname}</h2>`;
          for (const g of list) {
            const worn = Object.values(eq).includes(g.id), have = own.includes(g.id);
            const st = worn ? '<span style="color:#6ad98a">착용 중</span>' : have ? '<span style="color:#ffd24a">가방에 있음</span>' : '';
            h += `<div class="row"><div class="nm">${g.icon} ${g.name}${g.premium ? ' <small style="color:#ffd24a">최고급</small>' : ''} ${st}</div><div class="ds">${g.def ? '사고 충격 -' + Math.round(g.def * 100) + '%' : '보호 효과 없음'}${g.covers ? ' · 상·하의 한 벌' : ''}</div><div class="pr">${fmtWon(g.price)}</div>${have && !worn ? `<button class="btn sm pri" data-act="equipGear" data-arg="${g.id}">입기</button>` : `<button class="btn sm" data-act="buyGear" data-arg="${g.id}" ${S.money < g.price ? 'disabled' : ''}>사기</button>`}</div>`;
          }
        }
        return h + foot;
      }
      if (kind === 'cafe') {
        return head('☕ ' + (Game.G.place ? Game.G.place.name : '카페')) + `<div class="sub">커피 향이 가득하다. 사 둔 것은 가방에 넣었다가 멈춘 뒤 숫자 키로 꺼내 먹는다.</div>
          <div class="row"><div class="nm">❤️ 현재 체력</div>${condBar(D.hp / 100)}<div class="ds">${Math.ceil(D.hp)} / 100</div></div>
          ${foodRows('cafe')}` + foot;
      }
      if (kind === 'hospital') {
        return head('🏥 은하 중앙병원') + `<div class="sub">소독약 냄새가 난다.</div>
          <div class="row"><div class="nm">❤️ 현재 체력</div>${condBar(D.hp / 100)}<div class="ds">${Math.ceil(D.hp)} / 100</div></div>
          <div class="row"><div class="nm">🩺 치료 받기</div><div class="ds">체력 100으로 회복 · 체온 정상 · 20분 소요</div><div class="pr">30,000원</div><button class="btn sm pri" data-act="treat" ${D.hp >= 99 ? 'disabled' : ''}>치료</button></div>` + foot;
      }
      if (kind === 'home') {
        return head('🏠 우리집') + `<p>오늘은 이만 들어가서 쉴까? 진행 중인 배달이 있으면 실패 처리됩니다.</p>
          <div class="foot"><button class="btn warn" data-act="endDay">퇴근하기</button><button class="btn pri" data-act="close">더 뛴다 (Esc)</button></div>`;
      }
      let h = head('🔧 오토바이 센터') + `<h2>소모품 정비</h2>`;
      for (const p of PARTS) {
        const c = S.parts[p.id], br = S.broken[p.id];
        h += `<div class="row"><div class="nm">${p.icon} ${p.name}${br ? '<span class="tag">고장</span>' : ''}</div>${condBar(br ? 0 : c)}<div class="ds">${br ? p.broken : p.tip}</div><div class="pr">${fmtWon(p.price)}</div><button class="btn sm" data-act="repair" data-arg="${p.id}" ${!br && c > 0.97 ? 'disabled' : ''}>교체</button></div>`;
      }
      h += `<h2>성능 개조 · 마개조</h2>`;
      for (const u of UPGRADES) {
        const lv = Game.up(u.id), mx = lv >= u.max;
        h += `<div class="row"><div class="nm">${u.icon} ${u.name}${u.max > 1 ? ` <small>${lv}/${u.max}</small>` : ''}${u.illegal ? '<span class="tag">불법</span>' : ''}</div><div class="ds">${u.desc}</div><div class="pr">${mx ? '장착 완료' : fmtWon(u.price[lv])}</div><button class="btn sm" data-act="upgrade" data-arg="${u.id}" ${mx ? 'disabled' : ''}>${mx ? '완료' : '장착'}</button></div>`;
      }
      h += `<h2>기종 변경</h2>`;
      for (const b of BIKES) {
        const own = S.owned.includes(b.id), on = S.bike === b.id;
        h += `<div class="row"><div class="nm">${b.icon} ${b.name}${on ? '<span class="tag g">탑승 중</span>' : ''}</div><div class="ds">${b.desc}<br>최고 ${b.maxKmh}km/h · 연비 ${b.kmpl}km/L · 탱크 ${b.tank}L · 배달통 ${b.bag}건</div><div class="pr">${own ? '보유' : fmtWon(b.price)}</div><button class="btn sm" data-act="buyBike" data-arg="${b.id}" ${on ? 'disabled' : ''}>${own ? '갈아타기' : '구입'}</button></div>`;
      }
      return h + foot;
    }, true);
  };

  function todayGrid(st) {
    const avg = st.stars.length ? (st.stars.reduce((a, b) => a + b, 0) / st.stars.length).toFixed(2) : '-';
    const spend = Object.values(st.spend).reduce((a, b) => a + b, 0), income = st.income + st.accIn;
    const avgMin = st.mins.length ? Math.round(st.mins.reduce((a, b) => a + b, 0) / st.mins.length) + '분' : '-';
    return `<div class="grid">${stat('배달 완료', st.count + '건' + (st.failed ? ` <small style="display:inline;color:#ff8a7a">실패 ${st.failed}</small>` : ''))}${stat('총수입', fmtWon(income))}${stat('지출', fmtWon(spend))}${stat('순수익', `<span style="color:${income - spend >= 0 ? '#6ad98a' : '#ff5a4a'}">${fmtWon(income - spend)}</span>`)}
      ${stat('평균 별점', '⭐ ' + avg)}${stat('평균 배달 시간', avgMin)}${stat('주행 거리', st.dist.toFixed(1) + 'km')}${stat('사고 / 넘어짐', `${st.acc}회 / ${st.falls}회${st.hitrun ? ` <small style="display:inline;color:#ff8a7a">뺑소니 ${st.hitrun}</small>` : ''}`)}${stat('받은 손가락 욕', '🖕 ' + (st.fingers || 0) + '번')}${stat('🔥 최고 콤보', (st.bestCombo || 0) + '연속')}</div>`;
  }
  function breakdown(st) {
    const sp = st.spend, neg = v => `<td style="color:#ff8a7a">-${fmtWon(v)}</td>`;
    return `<table class="kv"><tr><td>기본 배달료</td><td>${fmtWon(st.base)}</td></tr><tr><td>시간대 할증</td><td>${fmtWon(st.surge)}</td></tr><tr><td>날씨 할증</td><td>${fmtWon(st.wbonus)}</td></tr>${st.rankB ? `<tr><td>🏅 등급 보너스</td><td style="color:#ffd24a">+${fmtWon(st.rankB)}</td></tr>` : ''}${st.mission ? `<tr><td>🎯 오늘의 목표 보너스</td><td style="color:#ffd24a">+${fmtWon(st.mission)}</td></tr>` : ''}${st.rankGift ? `<tr><td>🎉 승급 축하금</td><td style="color:#ffd24a">+${fmtWon(st.rankGift)}</td></tr>` : ''}${st.adj ? `<tr><td>별점·평점 보정 <small style="color:#9aa6b2">(별점 2개 이하 −30% · 평점 4.8↑ +15% · 4.5↑ +5%)</small></td><td style="color:${st.adj < 0 ? '#ff8a7a' : '#7ee08a'}">${st.adj < 0 ? '-' : '+'}${fmtWon(Math.abs(st.adj))}</td></tr>` : ''}<tr><td>팁 (단골 팁 포함)</td><td>${fmtWon(st.tips)}</td></tr><tr><td>🔥 연속 배달 콤보 보너스</td><td>${fmtWon(st.comboB || 0)}</td></tr><tr><td>🛒 단골 부탁 심부름 값</td><td>${fmtWon(st.ask || 0)}</td></tr>${st.secret ? `<tr><td>🌙 출처를 묻지 않는 돈</td><td>${fmtWon(st.secret)}</td></tr>` : ''}${st.invGain ? `<tr><td>📈 투자 수익 (실현)</td><td>${fmtWon(st.invGain)}</td></tr>` : ''}${st.side ? `<tr><td>❗ 특수 퀘스트 사례금</td><td>${fmtWon(st.side)}</td></tr>` : ''}<tr><td>사고 보상 (받은 합의금·보험금)</td><td>${fmtWon(st.accIn)}</td></tr>
      <tr><td>주유비</td>${neg(sp.fuel)}</tr><tr><td>수리·정비비</td>${neg(sp.repair)}</tr><tr><td>유상운송 보험료</td>${neg(sp.ins)}</tr><tr><td>사고 처리 (합의금·자기부담금)</td>${neg(sp.acc)}</tr><tr><td>벌금</td>${neg(sp.fine)}</tr><tr><td>기타(개조·구입·음료 등)</td>${neg(sp.etc)}</tr>${sp.invest ? `<tr><td>📉 투자 손실 (실현)</td>${neg(sp.invest)}</tr>` : ''}</table>`;
  }
  function hourChart(st) {
    const hs = []; for (let h = 9; h < 24; h++) hs.push(h);
    const mx = Math.max(1, ...hs.map(h => st.hourly[h]));
    return `<div class="chart">${hs.map(h => `<div class="${(h >= 11 && h < 14) || (h >= 17 && h < 20) ? 'pk' : ''}" style="height:${Math.round(st.hourly[h] / mx * 100)}%" title="${h}시 ${fmtWon(st.hourly[h])}"></div>`).join('')}</div>
      <div class="chartx">${hs.map(h => `<span>${h}</span>`).join('')}</div>`;
  }
  function insBox() {
    const S = Game.S;
    let h = `<div class="grid">${stat('보험 등급', '×' + S.ins.grade.toFixed(2))}${stat('내일 보험료', fmtWon(Game.premium()) + '/일')}${stat('누적 보험 접수', S.ins.claims + '건')}${stat('정산 때 받을 보험금', fmtWon(S.ins.refund))}</div>
      <p style="color:#9aa6b2;font-size:12px;margin-top:6px">과실이 큰 사고를 보험으로 처리하면 등급이 올라 매일 내는 보험료가 비싸집니다. 무사고로 하루를 마치면 조금씩 내려갑니다.</p>`;
    if (S.ins.log.length) {
      h += `<table class="kv" style="margin-top:6px">`;
      for (const r of S.ins.log.slice(-5).reverse()) h += `<tr><td>${r.day}일차 · ${r.what}</td><td style="text-align:left;font-weight:400">과실 ${r.u}:${10 - r.u}</td><td>${r.how === 'ins' ? '🛡 보험' : '🤝 합의'}</td></tr>`;
      h += `</table>`;
    }
    return h;
  }

  // 🚨 사고 처리 화면은 acc.js (장면 + 사고자 + 대화창)
  U.accident = function (a) { U.close(); AccUI.open(a); };
  U.gameOver = function () {
    show(() => {
      const G = Game.G, cp = G.cp;
      return `<h1>😵 쓰러졌다…</h1><div class="sub">체력이 바닥났다 (${G.overWhy})</div>
        <p>지나가던 시민이 119를 불렀다. 구급차에 실려 병원으로…</p>
        <table class="kv" style="margin:10px 0">
          <tr><td>📦 진행 중이던 배달</td><td>${Game.G.active.length ? Game.G.active.length + '건 실패 (별점 1점)' : '없음'}</td></tr>
          <tr><td>💥 처리 안 된 사고</td><td>${Game.G.accs.filter(a => !a.leaving).length ? Game.G.accs.filter(a => !a.leaving).length + '건 → 보험 처리' : '없음'}</td></tr>
          <tr><td>🏥 병원비</td><td>40,000원</td></tr>
          <tr><td>⏱ 시간</td><td>2시간 지남</td></tr>
          <tr><td>❤️ 깨어날 때 체력</td><td>70</td></tr></table>
        <p style="color:#9aa6b2;font-size:12px">오토바이는 견인되어 병원 앞에 세워져 있다. 무리하면 안 된다.</p>
        <div class="foot"><button class="btn pri" data-act="revive">병원에서 깨어나기 (Enter)</button></div>`;
    }, false);
  };
  U.busted = function (fine, canPay) {
    show(() => {
      const S = Game.S, W = Game.Wd;
      return `<h1>🚔 검거!</h1><div class="sub">${W.by || '수배'} · ${'★'.repeat(W.stars)} · 보유금 ${won(S.money)}</div>
        ${W.by === '수상한 화물 운반' ? `<p>"이 상자, 안에 뭐가 들었죠? …같이 서까지 가셔야겠습니다." <span style="color:#9aa6b2">— 상자는 증거물로 압수됐다</span></p>
        <table class="kv" style="margin:8px 0"><tr><td>압수물 조사·보관 비용</td><td>${fmtWon(W.cost)}</td></tr><tr><td>불법 화물 운반·도주 벌금</td><td>${fmtWon(fine - W.cost)}</td></tr></table>` : `<p>"면허증 좀 봅시다. 아까 사고 내고 그냥 가셨죠?"</p>
        <table class="kv" style="margin:8px 0"><tr><td>피해 보상 (사고 처리 비용 전액)</td><td>${fmtWon(W.cost)}</td></tr><tr><td>뺑소니 벌금</td><td>${fmtWon(fine - W.cost)}</td></tr></table>`}
        <div class="row"><div class="nm">📮 벌금 고지서 받기</div><div class="ds">바로 풀려난다 — 고지서로 오늘 정산 때 낸다</div><div class="pr">${fmtWon(fine)}</div><button class="btn sm pri" data-act="payFine">받기</button></div>
        <div class="row"><div class="nm">🔒 유치장</div><div class="ds">3시간 구금, 진행 중인 배달은 모두 실패. 보유금 일부 압류</div><div class="pr">${fmtWon(Math.min(Math.max(0, S.money), Math.round(fine * 0.3 / 1000) * 1000))}</div><button class="btn sm ${canPay ? '' : 'pri'}" data-act="jail">들어간다</button></div>`;
    }, false);
  };

  // 🏅 등급 승급 축하 상자 (정산 화면 맨 위)
  function rankUpBox(r) {
    try { Fx.sfx('coin'); setTimeout(() => Fx.sfx('ok'), 350); } catch (e) { }
    return `<div class="rankup"><div class="ri">${r.icon}</div><div class="rt"><b>승급! ${r.name}</b>
      <div>💰 배달료 <b>+${Math.round(r.bonus * 100)}%</b> (영구) · 🎉 축하금 <b>${fmtWon(r.cash)}</b></div><div>🎁 ${r.gift}</div>
      ${r.next ? `<small>다음 ${r.next.icon} ${r.next.name}: 출근 ${r.next.days}일 · 누적 배달 ${r.next.deliv}건 → 배달료 +${Math.round(r.next.bonus * 100)}%</small>` : '<small>최고 등급 달성!</small>'}</div></div>`;
  }
  // 등급·다음 등급까지·오늘의 목표 (출근 화면·정산 화면)
  function rankStrip(S, after) {
    const r = RANKS[S.rank || 0], nx = RANKS[(S.rank || 0) + 1], wd = S.workDays || 0;
    const pd = nx ? Math.min(1, Math.min(wd / nx.days, S.total / nx.deliv)) : 1;
    const ms = MISSIONS.map(m => `${m.n}건 +${fmtWon(Math.round(m.cash * (1 + r.bonus) / 1000) * 1000)}`).join(' · ');
    return `<div class="rankbar"><div><b>${r.icon} ${r.name}</b>${r.bonus ? ` <small>배달료 +${Math.round(r.bonus * 100)}%</small>` : ''}
      ${nx ? `<span class="rnx">다음 ${nx.icon} ${nx.name} — 출근 ${Math.min(wd, nx.days)}/${nx.days}일 · 배달 ${Math.min(S.total, nx.deliv)}/${nx.deliv}건</span>` : '<span class="rnx">👑 최고 등급</span>'}</div>
      ${nx ? `<div class="g"><i style="width:${Math.round(pd * 100)}%"></i></div>` : ''}
      ${after ? '' : `<small>🎯 오늘의 목표: ${ms}</small>`}</div>`;
  }
  U.summary = function () {
    show(() => {
      const L = Game.G.lastDay, st = L.st, S = Game.S;
      const why = L.reason === 'heat' ? '🥵 열사병으로 쓰러져 병원에 실려 갔다 (병원비 30,000원)' : L.reason === 'quit' ? `${fmtTime(L.endTime)} 퇴근` : '영업 종료';
      return `<h1>${L.day}일차 정산 ${WEATHER[L.weather].icon}</h1><div class="sub">${why}</div>
        ${L.rankUp ? rankUpBox(L.rankUp) : ''}
        ${todayGrid(st)}
        ${rankStrip(S, true)}
        <h2>시간대별 수입 <small style="color:#9aa6b2;font-weight:400">(노란 막대 = 피크 시간)</small></h2>${hourChart(st)}
        <h2>📮 오늘 날아온 고지서 ${st.tickets && st.tickets.length ? `<small style="color:#ff8a7a;font-weight:700">${st.tickets.length}장 · ${fmtWon(st.tickets.reduce((a, t) => a + t.amount, 0))}</small>` : ''}</h2>
        ${st.tickets && st.tickets.length ? `<table class="kv">${st.tickets.map(t => `<tr><td>${fmtTime(t.time)} ${t.what}<br><small style="color:#9aa6b2">${t.detail}</small></td><td style="color:#ff8a7a">-${fmtWon(t.amount)}</td></tr>`).join('')}</table>` : '<p style="color:#6ad98a">없음 — 오늘은 깨끗하게 달렸다!</p>'}
        <h2>수입·지출 내역</h2>${breakdown(st)}
        <h2>🛡 보험</h2>${insBox()}
        <h2>🏆 일일 수익 랭킹</h2><p style="color:#9aa6b2">준비 중입니다 (추후 업데이트).</p>
        ${L.reason === 'heat' ? `<p style="color:#ffb03a;margin-top:10px">의사 소견: 하루 절대 안정. <b>${L.day + 1}일차는 강제 휴식</b>하고 ${S.day}일차에 복귀합니다.</p>` : ''}
        <div class="foot"><span style="flex:1;color:#9aa6b2;font-size:13px;align-self:center">보유금 ${won(S.money)} · 별점 ⭐ ${Game.rating().toFixed(2)}</span><button class="btn pri" data-act="nextDay">${S.day}일차 시작 (Enter)</button></div>`;
    }, false);
  };

  const FL = o => (o.kind === 'ride' ? ' 🛵 하차' : o.dest.picnic ? ' 🧺' : ' ' + o.floor + '층');
  // 배달지 특징: 계단 / 엘리베이터 / 고급 단지(도보) / 피크닉(직접 전달)
  function destTags(o) {
    const t = [];
    if (o.kind === 'ride') return '🛵 손님을 태워 목적지 앞에 내려 주기 · 과속·급브레이크·넘어짐은 별점 깎임';
    if (o.kind === 'quick') return '📄 퀵서비스 대행 — 서류를 받아 먼 동네 사무실까지';
    if (o.dest.picnic) return '🧺 피크닉 — 손님을 찾아 직접 건네기';
    if (o.reg) t.push(`💛 단골 ${o.cust.nm} 님 (${o.cust.n + 1}번째 · 3분 여유)`);
    if (o.ask) { const f = Game.FOODS.find(q => q.id === o.ask); t.push(`🛒 부탁: ${f.icon} ${f.name} 1개 (가방에서 — 있으면 심부름 값)`); }
    if (o.dest.lux) t.push('🏢 단지 정문부터 도보');
    if (o.stairs) t.push(`🏃 계단 ${o.stairs}층`);
    else if (Game.usesElevator(o)) t.push(`🛗 엘리베이터 ${o.floor}층`);
    return t.join(' · ') || '1층';
  }
  /* ---------- 미니게임 (계단·사진) ---------- */
  U.photoOffset = t => Math.sin(t * 2.3) * 80 + Math.sin(t * 5.1) * 30;
  U.mini = function () {
    const m = Game.G.mini;
    if (!m) { el.mg.style.display = 'none'; miniType = null; return; }
    el.mg.style.display = 'flex';
    const mk = m.type + (m.res ? '-r' : '');
    if (mk === miniType) return;
    miniType = mk;
    if (m.type === 'elevator') {
      el.mgPanel.innerHTML = `<h1>🛗 엘리베이터</h1><div class="sub">${m.o.dest.name} ${m.o.floor}층으로 올라가는 중</div>
        <div class="elev"><div class="ev-panel"><span id="evArr">▼</span><b id="evNum">1</b></div>
          <div class="ev-doors" id="evDoors"><i></i><i></i></div></div>
        <div id="evMsg" class="ev-msg">엘리베이터를 부르는 중…</div><div id="stairBar"><i id="evFill"></i></div>
        <p style="font-size:12px;color:#9aa6b2">고층일수록 오르내리는 데 시간이 걸린다. 배달 후 내려올 때도 시간이 든다.</p>`;
    } else if (m.type === 'door') {
      const e = m.ev;
      el.mgPanel.innerHTML = `<h1>${e.icon} ${e.t}</h1><div class="sub">${m.o.dest.name}${m.o.unit && m.o.dest.type !== 'house' ? ' ' + m.o.unit + '호' : ''} 문 앞${m.o.reg ? ' · 💛 단골 ' + m.o.cust.nm + ' 님' : ''}</div><p class="dq">${e.d}</p>` +
        (m.res ? `<div class="dres">${m.res}</div><p style="font-size:12px;color:#9aa6b2"><kbd>Space</kbd> 또는 클릭 — 계속</p>`
          : `<div class="dch">${e.c.map((c, i) => `<button class="btn" data-door="${i}"><kbd>${i + 1}</kbd> ${c.l}<small>${c.h}</small></button>`).join('')}</div>`);
    } else if (m.type === 'stairs') {
      el.mgPanel.innerHTML = `<h1>🏃 계단 오르기</h1><div class="sub">${m.o.dest.name} ${m.o.floor}층 — ${m.o.hidden ? '엘리베이터 고장!' : '엘리베이터 없는 구형 빌라'}</div>
        <div id="floors"></div><div id="stairBar"><i id="stairFill"></i></div><p><kbd>Space</kbd> 를 연타하세요!</p>`;
    } else {
      el.mgPanel.innerHTML = `<h1>📸 배달 완료 사진</h1><div class="sub">${m.o.dest.name} ${m.o.floor}층 문 앞 — 음식이 화면 가운데 왔을 때 <kbd>Space</kbd></div>
        <canvas id="photoCv" width="340" height="220"></canvas>`;
    }
  };
  function drawMini() {
    const m = Game.G.mini; if (!m) return;
    if (m.type + (m.res ? '-r' : '') !== miniType) U.mini();
    if (m.type === 'door') return;
    if (m.type === 'elevator') {
      const n = $('evNum'); if (!n) return;
      n.textContent = m.cur;
      $('evArr').textContent = m.phase === 'call' ? '▼' : m.phase === 'up' ? '▲' : '●';
      $('evDoors').classList.toggle('open', m.phase === 'arrive' || (m.phase === 'call' && m.cur <= 1));
      $('evMsg').textContent = m.msg || (m.phase === 'call' ? (m.cur > 1 ? `엘리베이터 기다리는 중… (지금 ${m.cur}층)` : '띵! 문이 열린다 — 탑승') : m.phase === 'up' ? `${m.o.floor}층으로 올라가는 중…` : `띵동! ${m.o.floor}층 도착`);
      const tot = m.o.floor, prog = m.phase === 'call' ? 0 : m.phase === 'up' ? (m.cur - 1) / Math.max(1, tot - 1) : 1;
      $('evFill').style.width = Math.round(prog * 100) + '%';
      return;
    }
    if (m.type === 'stairs') {
      const f = $('floors'); if (!f) return;
      let h = '';
      for (let i = 0; i <= m.floors; i++) h += `<div class="${i <= m.cur ? 'done' : ''} ${i === m.floors ? 'goal' : ''}">${i + 1}층${i === m.floors ? ' 🚪' : ''}${i === m.cur ? ' 🏃' : ''}</div>`;
      f.innerHTML = h; $('stairFill').style.width = Math.round(m.prog * 100) + '%';
    } else {
      const cv = $('photoCv'); if (!cv) return;
      const g = cv.getContext('2d'), off = U.photoOffset(m.t), oy = Math.sin(m.t * 3.7) * 8;
      g.fillStyle = '#b9ad9a'; g.fillRect(0, 0, 340, 220);
      g.save(); g.translate(off, oy);
      g.fillStyle = '#8f8676'; g.fillRect(-200, 170, 740, 60);
      g.fillStyle = '#5a4634'; g.fillRect(110, 10, 120, 162); g.fillStyle = '#6b5440'; g.fillRect(118, 18, 104, 146);
      g.fillStyle = '#d8c070'; g.beginPath(); g.arc(210, 96, 5, 0, 7); g.fill();
      g.fillStyle = '#eee'; g.font = 'bold 14px sans-serif'; g.textAlign = 'center'; g.fillText((m.o.unit || m.o.floor + '0' + (1 + m.o.id % 4)) + '호', 170, 40);
      g.fillStyle = m.o.damaged ? '#c8a080' : '#f4f0e6'; g.fillRect(146, 138, 48, 44); g.fillStyle = '#d8d0c0'; g.fillRect(146, 138, 48, 8);
      if (m.o.damaged) { g.fillStyle = 'rgba(160,60,20,.7)'; g.beginPath(); g.ellipse(176, 182, 26, 6, 0, 0, 7); g.fill(); }
      g.font = '26px "Segoe UI Emoji", sans-serif'; g.fillText(m.o.rest.rest.icon, 170, 174);
      g.restore();
      g.strokeStyle = Math.abs(off) < 48 ? '#6ad98a' : '#fff'; g.lineWidth = 3;
      const bx = 110, by = 60, bw = 120, bh = 130, c = 18;
      for (const [x, y, sx, sy] of [[bx, by, 1, 1], [bx + bw, by, -1, 1], [bx, by + bh, 1, -1], [bx + bw, by + bh, -1, -1]]) { g.beginPath(); g.moveTo(x + sx * c, y); g.lineTo(x, y); g.lineTo(x, y + sy * c); g.stroke(); }
      if (m.flash > 0) { g.fillStyle = `rgba(255,255,255,${clamp(m.flash, 0, 1)})`; g.fillRect(0, 0, 340, 220); }
    }
  }

  /* ---------- 폰: 내비 지도 ---------- */
  function drawNav() {
    const { G, P, Wd } = Game, D = Game.D, cv = el.navCv;
    if (cv.clientWidth && (cv.width !== cv.clientWidth || cv.height !== cv.clientHeight)) { cv.width = cv.clientWidth; cv.height = Math.max(60, cv.clientHeight); }
    const g = cv.getContext('2d'), W = cv.width, H = cv.height;
    const onBike = P.onBike;
    const cyaw = Game.camYaw(), want = onBike ? (U.set.navNorth ? 0 : -Math.PI / 2 - Math.atan2(P.hz, P.hx)) : -Math.PI / 2 - Math.atan2(-Math.cos(cyaw), -Math.sin(cyaw));
    let d = want - navAng; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    navAng += d * 0.25;
    const z = onBike ? clamp(1.5 - Math.abs(P.v) * 0.025, 1.0, 1.5) : 2.2;
    const cx = W / 2, cy = onBike ? H * 0.7 : H * 0.55;
    const cs = Math.cos(navAng), sn = Math.sin(navAng);
    const scr = (x, y) => { const dx = (x - P.x) * z, dy = (y - P.z) * z; return [cx + dx * cs - dy * sn, cy + dx * sn + dy * cs]; };
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#2c6187'; g.fillRect(0, 0, W, H);
    g.save();
    g.translate(cx, cy); g.rotate(navAng); g.scale(z, z); g.translate(-P.x, -P.z);
    g.drawImage(navBase, 0, 0, SX, SZ);
    // 통제 구간
    const ev = D.event;
    if (ev && D.eventOn && LY('events')) {
      g.strokeStyle = 'rgba(255,59,48,.85)'; g.lineWidth = ev.hw * 1.6; g.lineJoin = 'round';
      polyPath(g, ev.path, 1, false); g.stroke();
    }
    // 🚧 도로 공사
    if (LY('events')) for (const zn of Works.zones()) {
      g.strokeStyle = 'rgba(255,138,26,.9)'; g.lineWidth = zn.e.hw * 1.8; g.setLineDash([6, 4]); g.beginPath();
      for (let u = zn.uA; u <= zn.uB + 0.1; u += 4) { const A = World.ept(zn.e, Math.min(u, zn.uB)); u === zn.uA ? g.moveTo(A[0], A[1]) : g.lineTo(A[0], A[1]); }
      g.stroke(); g.setLineDash([]);
    }
    // 경로
    const rt = G.route;
    if (rt && rt.pts.length > 1) {
      g.lineJoin = 'round'; g.lineCap = 'round';
      g.strokeStyle = 'rgba(10,40,80,.8)'; g.lineWidth = 7 / z;
      const rp = rt.draw || rt.pts;
      g.beginPath(); rp.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke();
      g.strokeStyle = rt.nwp ? '#c07cff' : rt.o && rt.o.state === 'toRest' ? '#ffa04a' : '#38b8ff'; g.lineWidth = 4.5 / z;
      g.beginPath(); rp.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke();
      // 진행 방향 화살표 (갈매기 모양)
      g.strokeStyle = '#ffffff'; g.lineWidth = 2 / z;
      let acc = 6;
      for (let k = 1; k < rp.length; k++) {
        const a = rp[k - 1], b = rp[k], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
        if (l < 0.5) continue;
        const ux = dx / l, uz = dz / l;
        for (; acc < l; acc += 16) {
          const cx = a[0] + ux * acc, cz = a[1] + uz * acc, S2 = 1.6;
          g.beginPath(); g.moveTo(cx - ux * S2 - uz * S2, cz - uz * S2 + ux * S2); g.lineTo(cx, cz); g.lineTo(cx - ux * S2 + uz * S2, cz - uz * S2 - ux * S2); g.stroke();
        }
        acc -= l;
      }
    }
    g.restore();
    const dot = (x, y, r, fill, stroke, label) => {
      const [sx, sy] = scr(x, y); const m = 6;
      const ox = clamp(sx, m, W - m), oy = clamp(sy, m, H - m), out = ox !== sx || oy !== sy;
      g.fillStyle = fill; g.strokeStyle = stroke || '#fff'; g.lineWidth = 1.5;
      g.beginPath(); g.arc(ox, oy, out ? r * 0.75 : r, 0, 7); g.fill(); g.stroke();
      if (label) { g.fillStyle = '#fff'; g.font = 'bold 10px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, ox, oy + 0.5); }
    };
    const nav = Game.navTarget();
    for (const o of G.active) {
      const dd = o.state === 'toRest' ? o.rest.door : o.dest.door;
      dot(dd.x, dd.z, nav && nav.o === o ? 7 : 5, o.state === 'toRest' ? '#ff9a3a' : '#3ad0ff', '#fff');
    }
    if (G.offers.length && G.mode === 'play') { const o = G.offers[0]; dot(o.rest.door.x, o.rest.door.z, 6, '#ffd24a', '#222', '1'); }   // 새 콜은 픽업 가게만 (목적지는 큰 지도에서 눌러 보기)
    for (const a of G.accs) if (!a.leaving && Math.floor(G.clock * 3) % 2) dot(a.x, a.z, 6, '#ff3b30', '#fff', '!');
    G.wps.forEach((w, i) => dot(w.x, w.z, 7, '#9b4dff', '#fff', i === G.wps.length - 1 && !nav ? '🏁' : String(i + 1)));
    if (Wd.stars > 0) for (const c of Traffic.patrols()) if (Math.hypot(c.x - P.x, c.z - P.z) < 130) dot(c.x, c.z, 4, Math.floor(G.clock * 5) % 2 ? '#ff3030' : '#3060ff', '#fff');
    if (LY('events')) for (const cp of Traffic.checkpoints) if (cp.seen) dot(cp.ox, cp.oz, 5, '#1a3fa0', '#fff', '!');
    const pol = Traffic.police;
    if (pol.active) dot(pol.x, pol.z, 5, Math.floor(G.clock * 4) % 2 ? '#ff3030' : '#3060ff', '#fff');
    if (!onBike) { const [bx, by] = scr(P.bx, P.bz); g.fillStyle = '#2ac1bc'; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.fillRect(bx - 4, by - 4, 8, 8); g.strokeRect(bx - 4, by - 4, 8, 8); }
    // 나
    g.save(); g.translate(cx, cy);
    if (!onBike) g.rotate(navAng + Math.atan2(P.hz, P.hx) + Math.PI / 2);
    g.fillStyle = '#ffffff'; g.strokeStyle = '#0a2a50'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, -9); g.lineTo(7, 7); g.lineTo(0, 3); g.lineTo(-7, 7); g.closePath(); g.fill(); g.stroke();
    g.restore();
    // 나침반
    g.save(); g.translate(W - 14, 14); g.rotate(navAng);
    g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.arc(0, 0, 10, 0, 7); g.fill();
    g.fillStyle = '#ff5a4a'; g.beginPath(); g.moveTo(0, -8); g.lineTo(3, 0); g.lineTo(-3, 0); g.fill();
    g.fillStyle = '#ddd'; g.beginPath(); g.moveTo(0, 8); g.lineTo(3, 0); g.lineTo(-3, 0); g.fill();
    g.restore();
    // 속도
    if (onBike) {
      g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.arc(22, H - 22, 17, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.font = 'bold 14px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(Math.round(Math.abs(P.v) * 3.6), 22, H - 25);
      g.font = '8px sans-serif'; g.fillText('km/h', 22, H - 13);
    }
  }
  const TURN_ICON = { L: '↰', R: '↱', U: '↶', S: '↑' };
  function phoneHtml() {
    const { G, P } = Game, D = Game.D, S = Game.S, st = D.st;
    el.phTime.textContent = fmtTime(D.time);
    el.phSig.textContent = `${WEATHER[D.weather].icon} 5G 🔋${Math.max(5, 100 - Math.floor((D.time - CFG.DAY_START) / 12))}%`;
    el.phToday.textContent = `오늘 ${st.count}건 · ${fmtWon(st.income)}`;
    // 회전 안내
    const rt = G.route, nav = Game.navTarget();
    let turn = '';
    if (rt) {
      const t = rt.turn, eta = Math.max(1, Math.round(rt.dist / 8.5 / CFG.SEC_PER_MIN));
      const wpTxt = rt.nwp && rt.legs ? ` · 📍경유 ${rt.nwp}곳` : '';
      if (t.arrive) turn = `<div class="ti">${t.dir === 'S' ? '🏁' : TURN_ICON[t.dir]}</div><div><b>${disp(t.dist)}</b> 앞 목적지${t.dir === 'R' ? ' (오른쪽)' : t.dir === 'L' ? ' (왼쪽)' : ''}<small>남은 ${disp(rt.dist)} · 약 ${eta}분${wpTxt}</small></div>`;
      else turn = `<div class="ti">${TURN_ICON[t.dir]}</div><div><b>${disp(t.dist)}</b> 앞 ${t.dir === 'R' ? '우회전' : t.dir === 'L' ? '좌회전' : t.dir === 'U' ? '유턴' : '직진'}${t.road ? ` · ${t.road}` : ''}<small>남은 ${disp(rt.dist)} · 약 ${eta}분${wpTxt}</small></div>`;
    } else turn = `<div class="ti">📡</div><div><b>${G.offers.length ? '새 콜 도착!' : '콜 대기 중…'}</b><small>${D.time < 11 * 60 ? '점심 피크는 11시부터' : demandAt(D.time) > 0.9 ? '콜이 많은 시간!' : '음식점이 많은 큰길 근처가 유리'}</small></div>`;
    if (el.phTurn._t !== turn) { el.phTurn.innerHTML = turn; el.phTurn._t = turn; }
    // 현재 목적지
    let tg = '';
    if (nav) {
      const o = nav.o, left = o.deadline - D.time, cook = Math.ceil(o.readyAt - D.time), late = left < 0;
      tg = `<div class="tg ${o.state === 'toRest' ? 'pick' : 'drop'} ${late ? 'late' : ''}"><div class="tt">${o.state === 'toRest' ? '픽업' : '배달'} · ${o.state === 'toRest' ? o.rest.rest.icon + ' ' + o.rest.name : o.dest.name + FL(o)}</div>
        <div class="ts">${o.state === 'toRest' ? (cook > 0 ? `조리 중 ${cook}분` : '음식 준비 완료') : `${o.rest.rest.icon} ${o.rest.name}${o.stairs ? ` · 계단 ${o.stairs}층` : ''}${o.damaged ? ' · <span style="color:#ff8a7a">음식 엎어짐</span>' : ''}`}
        <span class="tm">${late ? `${Math.ceil(-left)}분 지연` : `${Math.floor(left)}분 남음`}</span></div></div>`;
    } else if (G.wps.length && rt) {
      const last = G.wps[G.wps.length - 1];
      tg = `<div class="tg wp"><div class="tt">📍 내 목적지 · ${last.name}</div><div class="ts">${G.wps.length > 1 ? `경유 ${G.wps.length - 1}곳 거쳐서` : (window.TOUCH ? '지도를 꾹 눌러 등록' : '지도에서 우클릭으로 등록')}<span class="tm">${disp(rt.dist)}</span></div></div>`;
    } else tg = `<div class="tg idle">진행 중인 배달 없음 · 배달통 ${Game.stats().bag}칸</div>`;
    if (el.phTarget._t !== tg) { el.phTarget.innerHTML = tg; el.phTarget._t = tg; }
    // 페이지 전환
    const pg = G.page || 'nav';
    el.pgNav.style.display = pg === 'nav' ? 'flex' : 'none'; el.pgOrders.style.display = pg === 'orders' ? 'flex' : 'none';
    el.tabNav.classList.toggle('on', pg === 'nav'); el.tabOrd.classList.toggle('on', pg === 'orders');
    const nNew = G.offers.length;
    const tabTxt = `📋 주문확인${nNew ? `<span class="n">${nNew}</span>` : ''}`;
    if (el.tabOrd._t !== tabTxt) { el.tabOrd.innerHTML = tabTxt; el.tabOrd._t = tabTxt; }
    const full = G.active.length >= Game.stats().bag;
    // 상단 알림 (새 콜이 오면 잠깐)
    let nt = '';
    const no = Game.notifOffer();
    if (no && G.mode === 'play') {
      const e = Game.estimate(no), life = 1 - (G.clock - G.notif.t) / CFG.NOTIF_SEC;
      nt = `<div class="h"><span>🛵 배달24 · 새 배달 요청</span><span>${nNew > 1 ? '+' + (nNew - 1) + '건 · ' : ''}지금</span></div>
        <div class="t">${no.reg ? '💛 ' : ''}${no.special ? '⭐ ' : no.long ? '🚀 ' : ''}${no.rest.rest.icon} ${no.rest.name} → ${no.dest.name} <span>${fmtWon(no.base + no.surge + no.wb)}</span></div>
        <div class="d">픽업 ${e.pickKm.toFixed(1)}km · 배달 ${e.delKm.toFixed(1)}km · 예상 ${e.eta}분/제한 ${e.limit}분 · ${destTags(no)}</div>
        <div class="bt"><button class="rj" data-ph="reject" data-id="${no.id}">거절 <kbd>N</kbd></button><button class="ac" data-ph="accept" data-id="${no.id}" ${full ? 'disabled' : ''}>${full ? '배달통 가득' : '수락 <kbd>Y</kbd>'}</button></div>
        <div class="tm"><i style="width:${Math.round(clamp(life, 0, 1) * 100)}%"></i></div>`;
    }
    if (!nt && G.mode === 'play') nt = Market.phoneNote();
    if (el.phNotif._t !== nt) { el.phNotif.innerHTML = nt; el.phNotif._t = nt; el.phNotif.style.display = nt ? 'block' : 'none'; }
    // 주문확인 페이지
    if (pg === 'orders') {
      let h = `<h5>새 콜 ${nNew}건 — 놓치면 다른 라이더에게 넘어가요</h5>`;
      if (!nNew) h += '<div class="empty">대기 중인 콜이 없어요</div>';
      for (const o of G.offers) {
        const e = Game.estimate(o), life = 1 - (G.clock - o.born) / o.ttl;
        h += `<div class="oc"><div class="r1"><span class="fee">${fmtWon(o.base + o.surge + o.wb)}</span><span>${o.reg ? '<span class="tag rg">💛 단골</span>' : ''}${o.special ? '<span class="tag sp">⭐ 특별 의뢰</span>' : ''}${o.long ? '<span class="tag lg">🚀 장거리 할증</span>' : ''}${o.surge > 0 ? '<span class="tag g">시간 할증</span>' : ''}${o.wb ? '<span class="tag">날씨 할증</span>' : ''}</span></div>
          <div class="nm">${o.rest.rest.icon} ${o.rest.name} → 📦 ${o.dest.name}${FL(o)}</div>
          <div class="ln">픽업 ${e.pickKm.toFixed(1)}km · 조리 ${Math.max(0, Math.ceil(o.readyAt - D.time))}분 · 배달 ${e.delKm.toFixed(1)}km · ${destTags(o)}</div>
          <div class="ln" style="color:${e.eta > e.limit ? '#ff8a7a' : '#c6d0da'}">예상 ${e.eta}분 / 제한 ${e.limit}분</div>
          <div class="bt"><button class="rj" data-ph="reject" data-id="${o.id}">거절</button><button class="ac" data-ph="accept" data-id="${o.id}" ${full ? 'disabled' : ''}>${full ? '배달통 가득' : '수락'}</button></div>
          <div class="bar"><i style="width:${Math.round(clamp(life, 0, 1) * 100)}%"></i></div></div>`;
      }
      h += `<h5>진행 중 ${G.active.length}/${Game.stats().bag}건 — 눌러서 내비 목적지로</h5>`;
      if (!G.active.length) h += '<div class="empty">진행 중인 배달이 없어요</div>';
      for (const o of G.active) {
        const left = o.deadline - D.time, late = left < 0, cook = Math.ceil(o.readyAt - D.time), pick = o.state === 'toRest';
        h += `<div class="oc act ${pick ? '' : 'drop'} ${late ? 'late' : ''} ${nav && nav.o === o ? 'sel' : ''}" data-ph="sel" data-id="${o.id}">
          <div class="r1"><span class="st">${pick ? '🟠 픽업하러 가는 중' : '🔵 배달 중'}</span><span class="${late ? 'bad' : ''}">${late ? Math.ceil(-left) + '분 지연' : Math.floor(left) + '분 남음'}</span></div>
          <div class="nm">${o.rest.rest.icon} ${o.rest.name} → ${o.dest.name}${FL(o)}</div>
          <div class="ln">${pick ? (cook > 0 ? '조리 중 · ' + cook + '분 뒤 완료' : '음식 준비 완료') : '픽업 완료'}${o.stairs ? ' · 계단 ' + o.stairs + '층' : ''}${o.damaged ? ' · <span class="bad">음식 엎어짐</span>' : ''} · <b style="color:#ffd24a">${fmtWon(o.base + o.surge + o.wb)}</b></div></div>`;
      }
      if (el.pgOrders._t !== h) { el.pgOrders.innerHTML = h; el.pgOrders._t = h; }
    }
  }

  /* ---------- Tab 메뉴: 지도·상태·통계·설정 ---------- */
  let bigBase = null, bOx = 0, bOy = 0, baseS = 0, bigS = 1, zoom = 1, vx = 0, vy = 0, rebaseT = 0, drag = null, menuPage = 'map', focusId = null, hoverId = null;
  const curS = () => bigS * zoom;
  const MAX_PXM = 6;   // 최대 확대: 1m = 6px (골목·건물 하나하나 보이게). 화면이 작을수록 배율 숫자는 커진다
  const maxZoom = () => Math.max(3.5, MAX_PXM / bigS);
  U.menu = function (on, page) {
    mapOpen = on;
    el.bigmap.style.display = on ? 'flex' : 'none';
    el.mapTip.style.display = 'none';
    if (!on) { hoverId = null; return; }
    U.menuPage(page || 'map');
  };
  U.bigMap = on => U.menu(on, 'map');
  U.menuPage = function (pg) {
    menuPage = pg;
    for (const b of el.bigmap.querySelectorAll('#menuBar .mb[data-pg]')) b.classList.toggle('on', b.dataset.pg === pg);
    const pages = { map: 'pgMap', status: 'pgStatus', bag: 'pgBag', stats: 'pgStats', save: 'pgSave', settings: 'pgSettings', bug: 'pgBug', invest: 'pgInvest' };
    for (const k in pages) el[pages[k]].classList.toggle('on', k === pg);
    el.mapTip.style.display = 'none';
    if (pg === 'map') openMap();
    else if (pg === 'status') el.pgStatus.innerHTML = statusHtml();
    else if (pg === 'bag') renderBag();
    else if (pg === 'stats') el.pgStats.innerHTML = statsHtml();
    else if (pg === 'settings') el.pgSettings.innerHTML = settingsHtml();
    else if (pg === 'save') { armed = null; el.pgSave.innerHTML = saveHtml(); }
    else if (pg === 'bug') Bug.renderPage(el.pgBug);
    else if (pg === 'invest') Market.renderPage(el.pgInvest);
  };
  /* ---------- 🎒 가방: 3D 모습 · 장비 6칸 · 소지품(맨 윗줄 = 배달통 5칸) ---------- */
  let bagSel = null, prev = null;
  const shortNm = n => n.replace(/ \(.*\)/, '');
  // 툴팁 글 (장비·음식)
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const gearTip = (g, worn) => '<b>' + g.icon + ' ' + g.name + '</b><br>' + GEAR_SLOTS.find(q => q[0] === g.slot)[1] + (g.covers ? ' · 상·하의 한 벌' : '') + '<br>' + (g.def ? '🛡 사고 충격 -' + Math.round(g.def * 100) + '%' : '보호 효과 없음') + '<br><span style="color:#9aa6b2">' + fmtWon(g.price) + (worn ? ' · 누르면 벗어서 가방으로' : ' · 두 번 누르면 입기') + '</span>';
  const foodTip = it => '<b>' + it.f.icon + ' ' + it.f.name + ' ×' + it.n + '</b><br>' + it.f.note + '<br><span style="color:#9aa6b2">숫자 키 ' + it.key + ' 또는 두 번 누르면 먹기 (멈춰 있을 때)</span>';
  function renderBag() {
    const S = Game.S, G = Game.G, eq = S.gear.eq, items = Game.bagItems(), nBox = Game.stats().bag, cap = Game.bagCap();
    const pk = UPGRADES.find(u => u.id === 'pack'), pkLv = Game.up('pack');
    const lockTip = '<b>🔒 잠긴 칸</b><br>오토바이 센터 ' + pk.icon + ' ' + pk.name + ' 개조로 5칸씩 열린다<br><span style="color:#9aa6b2">' + (pkLv < pk.max ? '다음 단계 ' + fmtWon(pk.price[pkLv]) + ' (' + (pkLv + 1) + '/' + pk.max + ')' : '') + '</span>';
    let h = '<h1 style="margin-bottom:12px">🎒 가방 <small style="font-size:13px;color:#9aa6b2">사고 충격 -' + Math.round(Game.gearDef() * 100) + '% (입은 장비 보호력 합)</small></h1><div class="bagw">';
    // ① 3D 모습
    h += '<div class="bagL"><canvas id="bagCv" width="600" height="900"></canvas><div class="cap">입은 장비에 따라 모습이 바뀐다</div></div>';
    // ② 장비 6칸 (정사각형, 아이콘만 — 마우스를 올리면 설명)
    h += '<div class="eqs">';
    for (const [slot, nm, ic] of GEAR_SLOTS) {
      const g = Game.GEAR_BY[eq[slot]], suitB = slot === 'bottom' && g && g.covers;
      const tip = g ? (suitB ? '<b>' + g.icon + ' ' + g.name + '</b><br>상의 칸의 수트가 하의까지 덮는다' : gearTip(g, true)) : '<b>' + nm + '</b><br>비어 있음';
      h += '<div class="eq ' + (g ? '' : 'empty') + (suitB ? ' suitb' : '') + '" data-uneq="' + (g && !suitB ? slot : '') + '" data-tip="' + esc(tip) + '"><span class="sl">' + nm + '</span><span class="ic">' + (g ? itemIcon('gear', g) : ic) + '</span></div>';
    }
    h += '</div>';
    // ③ 소지품: 맨 윗줄 배달통 5칸 + 25칸
    h += '<div class="bagR"><div class="bagRH">소지품 <small>' + items.length + '/' + cap + '칸' + (cap < Game.BAG_MAX ? ' · 🔒 ' + (Game.BAG_MAX - cap) + '칸 잠김' : '') + '</small></div><div class="grid5">';
    for (let i = 0; i < 5; i++) {
      const o = G.active[i], open = i < nBox;
      const tip = open ? (o ? '<b>배달통' + (i + 1) + '</b><br>' + o.rest.rest.icon + ' ' + esc(o.rest.name) + ' → ' + esc(shortNm(o.dest.name)) + '<br>' + (o.state === 'toRest' ? '픽업하러 가는 중' : '배달하러 가는 중') : '<b>배달통' + (i + 1) + '</b><br>비어 있음') : '<b>배달통' + (i + 1) + '</b><br>오토바이 센터 \'대형 배달통\' 업그레이드로 해금';
      h += open ? '<div class="cell box ' + (o ? 'full' : '') + '" data-tip="' + esc(tip) + '"><span class="k">배달통' + (i + 1) + '</span>' + (o ? (o.state === 'toRest' ? '<span class="wait" title="픽업 전">' + o.rest.rest.icon + '</span>' : Rest.foodIcon(o)) : '📦') + '</div>'
        : '<div class="cell box lock" data-tip="' + esc(tip) + '"><span class="k">배달통' + (i + 1) + '</span>🔒</div>';
    }
    for (let i = 0; i < Game.BAG_MAX; i++) {
      const it = items[i];
      if (!it) { h += i < cap ? '<div class="cell"></div>' : '<div class="cell lock" data-tip="' + esc(lockTip) + '">🔒</div>'; continue; }
      const sc = bagSel === i ? ' sel' : '';
      h += it.kind === 'tool' ? '<div class="cell' + sc + '" data-bi="' + i + '" data-tip="' + esc('<b>' + it.t.icon + ' ' + it.t.name + ' ×' + it.n + '</b><br>' + it.t.desc + '<br><span style="color:#9aa6b2">🗣 사고 설전에서 카드 고르기 전에 쓴다 (한 번에 최대 2개)</span>') + '"><span class="k">설전</span>' + itemIcon('tool', it.t) + '<span class="n">×' + it.n + '</span></div>'
        : it.kind === 'food' ? '<div class="cell' + sc + '" data-bi="' + i + '" data-tip="' + esc(foodTip(it)) + '"><span class="k">' + it.key + '</span>' + itemIcon('food', it.f) + '<span class="n">×' + it.n + '</span></div>'
        : '<div class="cell' + sc + '" data-bi="' + i + '" data-tip="' + esc(gearTip(it.g, false)) + '"><span class="k">' + GEAR_SLOTS.find(q => q[0] === it.g.slot)[1] + '</span>' + itemIcon('gear', it.g) + '</div>';
    }
    h += '</div><div class="binfo">칸에 마우스를 올리면 설명 · 두 번 누르면 먹기/입기 · 장비 칸을 누르면 벗기</div></div></div>';
    el.pgBag.innerHTML = h;
    fitBag();
    prev = null;   // 캔버스가 새로 생겼으니 미리보기도 새로
  }
  // 탭을 바꾸거나 키를 누르면 떠 있던 툴팁을 숨긴다 (다음에 마우스를 움직이면 다시 뜬다)
  const hideTip = () => { const t = document.getElementById('bagTip'); if (t) { t.style.display = 'none'; t._for = null; } };
  document.addEventListener('keydown', hideTip); document.addEventListener('mousedown', hideTip);
  // 툴팁: data-tip 칸 위에 마우스가 있으면 따라다닌다
  document.addEventListener('mousemove', ev => {
    let tip = document.getElementById('bagTip');
    if (!tip) { tip = document.createElement('div'); tip.id = 'bagTip'; document.body.appendChild(tip); }
    const c = ev.target.closest && ev.target.closest('.pagebox.on [data-tip]');
    if (!c) { tip.style.display = 'none'; return; }
    if (tip._for !== c) { tip.innerHTML = c.dataset.tip; tip._for = c; }
    tip.style.display = 'block';
    const W = tip.offsetWidth, H = tip.offsetHeight;
    tip.style.left = Math.min(window.innerWidth - W - 8, ev.clientX + 16) + 'px'; tip.style.top = Math.min(window.innerHeight - H - 8, ev.clientY + 14) + 'px';
  });
  // 가방 창: 내용이 창보다 넓으면 옆으로 스크롤되지 않게 전체를 창 너비에 맞춰 줄인다
  function fitBag() {
    const pg = el.pgBag, w = pg && pg.querySelector('.bagw'); if (!w || !pg.classList.contains('on')) return;
    w.style.zoom = ''; w.style.width = '';
    const cs = getComputedStyle(pg), avail = pg.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    w.style.width = 'max-content';   // 줄이지 않았을 때의 본래 너비
    const nat = w.getBoundingClientRect().width;
    w.style.width = '';
    if (nat > avail + 1) { w.style.zoom = (avail / nat).toFixed(4); w.style.width = nat + 'px'; }
  }
  window.addEventListener('resize', () => { if (mapOpen && menuPage === 'bag') fitBag(); });
  U.renderBag = renderBag;
  // 가방 탭 클릭
  document.addEventListener('click', ev => {
    const pg = document.getElementById('pgBag'); if (!pg || !pg.contains(ev.target)) return;
    const c = ev.target.closest('[data-bi],[data-uneq]'); if (!c) return;
    if (c.dataset.uneq) { Game.unequipGear(c.dataset.uneq); bagSel = null; renderBag(); return; }
    if (c.dataset.bi !== undefined) {
      const i = +c.dataset.bi, it = Game.bagItems()[i]; if (!it) return;
      if (bagSel === i && it.kind === 'tool') { UI.toast(`${it.t.icon} ${it.t.name} — 사고가 나서 🗣 설전할 때 쓴다`); bagSel = null; }
      else if (bagSel === i) { if (it.kind === 'food') Game.eatFood(Game.FOODS.findIndex(f => f.id === it.id)); else Game.equipGear(it.id); bagSel = null; }
      else bagSel = i;
      renderBag();
    }
  });
  // 3D 미리보기 (가방 탭이 열려 있을 때만 그린다)
  function drawBagPreview(dt) {
    const cv = document.getElementById('bagCv'); if (!cv) return;
    if (!prev || prev.cv !== cv) {
      if (prev && prev.r) prev.r.dispose();
      const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }), sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, cv.width / cv.height, 0.1, 20);
      sc.add(new THREE.HemisphereLight(0xffffff, 0x445566, 2.2)); const dl = new THREE.DirectionalLight(0xffffff, 1.6); dl.position.set(1, 2, 2); sc.add(dl);
      const h = Human.build({ shirt: 0xffffff, pants: 0xffffff }); h.noTerrain = true;
      h.root.traverse(o => { if (o.material) { o.material.defines = { NO_TERRAIN: '' }; o.material.needsUpdate = true; } });
      sc.add(h.root); cam.position.set(0, 1.0, 4.3); cam.lookAt(0, 0.88, 0);
      prev = { cv, r, sc, cam, h, key: '', t: 0 };
    }
    const L = Game.gearLook(), key = JSON.stringify(L);
    if (key !== prev.key) { Human.restyle(prev.h, L); prev.key = key; }
    prev.t += dt; prev.h.root.rotation.y = Math.sin(prev.t * 0.6) * 0.7;
    Human.animate(prev.h, { t: prev.t, move: 0 });
    prev.r.render(prev.sc, prev.cam);
  }
  U.bagTick = dt => { if (mapOpen && menuPage === 'bag') drawBagPreview(dt); };
  function openMap() {
    const small = window.innerHeight <= 500;   // 📱 휴대폰 가로 화면: 메뉴·주문 목록을 좁힌 만큼 지도를 맞춘다 (index.html @media max-height 500px)
    const availW = window.innerWidth - (small ? 58 + 250 + 26 : 80 + 330 + 52), availH = window.innerHeight - (small ? 12 : 40);
    bigS = Math.max(small ? 0.1 : 0.35, Math.min(availW / SX, availH / SZ));
    const cv = el.bigCv; cv.width = Math.floor(SX * bigS); cv.height = Math.floor(SZ * bigS);
    zoom = 1.7; vx = Game.P.x * curS() - cv.width / 2; vy = Game.P.z * curS() - cv.height / 2; clampView();
    if (focusId != null && !findOrder(focusId)) focusId = null;
    rebase(); renderOrders(true); renderWp(); drawBigDyn();
  }
  // 바탕 지도: 작으면 도시 전체를 한 장으로, 크게 확대했으면 보이는 곳 둘레(화면 2배)만 그린다 (캔버스가 너무 커지지 않게)
  function rebase() {
    baseS = curS();
    const W = el.bigCv.width, H = el.bigCv.height, mw = Math.ceil(SX * baseS), mh = Math.ceil(SZ * baseS);
    let bw = mw, bh = mh; bOx = 0; bOy = 0;
    if (mw * mh > 8e6) {
      bw = Math.min(mw, W * 2); bh = Math.min(mh, H * 2);
      bOx = Math.round(clamp(vx - (bw - W) / 2, 0, mw - bw)); bOy = Math.round(clamp(vy - (bh - H) / 2, 0, mh - bh));
    }
    bigBase = document.createElement('canvas'); bigBase.width = bw; bigBase.height = bh;
    const g = bigBase.getContext('2d'); g.translate(-bOx, -bOy);
    drawBigStatic(g, baseS);
  }
  function clampView() {
    const W = el.bigCv.width, H = el.bigCv.height, S = curS(), mw = SX * S, mh = SZ * S;
    vx = mw <= W ? (mw - W) / 2 : clamp(vx, 0, mw - W);
    vy = mh <= H ? (mh - H) / 2 : clamp(vy, 0, mh - H);
  }
  const toWorld = (cx, cy) => [(cx + vx) / curS(), (cy + vy) / curS()];
  function canvasXY(e) { const r = el.bigCv.getBoundingClientRect(); return [(e.clientX - r.left) * el.bigCv.width / r.width, (e.clientY - r.top) * el.bigCv.height / r.height]; }
  function setZoom(nz, cx, cy) {
    const [wx, wy] = toWorld(cx, cy);
    zoom = clamp(nz, 1, maxZoom());
    vx = wx * curS() - cx; vy = wy * curS() - cy; clampView();
    rebaseT = 0.15; el.mapTip.style.display = 'none';
  }
  // 두 점이 다 보이게 확대·이동
  function frameView(pts) {
    const W = el.bigCv.width, H = el.bigCv.height;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    zoom = clamp(Math.min(W / ((x1 - x0) * bigS + 220), H / ((z1 - z0) * bigS + 220)), 1, 3);
    vx = (x0 + x1) / 2 * curS() - W / 2; vy = (z0 + z1) / 2 * curS() - H / 2; clampView();
    rebaseT = 0.12;
  }
  U.mapChanged = function () { if (mapOpen && menuPage === 'map') { renderOrders(); renderWp(); drawBigDyn(); } };

  /* ----- 주문 내역 (지도와 연동) ----- */
  const findOrder = id => Game.G.active.find(o => o.id === id) || Game.G.offers.find(o => o.id === id);
  function focusOrder(id, fit) {
    focusId = id;
    const o = findOrder(id);
    if (o && fit) frameView([[o.rest.door.x, o.rest.door.z], [o.dest.door.x, o.dest.door.z], [Game.P.x, Game.P.z]]);
    renderOrders(true);
    const card = el.ordList.querySelector(`[data-oid="${id}"]`); if (card) card.scrollIntoView({ block: 'nearest' });
    drawBigDyn();
  }
  function orderAct(act, id) {
    if (act === 'nav') { Game.selectNav(id); focusId = id; Fx.sfx('ok'); }
    else if (act === 'see') { focusOrder(id, true); return; }
    else if (act === 'accept') { Game.acceptId(id); focusId = id; }
    else if (act === 'reject') { Game.rejectId(id); if (focusId === id) focusId = null; }
    U.mapChanged();
  }
  function renderOrders(force) {
    const G = Game.G, D = Game.D, nav = Game.navTarget(), bag = Game.stats().bag, full = G.active.length >= bag;
    let h = `<div class="ohead"><b>📋 주문 내역</b><span>진행 ${G.active.length}/${bag} · 새 콜 ${G.offers.length}</span></div>`;
    h += '<h5>🛵 진행 중인 배달</h5>';
    if (!G.active.length) h += '<div class="empty">진행 중인 배달이 없어요. 아래 새 콜을 수락해 보세요.</div>';
    for (const o of G.active) {
      const left = o.deadline - D.time, late = left < 0, cook = Math.ceil(o.readyAt - D.time), pick = o.state === 'toRest', isNav = nav && nav.o === o;
      h += `<div class="ocard ${pick ? 'pick' : 'drop'} ${late ? 'late' : ''} ${focusId === o.id ? 'focus' : ''}" data-oid="${o.id}">
        <div class="r1"><span class="st">${pick ? '🟠 픽업하러 가는 중' : '🔵 배달 중'}${isNav ? '<span class="navtag">🧭 안내 중</span>' : ''}</span><span class="${late ? 'bad' : ''}">${late ? '⏱ ' + Math.ceil(-left) + '분 지연' : '⏱ ' + Math.floor(left) + '분 남음'}</span></div>
        <div class="leg ${pick ? 'cur' : ''}">① ${o.rest.rest.icon} <b>${o.rest.name}</b><small>${pick ? (cook > 0 ? `조리 중 · ${cook}분 뒤 완료` : '음식 준비 완료') : '픽업 완료 ✓'}</small></div>
        <div class="leg ${pick ? '' : 'cur'}">② 📦 <b>${o.dest.name}${FL(o)}</b><small>${destTags(o)}</small></div>
        <div class="r2"><span>💰 <b style="color:#ffd24a">${fmtWon(o.base + o.surge + o.wb)}</b>${o.damaged ? ' · <span class="bad">음식 엎어짐</span>' : ''}</span>
          <span class="bts"><button data-oact="nav" data-id="${o.id}" ${isNav ? 'disabled' : ''}>🧭 안내</button><button data-oact="see" data-id="${o.id}">🔍 지도</button></span></div></div>`;
    }
    h += `<h5>🔔 새 콜 ${G.offers.length ? `(${G.offers.length})` : ''}</h5>`;
    if (!G.offers.length) h += '<div class="empty">대기 중인 콜이 없어요</div>';
    for (const o of G.offers) {
      const e = Game.estimate(o), life = 1 - (G.clock - o.born) / o.ttl;
      h += `<div class="ocard offer ${focusId === o.id ? 'focus' : ''}" data-oid="${o.id}">
        <div class="r1 of1"><span class="fee">${fmtWon(o.base + o.surge + o.wb)}</span><span class="eta" style="color:${e.eta > e.limit ? '#ff8a7a' : '#c6d0da'}">예상 ${e.eta}분 / 제한 ${e.limit}분</span></div>
        ${(o.reg || o.special || o.long || o.surge > 0 || o.wb) ? `<div class="tags">${o.reg ? '<span class="tag rg">💛 단골</span>' : ''}${o.special ? '<span class="tag sp">⭐ 특별 의뢰</span>' : ''}${o.long ? '<span class="tag lg">🚀 장거리 할증</span>' : ''}${o.surge > 0 ? '<span class="tag g">시간 할증</span>' : ''}${o.wb ? '<span class="tag">날씨</span>' : ''}</div>` : ''}
        <div class="leg">① ${o.rest.rest.icon} <b>${o.rest.name}</b><small>픽업 ${e.pickKm.toFixed(1)}km · 조리 ${Math.max(0, Math.ceil(o.readyAt - D.time))}분</small></div>
        <div class="leg">② 📦 <b>${o.dest.name}${FL(o)}</b><small>배달 ${e.delKm.toFixed(1)}km · ${destTags(o)}</small></div>
        <div class="r2 ob"><button data-oact="reject" data-id="${o.id}">거절</button><button class="ac" data-oact="accept" data-id="${o.id}" ${full ? 'disabled' : ''}>${full ? '가방 가득' : '수락'}</button></div>
        <div class="bar"><i style="width:${Math.round(clamp(life, 0, 1) * 100)}%"></i></div></div>`;
    }
    if (force || el.ordList._t !== h) { el.ordList.innerHTML = h; el.ordList._t = h; }
  }
  function renderWp() {
    const G = Game.G;
    let wp;
    if (G.wps.length) {
      wp = G.wps.map((w, i) => `<div class="wpi"><span class="no">${i === G.wps.length - 1 && !Game.navTarget() ? '🏁' : i + 1}</span>${w.name}<button data-map="del" data-id="${w.id}" title="삭제">✕</button></div>`).join('');
      wp += `<button class="btn sm warn" data-map="clear" style="width:100%;margin-top:6px">목적지 모두 삭제 <kbd>C</kbd></button>`;
    } else wp = `<div class="wpi" style="color:#6a7684">아직 없음 — 지도를 ${window.TOUCH ? '꾹 누르세요' : '우클릭하세요'}</div>`;
    el.wpBox.innerHTML = `<div class="wpbox"><b>📍 내 목적지·경유지 ${G.wps.length ? `(${G.wps.length})` : ''}</b>${wp}
      ${window.TOUCH ? `<p>지도 <b>꾹 누르기</b>: 추가 · 등록된 곳 꾹: 삭제 · 여러 곳 = 순서대로 경유${Game.navTarget() ? ' 후 배달지로' : ''}<br>두 손가락: 확대 · 끌기: 이동 · 톡: 시설·주문 정보</p>` : `<p>지도 <b>우클릭</b>: 추가 · 등록된 곳 우클릭: 삭제 · 여러 곳 = 순서대로 경유${Game.navTarget() ? ' 후 배달지로' : ''}<br>휠: 확대 · 드래그: 이동 · 클릭: 시설·주문 정보</p>`}</div>`;
  }

  /* ----- 지도 입력 ----- */
  // 지도 필터: 버튼 하나(🗂 필터 n/13)를 누르면 목록이 펼쳐지고, 거기서 하나씩 켜고 끈다
  let filtOpen = false;
  function renderFilters() {
    const box = document.getElementById('mapFilt'); if (!box) return;
    const all = LAYERS.every(l => LY(l[0])), n = LAYERS.filter(l => LY(l[0])).length;
    box.classList.toggle('open', filtOpen);
    box.innerHTML = `<span class="mfbtn" data-ly="#">🗂 지도 필터 <b>${n}/${LAYERS.length}</b> ${filtOpen ? '▴' : '▾'}</span>`
      + (filtOpen ? `<div class="mfp"><span class="mf all" data-ly="*">${all ? '모두 끄기' : '모두 켜기'}</span>`
        + LAYERS.map(l => `<span class="mf ${LY(l[0]) ? 'on' : ''}" data-ly="${l[0]}"><i>${LY(l[0]) ? '✔' : ''}</i>${l[1]}</span>`).join('') + '</div>' : '');
  }
  U.closeFilters = () => { if (filtOpen) { filtOpen = false; renderFilters(); } };
  function initFilters() {
    const box = document.getElementById('mapFilt'); if (!box) return;
    renderFilters();
    box.addEventListener('click', e => {
      const c = e.target.closest('[data-ly]'); if (!c) return;
      const k = c.dataset.ly;
      if (k === '#') { filtOpen = !filtOpen; renderFilters(); Fx.sfx('step'); return; }
      if (k === '*') { const on = !LAYERS.every(l => LY(l[0])); for (const l of LAYERS) U.set.layers[l[0]] = on; }
      else U.set.layers[k] = !LY(k);
      saveSet(); renderFilters();
      drawBase(navBase.getContext('2d'), NS, false);   // 폰 내비 바탕(지형·대형 건물)도 다시
      if (mapOpen) { rebase(); drawBigDyn(); }
      el.mapTip.style.display = 'none';
    });
    box.addEventListener('mousedown', e => e.stopPropagation());
    box.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
    box.addEventListener('wheel', e => e.stopPropagation(), { passive: true });
    // 지도의 다른 곳을 누르면 필터 목록을 닫는다
    el.bigCv.addEventListener('mousedown', () => U.closeFilters());
    el.bigCv.addEventListener('touchstart', () => U.closeFilters(), { passive: true });
  }
  function initMapInput() {
    initFilters();
    const cv = el.bigCv;
    cv.addEventListener('wheel', e => { e.preventDefault(); if (Game.G.mode !== 'map') return; const [cx, cy] = canvasXY(e); setZoom(zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2), cx, cy); }, { passive: false });
    cv.addEventListener('mousedown', e => {
      if (e.button !== 0 || Game.G.mode !== 'map') return;
      const [cx, cy] = canvasXY(e); drag = { x: e.clientX, y: e.clientY, vx, vy, cx, cy, moved: false };
      cv.style.cursor = 'grabbing'; e.preventDefault();
    });
    window.addEventListener('mousemove', e => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) { drag.moved = true; el.mapTip.style.display = 'none'; }
      vx = drag.vx - dx; vy = drag.vy - dy; clampView();
    });
    window.addEventListener('mouseup', () => {
      if (!drag) return;
      if (!drag.moved) mapClick(drag.cx, drag.cy);
      drag = null; el.bigCv.style.cursor = 'grab';
    });
    cv.addEventListener('contextmenu', e => {
      e.preventDefault();
      if (Game.G.mode !== 'map') return;
      const [cx, cy] = canvasXY(e), S = curS();
      const hit = Game.G.wps.find(w => Math.hypot(w.x * S - vx - cx, w.z * S - vy - 18 - cy) < 16 || Math.hypot(w.x * S - vx - cx, w.z * S - vy - cy) < 14);
      if (hit) Game.removeWp(hit.id); else { const [wx, wz] = toWorld(cx, cy); Game.addWp(wx, wz); }
      el.mapTip.style.display = 'none';
      U.mapChanged();
    });
    cv.style.cursor = 'grab';
    // 📱 터치: 한 손가락 끌기 = 이동 · 톡 = 클릭 · 꾹(0.55초) = 경유지 찍기/지우기 · 두 손가락 = 확대/축소
    let tp = null;
    const tXY = t => canvasXY({ clientX: t.clientX, clientY: t.clientY });
    cv.addEventListener('touchstart', e => {
      if (Game.G.mode !== 'map') return;
      e.preventDefault();
      const T = e.touches;
      if (tp && tp.lp) clearTimeout(tp.lp);
      if (T.length >= 2) {
        const [ax, ay] = tXY(T[0]), [bx, by] = tXY(T[1]);
        tp = { pinch: true, d: Math.hypot(ax - bx, ay - by), z: zoom, moved: true };
        return;
      }
      const t = T[0], [cx, cy] = tXY(t);
      tp = { x: t.clientX, y: t.clientY, vx, vy, cx, cy, moved: false, long: false };
      tp.lp = setTimeout(() => {   // 꾹 누르기 = 우클릭(경유지)
        if (!tp || tp.moved) return;
        tp.long = true;
        cv.dispatchEvent(new MouseEvent('contextmenu', { clientX: t.clientX, clientY: t.clientY, bubbles: true, cancelable: true }));
        try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(25); } catch (er) { /* 진동 없음 */ }
      }, 550);
    }, { passive: false });
    cv.addEventListener('touchmove', e => {
      if (!tp || Game.G.mode !== 'map') return;
      e.preventDefault();
      const T = e.touches;
      if (tp.pinch && T.length >= 2) {
        const [ax, ay] = tXY(T[0]), [bx, by] = tXY(T[1]);
        setZoom(tp.z * Math.hypot(ax - bx, ay - by) / Math.max(10, tp.d), (ax + bx) / 2, (ay + by) / 2);
        return;
      }
      if (tp.pinch) return;
      const t = T[0], dx = t.clientX - tp.x, dy = t.clientY - tp.y;
      const r = cv.getBoundingClientRect(), k = cv.width / r.width;
      if (Math.abs(dx) + Math.abs(dy) > 8) { tp.moved = true; el.mapTip.style.display = 'none'; }
      if (tp.moved) { vx = tp.vx - dx * k; vy = tp.vy - dy * k; clampView(); }
    }, { passive: false });
    cv.addEventListener('touchend', e => {
      if (!tp) return;
      e.preventDefault();
      clearTimeout(tp.lp);
      if (!tp.moved && !tp.long && !tp.pinch) mapClick(tp.cx, tp.cy);
      if (e.touches.length === 0) tp = null;
    }, { passive: false });
    el.ordList.addEventListener('mouseover', e => { const c = e.target.closest('[data-oid]'); hoverId = c ? +c.dataset.oid : null; });
    el.ordList.addEventListener('mouseleave', () => { hoverId = null; });
  }
  // 지도 클릭: 주문 마커면 오른쪽 목록과 연동, 아니면 시설 설명
  function mapClick(cx, cy) {
    const G = Game.G, S = curS();
    const near = (x, z) => Math.hypot(x * S - vx - cx, z * S - vy - cy);
    let best = null, bd = 18;
    for (const o of [...G.active, ...G.offers]) {
      const pts = G.offers.includes(o) ? (focusId === o.id ? [o.rest.door, o.dest.door] : [o.rest.door]) : o.state === 'toRest' ? [o.rest.door, o.dest.door] : [o.dest.door];
      for (const p of pts) { const d = near(p.x, p.z); if (d < bd) { bd = d; best = o; } }
    }
    if (best) { el.mapTip.style.display = 'none'; focusOrder(best.id, false); return; }
    if (focusId != null && G.offers.some(o => o.id === focusId)) { focusId = null; renderOrders(true); drawBigDyn(); }   // 새 콜 선택 풀기
    showTip(cx, cy);
  }
  function mapThings() {
    const G = Game.G, S = Game.S, list = [];
    if (LY('rest')) for (const r of World.restaurants) {
      const ck = r.rest.cook, n = G.active.filter(o => o.rest === r && o.state === 'toRest').length;
      list.push({ x: r.door.x, z: r.door.z, pr: 2, html: `<b>${r.rest.icon} ${r.name}</b><br>조리 시간 ${ck[0]}~${ck[1]}분 (${ck[1] <= 8 ? '빠름' : ck[1] <= 13 ? '보통' : '느림'})${n ? `<br><span style="color:#ff9a3a">픽업할 주문 ${n}건</span>` : ''}` });
    }
    const st = Game.stats();
    const DESC = {
      gas: () => `<b>⛽ 주유소</b><br>휘발유 리터당 ${fmtWon(CFG.FUEL_PRICE)}. 오토바이를 세우고 <kbd>F</kbd>로 주유.<br>지금 연료 ${S.fuel.toFixed(1)} / ${st.tank.toFixed(1)}L`,
      garage: () => `<b>🔧 오토바이 센터</b><br>소모품 교체·차체 수리, 성능 개조·마개조, 기종 변경.<br>지금 차체·프레임 ${Math.round(S.parts.frame * 100)}%`,
      cvs: () => `<b>🏪 편의점</b><br>사 두기: 💊 자양강장제 · 🍙 삼각김밥 · 🌭 핫바 · ⚡ 에너지드링크<br>🥤 이온음료(체온↓) · 🪑 휴식(체력 +20)`,
      cafe: () => `<b>☕ 카페</b><br>사 두기: ☕ 아메리카노 · 🥛 라떼 · 🥐 빵`,
      cloth: p => `<b>👕 ${p.name}</b><br>헬멧·상의·하의·신발·장갑. 산 옷은 가방(Tab)에서 입는다.`,
      gear: p => `<b>🏍 ${p.name}</b><br>고급 바이크 장비 — 사고 때 체력이 덜 깎인다. 최고급 라이더 수트·시스템 헬멧도.`,
      hospital: p => `<b>🏥 ${p.name}</b><br>🩺 치료(체력 가득, 30,000원). 체력이 바닥나 쓰러지면 여기서 깨어난다.`,
      police: p => `<b>🚓 ${p.name}</b><br>주변에 순찰차가 많다. 뺑소니 수배 중이면 피해서 다니자.`,
      home: () => `<b>🏠 우리집</b><br>들어가면 퇴근(하루 마감).`,
      house: p => Home.desc(p),
      gym: p => `<b>🥊 ${p.name}</b><br>F로 들어가 맞짱 기술(커맨드)을 배우고 스파링으로 연습한다. 호전적인 운전자와 사고가 나면 맞짱으로 과실을 정할 수 있다.`,
      broker: p => `<b>📈 ${p.name}</b><br>F로 들어가 파생상품(선물·옵션) 교육 · 애널리스트 리포트. 주식·코인 거래는 Tab › 📈 투자 앱으로 언제든.`,
    };
    if (LY('fac')) for (const p of World.places) list.push({ x: p.x, z: p.z, pr: 2, html: DESC[p.kind](p) });
    if (LY('cplx')) for (const gt of World.gates) list.push({ x: gt.fx, z: gt.fz, pr: 2, html: `<b>🚪 ${gt.name}</b><br>아파트 단지 출입구 — 울타리·차단기가 있어 <b>오토바이 출입 금지</b>.<br>출입구 앞에 세우고 걸어서(Shift 달리기) 배달하자. 단지마다 출입구가 2~4곳이니 동에서 가까운 곳으로!` });
    if (LY('place')) for (const s of World.stations) {
      list.push({ x: s.x, z: s.z, pr: 1, html: `<b>🚇 ${s.name}</b> (${s.line}호선)<br>출구 ${(s.exits || []).length}곳 · 유동인구가 많아 보행자·택시 정차가 잦다.` });
      for (const X of s.exits || []) list.push({ x: X.x, z: X.z, pr: 1, html: `<b>🚇 ${s.name} ${X.no}번 출구</b>` });
    }
    if (LY('school')) for (const S of World.schools || []) list.push({ x: S.cx, z: S.cz, pr: 2, html: `<b>🏫 ${S.name}</b><br>둘레 길은 모두 <b style="color:#ff8a7a">어린이보호구역</b> — 제한 30km/h, 단속카메라.<br>${S.kind === 'elem' ? '등교 8:15~9:00 · 하교 12:40~13:20, 14:30~15:15' : '등교 7:50~8:35 · 하교 15:40~16:35'}` });
    if (LY('bus')) for (const st of World.busStops || []) list.push({ x: st.x, z: st.z, pr: 1, html: `<b>🚏 ${st.name}</b><br>${st.routes.map(r => `<span style="color:${r.col}">■</span> ${r.kind} ${r.no}`).join(' · ')}<br>버스가 서서 손님을 태운다 — 뒤에서 기다리거나 옆 차로로 앞지르자.` });
    const pd = {};
    if (LY('place')) for (const p of World.parks) { if (pd[p.name]) continue; pd[p.name] = 1; list.push({ x: p.x, z: p.z, pr: 0, html: `<b>🌳 ${p.name}</b><br>공원 — 둘레 인도로 돌아갈 수 있다.` }); }
    if (LY('events')) for (const zn of Works.zones()) { const M = World.ept(zn.e, (zn.uA + zn.uB) / 2); list.push({ x: M[0], z: M[1], pr: 4, html: `<b>🚧 도로 공사 — ${zn.name}</b><br>오늘 하루 통행 금지. 차·내비는 돌아간다.<br>바리케이드·중장비·인부가 빽빽해서 억지로 지나가면 사고 나기 쉽다.` }); }
    for (const m of Side.mapMarks()) list.push({ x: m.x, z: m.z, pr: 4, html: `<b>❗ ${m.name}</b><br>${{"bully":"울고 있는 학생 — 무슨 일이 있는 것 같다. 걸어서 다가가 E","blood":"아이스박스를 든 간호사 — 급한 일이 있는 것 같다. 걸어서 다가가 E"}[m.id] || '특수 퀘스트'}` });
    if (LY('events')) for (const cp of Traffic.checkpoints) if (cp.seen) list.push({ x: cp.ox, z: cp.oz, pr: 3, html: `<b>🚨 ${cp.name}</b> (${cp.road})<br>수배 중이면 여기서 걸린다.` });
    return list;
  }
  function showTip(cx, cy) {
    const S = curS();
    let best = null, bd = 1e9;
    for (const t of mapThings()) {
      const d = Math.hypot(t.x * S - vx - cx, t.z * S - vy - cy) - t.pr * 2;
      if (d < 16 && d < bd) { bd = d; best = t; }
    }
    if (!best) { el.mapTip.style.display = 'none'; return; }
    el.mapTip.innerHTML = best.html + (window.TOUCH ? '<div class="k">꾹 누르기: 여기로 내비 안내</div>' : '<div class="k">우클릭: 여기로 내비 안내</div>');
    el.mapTip.style.display = 'block';
    const W = el.bigCv.width, H = el.bigCv.height, tw = el.mapTip.offsetWidth, th = el.mapTip.offsetHeight;
    el.mapTip.style.left = clamp(cx + 14, 4, W - tw - 4) + 'px'; el.mapTip.style.top = clamp(cy - th - 10, 4, H - th - 4) + 'px';
  }

  /* ----- 지도 그리기 ----- */
  function bigIcon(g, s, x, y, ic, lab, bg) {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = bg; g.beginPath(); g.arc(x * s, y * s, 9, 0, 7); g.fill();
    g.font = '12px "Segoe UI Emoji"'; g.fillText(ic, x * s, y * s + 1);
    if (lab) { g.font = `bold ${Math.max(9, Math.round(8.5 * Math.min(s, 1.6)))}px "Malgun Gothic"`; g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 3; g.strokeText(lab, x * s, y * s + 16); g.fillText(lab, x * s, y * s + 16); }
  }
  function drawBigStatic(g, s) {
    drawBase(g, s, true);
    const fs = v => Math.round(v * Math.min(s, 1.8));
    g.fillStyle = 'rgba(60,140,200,.9)'; g.fillRect(0, 0, SX * s, 6 * s);
    g.font = `bold ${fs(13)}px "Malgun Gothic"`; g.fillStyle = '#bfe4ff'; g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillText('〰 은하천 · 은하 고가도로(도시고속도로)', 8, 8 * s);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (LY('names')) for (const d of World.M.districts) { g.font = `bold ${fs(22)}px "Malgun Gothic"`; g.fillStyle = 'rgba(255,255,255,.16)'; g.fillText(d.name, d.x * s, d.z * s); }
    g.font = `bold ${Math.max(10, fs(10))}px "Malgun Gothic"`;
    if (LY('names')) for (const L of roadLabels(360)) {
      g.save(); g.translate(L.x * s, L.z * s); g.rotate(L.ang);
      g.fillStyle = 'rgba(10,14,20,.75)'; const w = g.measureText(L.name).width + 8, hh = Math.max(16, fs(10) + 6); g.fillRect(-w / 2, -hh / 2, w, hh);
      g.fillStyle = '#ffe9a8'; g.fillText(L.name, 0, 0); g.restore();
    }
    g.font = `${Math.max(10, fs(9))}px "Malgun Gothic"`; g.fillStyle = '#b8f0c0';
    const pdone = {};
    if (LY('place')) for (const p of World.parks) { if (pdone[p.name]) continue; pdone[p.name] = 1; g.fillText('🌳 ' + p.name, p.x * s, p.z * s); }
    if (LY('place')) for (const st of World.stations) {
      g.fillStyle = '#fff'; g.strokeStyle = st.col; g.lineWidth = 3;
      g.beginPath(); g.arc(st.x * s, st.z * s, 6, 0, 7); g.fill(); g.stroke();
      g.font = `bold ${Math.max(10, fs(9.5))}px "Malgun Gothic"`;
      const w = g.measureText(st.name).width + 8, hh = Math.max(15, fs(9.5) + 5);
      g.fillStyle = st.col; g.fillRect(st.x * s + 8, st.z * s - hh - 1, w, hh);
      g.fillStyle = '#fff'; g.textAlign = 'left'; g.fillText(st.name, st.x * s + 12, st.z * s - hh / 2 - 1); g.textAlign = 'center';
    }
    if (LY('bus')) {
      g.lineCap = 'round'; g.lineJoin = 'round';
      World.busRoutes.forEach((R, ri) => {
        g.strokeStyle = R.col; g.globalAlpha = 0.8; g.lineWidth = Math.max(3, 3.2 * Math.min(s, 2));
        const o = (ri - 1.5) * 2.6;   // 겹치는 노선을 조금씩 비켜 그린다
        for (const q of R.path) { const P = q.e.pts.map((p, i) => { const A = World.ept(q.e, q.e.cum[i]); return [p[0] - A[3] * o, p[1] + A[2] * o]; }); polyPath(g, P, s, false); g.stroke(); }
        g.globalAlpha = 1;
      });
      for (const st of World.busStops) {
        g.fillStyle = st.routes[0].col; g.strokeStyle = '#fff'; g.lineWidth = 2;
        g.beginPath(); g.roundRect(st.x * s - 6, st.z * s - 6, 12, 12, 3); g.fill(); g.stroke();
        g.font = '8px "Segoe UI Emoji"'; g.fillStyle = '#fff'; g.fillText('🚏', st.x * s, st.z * s + 0.5);
        if (s > 1.4) { g.font = `bold ${Math.max(9, fs(7.5))}px "Malgun Gothic"`; g.fillStyle = '#e8f0ff'; g.strokeStyle = 'rgba(0,0,0,.8)'; g.lineWidth = 3; g.strokeText(st.name, st.x * s, st.z * s + 12); g.fillText(st.name, st.x * s, st.z * s + 12); }
      }
      if (s > 0.6) {   // 노선 번호표 (노선마다 한 번)
        World.busRoutes.forEach(R => { const q = R.path[Math.floor(R.path.length / 3)], A = World.ept(q.e, q.e.len / 2); bigTagSimple(g, A[0] * s, A[1] * s, R.no, R.col); });
      }
    }
    if (LY('school')) for (const S of World.schools || []) {
      g.strokeStyle = 'rgba(255,214,90,.9)'; g.lineWidth = 2; g.setLineDash([4, 3]); polyPath(g, S.fence, s); g.stroke(); g.setLineDash([]);
      g.font = `bold ${Math.max(11, fs(10))}px "Malgun Gothic"`; g.fillStyle = '#ffe48a'; g.strokeStyle = 'rgba(0,0,0,.85)'; g.lineWidth = 3;
      g.strokeText('🏫 ' + S.name, S.cx * s, S.cz * s); g.fillText('🏫 ' + S.name, S.cx * s, S.cz * s);
      if (s > 0.8) { g.font = `bold ${Math.max(9, fs(8))}px "Malgun Gothic"`; g.fillStyle = '#ff9a8a'; g.strokeText('어린이보호구역 30', S.cx * s, S.cz * s + 15); g.fillText('어린이보호구역 30', S.cx * s, S.cz * s + 15); }
    }
    if (LY('place')) {
      g.font = `bold ${Math.max(10, fs(9))}px "Malgun Gothic"`;
      for (const B of World.buildings) {
        const big = (B.use === '시청' || B.use === '경기장' || B.use === '병원') && B.floors >= 6;
        if (!big) continue;
        const c = MapGen.geo.centroid(B.poly), ic = B.use === '시청' ? '🏛 ' : B.use === '경기장' ? '🏟 ' : '🏥 ';
        g.fillStyle = '#d8e4ff'; g.strokeStyle = 'rgba(0,0,0,.85)'; g.lineWidth = 3; g.strokeText(ic + B.name, c[0] * s, c[1] * s); g.fillText(ic + B.name, c[0] * s, c[1] * s);
      }
      for (const f of World.M.lawns || []) { const c = MapGen.geo.centroid(f.poly); g.fillStyle = '#ffd0d8'; g.strokeText('🎓 은하대학교', c[0] * s, c[1] * s); g.fillText('🎓 은하대학교', c[0] * s, c[1] * s); }
      for (const d of World.depots || []) { g.fillStyle = '#d8e4ff'; g.strokeText('🚌 버스 차고지', d.x * s, d.z * s); g.fillText('🚌 버스 차고지', d.x * s, d.z * s); }
      if (s > 1.1) for (const st of World.stations) for (const X of st.exits || []) {
        g.fillStyle = st.col; g.beginPath(); g.arc(X.x * s, X.z * s, 5.5, 0, 7); g.fill();
        g.fillStyle = '#fff'; g.font = 'bold 8px "Malgun Gothic"'; g.fillText(String(X.no), X.x * s, X.z * s + 0.5);
      }
    }
    if (LY('rest')) for (const r of World.restaurants) bigIcon(g, s, r.door.x, r.door.z, r.rest.icon, r.name, 'rgba(255,154,58,.75)');
    if (LY('cplx')) for (const c of World.complexes) {
      if (c.school) continue;
      g.strokeStyle = 'rgba(150,220,170,.75)'; g.lineWidth = 2; g.setLineDash([5, 3]);
      polyPath(g, c.fence, s); g.stroke(); g.setLineDash([]);
      if (c.playground) { g.fillStyle = 'rgba(240,200,110,.7)'; polyPath(g, c.playground, s); g.fill(); }
      if (s > 0.9) { const cc = MapGen.geo.centroid(c.fence); g.font = `bold ${Math.max(10, fs(9))}px "Malgun Gothic"`; g.fillStyle = '#bfe9c8'; g.fillText(c.name, cc[0] * s, cc[1] * s); }
    }
    if (LY('cplx')) for (const gt of World.gates) bigIcon(g, s, gt.fx, gt.fz, '🚪', s > 1.2 ? gt.name : '', '#2f5a44');
    const BG = { gym: '#8a1a1a', broker: '#1a3a6a', gas: '#c0392b', garage: '#1f4e79', cvs: '#2e7d4f', police: '#1a3fa0', home: '#5a4a8a', house: '#b8862a', hospital: '#c62828', cafe: '#7a5a3a', cloth: '#7a3a8a', gear: '#1a1a1e' };
    if (LY('fac')) for (const p of World.places) bigIcon(g, s, p.x, p.z, p.icon, p.kind === 'cvs' ? (s > 1.6 ? '편의점' : '') : p.name, BG[p.kind]);
  }
  function bigTagSimple(g, x, y, txt, bg) {
    g.font = 'bold 11px "Malgun Gothic"'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = g.measureText(txt).width + 10; g.fillStyle = bg; g.beginPath(); g.roundRect(x - w / 2, y - 8, w, 16, 4); g.fill();
    g.fillStyle = '#fff'; g.fillText(txt, x, y + 0.5);
  }
  function bigTag(g, x, y, txt, bg, fg) {
    g.font = 'bold 12px "Malgun Gothic"'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = g.measureText(txt).width + 12, h = 19, ty = y - 30;
    g.fillStyle = bg; g.beginPath(); g.roundRect(x - w / 2, ty - h / 2, w, h, 6); g.fill();
    g.beginPath(); g.moveTo(x - 5, ty + h / 2 - 1); g.lineTo(x + 5, ty + h / 2 - 1); g.lineTo(x, ty + h / 2 + 6); g.fill();
    g.fillStyle = fg || '#fff'; g.fillText(txt, x, ty + 0.5);
  }
  function drawBigDyn() {
    if (!bigBase || menuPage !== 'map') return;
    if (rebaseT > 0) { rebaseT -= 1 / 60; if (rebaseT <= 0) rebase(); }
    const cv = el.bigCv, g = cv.getContext('2d'), s = curS(), G = Game.G, P = Game.P, D = Game.D, t = performance.now() / 1000;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#10161d'; g.fillRect(0, 0, cv.width, cv.height);
    g.setTransform(1, 0, 0, 1, -vx, -vy);
    { const k = s / baseS, x0 = bOx * k, y0 = bOy * k, x1 = x0 + bigBase.width * k, y1 = y0 + bigBase.height * k;
      // 끌어서 그려 둔 범위 밖이 보이면 바로 다시 그린다 (도시 끝은 원래 비어 있으니 빼고)
      if (rebaseT <= 0 && ((vx < x0 - 1 && x0 > 0) || (vy < y0 - 1 && y0 > 0) || (vx + cv.width > x1 + 1 && x1 < SX * s - 1) || (vy + cv.height > y1 + 1 && y1 < SZ * s - 1))) rebase();
      const k2 = s / baseS; g.drawImage(bigBase, bOx * k2, bOy * k2, bigBase.width * k2, bigBase.height * k2); }
    const ev = D && D.event;
    if (ev && LY('events')) {
      g.strokeStyle = D.eventOn ? '#ff3b30' : 'rgba(255,90,74,.5)'; g.lineWidth = Math.max(3, ev.hw * 1.4 * s); g.setLineDash(D.eventOn ? [] : [6, 5]); g.lineJoin = 'round';
      polyPath(g, ev.path, s, false); g.stroke(); g.setLineDash([]);
    }
    if (LY('events')) for (const zn of Works.zones()) {   // 🚧 도로 공사 ('통제·검문' 필터)
      const e = zn.e, pts = []; for (let u = zn.uA; u <= zn.uB; u += 4) { const A = World.ept(e, u); pts.push([A[0], A[1]]); }
      g.strokeStyle = '#ff8a1a'; g.lineWidth = Math.max(4, e.hw * 1.6 * s); g.setLineDash([7, 4]); g.lineCap = 'butt';
      g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0] * s, p[1] * s) : g.moveTo(p[0] * s, p[1] * s)); g.stroke(); g.setLineDash([]);
      const M = World.ept(e, (zn.uA + zn.uB) / 2); g.font = '16px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🚧', M[0] * s, M[1] * s);
    }
    for (const m of Side.mapMarks()) {   // ❗ 특수 퀘스트
      const x = m.x * s, y = m.z * s, r = 9 + Math.sin(t * 4) * 1.2;
      g.fillStyle = '#ffd23a'; g.strokeStyle = '#7a4a00'; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#3a2400'; g.font = 'bold 14px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', x, y + 1);
    }
    if (G.route && G.route.pts.length > 1 && LY('route')) {
      g.lineJoin = 'round'; g.lineCap = 'round';
      g.strokeStyle = 'rgba(0,20,40,.85)'; g.lineWidth = 8;
      const rp = G.route.draw || G.route.pts;
      g.beginPath(); rp.forEach((p, i) => i ? g.lineTo(p[0] * s, p[1] * s) : g.moveTo(p[0] * s, p[1] * s)); g.stroke();
      g.strokeStyle = G.route.nwp ? '#c07cff' : '#38b8ff'; g.lineWidth = 4.5;
      g.setLineDash([12, 6]); g.lineDashOffset = -t * 30;
      g.beginPath(); rp.forEach((p, i) => i ? g.lineTo(p[0] * s, p[1] * s) : g.moveTo(p[0] * s, p[1] * s)); g.stroke();
      g.setLineDash([]);
    }
    const ring = (x, y, col, r0) => {
      for (let q = 0; q < 2; q++) {
        const k = (t * 0.9 + q * 0.5) % 1;
        g.strokeStyle = col; g.globalAlpha = 1 - k; g.lineWidth = 3;
        g.beginPath(); g.arc(x, y, r0 + k * 22, 0, 7); g.stroke();
      }
      g.globalAlpha = 1;
    };
    const pin = (x, y, col, ic, big) => {
      const r = big ? 12 : 9;
      g.fillStyle = col; g.strokeStyle = '#fff'; g.lineWidth = 2.5;
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke();
      g.font = `${big ? 14 : 11}px "Segoe UI Emoji"`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(ic, x, y + 1);
    };
    // 아직 수락 안 한 콜: 픽업 가게 핀만 (2026-11-26 — 선이 거미줄처럼 엉켜서). 목적지·연결선은 핀을 누르거나 목록에서 고르면(아래 강조)
    if (LY('calls')) for (const o of G.offers) {
      const a = o.rest.door, b = o.dest.door, on = focusId === o.id || hoverId === o.id;
      ring(a.x * s, a.z * s, '#ffd24a', 10);
      pin(a.x * s, a.z * s, '#e0a800', o.rest.rest.icon, on);
      if (on) pin(b.x * s, b.z * s, '#b08800', '📦');
      if (!on) bigTag(g, a.x * s, a.z * s, `새 콜 ${fmtWon(o.base + o.surge + o.wb)}`, '#ffd24a', '#222');
    }
    const nav = Game.navTarget();
    if (LY('calls')) for (const o of G.active) {
      const a = o.rest.door, b = o.dest.door, pick = o.state === 'toRest', sel = nav && nav.o === o;
      if (pick) {
        g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 2; g.setLineDash([5, 5]);
        g.beginPath(); g.moveTo(a.x * s, a.z * s); g.lineTo(b.x * s, b.z * s); g.stroke(); g.setLineDash([]);
        ring(a.x * s, a.z * s, '#ff9a3a', sel ? 13 : 10);
        pin(a.x * s, a.z * s, '#ff8a1a', o.rest.rest.icon, sel);
        bigTag(g, a.x * s, a.z * s, `픽업 · ${o.rest.name}`, '#ff8a1a');
        pin(b.x * s, b.z * s, '#2a8fc0', '📦');
      } else {
        ring(b.x * s, b.z * s, '#3ad0ff', sel ? 13 : 10);
        pin(b.x * s, b.z * s, '#1a90d0', '📦', sel);
        bigTag(g, b.x * s, b.z * s, `배달 · ${o.dest.name}${FL(o)}`, '#1a90d0');
      }
    }
    // 목록에서 고르거나 마우스를 올린 주문: 픽업→배달지를 노란색으로 크게 강조
    const hl = [...new Set([focusId, hoverId].filter(v => v != null))];
    for (const id of hl) {
      const o = findOrder(id); if (!o) continue;
      const a = o.rest.door, b = o.dest.door, done = G.active.includes(o) && o.state !== 'toRest';
      g.save(); g.shadowColor = '#ffe14a'; g.shadowBlur = 12;
      g.strokeStyle = '#ffe14a'; g.lineWidth = 4; g.setLineDash(done ? [6, 6] : []);
      g.beginPath(); g.moveTo(a.x * s, a.z * s); g.lineTo(b.x * s, b.z * s); g.stroke(); g.setLineDash([]);
      for (const p of [a, b]) { g.beginPath(); g.arc(p.x * s, p.z * s, 20 + Math.sin(t * 5) * 2, 0, 7); g.stroke(); }
      g.restore();
      bigTag(g, a.x * s, a.z * s - 16, `① 픽업 ${o.rest.name}${done ? ' ✓' : ''}`, '#ffe14a', '#222');
      bigTag(g, b.x * s, b.z * s - 16, `② 배달 ${o.dest.name}${FL(o)}`, '#ffe14a', '#222');
    }
    if (LY('wp')) G.wps.forEach((w, i) => {
      const x = w.x * s, y = w.z * s, last = i === G.wps.length - 1;
      g.fillStyle = '#9b4dff'; g.strokeStyle = '#fff'; g.lineWidth = 2.5;
      g.beginPath(); g.moveTo(x, y); g.arc(x, y - 18, 10, Math.PI * 0.75, Math.PI * 2.25); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#fff'; g.font = 'bold 12px "Malgun Gothic"'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(last && !nav ? '🏁' : String(i + 1), x, y - 18);
    });
    if (LY('events')) for (const cp of Traffic.checkpoints) if (cp.seen) bigIcon(g, s, cp.ox, cp.oz, '🚨', cp.name, '#1a3fa0');
    const px = P.x * s, py = P.z * s;
    if (!P.onBike) { g.fillStyle = '#2ac1bc'; g.strokeStyle = '#fff'; g.lineWidth = 2; g.fillRect(P.bx * s - 6, P.bz * s - 6, 12, 12); g.strokeRect(P.bx * s - 6, P.bz * s - 6, 12, 12); }
    for (let q = 0; q < 2; q++) {
      const k = (t * 0.8 + q * 0.5) % 1;
      g.fillStyle = `rgba(42,193,188,${0.35 * (1 - k)})`; g.beginPath(); g.arc(px, py, 14 + k * 34, 0, 7); g.fill();
    }
    g.fillStyle = 'rgba(42,193,188,.35)'; g.strokeStyle = '#2ac1bc'; g.lineWidth = 2;
    g.beginPath(); g.arc(px, py, 17, 0, 7); g.fill(); g.stroke();
    g.save(); g.translate(px, py); g.rotate(Math.atan2(P.hx, -P.hz));
    g.fillStyle = '#ffffff'; g.strokeStyle = '#04403d'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, -15); g.lineTo(11, 11); g.lineTo(0, 5); g.lineTo(-11, 11); g.closePath(); g.stroke(); g.fill();
    g.restore();
    bigTag(g, px, py - 6, '📍 내 위치', '#2ac1bc', '#04201f');
    g.setTransform(1, 0, 0, 1, 0, 0);
    const zt = `🔍 ×${zoom.toFixed(1)} · ${window.TOUCH ? "두 손가락: 확대 · 끌기: 이동 · 톡: 정보" : "휠: 확대/축소 · 드래그: 이동 · 클릭: 정보"}`;
    if (el.bigZoom._t !== zt) { el.bigZoom.textContent = zt; el.bigZoom._t = zt; }
  }

  /* ----- 상태 ----- */
  function statusHtml() {
    const S = Game.S, D = Game.D, st = Game.stats(), b = Game.bike(), W = Game.Wd;
    const dim = t => '<span style="color:#9aa6b2">' + t + '</span>';
    const bar = (label, v, txt, col, note, tip) => '<div class="bigbar"' + (tip ? ' data-tip="' + esc(tip) + '"' : '') + '><label><span>' + label + '</span><span>' + txt + '</span></label><div class="g"><i style="width:' + Math.round(clamp(v, 0, 1) * 100) + '%;background:' + col + '"></i></div>' + (note ? '<small>' + note + '</small>' : '') + '</div>';
    const tile = (k, v, tip) => '<div class="tl"' + (tip ? ' data-tip="' + esc(tip) + '"' : '') + '><small>' + k + '</small><b>' + v + '</b></div>';
    const hpCol = D.hp > 50 ? '#ff6a7a' : D.hp > 30 ? '#ffb03a' : '#ff3a2a', def = Math.round(Game.gearDef() * 100);
    const brake = Math.round(S.broken.pad ? 35 : lerp(75, 100, S.parts.pad)), hand = Math.round(st.handling / b.handling * 100);
    let h = '<h1>❤️ 상태</h1><div class="sub">' + S.day + '일차 · ' + fmtTime(D.time) + ' · 지금 내 몸과 오토바이 컨디션 · 칸에 마우스를 올리면 설명</div><div class="stw">';
    // ① 라이더
    h += '<section class="card"><div class="ch">🧍 라이더</div>' +
      bar('❤️ 체력', D.hp / 100, Math.ceil(D.hp) + ' / 100', hpCol, '0이 되면 쓰러져 병원으로', '<b>❤️ 체력</b><br>시간·걷기·달리기·계단·사고·폭염으로 줄어든다.<br>편의점·카페 음식(가방에 사 두고 숫자 키), 🪑 휴식 +12.<br>' + dim('0이 되면 쓰러져 병원으로 실려 간다 (진행 중 배달 실패)')) +
      (D.weather === 'heat' ? bar('🥵 체온', D.heat / 100, Math.round(D.heat) + '%', '#ff7a3a', '100%면 열사병', '<b>🥵 체온</b><br>100%가 되면 열사병으로 쓰러진다.<br>편의점 음료·휴식으로 낮추자') : '') +
      '<div class="tiles">' + tile('🏅 등급', RANKS[S.rank || 0].icon + ' ' + RANKS[S.rank || 0].name, '<b>🏅 라이더 등급</b><br>배달료 보너스 +' + Math.round(RANKS[S.rank || 0].bonus * 100) + '%<br>' + (RANKS[(S.rank || 0) + 1] ? '다음: ' + RANKS[S.rank + 1].icon + ' ' + RANKS[S.rank + 1].name + ' — 출근 ' + (S.workDays || 0) + '/' + RANKS[S.rank + 1].days + '일 · 누적 배달 ' + S.total + '/' + RANKS[S.rank + 1].deliv + '건' : '최고 등급!')) + tile('⭐ 라이더 별점', Game.rating().toFixed(2), '<b>⭐ 라이더 별점</b><br>최근 20건 배달 별점 평균.<br>높을수록 좋은 콜이 많이 들어온다') +
      tile('🛡 사고 보호', def ? '-' + def + '%' : '없음', '<b>🛡 사고 보호</b><br>입은 장비 보호력의 합 (최대 60%).<br>사고 때 체력이 그만큼 덜 깎인다.<br>' + dim('Tab › 🎒 가방에서 갈아입기')) +
      tile('📋 보험 등급', '×' + S.ins.grade.toFixed(2), '<b>📋 유상운송 보험</b><br>하루 ' + fmtWon(Game.premium()) + '.<br>사고를 내면 등급(배율)이 오른다') +
      tile('🚨 수배', W.stars > 0 ? W.by + ' ' + '★'.repeat(W.stars) : '없음', '<b>🚨 수배</b><br>신호 위반·뺑소니 등으로 경찰이 쫓는다.<br>' + dim('쓰러지면 은하 중앙병원으로')) + '</div></section>';
    // ② 오토바이
    h += '<section class="card"><div class="ch">' + b.icon + ' ' + b.name + '</div>' +
      bar('⛽ 연료', S.fuel / st.tank, S.fuel.toFixed(1) + ' / ' + st.tank.toFixed(1) + 'L', '#2ac1bc', '약 ' + (S.fuel * st.kmpl).toFixed(0) + 'km 더 달릴 수 있다', '<b>⛽ 연료</b><br>연비 ' + st.kmpl.toFixed(0) + 'km/L · 탱크 ' + st.tank.toFixed(1) + 'L<br>' + dim('주유소에서 넣는다')) +
      '<div class="tiles">' + tile('🏁 최고 속도', Math.round(st.maxV * 3.6) + 'km/h', '<b>🏁 최고 속도</b><br>기종 ' + b.maxKmh + 'km/h' + (Game.up('engine') ? ' + 엔진 보어업 ' + Game.up('engine') + '단계' : '') + (S.broken.tire ? '<br><span style="color:#ff8a7a">타이어 펑크로 크게 떨어진다</span>' : '')) +
      tile('🎯 핸들링', hand + '%', '<b>🎯 핸들링</b><br>차체·프레임이 상할수록 둔해진다') +
      tile('🛑 제동력', brake + '%', '<b>🛑 제동력</b><br>브레이크 패드가 닳을수록 약해진다' + (Game.up('brake') ? '<br>강화 브레이크 장착 (+25%)' : '')) +
      tile('📦 배달통', st.bag + '건', '<b>📦 배달통</b><br>동시에 들 수 있는 배달 수.<br>' + dim('대형 배달통 개조로 최대 5건')) + '</div></section></div>';
    // ③ 부품
    let worst = 1; for (const p of PARTS) worst = Math.min(worst, S.broken[p.id] ? 0 : S.parts[p.id]);
    h += '<section class="card"><div class="ch">🔩 부품 상태 <small>' + (worst < 0.3 ? '<span style="color:#ff8a7a">교체가 필요한 부품이 있다</span>' : '오토바이 센터에서 교체') + '</small></div><div class="parts">';
    for (const p of PARTS) {
      const br = S.broken[p.id], c = br ? 0 : S.parts[p.id], col = c > 0.5 ? '#6ad98a' : c > 0.2 ? '#ffb03a' : '#ff5a4a';
      const tip = '<b>' + p.icon + ' ' + p.name + '</b><br>' + (br ? '<span style="color:#ff8a7a">' + p.broken + '</span>' : p.tip) + '<br>' + dim('교체 ' + fmtWon(p.price) + ' · 오토바이 센터');
      h += '<div class="pt' + (br ? ' br' : '') + '" data-tip="' + esc(tip) + '"><span class="pi">' + p.icon + '</span><div class="pb"><div class="pn">' + p.name + '<b style="color:' + col + '">' + (br ? '고장' : Math.round(c * 100) + '%') + '</b></div><div class="cond"><i style="width:' + Math.round(c * 100) + '%;background:' + col + '"></i></div></div></div>';
    }
    h += '</div></section>';
    // ④ 개조 (정사각형 칸, 아이콘만)
    const nUp = UPGRADES.filter(u => Game.up(u.id)).length;
    h += '<section class="card"><div class="ch">🔧 개조 <small>' + nUp + '/' + UPGRADES.length + ' 장착 · 오토바이 센터에서 개조</small></div><div class="mods">';
    for (const u of UPGRADES) {
      const lv = Game.up(u.id);
      const tip = '<b>' + u.icon + ' ' + u.name + '</b>' + (u.illegal ? ' <span style="color:#ff8a7a">불법</span>' : '') + '<br>' + u.desc + '<br>' + dim((lv ? (u.max > 1 ? lv + '/' + u.max + '단계 장착' : '장착함') : '아직 없음') + (lv < u.max ? ' · ' + (lv ? '다음 ' : '') + fmtWon(u.price[lv]) : ' · 최대'));
      let pips = ''; if (u.max > 1) { pips = '<span class="pp">'; for (let i = 0; i < u.max; i++) pips += i < lv ? '●' : '○'; pips += '</span>'; }
      h += '<div class="md' + (lv ? '' : ' off') + (u.illegal ? ' il' : '') + '" data-tip="' + esc(tip) + '"><span class="ic">' + u.icon + '</span>' + pips + '</div>';
    }
    return h + '</div></section>';
  }
  /* ----- 통계 ----- */
  function regsHtml() {
    const R = Object.values(Game.S.regs || {}).sort((a, b) => b.n - a.n).slice(0, 8);
    let h = '<h2>💛 단골손님 <small style="color:#9aa6b2;font-weight:400">(같은 집에 3번 배달하면 단골 — 팁 · 3분 여유 · 가끔 부탁 · 선물)</small></h2>';
    if (!R.length) return h + '<p style="color:#9aa6b2">아직 없음 — 배달한 집에서 다시 주문이 들어오기도 한다</p>';
    h += '<div class="grid">';
    for (const r of R) {
      const reg = r.n >= Game.REG_N;
      h += stat((reg ? '💛 ' : '') + r.nm + ' 님' + (reg && r.who ? ' · ' + r.who : ''), r.n + '번 <small style="display:inline">' + esc(r.bn || '') + (r.unit ? ' ' + r.unit + '호' : '') + '</small>');
    }
    return h + '</div>';
  }
  function statsHtml() {
    const S = Game.S, D = Game.D, st = D.st, n = Game.G.active.length;
    let h = `<div style="display:flex;justify-content:space-between;align-items:center"><h1>📊 통계</h1><b style="color:#ffd24a;font-size:18px">💰 ${won(S.money)}</b></div>
      <div class="sub">${S.day}일차 · ${fmtTime(D.time)} · ${WEATHER[D.weather].icon} ${WEATHER[D.weather].name} · 라이더 별점 ⭐ ${Game.rating().toFixed(2)} (최근 20건)</div>
      <h2>오늘의 배달 통계</h2>${todayGrid(st)}
      <h2>시간대별 수입 <small style="color:#9aa6b2;font-weight:400">(노란 막대 = 피크 시간)</small></h2>${hourChart(st)}
      <h2>수입·지출 내역</h2>${breakdown(st)}
      <h2>🛡 보험</h2>${insBox()}${regsHtml()}`;
    if (S.history.length) {
      h += `<h2>지난 기록</h2><table class="kv"><tr><td style="color:#9aa6b2">일차</td><td style="color:#9aa6b2;text-align:left">건수 · 별점 · 거리 · 사고</td><td style="color:#9aa6b2">순수익</td></tr>`;
      for (const r of S.history.slice(-7).reverse()) h += `<tr><td>${r.day}일차 ${WEATHER[r.weather].icon}</td><td style="text-align:left;font-weight:400">${r.count}건 · ⭐${r.avgStar ? r.avgStar.toFixed(1) : '-'} · ${r.dist.toFixed(0)}km · ${r.acc || 0}회${r.reason === 'heat' ? ' · 열사병' : ''}</td><td>${fmtWon(r.net)}</td></tr>`;
      h += `</table>`;
    }
    h += `<h2>🏆 일일 수익 랭킹</h2><p style="color:#9aa6b2">준비 중입니다 (추후 업데이트).</p>
      <div class="foot"><button class="btn warn" data-mact="endDay">퇴근하기${n ? ` (진행 중 ${n}건 실패 처리)` : ''}</button></div>`;
    return h;
  }
  /* ----- 설정 ----- */
  function settingsHtml() {
    const s = U.set;
    const seg = (key, opts) => `<div class="seg">${opts.map(([v, l]) => `<button data-set="${key}" data-val="${v}" class="${String(s[key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    return `<h1>⚙️ 설정</h1><div class="sub">바로 적용되고 이 브라우저에 저장됩니다</div>
      <h2>🔊 소리</h2>
      <div class="setrow"><div class="nm">소리</div><div class="ds">엔진·경적·사이렌·알림음 (<kbd>K</kbd> 키로도 전환)</div><div class="ctl">${seg('sound', [[true, '켜기'], [false, '끄기']])}</div></div>
      <div class="setrow"><div class="nm">음량</div><div class="ds" id="setVolT">${s.vol}%</div><div class="ctl"><input type="range" min="0" max="100" step="5" value="${s.vol}" data-range="vol"></div></div>
      <h2>🖥 화면</h2>
      <div class="setrow"><div class="nm">그래픽 품질</div><div class="ds">낮추면 버벅임이 줄어듭니다</div><div class="ctl">${seg('quality', [['low', '낮음'], ['mid', '보통'], ['high', '높음']])}</div></div>
      <div class="setrow"><div class="nm">화면 갱신 (초당)</div><div class="ds">낮추면 휴대폰 발열·배터리 소모가 크게 줄어듭니다</div><div class="ctl">${seg('fps', [[30, '30 절전'], [60, '60'], [0, '제한 없음']])}</div></div>
      <div class="setrow"><div class="nm">사이드미러 반사</div><div class="ds">끄면 미러에 아무것도 비치지 않고 성능이 좋아집니다</div><div class="ctl">${seg('mirrors', [[true, '켜기'], [false, '끄기']])}</div></div>
      <div class="setrow"><div class="nm">1인칭 시야각</div><div class="ds" id="setFovT">${s.fov}°</div><div class="ctl"><input type="range" min="60" max="95" step="1" value="${s.fov}" data-range="fov"></div></div>
      <div class="setrow"><div class="nm">조작키 안내</div><div class="ds">화면 왼쪽 아래 키 안내</div><div class="ctl">${seg('keys', [[true, '표시'], [false, '숨김']])}</div></div>
      <h2>📱 폰 · 내비</h2>
      <div class="setrow"><div class="nm">내비 지도 방향</div><div class="ds">주행 중 폰 지도 회전 방식</div><div class="ctl">${seg('navNorth', [[false, '진행 방향 위'], [true, '북쪽 위']])}</div></div>
      <div class="setrow"><div class="nm">콜 알림 표시 시간</div><div class="ds">폰 상단 알림이 떠 있는 시간</div><div class="ctl">${seg('notif', [[10, '10초'], [15, '15초'], [20, '20초']])}</div></div>
      <div class="foot"><button class="btn" data-setreset="1">기본값으로 되돌리기</button></div>`;
  }
  function initMenuInput() {
    el.bigmap.addEventListener('click', e => {
      const pg = e.target.closest('[data-pg]');
      if (pg) { Fx.sfx('step'); if (pg.dataset.pg === 'close') Game.toggleMap(); else U.menuPage(pg.dataset.pg); return; }
      const b = e.target.closest('[data-map]');
      if (b) { if (b.dataset.map === 'clear') Game.clearWps(); else if (b.dataset.map === 'del') Game.removeWp(+b.dataset.id); U.mapChanged(); return; }
      const m = e.target.closest('[data-mact]');
      if (m) { if (m.dataset.mact === 'endDay') { Game.toggleMap(); Game.act('endDay'); } return; }
      const sv = e.target.closest('[data-sact]');
      if (sv) { if (!sv.disabled) slotClick(sv, 'menu'); return; }
      const sb = e.target.closest('[data-set]');
      if (sb) {
        const v = sb.dataset.val, k = sb.dataset.set;
        U.set[k] = v === 'true' ? true : v === 'false' ? false : isNaN(+v) ? v : +v;
        saveSet(); U.applySettings(); el.pgSettings.innerHTML = settingsHtml(); return;
      }
      if (e.target.closest('[data-setreset]')) { U.set = Object.assign({}, DEF_SET, { layers: U.set.layers, layVer: U.set.layVer }); saveSet(); U.applySettings(); el.pgSettings.innerHTML = settingsHtml(); return; }
      const oa = e.target.closest('[data-oact]');
      if (oa) { if (!oa.disabled) orderAct(oa.dataset.oact, +oa.dataset.id); return; }
      const oc = e.target.closest('[data-oid]');
      if (oc) focusOrder(+oc.dataset.oid, true);
    });
    el.bigmap.addEventListener('input', e => {
      const r = e.target.closest('[data-range]'); if (!r) return;
      U.set[r.dataset.range] = +r.value; saveSet(); U.applySettings();
      const t = $(r.dataset.range === 'vol' ? 'setVolT' : 'setFovT'); if (t) t.textContent = r.value + (r.dataset.range === 'vol' ? '%' : '°');
    });
    el.bigmap.addEventListener('contextmenu', e => e.preventDefault());
  }

  /* ---------- HUD ---------- */
  function hintText() {
    const { G, P, Wd } = Game, S = Game.S, D = Game.D;
    if (G.mode === 'rest' || G.mode === 'home') return '';
    if (P.fallT > 0) return '💫 으윽… 일어나는 중';
    const acc = G.accs.find(a => !a.leaving);
    if (acc) { const dP = Math.hypot(P.x - acc.x, P.z - acc.z); return dP > 12 ? `💥 사고 현장으로 돌아가세요! (${Math.round(70 - dP)}m 더 가면 뺑소니)` : '💥 사고! 멈춰서 기다리면 상대가 다가온다 — 도망치면 뺑소니'; }
    if (Wd.chase && Traffic.police.active && !Traffic.police.leaving) return '🚓 경찰 추격 중! 골목·인도로 시야에서 벗어나 9초 버티면 따돌린다';
    { const sh = Secret.hint(); if (sh) return sh; }
    { const sh = Side.hint(); if (sh) return sh; }
    if (D.hp <= 30 && !Game.nearPlace()) return `❤️ 체력 ${Math.ceil(D.hp)} — 편의점(🏪)에서 자양강장제를 마시자`;
    if (P.onBike && S.fuel <= 0) return '⛽ 기름이 없다! <kbd>R</kbd> 긴급 주유 호출 (15,000원)';
    if (P.onBike && P.stallT > 0) return '⚡ 시동이 꺼졌다… 다시 거는 중';
    const pl = Game.nearPlace(), nav = Game.navTarget();
    let near = false, txt = '';
    if (nav) {
      const o = nav.o, d = Math.hypot(P.x - nav.x, P.z - nav.z), ic = o.rest.rest.icon;
      if (o.kind === 'ride') {   // 손님 태우기: 오토바이째 손님 앞·목적지 앞에 세운다
        const c = Math.round(o.comfort == null ? 100 : o.comfort);
        if (!P.onBike) { near = true; txt = '🧑 손님은 오토바이로 태우고 내린다 — 오토바이에 타자'; }
        else if (o.state === 'toRest') { if (d < 30) { near = true; txt = Math.abs(P.v) < 1.5 ? (d < 6 ? '🧑 손님이 타는 중…' : `🧑 손님 앞(${Math.round(d)}m)까지 붙이자`) : '🧑 손님 앞에 멈춰 세우면 탄다'; } }
        else { near = true; txt = d < 30 ? (Math.abs(P.v) < 1.5 ? (d < 7 ? '🧑 손님이 내리는 중…' : `🏁 목적지 앞(${Math.round(d)}m)까지 붙이자`) : '🏁 목적지 앞에 멈춰 세우면 손님이 내린다') : `🧑 손님 탑승 중 · 승차감 ${c}% — 60km/h 넘기·급브레이크 조심`; }
      } else if (o.state === 'toRest') {
        const left = Math.ceil(o.readyAt - D.time);
        if (P.onBike) { if (d < 16) { near = true; txt = Math.abs(P.v) < 1.6 ? `<kbd>E</kbd> 내려서 ${ic} ${o.rest.name} 문 앞(주황 원)으로` : '속도를 줄이고 멈추세요'; } }
        else if (d < 2.5) { near = true; txt = o.kind === 'quick' ? '픽업!' : `<kbd>E</kbd> ${ic} ${o.rest.name} 들어가기 — ${left > 0 ? '조리 ' + left + '분 남음' : '음식 나왔다!'}`; }
        else if (d < 30) { near = true; txt = `${ic} ${o.rest.name} 문 앞(주황 원)으로 걸어가세요`; }
      } else {
        const gt = o.dest.lux && o.dest.gate, dg = gt ? Math.hypot(P.x - gt.x, P.z - gt.z) : 1e9;
        if (gt && P.onBike && (dg < 28 || d < 40)) { near = true; txt = Math.abs(P.v) < 1.6 ? `🏢 고급 단지 — 오토바이 출입 금지! <kbd>E</kbd> 내려서 정문으로 뛰어가자 (<kbd>Shift</kbd> 달리기)` : `🏢 ${gt.name} — 오토바이는 못 들어간다. 정문 앞에 세우자`; }
        else if (gt && !P.onBike && d > 2.5) { near = true; txt = `🏃 정문을 지나 ${o.dest.name} 문 앞(하늘색 원)까지 걸어가세요 · <kbd>Shift</kbd> 달리기`; }
        else if (P.onBike) { if (d < 16) { near = true; txt = Math.abs(P.v) < 1.6 ? `<kbd>E</kbd> 내려서 ${o.dest.name} 문 앞(하늘색 원)으로` : '속도를 줄이고 멈추세요'; } }
        else if (d < 30) { near = true; txt = `${o.dest.name} 문 앞(하늘색 원)으로 걸어가세요`; }
      }
    }
    if (!near && !P.onBike) { const rr = Game.nearRest(); if (rr && !(G.restLeft === rr && Math.hypot(P.x - P.bx, P.z - P.bz) <= 3.2)) return `<kbd>E</kbd> ${rr.rest.icon} ${rr.name} 들어가기`; }
    if (pl && !near) return `<kbd>F</kbd> ${pl.icon} ${{ gas: '주유하기', garage: '정비·개조·기종 변경', cvs: '편의점 들르기 (먹을 것 사 두기)', cafe: '카페 들르기 (커피·빵 사 두기)', cloth: '옷가게 들르기', gear: '바이크 장비 매장 들르기', hospital: '병원 들르기 (진료)', home: '집에 들어가기' }[pl.kind] || (pl.kind === 'house' ? Home.hint(pl) : '이용하기')}`;
    if (txt) return txt;
    if (!P.onBike) return Math.hypot(P.x - P.bx, P.z - P.bz) < 3.2 ? '<kbd>E</kbd> 오토바이 타기' : '오토바이(폰 지도의 청록 네모)로 돌아가세요';
    const br = PARTS.find(p => S.broken[p.id]);
    if (br) return `${br.icon} ${br.name} 고장 — 센터(🔧)로 가거나 <kbd>R</kbd> 긴급출동(2배 요금)`;
    if (Game.notifOffer()) return '📱 새 콜! <kbd>Y</kbd> 수락 · <kbd>N</kbd> 거절 · <kbd>O</kbd> 주문확인에서 자세히';
    if (G.offers.length) return `📋 대기 중인 콜 ${G.offers.length}건 — <kbd>O</kbd> 주문확인`;
    if (Wd.stars > 0) return `🚨 뺑소니 수배 중 (~${fmtTime(Wd.until)}) — 순찰차(폰 지도의 깜빡이는 점)와 검문소를 피하자`;
    if (D.time >= CFG.DAY_END - 15) return '영업 종료 임박 — <kbd>Tab</kbd> 메뉴 › 📊 통계에서 퇴근';
    if (nav) return '';
    return '';
  }

  U.update = function (dt) {
    const { G, P, Wd } = Game, S = Game.S, D = Game.D;
    const on = G.mode !== 'title' && G.mode !== 'summary' && !!S;
    el.hud.style.display = on ? 'block' : 'none';
    if (!on) return;
    U.bagTick(dt);
    if (warnT > 0) { warnT -= dt; if (warnT <= 0) el.warn.style.display = 'none'; }
    if (G.mini) drawMini();
    el.phone.classList.toggle('foot', !P.onBike);
    el.keys.classList.toggle('onfoot', !P.onBike);
    // 핸들 거치대에 고정: 고개를 돌린 만큼 폰을 밀어낸다
    const po = P.onBike && !window.TOUCH && G.phoneOff;   // 📱 휴대폰에서는 폰 자리 고정
    if (po && po.hide) el.phone.style.visibility = 'hidden';
    else { el.phone.style.visibility = ''; el.phone.style.translate = po ? `${po.x.toFixed(1)}px ${po.y.toFixed(1)}px` : '0 0'; }
    tA += dt; tB += dt;
    if (G.mode !== 'map' && (G.page || 'nav') === 'nav') drawNav();
    if (mapOpen && menuPage === 'map') drawBigDyn();
    if (tA > 0.1) {
      tA = 0;
      const st = Game.stats();
      el.speed.firstChild.nodeValue = Math.round(Math.abs(P.v) * 3.6);
      // 제한속도 표지 (어린이보호구역이면 노란 띠, 넘으면 깜빡임)
      const lim = P.onBike ? G.lim : null, lb = document.getElementById('limit');
      if (lb) {
        lb.style.display = lim ? '' : 'none';
        if (lim) { if (lb._v !== lim) { lb.firstChild.nodeValue = lim; lb._v = lim; } lb.classList.toggle('zone', !!G.zone); lb.classList.toggle('over', Math.abs(P.v) * 3.6 > lim + 3); }
      }
      el.clock.textContent = fmtTime(D.time);
      const hp = D.hp == null ? 100 : D.hp, fr = S.broken.frame ? 0 : S.parts.frame;
      el.hpB.style.width = hp.toFixed(1) + '%'; el.hpT.textContent = Math.ceil(hp) + ' / 100'; el.hpG.classList.toggle('low', hp <= 30);
      el.frB.style.width = Math.round(fr * 100) + '%'; el.frT.textContent = S.broken.frame ? '프레임 휨!' : Math.round(fr * 100) + '%'; el.frG.classList.toggle('low', fr <= 0.3);
      el.frB.style.background = fr > 0.5 ? '#b0a4ff' : fr > 0.3 ? '#ffb03a' : '#ff5a4a';
      // 가방(숫자 키로 꺼내 먹기)·튜토리얼 퀘스트 — 바뀔 때만 다시 그린다
      const invEl = document.getElementById('inv'), qEl = document.getElementById('quest');
      if (invEl) {
        const buff = D.buffUntil && D.time < D.buffUntil ? ` · ☕ ${Math.ceil(D.buffUntil - D.time)}분 덜 지침` : '';
        const items = Game.FOODS.map((f, i) => (S.inv[f.id] > 0 ? `<span><kbd>${i + 1}</kbd>${f.icon}${S.inv[f.id] > 1 ? '×' + S.inv[f.id] : ''}</span>` : '')).join('');
        const h = `<div class="ih">🎒 가방 ${Game.bagCount()}/${Game.bagCap()}${buff}</div><div class="il">${items || '<small>비어 있음 — 🏪 편의점·☕ 카페에서 사 두자</small>'}</div>`;
        if (invEl._h !== h) { invEl.innerHTML = h; invEl._h = h; }
      }
      if (qEl) {
        const tb = document.getElementById('top'), mt = (tb ? tb.offsetHeight : 36) + 10 + 'px'; if (qEl.style.marginTop !== mt) qEl.style.marginTop = mt;
        const q = Game.quest(), h = q ? `<div class="qh">📘 튜토리얼 ${q.i + 1}/${q.n} · 보상 ${fmtWon(q.r)}</div><div class="qt">${q.t}</div><div class="qd">${q.h}</div>` : '';
        if (qEl._h !== h) { qEl.innerHTML = h; qEl._h = h; qEl.style.display = q ? '' : 'none'; }
      }
      el.dayw.textContent = `${S.day}일차(${Market.dow(S.day)}) ${WEATHER[D.weather].icon} ${WEATHER[D.weather].name}`;
      el.money.innerHTML = '💰 ' + won(S.money);
      el.rating.textContent = '⭐ ' + Game.rating().toFixed(2);
      el.wanted.style.display = Wd.stars > 0 ? 'block' : 'none';
      el.wanted.textContent = `🚨 ${Wd.by} ${'★'.repeat(Wd.stars)}${Wd.chase ? ' 추격 중!' : ` ~${fmtTime(Wd.until)}`}`;
      el.wanted.classList.toggle('chase', Wd.chase);
      const slot = paySlot(D.time), dem = demandAt(D.time);
      el.bSlot.textContent = `${slot.label} ×${slot.mult.toFixed(1)} · 콜 ${dem >= 0.9 ? '많음' : dem >= 0.4 ? '보통' : '적음'}`;
      el.bSlot.style.color = slot.mult > 1 ? '#ffd24a' : '#c6d0da';
      const tl = trafficLabel(Traffic.level); el.bTraffic.textContent = '교통 ' + tl.text; el.bTraffic.style.color = tl.color;
      if (D.event) { const t = D.eventOn ? `🚧 ${D.event.name} 통제 중 (~${fmtTime(D.event.end)})` : D.time < D.event.start ? `🚧 ${fmtTime(D.event.start)} ${D.event.name} 예정` : ''; el.bEvent.style.display = t ? 'block' : 'none'; el.bEvent.textContent = t; el.bEvent.style.color = D.eventOn ? '#ff8a7a' : '#c6d0da'; }
      else el.bEvent.style.display = 'none';
      { const cb = document.getElementById('bCombo'), n = D.combo || 0, t = n ? `🔥 ${n}연속 배달 · 다음 ×${Game.comboMul(n + 1).toFixed(2)}` : '';
        if (cb && cb._t !== t) { cb._t = t; cb.textContent = t; cb.style.display = t ? 'block' : 'none'; } }
      const fr0 = S.fuel / st.tank;
      el.fuelB.style.width = Math.round(fr0 * 100) + '%'; el.fuelB.style.background = fr0 < 0.15 ? '#ff5a4a' : fr0 < 0.3 ? '#ffb03a' : '#2ac1bc';
      el.fuelT.textContent = `${S.fuel.toFixed(1)}L · ${(S.fuel * st.kmpl).toFixed(0)}km`; el.fuG.classList.toggle('low', fr0 < 0.15);
      el.heatG.style.display = D.weather === 'heat' ? 'block' : 'none';
      if (D.weather === 'heat') { el.heatB.style.width = Math.round(D.heat) + '%'; el.heatT.textContent = Math.round(D.heat) + '%'; }
      el.nitroG.style.display = Game.up('nitro') ? 'block' : 'none';
      if (Game.up('nitro')) el.nitroB.style.width = Math.round((1 - clamp(P.nitroCd / 20, 0, 1)) * 100) + '%';
      el.insT.textContent = `🛡 보험 ×${S.ins.grade.toFixed(2)} · ${fmtWon(Game.premium())}/일`;
      let pw = '';
      for (const p of PARTS) { if (S.broken[p.id]) pw += `<span class="brk" title="${p.name} 고장">${p.icon}</span>`; else if (S.parts[p.id] < 0.2) pw += `<span title="${p.name} 교체 필요" style="opacity:.6">${p.icon}</span>`; }
      el.partsW.innerHTML = pw;
      let dv = '';
      for (const o of G.active) {
        const left = o.deadline - D.time, cook = Math.ceil(o.readyAt - D.time), pick = o.state === 'toRest';
        dv += `<div class="dv ${left < 0 ? 'late' : left < 8 ? 'warn' : ''}"><span class="nm">${pick ? '🟠' : '🔵'} ${pick ? o.rest.rest.icon + ' ' + o.rest.name : Rest.foodIcon(o) + ' ' + o.dest.name}</span>
          ${pick ? `<span class="ck ${cook > 0 ? '' : 'ok'}">${cook > 0 ? '🍳 조리 ' + cook + '분' : '✅ 준비 완료'}</span>` : ''}<span class="tm">${left < 0 ? '⏱ ' + Math.ceil(-left) + '분 지연' : '⏱ ' + Math.floor(left) + '분'}</span></div>`;
      }
      if (el.deliv._t !== dv) { el.deliv.innerHTML = dv ? '<div class="dvh">🛵 진행 중인 배달 · 남은 시간</div>' + dv : ''; el.deliv._t = dv; el.deliv.style.display = dv ? 'block' : 'none'; }
      const ht = hintText(); if (el.hint._t !== ht) { el.hint.innerHTML = ht; el.hint._t = ht; el.hint.style.display = ht ? 'block' : 'none'; }
    }
    if (tB > 0.2) { tB = 0; phoneHtml(); }
  };

  return U;
})();
