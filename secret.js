// 🌙 창고길의 밤 의뢰 (2026-11-24) — 물빛동 물류단지(창고길·물빛로)의 은밀한 하이리스크 하이리턴 이벤트
//  · 저녁 7시 반부터 창고길 물류창고 뒷문에 작업복 차림 남자가 담배를 피우며 서 있다 (지도에 안 나온다. 편의점·센터·주유소 소문으로만)
//  · 말을 걸면(E) "상자 하나 옮겨. 묻지 말고." → 다른 공장·창고·차고지 뒷문까지 제한 시간 안에 운반하면 큰돈 (보통 배달 수십 건 값)
//  · 위험: 순찰차 가까이서 오래 보이거나 빨리 달리면 의심 → 추격·수배 (잡히면 압수 + 벌금), 검문소는 걸리면 바로 추격,
//          넘어지면 상자에 금(보수 반) → 또 넘어지면 깨짐(물건값 물어내고 얻어맞음), 늦으면 빈손, 가끔 중간에 목적지 변경, 드물게 함정
//  · 하루 한 번. 성공할수록 '신용'이 쌓여 보수가 오른다 (S.secret)
const Secret = (() => {
  const X = {};
  const OPEN = 19.5 * 60;        // 나오는 시각
  let spot = null, npc = null, ember = null, beam = null, el = null, uiOpen = false, acts = {};
  let job = null;                // 운반 중: { dest, pay, deadline, dmg, sus, twist, wp, start }
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const S = () => Game.S, D = () => Game.D, P = () => Game.P;
  function rec() { const s = S(); if (!s.secret) s.secret = { done: 0, fail: 0, rep: 0 }; return s.secret; }

  /* ---------- 자리·사람 ---------- */
  X.init = function (scene) {
    let best = null, bd = 1e9;
    for (const B of World.buildings) {
      if ((B.use !== '물류창고' && B.use !== '공장') || !B.door) continue;
      const d = Math.hypot(B.door.x - 1660, B.door.z - 1330); if (d < bd) { bd = d; best = B; }
    }
    if (!best) return;
    const d = best.door;
    spot = { B: best, x: d.x + d.nx * 1.4 + d.nz * 1.8, z: d.z + d.nz * 1.4 - d.nx * 1.8, nx: d.nx, nz: d.nz };
    npc = Human.build({ shirt: 0x3a4048, pants: 0x1e2228, helmet: 0x15171a });
    npc.root.position.set(spot.x, World.onSlab(spot.x, spot.z) ? CFG.CURB : 0, spot.z);
    npc.root.rotation.y = Math.atan2(d.nx, d.nz);
    scene.add(npc.root); npc.root.visible = false;
    // 담뱃불
    const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d');
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,200,120,1)'); gr.addColorStop(0.3, 'rgba(255,90,30,.9)'); gr.addColorStop(1, 'rgba(255,60,20,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
    ember = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    ember.scale.set(0.35, 0.35, 1); scene.add(ember); ember.visible = false;
    // 목적지 표시 (보라 빛기둥, 가까울 때만)
    beam = new THREE.Group();
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 30, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0x9a4aff, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    cyl.position.y = 15;
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.8, 24), new THREE.MeshBasicMaterial({ color: 0x9a4aff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = CFG.CURB + 0.06;
    beam.add(cyl, ring); beam.visible = false; scene.add(beam); beam.cyl = cyl; beam.ring = ring;
    X.spot = spot;
  };
  const here = () => { const d = D(); return spot && d && d.time >= OPEN && !d.secretDone && !job; };
  X.near = () => { if (!here() || P().onBike) return false; return Math.hypot(P().x - spot.x, P().z - spot.z) < 2.8; };
  X.hint = () => {
    if (job) return '';
    if (!here()) return '';
    const d = Math.hypot(P().x - spot.x, P().z - spot.z);
    if (d < 2.8 && !P().onBike) return '<kbd>E</kbd> 🚬 작업복 남자에게 말 걸기';
    if (d < 2.8) return '🚬 …오토바이에서 내려서 말을 걸어 보자 (<kbd>E</kbd>)';
    return '';
  };
  X.tryTalk = function () { if (!X.near()) return false; return openOffer() !== false; };

  /* ---------- 목적지 ---------- */
  function dests(from, minD) {
    const out = [];
    for (const B of World.buildings) {
      if (!B.door || B === spot.B || !['물류창고', '공장', '차고지'].includes(B.use)) continue;
      const md = Math.abs(B.door.x - from.x) + Math.abs(B.door.z - from.z);
      if (md < minD) continue;
      if (typeof Nav !== 'undefined' && Nav.reachable && !Nav.reachable(B.door)) continue;
      out.push({ B, md });
    }
    for (const dp of World.depots || []) { const md = Math.abs(dp.x - from.x) + Math.abs(dp.z - from.z); if (md >= minD) out.push({ B: { name: dp.name, door: { x: dp.x, z: dp.z } }, md, depot: true }); }
    // 사람 눈이 없는 곳: 은하천 둔치(다리 밑)·공원 구석 (피크닉 자리 = 오토바이로 갈 수 있는 곳)
    const seen = new Set();
    for (const p of World.picnicSpots || []) {
      const md = Math.abs(p.x - from.x) + Math.abs(p.z - from.z); if (md < minD) continue;
      const key = p.name + Math.round(p.x / 150); if (seen.has(key)) continue; seen.add(key);
      out.push({ B: { name: p.park ? p.name + ' 구석' : '은하천 둔치 (다리 밑)', door: { x: p.x, z: p.z } }, md, depot: true, open: true });
    }
    return out;
  }
  const toMin = m => m / 8.5 / CFG.SEC_PER_MIN;
  // 실제로 달릴 길 거리 (둔치처럼 직선은 가까워도 길은 먼 곳이 있다)
  function routeLen(from, to) {
    try { const r = Nav.route(from.x, from.z, to); let L = 0; for (let i = 1; i < r.pts.length; i++) L += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]); return L; } catch (e) { return Math.abs(to.x - from.x) + Math.abs(to.z - from.z); }
  }
  // 길 거리 0.9~2.6km 인 곳을 몇 번 골라 본다
  function pickDest(from, minD, avoid) {
    const list = dests(from, minD).filter(q => !avoid || Math.hypot(q.B.door.x - avoid.x, q.B.door.z - avoid.z) > 250); if (!list.length) return null;
    let best = null;
    for (let k = 0; k < 10; k++) { const t = pick(list), L = routeLen(from, t.B.door); if (L >= 900 && L <= 2600) { t.md = L; return t; } if (!best || Math.abs(L - 1600) < Math.abs(best.md - 1600)) { best = t; best.md = L; } }
    return best;
  }
  function makeJob() {
    const t = pickDest(spot, 650); if (!t) return null;
    const r = rec();
    const pay = Math.round((110000 + t.md * 95) * (1 + 0.1 * Math.min(5, r.rep)) * ECON.SECRET_MUL / 1000) * 1000;
    const limit = Math.round(toMin(t.md) * 1.25 + 6);
    return { dest: { x: t.B.door.x, z: t.B.door.z, name: t.B.name.replace(/ \(.*\)/, '') + (t.open ? '' : t.depot ? ' 뒤편' : ' 뒷문') }, md: t.md, pay, limit };
  }

  /* ---------- 대화 ---------- */
  // 장면 화면 (scene.js) — btns: [[키, 글자, 'pri|warn', 툴팁]] → acts[키]()
  function openScene(spec, a) {
    acts = a;
    const choices = (spec.btns || []).map(([k, label, cls, tip]) => ({ label, tip, pri: /pri/.test(cls || ''), warn: /warn/.test(cls || ''), run: () => acts[k] && acts[k]() }));
    SceneUI.open(Object.assign({ owner: 'secret', choices, esc: () => closeUI() }, spec));
    uiOpen = true;
  }
  function closeUI() { uiOpen = false; SceneUI.close(); }
  X.uiOpen = () => uiOpen && SceneUI.isOpen('secret');
  X.key = code => SceneUI.key(code);
  let offer = null;
  function openOffer() {
    const r = rec();
    if (!offer) offer = makeJob();
    if (!offer) return false;
    const o = offer, greet = r.done ? pick(['또 왔네. 일 있어.', '너 일 깔끔하더라. 하나 더 하자.', '기다렸다. 이번 건은 좀 크다.']) : pick(['…배달 기사? 마침 잘 왔네. 상자 하나만 옮겨. 묻지 말고.', '거기, 오토바이. 돈 좀 벌래? 상자 하나 옮기는 거야. 아무것도 묻지 말고.']);
    openScene({ bg: 'bg_warehouse', sign: '🌙 창고 뒷문', sub: `물빛동 창고길 · ${fmtTime(D().time)} · 아무도 없다`, color: '#4a4a6a',
      lines: [{ who: '🚬 수상한 남자', img: 'npc_dealer', face: '🚬', emo: 'shady', text: `"${greet}"` }],
      card: { title: '📦 수상한 배달', rows: [['📦 물건', '테이프로 감은 묵직한 상자'], ['📍 갖다 줄 곳', `${o.dest.name} (약 ${Game.km(o.md).toFixed(1)}km)`], ['⏱ 제한 시간', `${o.limit}분`], ['💰 보수', fmtWon(o.pay)]],
        notes: ['👮 경찰 눈에 띄면 끝 — 순찰차 옆에서 오래 있거나 과속하면 의심받는다. 검문소는 무조건 피할 것', '💥 넘어지면 상자에 금이 간다 (보수 반) · 두 번 넘어지면 깨진다 (물건값을 물어낸다)', '⏰ 늦으면 한 푼도 없다'] },
      btns: [['no', '🚶 못 본 척 지나간다'], ...(o.haggled ? [] : [['haggle', '💰 더 달라고 한다', 'warn', '보수 ×1.4 (대신 더 빨리) · 아니면 쫓겨나거나 맞는다']]), ['ok', '🤐 맡는다', 'pri']] },
      { no: () => closeUI(), haggle, ok: accept });
  }
  function haggle() {
    const o = offer, r = Math.random();
    if (o.haggled) return;
    o.haggled = true;
    if (r < 0.45) { o.pay = Math.round(o.pay * 1.4 / 1000) * 1000; o.limit = Math.max(6, Math.round(o.limit * 0.8)); openOffer(); toast('🚬 "…알았어. 대신 더 빨리 와."  (보수 ×1.4 · 시간 -20%)', 'gold'); return; }
    if (r < 0.85) { D().secretDone = true; offer = null; closeUI(); toast('🚬 "말이 많네. 오늘은 됐어. 꺼져."  — 남자가 창고 안으로 사라졌다', 'bad'); return; }
    D().secretDone = true; offer = null; closeUI(); Game.hurt(15, '얻어맞음'); P().shake = 1; Fx.sfx('crash');
    toast('🚬 "간이 배 밖으로 나왔네?" — 퍽! 한 대 맞았다 (체력 -15)', 'bad');
  }
  function accept() {
    const o = offer; offer = null; closeUI();
    job = { dest: o.dest, pay: o.pay, deadline: D().time + o.limit, limit: o.limit, dmg: 0, sus: 0, twist: Math.random() < 0.22, twisted: false, md0: o.md, wp: null, fallSeen: false };
    D().secretDone = true;
    setWp();
    toast(`📦 상자를 받았다. "${o.limit}분. 늦지 마." — 목적지가 폰 지도에 찍혔다`, 'gold'); Fx.sfx('ok');
  }
  function setWp() {
    const G = Game.G;
    if (job.wp) Game.removeWp(job.wp);
    Game.addWp(job.dest.x, job.dest.z);
    const w = G.wps[G.wps.length - 1]; job.wp = w ? w.id : null; if (w) w.name = '🌙 ' + job.dest.name;
  }
  function endJob() { if (job && job.wp) { const i = Game.G.wps.findIndex(w => w.id === job.wp); if (i >= 0) Game.G.wps.splice(i, 1); Game.G.routeT = 0; } job = null; beam.visible = false; hud(''); }
  const toast = (t, c) => UI.toast(t, c || 'good');

  /* ---------- 운반 중 ---------- */
  function caught(by, car) {
    const Wd = Game.Wd;
    Wd.stars = Math.max(Wd.stars, 2); Wd.until = Math.max(Wd.until, D().time + 150); Wd.cost += 200000; Wd.by = '수상한 화물 운반';
    if (car) Traffic.convertPatrol(car);
    Wd.chase = true; Wd.evade = 0; job.sus = 0;
    UI.toast(`🚨 ${by}이 수상하게 봤다! 추격이 붙었다 — 따돌리지 못하면 상자를 압수당한다`, 'bad'); UI.warn('🚨 경찰이 쫓아온다!'); Fx.sfx('alert');
  }
  X.onBusted = function () {
    if (!job) return;
    const r = rec(); r.fail++; r.rep = Math.max(0, r.rep - 1);
    endJob();
    setTimeout(() => toast('📦 상자는 증거물로 압수됐다… 창고 사람들과는 끝이다', 'bad'), 600);
  };
  function fail(msg, hp, money) {
    const r = rec(); r.fail++; r.rep = Math.max(0, r.rep - 1);
    if (money) { const m = Math.min(Math.max(0, S().money), money); S().money -= m; D().st.spend.etc += m; }
    if (hp) Game.hurt(hp, '창고 사람들');
    endJob(); toast(msg, 'bad'); Fx.sfx('bad');
  }
  function deliver() {
    const r = rec(), d = D();
    if (Math.random() < 0.07) { fail('🕳 함정이었다! 기다리던 건 낯선 놈들 — 상자를 뺏기고 한 대 맞았다 (체력 -30 · 지갑에서 50,000원)', 30, 50000); return; }
    const pay = Math.round(job.pay * (job.dmg ? 0.5 : 1) / 1000) * 1000;
    S().money += pay; d.st.income += pay; d.st.secret = (d.st.secret || 0) + pay;
    r.done++; r.rep = Math.min(5, r.rep + 1);
    const late = Math.max(0, Math.round(job.deadline - d.time));
    endJob();
    toast(`🤝 "…수고했어." 두툼한 봉투를 받았다 — 💰 ${fmtWon(pay)}${pay < 1 ? '' : ''}${late ? ` (${late}분 남기고)` : ''}`, 'gold'); Fx.sfx('coin');
    setTimeout(() => toast(`🌙 창고 사람들의 신용 ${'★'.repeat(r.rep)}${'☆'.repeat(5 - r.rep)} — 다음엔 보수가 더 오른다`, 'good'), 1400);
  }
  function hud(t) {
    if (!X._hud) { const h = document.createElement('div'); h.id = 'secHud'; document.body.appendChild(h); X._hud = h; }
    if (X._hud._t !== t) { X._hud.innerHTML = t; X._hud._t = t; X._hud.style.display = t ? 'block' : 'none'; }
  }
  X.update = function (dt, clock) {
    if (!spot) return;
    const d = D(), p = P(), G = Game.G;
    // 남자: 밤에만, 일 맡기 전까지
    const show = here() && G.mode !== 'home' && G.mode !== 'title';
    npc.root.visible = show; ember.visible = show;
    if (show) {
      const near = Math.hypot(p.x - spot.x, p.z - spot.z);
      Human.animate(npc, { t: clock, move: 0, ph: 0, jump: false, guard: 0, fight: false, punch: -1, side: 1, pk: 0, stagger: 0, hitSide: 0, down: false, wave: near < 14 && near > 3 && Math.sin(clock * 0.7) > 0.3 });
      const hy = (World.onSlab(spot.x, spot.z) ? CFG.CURB : 0) + Terrain.h(spot.x, spot.z) + 1.5;
      ember.position.set(spot.x + spot.nx * 0.28 + spot.nz * 0.12, hy, spot.z + spot.nz * 0.28 - spot.nx * 0.12);
      ember.material.opacity = 0.55 + 0.45 * Math.abs(Math.sin(clock * 0.9));
      if (near < 26 && !d.secretWaved) { d.secretWaved = true; toast('🚬 창고 뒷문 쪽에서 누군가 손짓한다…', 'good'); }
    }
    if (!job) return;
    if (G.mode === 'title' || G.mode === 'summary') { endJob(); return; }
    // 목적지 빛기둥
    const dd = Math.hypot(p.x - job.dest.x, p.z - job.dest.z);
    beam.visible = dd < 220 && G.mode !== 'home'; beam.position.set(job.dest.x, 0, job.dest.z);
    beam.cyl.material.opacity = 0.16 + Math.sin(clock * 3) * 0.06; const s = 1 + Math.sin(clock * 3) * 0.08; beam.ring.scale.set(s, s, 1);
    if (G.mode !== 'play') { hud(''); return; }
    // 시간
    const left = job.deadline - d.time;
    if (left <= 0) { fail('📵 늦었다. 전화가 끊겼다 — 상자는 문 앞에 두고 왔다. 한 푼도 없다'); return; }
    // 넘어짐 → 상자 손상
    if (p.fallT > 0 && !job.fallSeen) {
      job.fallSeen = true; job.dmg++;
      if (job.dmg >= 2) { fail('💥 상자가 박살 났다! 안에서 뭔가 쏟아졌다… 물건값을 물어내라는 전화와 함께 골목에서 한 대 맞았다 (체력 -30 · 200,000원)', 30, 200000); return; }
      toast('💥 상자에서 덜그럭 소리가 났다… 금이 갔다 (보수 반) — 한 번 더 넘어지면 끝이다', 'bad');
    }
    if (p.fallT <= 0) job.fallSeen = false;
    // 경찰 의심: 순찰차 근처에서 보이면 쌓이고, 빠를수록 빨리 쌓인다. 멀어지면 천천히 줄어든다
    const Wd = Game.Wd, va = Math.abs(p.v || 0);
    if (!Wd.chase) {
      let watch = null;
      for (const c of Traffic.patrols()) { const k = Math.hypot(c.x - p.x, c.z - p.z); if (k < 32 && Traffic.sameCorridor(c.x, c.z, p.x, p.z)) { watch = c; break; } }
      if (watch) {
        job.sus += dt * (0.22 + Math.max(0, va * 3.6 - 40) * 0.03) * (d.time > 20 * 60 ? 1.25 : 1);
        if (!job.warned) { job.warned = true; UI.warn('👮 순찰차다… 자연스럽게, 천천히'); }
        if (job.sus >= 1) { caught('순찰차', watch); return; }
      } else { job.sus = Math.max(0, job.sus - dt * 0.08); job.warned = false; }
      for (const cp of Traffic.checkpoints) if (Math.hypot(cp.ox - p.x, cp.oz - p.z) < 22) { Traffic.spawnPoliceAt(cp.cx, cp.cz, cp.hx, cp.hz); caught(cp.name + ' 경찰'); return; }
    }
    // 중간에 목적지 변경
    if (job.twist && !job.twisted && dd < job.md0 * 0.45) {
      job.twisted = true;
      const t = pickDest(p, 500, job.dest);
      if (t) {
        job.dest = { x: t.B.door.x, z: t.B.door.z, name: t.B.name.replace(/ \(.*\)/, '') + (t.open ? '' : t.depot ? ' 뒤편' : ' 뒷문') };
        job.pay = Math.round(job.pay * 1.3 / 1000) * 1000; job.deadline += Math.round(toMin(t.md) * 1.1); setWp();
        toast(`📞 "계획 변경. 거긴 냄새가 나. ${job.dest.name}으로 가." — 보수 ${fmtWon(job.pay)}로 올랐다`, 'gold'); Fx.sfx('call'); return;
      }
    }
    // 도착
    if (dd < 3.6 && va < 1.6) { deliver(); return; }
    const bar = Math.min(10, Math.round(job.sus * 10));
    hud(`<b>🌙 수상한 상자${job.dmg ? ' <span style="color:#ff8a7a">(금 감)</span>' : ''}</b> → ${job.dest.name} · ⏱ <b style="color:${left < 5 ? '#ff6a5a' : '#fff'}">${Math.ceil(left)}분</b> · 💰 ${fmtWon(Math.round(job.pay * (job.dmg ? 0.5 : 1)))}<br><span class="sus">👮 의심 <span class="tr"><i style="width:${bar * 10}%"></i></span></span>${Wd.chase ? ' <b style="color:#ff6a5a">🚨 추격 중</b>' : ''}`);
  };
  X.active = () => !!job;
  X.reset = () => { if (job) endJob(); if (uiOpen) closeUI(); offer = null; };   // 하루 새로 시작·불러오기
  X.job = () => job;   // 시험용
  return X;
})();
