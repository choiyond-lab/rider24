'use strict';
/* 라이더 24시 — 게임 본체: 주행·도보·주문·날씨·정비·사고 처리·수배·하루 진행 */

const Game = (function () {
  const { CURB, SEC_PER_MIN, DIST_SCALE, SW } = CFG;
  const G = { mode: 'title', clock: 0, offers: [], active: [], nextOffer: 3, navSel: null, keys: {}, oid: 1, mini: null, place: null, titleT: 0, accs: [], curAcc: null, route: null, routeT: 0, hornCd: 0, warnT: 0, page: 'nav', notif: null, wps: [], wpId: 1, gateWarnT: 0, camYaw: Math.PI / 4, camPitch: 0.9 };
  let S = null, D = null;
  const P = {
    x: 110, z: 560, yaw: 0, hx: 0, hz: 1, v: 0, vx: 0, vz: 0, steer: 0, onBike: false,
    bx: 0, bz: 0, byaw: 0, fallT: 0, slab: false, lastBump: null, gy: 0, bumpY: 0, bumpV: 0, shake: 0,
    nitroT: 0, nitroCd: 0, stallT: 0, footYaw: 0, lookYaw: 0, lookPitch: 0, jumpY: 0, jumpV: 0, accCd: 0, ramCd: 0, slipT: 0, walkT: 0, lat: 0,
    punchT: -1, punchSide: 1, punchHit: false, punchK: 0, combo: 0, comboT: 0, punchQ: false, fightT: 0, guard: false, guardK: 0, stagT: 0, redT: 0, wrongT: 0, wrongRecent: 0, wrongWarnT: 0, inX: false,
  };
  const Wd = { stars: 0, until: 0, evade: 0, cost: 0, chase: false, by: '' };
  const EYE = 1.1 * CFG.VSCALE / 0.8;   // 주행 시점 눈높이
  const PUNCH_DUR = 0.36, fighters = [], dashHands = { '-1': [], '1': [] }, dashBody = [], dashArms = {};
  let playerH = null;
  const PHONE_MOUNT = new THREE.Vector3(0.12, -0.17, -0.41), AX_Y = new THREE.Vector3(0, 1, 0), AX_X = new THREE.Vector3(1, 0, 0);
  let renderer, scene, camera, rig, hemi, sun, headlight, dash, dashShield, bikeMesh, footMesh, footBag, neon;
  const beams = [];

  /* ---------- 저장 ---------- */
  function newSave() {
    return {
      day: 1, money: 20000, bike: 'city100', owned: ['city100'], up: {},
      parts: { tire: 0.62, oil: 0.5, filter: 0.7, pad: 0.55, plug: 0.6, frame: 0.85 }, broken: {},
      fuel: 2.6, ratings: [5, 5, 5, 5, 5], history: [], total: 0,
      ins: { grade: 1, refund: 0, claims: 0, log: [] },
      inv: { gimbap: 1 }, tools: {}, skills: {}, tut: 0, regs: {}, rank: 0, workDays: 0,
      gear: { eq: Object.assign({}, GEAR_START), own: [] },
    };
  }
  // 저장 칸: 0 = 자동 저장(이어하기), 1~3 = 슬롯. 한 칸 = { v:2, at, meta, S, day }
  //  day = 하루 진행 중이면 시간·날씨·체력·오늘 기록·위치·진행 중 배달(packDay), 아침 출근 전·정산 뒤면 null
  const SLOTS = 3;
  const slotKey = n => n ? CFG.SAVE_KEY + '_slot' + n : CFG.SAVE_KEY;
  const inDay = () => !!(S && D && D.prem !== undefined && !D.over && G.mode !== 'title' && G.mode !== 'summary' && G.mode !== 'gameover');
  function snapshot() {
    const day = inDay() ? packDay() : null;
    let where = '';
    if (day) { const ne = World.nearestEdge(P.x, P.z, 60); where = (ne && ne.e.name) || ''; }
    return { v: 2, at: Date.now(), meta: { day: S.day, time: day ? D.time : null, money: S.money, where, active: day ? day.active.length : 0, weather: day ? D.weather : '' }, S, day };
  }
  function writeSlot(n) { try { localStorage.setItem(slotKey(n), JSON.stringify(snapshot())); return true; } catch (e) { return false; } }
  function readSlot(n) {
    try {
      const r = JSON.parse(localStorage.getItem(slotKey(n))); if (!r) return null;
      const snap = r.S ? r : { v: 1, at: 0, meta: { day: r.day, time: null, money: r.money }, S: r, day: null };   // 옛 저장(S만 있던 것)도 읽는다
      snap.S = fixSave(snap.S); return snap.S ? snap : null;
    } catch (e) { return null; }
  }
  // 타이틀 화면에선 저장하지 않는다 (불러오기 전 S 로 자동 저장 칸의 하루 진행을 지워 버리지 않게)
  function save() { if (G.mode === 'title') return; writeSlot(0); }
  function load() { const sn = readSlot(0); return sn ? sn.S : null; }
  function fixSave(s) {
    try {
      if (s && s.day && s.parts) {
        if (!s.ins) s.ins = { grade: 1, refund: 0, claims: 0, log: [] }; if (s.parts.frame == null) s.parts.frame = 0.85;
        if (!s.inv) s.inv = {};
        if (!s.tools) s.tools = {};
        if (!s.skills) s.skills = {}; if (s.rank == null) s.rank = 0; if (s.workDays == null) s.workDays = (s.history || []).filter(h => h.count > 0).length;   // 🏅 라이더 등급   // 👊 복싱장에서 배운 커맨드 기술 (duel.js)   // 🎒 설전 아이템 (argue.js)
        if (!s.regs) s.regs = {};
        if (!s.gear) s.gear = { eq: Object.assign({}, GEAR_START), own: [] };
        if (s.tut == null) s.tut = s.total > 30 ? TUT.findIndex(q => q.id === 'eat') : 0;   // 이미 많이 해 본 사람은 새 기능(가방·장거리·특별 의뢰)부터
        return s;
      }
    } catch (e) { /* 무시 */ }
    return null;
  }

  /* ---------- 파생 수치 ---------- */
  const bike = () => BIKES.find(b => b.id === S.bike) || BIKES[0];
  const up = id => S.up[id] || 0;
  function stats() {
    const b = bike(), e = up('engine');
    return {
      maxV: b.maxKmh / 3.6 * (1 + 0.08 * e), accel: b.accel * (1 + 0.10 * e) * (up('muffler') ? 1.12 : 1),
      brake: b.brake * (up('brake') ? 1.25 : 1), handling: b.handling * (S.broken.frame ? 0.72 : lerp(0.86, 1, S.parts.frame)), kmpl: b.kmpl * (1 - 0.05 * e),
      tank: b.tank, bag: Math.min(5, b.bag + up('bag')), wear: b.wear,   // 배달통은 가방 맨 윗줄 5칸까지
    };
  }
  const rating = () => { const r = S.ratings.slice(-20); return r.reduce((a, b) => a + b, 0) / r.length; };
  const manh = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);
  const toMin = meters => meters / 8.5 / SEC_PER_MIN;
  const km = meters => meters * DIST_SCALE / 1000;
  const r100 = v => Math.round(v / 100) * 100;
  const r1000 = v => Math.round(v / 1000) * 1000;
  const premium = () => r100(INS.BASE * S.ins.grade);
  const pick = a => a[Math.floor(Math.random() * a.length)];

  /* ---------- 초기화 ---------- */
  // 로딩 화면 단계 (index.html 의 window.Loading). 한 단계마다 화면을 한 번 그리고 넘어간다
  const loadStep = (text, p) => (window.Loading ? window.Loading.step(text, p) : Promise.resolve());
  async function init() {
    await loadStep('도시 짓는 중… (건물·도로·신호등·나무)', 0.56);
    const canvas = document.getElementById('c3d');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !window.TOUCH, powerPreference: 'high-performance' });   // 📱 휴대폰은 계단 현상 다듬기(안티에일리어싱) 끔 — 화면이 작아 티가 덜 나고 훨씬 가볍다
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.localClippingEnabled = true;
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x8ec5ee);
    scene.fog = new THREE.Fog(0x8ec5ee, 70, 200);
    camera = new THREE.PerspectiveCamera(74, 1, 0.1, 340);
    camera.rotation.order = 'YXZ';
    rig = new THREE.Group(); rig.rotation.order = 'YXZ'; scene.add(rig); rig.add(camera);
    hemi = new THREE.HemisphereLight(0xdfeeff, 0x6a6258, 2.2); scene.add(hemi);
    sun = new THREE.DirectionalLight(0xfff2dd, 2.0); sun.position.set(0.5, 1, 0.3); scene.add(sun);
    headlight = new THREE.SpotLight(0xfff0cc, 0, 70, 0.6, 0.5, 1.1);
    headlight.position.set(0, -0.3, 0); rig.add(headlight);
    headlight.target.position.set(0, -1.4, -12); rig.add(headlight.target);

    World.build(scene);
    // 카페(배달 음식점 중 '카페 온도' 지점들)도 들러서 먹을 것을 살 수 있다
    for (const r of World.restaurants) if (r.rest && r.rest.icon === '☕') World.places.push({ kind: 'cafe', x: r.door.x, z: r.door.z, r: 4, name: r.name, icon: '☕', b: r });
    await loadStep('오토바이·차량 준비 중…', 0.78);
    Fx.init(scene); Traffic.init(scene); Sky.init(scene);
    buildDash(); buildBike(); buildFoot(); buildBeams(); buildCookBars(); Market.initWorld(); Duel.initWorld(scene); buildFacMarks(); Secret.init(scene); Works.init(scene); Side.init(scene); Bug.init();
    Terrain.exempt(rig, scene);
    resize(); window.addEventListener('resize', resize);
    window.addEventListener('keydown', onKey); window.addEventListener('keyup', e => { G.keys[e.code] = false; });
    window.addEventListener('blur', () => { G.keys = {}; });
    // 주행 중 마우스를 움직이면 고개를 돌려 주변을 본다. 멈추면 1초 뒤 정면으로 돌아온다
    window.addEventListener('mousemove', e => {
      if (G.mode === 'home') { Home.look(e.movementX, e.movementY); return; }
      if (G.mode !== 'play') return;
      if (e.target && e.target.closest && e.target.closest('#phone')) return;
      if (!P.onBike) { G.camYaw -= e.movementX * 0.006; G.camPitch = clamp(G.camPitch + e.movementY * 0.004, -1.0, 1.3); return; }   // 0.12 아래로 내리면 카메라가 땅에 붙은 채 하늘을 올려다본다
      P.lookYaw = clamp(P.lookYaw - e.movementX * 0.0045, -1.85, 1.85);
      P.lookPitch = clamp(P.lookPitch - e.movementY * 0.0035, -1.2, 0.9);   // 아래로 69°까지 (내 몸·스쿠터가 보인다)
      G.lookIdle = 0;
    });
    renderer.domElement.addEventListener('mousedown', e => {
      if (G.mode === 'duel') { Duel.mouse(e.button); return; }
      if (G.mode !== 'play') return;
      if (e.button === 0) punch();
      else if (e.button === 2) P.guard = true;
    });
    window.addEventListener('mouseup', e => { if (e.button === 2) P.guard = false; });
    window.addEventListener('blur', () => { P.guard = false; });
    renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());
    renderer.domElement.addEventListener('wheel', e => { if (G.mode === 'home') { e.preventDefault(); Home.zoom(e.deltaY); } }, { passive: false });
    UI.init();
    UI.applySettings();
    S = load();
    Home.initWorld(scene);
    UI.title(!!S, S ? S.day : 1, slotInfo(0));
    P.x = World.home.door.x + World.home.door.nx * 4.6; P.z = World.home.door.z + World.home.door.nz * 4.6; P.onBike = false;
    D = { time: 12 * 60, weather: 'clear', st: {}, heat: 0 };
    await loadStep('차와 사람 배치하는 중…', 0.86);
    Traffic.fill(P, 0.5); Traffic.fillPeds(P, 30);
    await loadStep('화면 준비 중…', 0.94);
    requestAnimationFrame(frame);
  }
  // 설정: 그래픽 품질·사이드미러
  function applyGfx() {
    if (!renderer) return;
    const q = { low: 0.7, mid: 1, high: 1.5 }[UI.set.quality] || 1;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5) * q);
    resize();
    for (const m of mirrors) { m.glass.material.color.setHex(UI.set.mirrors ? 0xffffff : 0x55606a); if (!UI.set.mirrors) m.glass.material.map = null; else m.glass.material.map = m.rt.texture; m.glass.material.needsUpdate = true; }
  }
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    UI.resize && UI.resize();
  }
  const box = (w, h, d, color, x, y, z, parent, basic) => {
    const m = new THREE.Mesh(World.rboxGeo(w, h, d, { seg: 2, r: .6, b: .45 }), basic ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshLambertMaterial({ color }));   // 2026-11-27: 모서리가 둥근 상자
    m.position.set(x, y, z); parent.add(m); return m;
  };
  // 둥근 바퀴 (타이어·휠·허브, 굴대 = x)
  const dashWheel = (r, w) => { const g = new World.GB(); g.wheel(0, 0, 0, r, w, 32, [.06, .06, .07], [.72, .74, .78], 0); return g.build(); };
  function buildDash() {
    dash = new THREE.Group(); dash.position.set(0, -0.29, -0.4); dash.scale.setScalar(0.8); rig.add(dash);
    box(0.74, 0.03, 0.03, 0x18181a, 0, 0.06, 0, dash);                         // 핸들바
    box(0.12, 0.045, 0.045, 0x0c0c0c, -0.35, 0.06, 0, dash); box(0.12, 0.045, 0.045, 0x0c0c0c, 0.35, 0.06, 0, dash);
    dashHands[-1].push(tint(box(0.1, 0.06, 0.11, 0x3a3f46, -0.35, 0.085, 0.02, dash), 'glove')); dashHands[1].push(tint(box(0.1, 0.06, 0.11, 0x3a3f46, 0.35, 0.085, 0.02, dash), 'glove')); // 장갑
    box(0.014, 0.13, 0.014, 0x18181a, -0.4, 0.13, -0.06, dash); box(0.014, 0.13, 0.014, 0x18181a, 0.4, 0.13, -0.06, dash);
    buildMirrors();
    box(0.26, 0.08, 0.14, 0x0e0e10, 0, 0.0, -0.1, dash);                        // 계기판
    dashShield = box(0.46, 0.16, 0.06, 0x2ac1bc, 0, -0.1, -0.22, dash);         // 카울
    // 핸들 가운데 휴대폰 거치대
    box(0.03, 0.09, 0.03, 0x111111, 0, 0.1, -0.01, dash);
    box(0.16, 0.012, 0.03, 0x111111, 0, 0.145, -0.01, dash);
    // ---- 아래를 내려다볼 때 보이는 스쿠터 앞부분과 라이더 다리 (dash 좌표: 바닥 ≈ y -1.0, 앞 = -z) ----
    box(0.07, 0.3, 0.07, 0x18181a, 0, -0.08, -0.06, dash);                     // 조향축
    box(0.62, 0.66, 0.05, 0x2ac1bc, 0, -0.52, -0.2, dash);                      // 레그실드(바깥)
    box(0.56, 0.62, 0.02, 0x2b2e34, 0, -0.52, -0.17, dash);                     // 레그실드 안쪽 패널
    box(0.2, 0.08, 0.03, 0x1c1e22, 0, -0.3, -0.155, dash);                      // 수납함 덮개
    box(0.04, 0.04, 0.02, 0xd6dbe0, 0.14, -0.3, -0.15, dash);                   // 키 박스
    box(0.12, 0.05, 0.02, 0x8a6b2a, -0.14, -0.3, -0.155, dash);                 // 고리
    box(0.2, 0.08, 0.06, 0xfff4c8, 0, -0.2, -0.26, dash, true);                 // 전조등
    box(0.16, 0.06, 0.5, 0x2ac1bc, 0, -0.66, -0.5, dash);                       // 앞 펜더
    {
      const wh = new THREE.Mesh(dashWheel(0.3, 0.12), new THREE.MeshLambertMaterial({ vertexColors: true }));
      wh.position.set(0, -0.72, -0.52); dash.add(wh);
      box(0.04, 0.4, 0.04, 0x9aa0a8, -0.09, -0.62, -0.42, dash); box(0.04, 0.4, 0.04, 0x9aa0a8, 0.09, -0.62, -0.42, dash); // 포크
    }
    box(0.48, 0.05, 0.62, 0x2ac1bc, 0, -0.9, 0.16, dash);                       // 발판 차체
    box(0.42, 0.012, 0.56, 0x1e2024, 0, -0.87, 0.16, dash);                     // 고무 매트
    for (let k = 0; k < 6; k++) box(0.38, 0.008, 0.02, 0x34373d, 0, -0.862, -0.06 + k * 0.09, dash);   // 미끄럼 방지 줄
    box(0.36, 0.34, 0.3, 0x24262b, 0, -0.62, 0.66, dash);                       // 시트 아래 차체
    box(0.42, 0.1, 0.44, 0x111214, 0, -0.42, 0.74, dash);                       // 시트 앞부분
    // 라이더: 허벅지·정강이·신발, 팔뚝, 무릎 위 재킷 자락
    for (const sx of [-1, 1]) {
      tint(box(0.14, 0.14, 0.42, 0x2b3a55, sx * 0.14, -0.38, 0.41, dash), 'pants');   // 허벅지
      tint(box(0.13, 0.13, 0.13, 0x2b3a55, sx * 0.15, -0.4, 0.2, dash), 'pants');     // 무릎
      tint(box(0.12, 0.44, 0.13, 0x2b3a55, sx * 0.15, -0.63, 0.16, dash), 'shin');    // 정강이
      tint(box(0.13, 0.08, 0.26, 0x15161a, sx * 0.15, -0.84, 0.1, dash), 'shoe');     // 신발
      box(0.13, 0.02, 0.24, 0xe8e8e8, sx * 0.15, -0.875, 0.1, dash);            // 밑창
      const arm = tint(box(0.058, 0.058, 0.26, 0x4a5262, sx * 0.34, 0.05, 0.15, dash), 'fore'); // 팔뚝 (손목→팔꿈치)
      arm.rotation.set(0.3, -sx * 0.18, 0); dashHands[sx].push(arm);
      // 위팔 (어깨→팔꿈치, 핸들을 꺾거나 주먹을 뻗으면 팔꿈치를 따라 매 프레임 다시 잇는다)
      const ua = tint(new THREE.Mesh(World.rboxGeo(1, 1, 1, { seg: 3, r: 1, b: .2 }), new THREE.MeshLambertMaterial({ color: 0x2ac1bc })), 'shirt'); dash.add(ua);
      dashArms[sx] = { fore: arm, up: ua, sh: new THREE.Vector3(sx * 0.25, 0.04, 0.64) };
      tint(box(0.13, 0.1, 0.17, 0x2ac1bc, sx * 0.24, 0.03, 0.65, dash), 'shirt');      // 어깨
      box(0.05, 0.3, 0.012, 0xc87818, sx * 0.13, -0.06, 0.517, dash);                     // 배달 가방 멜빵
    }
    // 몸통: 재킷 (내려다보면 가슴·배가 보인다 — 눈은 가슴 앞면보다 조금 앞·위)
    tint(box(0.4, 0.16, 0.2, 0x2ac1bc, 0, -0.3, 0.6, dash), 'shirt');               // 재킷 아랫단
    tint(box(0.4, 0.14, 0.3, 0x2b3a55, 0, -0.38, 0.68, dash), 'pants');             // 골반 (시트 위)
    tint(box(0.42, 0.26, 0.24, 0x2ac1bc, 0, -0.22, 0.65, dash), 'shirt');           // 배
    tint(box(0.46, 0.22, 0.24, 0x2ac1bc, 0, -0.01, 0.64, dash), 'shirt');           // 가슴
    box(0.018, 0.44, 0.006, 0x16181c, 0, -0.13, 0.519, dash);                          // 지퍼
    tint(box(0.2, 0.05, 0.12, 0x2ac1bc, 0, 0.11, 0.66, dash), 'collar');             // 깃
    box(0.1, 0.05, 0.012, 0xffffff, -0.12, 0.02, 0.518, dash);                          // 가슴 로고
    // ---- 스쿠터 뒷부분 (옆·뒤로 내려다보면 보인다) ----
    box(0.42, 0.1, 0.5, 0x111214, 0, -0.42, 1.21, dash);                           // 시트 뒷부분
    box(0.46, 0.36, 1.0, 0x2ac1bc, 0, -0.66, 1.15, dash);                          // 뒤 차체 (카울)
    box(0.48, 0.04, 0.9, 0x1f9a96, 0, -0.5, 1.15, dash);                           // 카울 윗선
    for (const sx of [-1, 1]) { box(0.02, 0.1, 0.62, 0x2ac1bc, sx * 0.245, -0.94, 0.16, dash); box(0.06, 0.025, 0.1, 0x222428, sx * 0.27, -0.72, 0.98, dash); }   // 발판 옆 치마 · 뒷자리 발판
    {
      const rw = new THREE.Mesh(dashWheel(0.28, 0.13), new THREE.MeshLambertMaterial({ vertexColors: true }));
      rw.position.set(0, -0.74, 1.48); dash.add(rw);
      box(0.18, 0.05, 0.42, 0x1f9a96, 0, -0.43, 1.6, dash);                          // 뒤 펜더
    }
    box(0.22, 0.06, 0.04, 0xff3030, 0, -0.5, 1.66, dash, true);                     // 미등
    box(0.07, 0.07, 0.62, 0xa8adb4, 0.22, -0.82, 1.2, dash);                        // 머플러
    box(0.5, 0.03, 0.5, 0x222222, 0, -0.355, 1.74, dash);                           // 짐받이 (시트 뒤로 띄움)
    box(0.56, 0.48, 0.46, 0xf4f4f4, 0, -0.1, 1.74, dash);                           // 배달통
    box(0.57, 0.08, 0.47, 0xffa030, 0, -0.02, 1.74, dash);                          // 배달통 띠
    for (const s of [-1, 1]) for (const m of dashHands[s]) m.userData.b = m.position.clone();
    fitArms();
  }
  function tint(m, kind) { m.userData.tint = kind; dashBody.push(m); return m; }
  // 위팔: 어깨에서 팔뚝 뒤끝(팔꿈치)까지 상자를 늘여 잇는다
  const _el = new THREE.Vector3(), _d = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1);
  function fitArms() {
    for (const sx of [-1, 1]) {
      const A = dashArms[sx]; if (!A) continue;
      _el.set(0, 0, 0.13).applyEuler(A.fore.rotation).add(A.fore.position);
      _d.subVectors(A.sh, _el); const L = _d.length();
      A.up.position.copy(_el).addScaledVector(_d, 0.5);
      A.up.quaternion.setFromUnitVectors(_z, _d.normalize());
      A.up.scale.set(0.075, 0.075, L + 0.04);
    }
  }
  // 1인칭 몸 색을 입은 장비에 맞춘다 (반팔이면 팔뚝 맨살, 반바지면 정강이 맨살, 장갑 없으면 맨손)
  function dashRestyle(L) {
    const SK = 0xf0c8a8, shoe = L.shoe != null ? L.shoe : 0x15161a;
    for (const m of dashBody) {
      const k = m.userData.tint;
      const c = k === 'shirt' ? L.shirt : k === 'collar' ? L.shirt : k === 'pants' ? L.pants : k === 'shin' ? (L.leg === 'short' ? SK : L.pants)
        : k === 'shoe' ? shoe : k === 'fore' ? (L.sleeve === 'long' ? L.shirt : L.sleeve === 'toshi' ? (L.arm != null ? L.arm : 0xf0f0f0) : SK) : k === 'glove' ? (L.glove != null ? L.glove : SK) : null;
      if (c != null) m.material.color.setHex(c);
    }
  }
  // 사이드미러: 좌우 뒤쪽을 보는 카메라 영상을 좌우 반전해서 거울면에 입힌다
  const mirrors = [];
  let mirrorTurn = 0;
  function buildMirrors() {
    for (const side of [-1, 1]) {
      const rt = new THREE.WebGLRenderTarget(256, 160);
      rt.texture.colorSpace = THREE.SRGBColorSpace;
      const cam = new THREE.PerspectiveCamera(28, 256 / 160, 0.3, 150); cam.rotation.order = 'YXZ';
      const geo = new THREE.PlaneGeometry(0.15, 0.094);
      const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
      const glass = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: rt.texture, fog: false }));
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.168, 0.11, 0.02), new THREE.MeshLambertMaterial({ color: 0x15171a }));
      const g = new THREE.Group();
      g.add(frame); glass.position.z = 0.011; g.add(glass);
      g.position.set(side * 0.44, 0.245, -0.06); g.rotation.set(0.05, -side * 0.22, 0);
      dash.add(g);
      mirrors.push({ side, rt, cam, glass });
    }
  }
  function renderMirrors() {
    const m = mirrors[mirrorTurn = 1 - mirrorTurn];     // 한 프레임에 한쪽씩 번갈아 갱신
    const rx = -P.hz, rz = P.hx, s = m.side;              // 오토바이 기준 오른쪽 방향
    m.cam.position.set(P.x + rx * s * 0.6 - P.hx * 0.2, rig.position.y - 0.08, P.z + rz * s * 0.6 - P.hz * 0.2);
    m.cam.rotation.set(-0.05, P.yaw + s * 0.5, 0);   // 정면 뒤에서 바깥쪽으로 약 29° → 각자 자기 쪽 후방만
    dash.visible = false;
    renderer.setRenderTarget(m.rt); renderer.render(scene, m.cam); renderer.setRenderTarget(null);
    dash.visible = true;
  }
  function buildBike() {
    // 2026-11-27: 상자 → 둥근 부품을 한 도형으로 합친 스쿠터 (둥근 바퀴·휠, 레그실드·카울 곡면). 앞 = +z
    bikeMesh = new THREE.Group();
    const g = new World.GB(), C = h => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
    const TEAL = C(0x2ac1bc), TEAL2 = C(0x1f9a96), DK = [.07, .07, .08], TIRE = [.06, .06, .07], RIM = [.72, .74, .78], MET = [.62, .64, .68];
    const R = (x0, y0, z0, x1, y1, z1, c, o) => g.rbox(x0, y0, z0, x1, y1, z1, c, Object.assign({ seg: 3, r: .7, b: .5, bottom: true }, o));
    g.wheel(0, .3, .68, .3, .13, 28, TIRE, RIM, 0); g.wheel(0, .3, -.68, .3, .14, 28, TIRE, RIM, 0);   // 앞·뒤 바퀴
    R(-.2, .3, -.32, .2, .44, .46, TEAL, { r: .5 });                                   // 발판 차체
    R(-.185, .44, -.3, .185, .455, .42, [.12, .13, .15], { seg: 2, r: .4, b: .2 });       // 고무 매트
    R(-.25, .38, .4, .25, 1.0, .6, TEAL, { r: .75 });                                   // 레그실드
    R(-.1, .56, .48, .1, .66, .98, TEAL2, { r: .9 });                                   // 앞 펜더
    for (const s of [-1, 1]) R(s * .075 - .022, .3, .64, s * .075 + .022, .98, .7, MET, { seg: 2, r: 1, b: .3 });   // 포크
    R(-.05, .92, .46, .05, 1.1, .58, DK, { seg: 2, r: 1 });                            // 조향축
    R(-.37, 1.04, .5, .37, 1.1, .56, DK, { seg: 2, r: 1, b: .3 });                     // 핸들바
    for (const s of [-1, 1]) R(s * .37 - .07, 1.03, .49, s * .37 + .07, 1.11, .57, [.03, .03, .03], { seg: 2, r: 1 });   // 손잡이
    R(-.16, .95, .56, .16, 1.06, .7, TEAL, { r: .8 });                                  // 앞 카울
    R(-.08, .94, .66, .08, 1.02, .72, [1.3, 1.3, 1.1], { seg: 2, r: .8 });              // 전조등
    R(-.21, .42, -1.02, .21, .86, -.22, TEAL, { seg: 4, r: .85, b: .6 });                // 뒤 카울
    R(-.17, .84, -.74, .17, .96, -.06, [.08, .08, .09], { seg: 4, r: .85, b: .7 });      // 시트
    R(-.1, .58, -1.1, .1, .66, -.8, TEAL2, { r: .9 });                                  // 뒤 펜더
    R(-.1, .7, -1.05, .1, .76, -1.01, [1.3, .15, .12], { seg: 2 });                    // 미등
    R(.17, .22, -1.02, .28, .34, -.42, MET, { seg: 3, r: 1 });                          // 머플러
    R(-.25, .82, -1.3, .25, .86, -.78, [.15, .15, .16], { seg: 1, r: .2, b: .3 });      // 짐받이 (시트 뒤)
    R(-.28, .86, -1.36, .28, 1.38, -.84, [.96, .96, .96], { seg: 2, r: .25, b: .25 });     // 배달통 (시트와 띄워 뒤쪽에)
    R(-.285, 1.29, -1.365, .285, 1.36, -.835, C(0xffa030), { seg: 2, r: .25, b: .2 });  // 배달통 띠
    bikeMesh.add(new THREE.Mesh(g.build(), new THREE.MeshLambertMaterial({ vertexColors: true })));
    neon = new THREE.PointLight(0xb040ff, 0, 7, 1.5); neon.position.set(0, 0.25, 0); bikeMesh.add(neon);
    bikeMesh.scale.setScalar(CFG.VSCALE); bikeMesh.visible = false; scene.add(bikeMesh);
  }
  function buildFoot() {
    playerH = Human.build({ shirt: 0x2ac1bc, pants: 0x2a2f3a, helmet: 0x18181a });
    footMesh = playerH.root;
    footBag = box(0.44, 0.4, 0.3, 0xffa030, 0, 0.27, -0.29, playerH.nodes[1]);   // 등에 멘 배달 가방
    footMesh.scale.setScalar(CFG.HSCALE); footMesh.visible = false; scene.add(footMesh);
  }
  function buildBeams() {
    for (let i = 0; i < 6; i++) {
      const g = new THREE.Group();
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 46, 16, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xff9a3a, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      cyl.position.y = 23;
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 2.3, 24), new THREE.MeshBasicMaterial({ color: 0xff9a3a, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = CURB + 0.05;
      g.add(cyl, ring); g.visible = false; scene.add(g);
      beams.push({ g, cyl, ring });
    }
  }

  /* ---------- 이용할 수 있는 시설 문 앞: 늘 빛나는 연두색 원 (2026-11-24) ----------
     배달 마커(픽업 주황·배달 하늘색)와 헷갈리지 않게 연두색, 집 매물은 금색. 가까운 것만 보인다 */
  const FAC_COL = 0x7dff5a, SALE_COL = 0xffc23a;
  const facMarks = [];
  function buildFacMarks() {
    const c = document.createElement('canvas'); c.width = 4; c.height = 64; const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = gr; g.fillRect(0, 0, 4, 64);
    const fadeTex = new THREE.CanvasTexture(c);
    for (const p of World.places) {
      if (!p.r || p.kind === 'police') continue;
      const R = p.kind === 'gas' ? 2.4 : 1.15, grp = new THREE.Group();
      const mk = col => new THREE.MeshBasicMaterial({ color: col, transparent: true, depthWrite: false, side: THREE.DoubleSide });
      const ring = new THREE.Mesh(new THREE.RingGeometry(R * 0.78, R, 32), mk(FAC_COL)); ring.rotation.x = -Math.PI / 2; ring.position.y = CURB + 0.06;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(R * 0.78, 32), mk(FAC_COL)); disc.rotation.x = -Math.PI / 2; disc.position.y = CURB + 0.05;
      const glow = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 1.6, 24, 1, true), new THREE.MeshBasicMaterial({ color: FAC_COL, alphaMap: fadeTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      glow.position.y = CURB + 0.8;
      grp.add(disc, ring, glow); grp.position.set(p.x, 0, p.z); grp.visible = false; scene.add(grp);
      facMarks.push({ p, grp, ring, disc, glow, ph: Math.random() * 6 });
    }
  }
  function updateFacMarks() {
    const show = G.mode !== 'home' && G.mode !== 'title';
    for (const m of facMarks) {
      const d = Math.hypot(m.p.x - P.x, m.p.z - P.z), on = show && d < 140;
      m.grp.visible = on; if (!on) continue;
      const col = m.p.kind === 'house' && m.p.icon === '🏷' ? SALE_COL : FAC_COL;
      m.ring.material.color.setHex(col); m.disc.material.color.setHex(col); m.glow.material.color.setHex(col);
      const k = 0.5 + 0.5 * Math.sin(G.clock * 2.6 + m.ph), near = d < (m.p.r || 3) ? 1 : 0;
      m.ring.material.opacity = 0.65 + 0.3 * k; m.disc.material.opacity = 0.12 + 0.08 * k + near * 0.12;
      m.glow.material.opacity = (0.22 + 0.18 * k) * (G.night ? 1 + G.night * 0.6 : 1);
      const s = 1 + 0.06 * k; m.ring.scale.set(s, s, 1);
    }
  }

  /* ---------- 하루 시작 ---------- */
  function makeCheckpoints() {
    const cands = World.edges.filter(e => e.t !== 'C' && e.len > 60 && !e.oneway);
    const out = [];
    const specs = [{ name: '검문', start: CFG.DAY_START, end: CFG.DAY_END }, { name: '음주단속', start: 20 * 60, end: CFG.DAY_END }];
    for (const sp of specs) {
      const e = pick(cands), s = Math.random() < 0.5 ? 1 : -1, A = World.ept(e, e.len / 2), B = World.ept(e, e.len / 2 + 3);
      const rx = -A[3], rz = A[2];   // 간선 방향 기준 오른쪽
      const at = (Q, lat) => [Q[0] + rx * lat, Q[1] + rz * lat];
      const [cx, cz] = at(A, s * (e.hw + SW * 0.5)), [ox, oz] = at(A, s * (e.hw - 0.35)), [px, pz] = at(B, s * (e.hw + 0.6));
      out.push({ name: sp.name, start: sp.start, end: sp.end, cx, cz, ox, oz, px, pz, hx: A[2], hz: A[3], nx: -rx * s, nz: -rz * s, road: e.name || '골목', seen: false });
    }
    return out;
  }
  // 하루 행사(마라톤·집회): 저장해 둔 번호(D.evId)로 다시 만들 수 있게 목록으로 둔다
  const DAY_EVENTS = [
    () => Object.assign({ kind: 'marathon', name: '도심 마라톤', where: '은하대로 버들역~언덕역', start: 10 * 60, end: 12.5 * 60 }, World.roadRun('은하대로', (x, z) => x > 150 && x < 760)),
    () => Object.assign({ kind: 'marathon', name: '도심 마라톤', where: '중앙로 북쪽 끝~은하천', start: 10 * 60, end: 12.5 * 60 }, World.roadRun('중앙로', (x, z) => z > 40 && z < 600)),
    () => Object.assign({ kind: 'protest', name: '도심 집회·시위', where: '은하역 일대 중앙로', start: 14 * 60, end: 17 * 60 }, World.roadRun('중앙로', (x, z) => z > 200 && z < 520)),
    () => Object.assign({ kind: 'protest', name: '도심 집회·시위', where: '은하역~언덕역 은하대로', start: 14 * 60, end: 17 * 60 }, World.roadRun('은하대로', (x, z) => x > 380 && x < 720)),
  ];
  function startDay() {
    const day = S.day;
    let weather = 'clear', evId = -1;
    if (day === 3) weather = 'rain';
    else if (day > 3) { const r = Math.random(); weather = r < 0.42 ? 'clear' : r < 0.67 ? 'rain' : r < 0.80 ? 'snow' : 'heat'; }
    if (day === 2 || (day > 2 && Math.random() < 0.5)) {
      if (day === 2 || Math.random() < 0.5) evId = Math.random() < 0.5 ? 0 : 1;
      else evId = Math.random() < 0.5 ? 2 : 3;
    }
    const prem = premium();
    D = {
      time: CFG.DAY_START, weather, event: evId >= 0 ? DAY_EVENTS[evId]() : null, evId, eventOn: false, heat: 0, heatWarn: 0, prem, hp: 100, hpWarn: 0,
      cps: makeCheckpoints(), cpOn: '', spec: planSpecials(), buffUntil: 0, combo: 0,
      st: { count: 0, income: 0, base: 0, surge: 0, wbonus: 0, tips: 0, accIn: 0, spend: { fuel: 0, repair: 0, fine: 0, ins: prem, acc: 0, etc: 0 }, dist: 0, acc: 0, falls: 0, fingers: 0, failed: 0, hitrun: 0, stars: [], hourly: new Array(24).fill(0), mins: [], accLog: [], comboB: 0, bestCombo: 0, ask: 0 },
    };
    S.money -= prem;
    enterDay(null);
  }
  // 하루 화면을 차린다. day = 저장해 둔 하루 진행(시간·위치·진행 중 배달)이면 그 자리에서 이어서, 없으면 아침 우리집 앞에서
  function enterDay(day) {
    clearFights();
    G.offers = []; G.active = []; G.nextOffer = 3; G.navSel = null; G.mini = null; G.accs = []; G.curAcc = null; G.route = null; G.notif = null; G.page = 'nav'; G.wps = [];
    Traffic.owners.length = 0;
    Object.assign(Wd, { stars: 0, until: 0, evade: 0, cost: 0, chase: false, by: '' });
    Traffic.removePolice(); Traffic.setClosure(null); Traffic.setCheckpoints([]);
    Secret.reset(); Side.reset();
    resetPicnics();
    if (day) unpackDay(day); else placeAtStart();
    applyLook(); Home.refresh();
    P.v = P.vx = P.vz = 0; P.steer = 0; P.fallT = 0; P.nitroT = 0; P.nitroCd = 0; P.stallT = 0; P.shake = 0;
    if (!day) P.onBike = true;
    P.lookYaw = 0; P.lookPitch = 0;
    if (!D.works) D.works = Works.plan();   // 🚧 오늘의 도로 공사 1~4곳 (works.js)
    Works.build(D.works);
    const weather = D.weather;
    Fx.setWeather(weather);
    const gcol = { clear: [0x3b3e44, 0x9b9b96], rain: [0x26292f, 0x77797b], snow: [0xaab2bb, 0xe2e7ec], heat: [0x47484a, 0xaaa69c] }[weather];
    World.mats.ground.color.setHex(gcol[0]); World.mats.slab.color.setHex(gcol[1]);
    World.mats.crown.color.setHex(weather === 'snow' ? 0xd8e4e0 : 0x3f7a3a);
    Traffic.fill(P, trafficAt(D.time)); Traffic.fillPeds(P, 30);
    updateCheckpoints();
    updateSky(); updateCamera(0.016);
    if (day) {
      saveCheckpoint('불러온 곳');
      UI.close(); UI.mini(); G.routeT = 0; G.mode = 'play';
      const lost = day.lostN ? ` · 저장되지 않는 특별 의뢰 ${day.lostN}건은 취소됐다(별점 영향 없음)` : '';
      UI.toast(`💾 ${S.day}일차 ${fmtTime(D.time)} — 저장한 곳에서 이어서 시작${G.active.length ? ` · 진행 중 배달 ${G.active.length}건` : ''}${lost}`, 'good');
      return;
    }
    saveCheckpoint('출근길 (우리집 앞)');
    G.mode = 'modal';
    UI.brief();
    if (Works.zones().length) setTimeout(() => UI.toast(`🚧 오늘 도로 공사 ${Works.zones().length}곳: ${Works.zones().map(z => z.name).join(' · ')} — 통행 금지, 내비가 돌아간다 (지도에 🚧)`, 'bad'), 1200);
  }

  /* ---------- 입력 ---------- */
  function onKey(e) {
    if (Bug.uiOpen()) { Bug.key(e); return; }
    if (e.code === 'F9') { e.preventDefault(); Bug.open(); return; }
    if (e.repeat) { if (e.code === 'Tab' || e.code === 'Space') e.preventDefault(); return; }
    Fx.initAudio();
    G.keys[e.code] = true;
    if (e.code === 'Tab' || e.code === 'Space' || e.code === 'Backspace') e.preventDefault();
    if (G.mode === 'duel') { Duel.key(e.code); return; }   // 👊 맞짱 (duel.js)
    if (e.code === 'KeyK') { UI.toast(UI.toggleSound() ? '🔇 소리 끔' : '🔊 소리 켬'); return; }
    if (Home.uiOpen()) { Home.key(e.code); return; }
    if (Secret.uiOpen()) { Secret.key(e.code); return; }
    if (Side.uiOpen()) { Side.key(e.code); return; }
    if (Argue.uiOpen()) { Argue.key(e.code); return; }
    if (typeof AccUI !== 'undefined' && AccUI.isOpen()) { AccUI.key(e.code); return; }   // 🚨 사고 처리 화면 (acc.js)
    if (G.mode === 'home') { if (e.code !== 'Tab') Home.key(e.code); return; }
    if (G.mode === 'gameover') { if (e.code === 'Enter') UI.primary(); return; }
    if (G.mode === 'map') {
      if (e.code === 'KeyM' || e.code === 'Escape' || e.code === 'Tab') toggleMap();
      else if (e.code === 'KeyC' || e.code === 'Delete') { clearWps(); UI.mapChanged(); }
      return;
    }
    if (G.mode === 'stairs') { if (e.code === 'Space') stairPress(); return; }
    if (G.mode === 'photo') { if (e.code === 'Space') photoShoot(); return; }
    if (G.mode === 'rest') { if (e.code !== 'Tab') Rest.key(e.code); return; }
    if (G.mode === 'door') { const d = /^(Digit|Numpad)([12])$/.exec(e.code); if (d) doorChoose(+d[2] - 1); else if (e.code === 'Space' || e.code === 'Enter') doorNext(); return; }
    if (G.mode === 'modal') { if (e.code === 'Escape' || e.code === 'Tab') UI.tryClose(); else if (e.code === 'Enter') UI.primary(); return; }
    if (G.mode !== 'play') return;
    const dg = /^(Digit|Numpad)([1-7])$/.exec(e.code);   // 가방 음식 1~7
    if (dg) { eatFood(+dg[2] - 1); return; }
    switch (e.code) {
      case 'KeyE': interact(); break;
      case 'KeyF': service(); break;
      case 'KeyZ': cycleNav(); break;
      case 'KeyR': emergency(); break;
      case 'KeyM': toggleMap(); break;
      case 'KeyQ': horn(); break;
      case 'KeyY': case 'Enter': { const o = notifOffer() || (G.page === 'orders' && G.offers[0]); if (o) acceptId(o.id); break; }
      case 'KeyN': case 'Backspace': { const o = notifOffer() || (G.page === 'orders' && G.offers[0]); if (o) rejectId(o.id); break; }
      case 'KeyO': setPage(G.page === 'orders' ? 'nav' : 'orders'); break;
      case 'Tab': toggleMap(); break;
      case 'ShiftLeft': case 'ShiftRight': nitro(); break;
      case 'Space':
        if (!P.onBike) { if (P.jumpY <= 0 && P.jumpV <= 0) { P.jumpV = 5.4; hurt(0.3, '점프'); Fx.sfx('step'); } break; }
        if (P.onBike && P.v > 8) { wearPart('pad', 0.012 * (up('brake') ? 0.7 : 1)); tryBreak('pad', 0.18); }
        break;
    }
  }
  function toggleMap() {
    if (G.mode === 'map') { G.mode = 'play'; UI.bigMap(false); }
    else if (G.mode === 'play') { G.mode = 'map'; G.keys = {}; refreshRoute(); UI.bigMap(true); questEvent('map'); }
  }
  function horn() {
    if (!P.onBike || G.hornCd > 0) return;
    G.hornCd = 0.5; Fx.sfx('beep');
    Traffic.horn(P);
  }

  /* ---------- 체력 ---------- */
  function healHp(v) { D.hp = Math.min(100, D.hp + v); if (D.hp > 35) D.hpWarn = 0; }
  function hurt(v, why) {
    if (!D || D.hp <= 0 || G.mode === 'gameover' || G.mode === 'summary') return;
    D.hp = Math.max(0, D.hp - v);
    if (D.hp <= 30 && D.hpWarn < 1) { D.hpWarn = 1; UI.toast('🥱 체력이 얼마 안 남았다… 편의점에서 자양강장제를 마시자', 'bad'); Fx.sfx('alert'); }
    if (D.hp <= 12 && D.hpWarn < 2) { D.hpWarn = 2; UI.warn('체력 위험!'); }
    if (D.hp <= 0) gameOver(why);
  }
  // 시간이 흐르며 지치고, 걷기·달리기·폭염은 더 지친다
  // (2026-11-20 완화: 시간·걷기·계단·사고로 줄어드는 양을 약 35% 줄이고, 편의점 회복을 늘림)
  function drainHp(dt) {
    let r = 0.016;
    if (!P.onBike && P.walking) r += P.sprint ? 0.15 : 0.05;   // 전력질주는 천천히 지친다
    if (D.weather === 'heat') r += 0.14;
    else if (D.weather === 'snow' || D.weather === 'rain') r += 0.02;
    if (D.buffUntil && D.time < D.buffUntil) r *= 0.55;   // 커피·에너지드링크: 한동안 덜 지친다
    hurt(r * dt, D.weather === 'heat' ? '폭염' : '과로');
  }
  // 체크포인트: 출근할 때, 시설(편의점·주유소·센터·집)을 이용할 때 자동 저장
  // 하루 시작 자리: 우리집(지금 사는 집) 앞 길에서 오토바이를 타고 출발한다 (2026-11-24 — 예전엔 중앙로 다리 위)
  // 고급 단지는 오토바이가 못 들어가니 단지 정문 앞 길에서. 문에서 가장 가까운 땅 위 길의 바깥 차로에 길 방향으로 선다
  function placeAtStart() {
    const hid = S && S.house ? S.house.cur : 'villa1', h = (World.houses || []).find(q => q.id === hid), B = h ? h.B : World.home;
    const gt = B.lux && B.gate ? B.gate : null, tx = gt ? gt.fx : B.door.x, tz = gt ? gt.fz : B.door.z;
    const ne = World.nearestEdge(tx, tz, 80, e => !e.deck && !e.under && !e.ys && !e.path);
    P.up = false; P.upE = null; P.lvl = 0;
    if (!ne) {   // 길을 못 찾으면 문 앞
      const d = B.door;
      P.x = d.x + d.nx * 4.6; P.z = d.z + d.nz * 4.6; P.hx = -d.nz; P.hz = d.nx;
    } else {
      const e = ne.e, u = Math.max(4, Math.min(e.len - 4, ne.u)), A = World.ept(e, u);
      // 집 쪽 차로에 선다 (집이 길 왼쪽이면 반대 방향으로)
      const side = (tx - A[0]) * -A[3] + (tz - A[1]) * A[2];   // + 면 간선 방향의 오른쪽 (우측통행 바깥 차로 쪽)
      const dir = e.oneway ? e.oneway : side > 0 ? 1 : -1;
      const hx = A[2] * dir, hz = A[3] * dir, off = e.oneway ? 0 : e.lanes[e.lanes.length - 1];
      P.x = A[0] - hz * off; P.z = A[1] + hx * off; P.hx = hx; P.hz = hz;
    }
    P.yaw = Math.atan2(P.hx, P.hz);
    P.ySurf = Terrain.h(P.x, P.z);
    P.slab = World.onSlab(P.x, P.z); P.gy = P.slab ? CURB : 0;
  }
  /* ---------- 하루 진행 저장 (자동 저장·슬롯) ---------- */
  // 진행 중 배달: 음식점·배달지는 지도 목록 번호로. 특별 의뢰(퀵·손님 태우기)는 그때그때 만든 자리라 저장하지 않는다
  const OREF = ['rest', 'dest', 'cust', 'fig'];
  function packOrder(o) {
    if (o.special) return null;
    const ri = World.restaurants.indexOf(o.rest); if (ri < 0) return null;
    let dest;
    if (o.dest.picnic) { const pi = World.picnicSpots.indexOf(o.dest.spot); if (pi < 0) return null; dest = { pic: pi }; }
    else { const ci = World.customers.indexOf(o.dest); if (ci < 0) return null; dest = { ci }; }
    const q = { rest: ri, dest, cust: o.cust || null };
    for (const k in o) if (!OREF.includes(k) && (o[k] === null || typeof o[k] !== 'object')) q[k] = o[k];
    return q;
  }
  function unpackOrder(q) {
    const rest = World.restaurants[q.rest]; if (!rest) return null;
    const dest = q.dest.pic != null ? (World.picnicSpots[q.dest.pic] ? picnicDestAt(World.picnicSpots[q.dest.pic]) : null) : World.customers[q.dest.ci];
    if (!dest) return null;
    const o = Object.assign({}, q, { rest, dest });
    if (q.cust) o.cust = S.regs[q.cust.key] || q.cust; else delete o.cust;
    return o;
  }
  function packDay() {
    const d = {}; for (const k in D) if (k !== 'event') d[k] = D[k];
    d.eventOn = false; d.cpOn = '';
    const all = G.active.map(packOrder), active = all.filter(Boolean);
    return {
      D: d,
      P: { x: P.x, z: P.z, yaw: P.yaw, onBike: P.onBike, bx: P.bx, bz: P.bz, byaw: P.byaw, bLift: P.bLift || 0, footYaw: P.footYaw || 0 },
      lev: { up: !!P.up, e: P.upE ? P.upE.id : -1, y: P.ySurf, lvl: P.lvl || 0 },
      Wd: { stars: Wd.stars, until: Wd.until, cost: Wd.cost, by: Wd.by },
      oid: G.oid, wps: G.wps.filter(w => !(w.name || '').startsWith('❗') && !(w.name || '').startsWith('🌙')), wpId: G.wpId, active, lostN: all.length - active.length,
    };
  }
  function unpackDay(day) {
    D = Object.assign({}, day.D);
    D.event = D.evId >= 0 ? DAY_EVENTS[D.evId]() : null; D.eventOn = false; D.cpOn = '';   // 행사 통제는 시간에 맞춰 다시 걸린다
    if (!D.cps) D.cps = makeCheckpoints();
    Object.assign(P, day.P);
    P.hx = Math.sin(P.yaw); P.hz = Math.cos(P.yaw);
    if (day.lev && day.lev.up && World.edges[day.lev.e]) { P.up = true; P.upE = World.edges[day.lev.e]; P.ySurf = day.lev.y; P.lvl = day.lev.lvl; P.slab = false; }
    else { P.up = false; P.upE = null; P.ySurf = Terrain.h(P.x, P.z); P.lvl = 0; P.slab = World.onSlab(P.x, P.z); }
    P.gy = P.slab ? CURB : 0;
    World.elevate(P, 0.3);
    Object.assign(Wd, day.Wd || {}, { chase: false, evade: 0 });
    G.oid = Math.max(G.oid, day.oid || 1); G.wps = day.wps || []; G.wpId = Math.max(G.wpId, day.wpId || 1);
    G.active = (day.active || []).map(unpackOrder).filter(Boolean);
  }
  // 슬롯에 저장할 수 없는 때 (그 순간 상황을 다 담을 수 없어서)
  function saveBlock() {
    if (!inDay()) return '하루 일과 중에만 저장할 수 있다';
    if (Wd.chase) return '🚨 경찰에게 쫓기는 중에는 저장할 수 없다';
    if (Secret.active()) return '🌙 수상한 상자를 들고는 저장할 수 없다';
    if (Side.active()) return '❗ 특수 퀘스트 진행 중에는 저장할 수 없다';
    if (Duel.active()) return '👊 맞짱 중에는 저장할 수 없다';
    if (G.accs.some(a => !a.leaving)) return '💥 사고 처리 중에는 저장할 수 없다';
    if (fighters.length) return '👊 싸우는 중에는 저장할 수 없다';
    return '';
  }
  function slotInfo(n) { const sn = readSlot(n); return sn ? Object.assign({ at: sn.at, inDay: !!sn.day }, sn.meta || {}) : null; }
  function loadSlot(n) {
    const sn = readSlot(n); if (!sn) { UI.toast('비어 있는 칸이다', 'bad'); return false; }
    if (G.mode === 'map') UI.bigMap(false);
    UI.close(); UI.hideTitle(); G.keys = {};
    S = sn.S;
    if (sn.day) enterDay(sn.day); else startDay();
    UI.fade();
    return true;
  }
  function saveCheckpoint(label) {
    G.cp = {
      label, time: D.time,
      S: JSON.stringify(S),
      D: JSON.stringify({ time: D.time, heat: D.heat, hp: D.hp, st: D.st, eventOn: D.eventOn }),
      Wd: JSON.stringify(Wd),
      P: { x: P.x, z: P.z, yaw: P.yaw, onBike: P.onBike, bx: P.bx, bz: P.bz, byaw: P.byaw },
      lev: { up: !!P.up, e: P.upE ? P.upE.id : -1, y: P.ySurf, lvl: P.lvl || 0 },   // 다리·고가 위였으면 높이도
    };
  }
  function gameOver(why) {
    clearFights();
    G.mode = 'gameover'; G.keys = {}; P.v = P.vx = P.vz = 0;
    G.overWhy = why || '과로';
    Fx.engine(0, false, false); Fx.siren(false, 0); Fx.sfx('crash');
    UI.bigMap(false); UI.gameOver();
  }
  function wakeAtHospital() {
    const hosp = World.places.filter(p => p.kind === 'hospital').sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z))[0], hb = hosp.b, d = hb.door;   // 가장 가까운 병원
    const failed = G.active.length;
    failAll('쓰러져서');
    G.offers = []; G.notif = null; G.mini = null; UI.mini();
    // 남은 사고는 보험으로 정리
    let accN = 0;
    for (const a of G.accs.slice()) if (!a.leaving) { resolveAcc(a, 'ins'); accN++; }
    G.curAcc = null;
    if (Wd.chase) { Wd.chase = false; Traffic.removePolice(); }
    const bill = 40000;
    S.money -= bill; D.st.spend.etc += bill; D.time += 120; D.hp = 70; D.hpWarn = 0; D.heat = 0; D.heatWarn = 0;
    // 병원 앞에서 깨어나고, 오토바이는 견인되어 병원 앞에 있다
    P.onBike = false; P.x = d.x + d.nx * 1.5; P.z = d.z + d.nz * 1.5; P.footYaw = Math.atan2(d.nx, d.nz);
    P.bLift = 0; P.bx = d.x + d.nx * 5 - d.nz * 3; P.bz = d.z + d.nz * 5 + d.nx * 3; P.byaw = Math.atan2(-d.nz, d.nx);
    Object.assign(P, { v: 0, vx: 0, vz: 0, fallT: 0, nitroT: 0, stallT: 0, shake: 0, steer: 0, accCd: 3, jumpY: 0, jumpV: 0 });
    P.slab = World.onSlab(P.x, P.z);
    Traffic.fill(P, trafficAt(D.time)); Traffic.fillPeds(P, 30);
    UI.close(); G.routeT = 0; G.mode = 'play';
    UI.toast(`🏥 ${hosp.name}에서 깨어났다 — 2시간 지남 · 병원비 ${fmtWon(bill)}${failed ? ` · 진행 중이던 ${failed}건 실패` : ''}${accN ? ` · 사고 ${accN}건 보험 처리` : ''}`, 'bad');
    save();
  }
  function restoreCheckpoint() {
    const cp = G.cp; if (!cp) return;
    S = JSON.parse(cp.S);
    const d = JSON.parse(cp.D);
    D.time = d.time; D.heat = d.heat; D.st = d.st; D.hp = Math.max(60, d.hp); D.hpWarn = 0; D.heatWarn = 0;
    if (D.eventOn !== d.eventOn) { D.eventOn = d.eventOn; Traffic.setClosure(d.eventOn ? D.event : null); }
    Object.assign(Wd, JSON.parse(cp.Wd)); Wd.chase = false;
    Traffic.removePolice();
    G.offers = []; G.active = []; G.notif = null; G.mini = null; G.accs = []; G.curAcc = null; G.wps = [];
    Traffic.owners.length = 0;
    Object.assign(P, cp.P, { v: 0, vx: 0, vz: 0, fallT: 0, nitroT: 0, stallT: 0, shake: 0, steer: 0, accCd: 3 });
    P.hx = Math.sin(P.yaw); P.hz = Math.cos(P.yaw); P.slab = World.onSlab(P.x, P.z);
    if (cp.lev && cp.lev.up && World.edges[cp.lev.e]) { P.up = true; P.upE = World.edges[cp.lev.e]; P.ySurf = cp.lev.y; P.lvl = cp.lev.lvl; P.slab = false; }
    else { P.up = false; P.upE = null; P.ySurf = Terrain.h(P.x, P.z); P.lvl = 0; }
    World.elevate(P, 0.3);
    Traffic.fill(P, trafficAt(D.time)); Traffic.fillPeds(P, 30);
    UI.mini(); UI.close(); G.routeT = 0;
    G.mode = 'play';
    UI.toast(`🏥 ${cp.label}에서 다시 시작 (${fmtTime(cp.time)}) — 그 뒤의 배달·수입은 사라졌다`, 'bad');
    save();
  }

  /* ---------- 소모품 ---------- */
  // 소모품이 닳는 속도 (1 = 처음 값). 2026-11-19: 너무 빨리 닳아서 0.6배로
  const WEAR_MUL = 0.4;   // 2026-11-20: 0.6 → 0.4 (더 더디게)
  function wearPart(id, amt) { S.parts[id] = Math.max(0, S.parts[id] - amt * bike().wear * WEAR_MUL); if (S.parts[id] <= 0) breakPart(id); }
  function tryBreak(id, p) {
    if (S.broken[id]) return;
    const c = S.parts[id];
    if (Math.random() < p * (0.02 + Math.pow(1 - c, 2))) breakPart(id);
  }
  function breakPart(id) {
    if (S.broken[id]) return;
    S.broken[id] = true;
    const pt = PARTS.find(p => p.id === id);
    UI.toast(`${pt.icon} ${pt.name} 고장 — ${pt.broken}`, 'bad'); Fx.sfx('bad');
  }
  // 펑크는 세게 밟을 때만, 그리고 타이어가 많이 닳았을 때 주로 난다
  // 사고 손상: 규모(sev 0~1)에 비례해 모든 부품 상태가 함께 떨어진다. 차체·타이어가 가장 크게 상한다
  // 2026-11-24: 사고 몇 번에 프레임·타이어가 터져서 훨씬 튼튼하게 (프레임 0.42→0.15, 타이어 0.22→0.08)
  const DMG_W = { frame: 0.15, tire: 0.08, pad: 0.12, plug: 0.08, oil: 0.06, filter: 0.05 };
  let dmgSum = 0, dmgT = 0, dmgWhy = '', dmgMax = 0;
  function damageBike(sev, why) {
    sev = clamp(sev, 0, 1);
    if (sev < 0.02) return;
    let tot = 0;
    for (const id in DMG_W) {
      if (S.broken[id]) continue;
      const before = S.parts[id];
      S.parts[id] = Math.max(0, before - sev * DMG_W[id] * (0.7 + Math.random() * 0.6));
      tot += before - S.parts[id];
      if (S.parts[id] <= 0) breakPart(id);
      else if (sev > 0.6 && S.parts[id] < 0.35 && Math.random() < sev * 0.2 * (1 - S.parts[id])) breakPart(id);   // 큰 사고 + 이미 많이 상했을 때만 갑자기 고장
    }
    D.st.bikeDmg = (D.st.bikeDmg || 0) + tot;
    hurt(sev * 30 * (1 - gearDef()), why);   // 헬멧·라이더 장비가 충격을 줄여 준다
    // 연달아 부딪힌 손상은 한 번에 묶어서 알린다
    dmgSum += tot; dmgT = 0.5; if (sev > dmgMax) { dmgMax = sev; dmgWhy = why; }
  }
  function flushDamage(dt) {
    if (dmgT <= 0) return;
    dmgT -= dt;
    if (dmgT > 0) return;
    const pct = Math.round(dmgSum / Object.keys(DMG_W).length * 100);
    if (pct >= 1) UI.toast(`🔧 오토바이 손상 (${dmgWhy}) — 전체 상태 평균 -${pct}% (${PARTS.filter(p => DMG_W[p.id]).map(p => p.icon).join('')})`, 'bad');
    dmgSum = 0; dmgMax = 0;
  }
  function tireStress(s) {
    wearPart('tire', 0.002 * s);
    if (s < 0.6) return;
    const c = S.parts.tire;
    if (!S.broken.tire && Math.random() < 0.03 * (s - 0.5) * (0.15 + Math.pow(1 - c, 3) * 4)) breakPart('tire');
  }

  /* ---------- 주행 ---------- */
  function rideUpdate(dt) {
    const st = stats(), K = G.keys, wx = WEATHER[D.weather];
    if (P.fallT > 0) { P.fallT -= dt; P.v = P.vx = P.vz = 0; return; }
    let thr = K.KeyW || K.ArrowUp, brk = K.KeyS || K.ArrowDown, hard = K.Space;
    let steerIn = ((K.KeyA || K.ArrowLeft) ? 1 : 0) - ((K.KeyD || K.ArrowRight) ? 1 : 0);
    if (G.stick && G.stick.on && Math.abs(G.stick.x) > 0.12) steerIn = -clamp((Math.abs(G.stick.x) - 0.12) / 0.7, 0, 1) * Math.sign(G.stick.x);   // 📱 터치 조이스틱: 기울인 만큼 조향 (touch.js)
    if (P.stallT > 0) { P.stallT -= dt; thr = false; }
    if (P.nitroT > 0) P.nitroT -= dt; if (P.nitroCd > 0) P.nitroCd -= dt;
    const wet = D.weather === 'rain' || D.weather === 'snow';
    const grip = clamp(wx.grip + (wet && up('tire') ? 0.15 : 0), 0, 1) * lerp(0.86, 1, S.parts.tire) * (S.broken.tire ? 0.6 : 1);
    const nit = P.nitroT > 0;
    const slope = World.slopeAt(P, P.hx, P.hz);   // 오르막 +, 내리막 -
    // 둔치 둑처럼 가파른 비탈: 내려갈 수는 있지만 빠르거나 비스듬히 타면 넘어진다
    if (!P.up && P.fallT <= 0) {
      const latS = Terrain.slope(P.x, P.z, -P.hz, P.hx), va0 = Math.abs(P.v);
      const risk = Math.max(0, Math.abs(slope) - 0.38) * 2.2 + Math.max(0, Math.abs(latS) - 0.28) * 3.5;
      if (risk > 0 && va0 > 2.5) {
        if (!(G.slopeWarnT > 0)) { G.slopeWarnT = 8; UI.warn('⚠ 비탈이 가파르다! 천천히, 똑바로'); }
        if (Math.random() < risk * dt * Math.min(2.5, va0 / 5)) crash('가파른 비탈에서 오토바이가 넘어졌다!');
      }
    }
    const maxV = st.maxV * (1 - clamp(slope, 0, 0.15) * 2.4) * (S.broken.tire ? 0.35 : 1) * (S.broken.oil ? 0.65 : 1) * (S.fuel <= 0 ? 0.1 : 1) * (nit ? 1.4 : 1);
    const accel = st.accel * (S.broken.oil ? 0.55 : 1) * (nit ? 2.4 : 1) * Math.min(1, grip * 1.15);
    // 보도블록·잔디·흙(P.rough): 제한 속도는 없다. 대신 25km/h부터 핸들이 휘청이기 시작해 45km/h면 최대 (아래 '노면 요철', 2026-11-24)
    const maxVr = maxV;

    // 보도블록에 핸들이 휙 꺾이는 동안은 그 방향으로 빠르게 돌아간다
    const kick = P.kickT > 0 ? P.kickV : 0; if (P.kickT > 0) P.kickT -= dt;
    // 빠르게 달리면 쉬지 않고 좌우로 흔들린다 (흔들림 세기 P.wobW 0~1)
    const weave = (P.wobW || 0) * 0.75 * Math.sin(G.clock * 9.5) * (0.55 + 0.45 * Math.sin(G.clock * 2.3 + 1));
    P.steer += (clamp(steerIn + kick + weave, -1.6, 1.6) - P.steer) * Math.min(1, (kick ? 22 : weave ? 12 : 7) * dt);
    const va = Math.abs(P.v);
    const omega = P.steer * st.handling * Math.min(va / 2.0, 2.5, 11.5 * grip / Math.max(va, 1)) * (P.v < 0 ? -1 : 1);
    P.yaw += omega * dt; P.hx = Math.sin(P.yaw); P.hz = Math.cos(P.yaw);
    const rx = -P.hz, rz = P.hx;
    let fwd = P.vx * P.hx + P.vz * P.hz, lat = P.vx * rx + P.vz * rz;

    if (thr && !brk && !hard) {
      if (fwd < maxVr) fwd = Math.min(maxVr, fwd + accel * (P.rough ? 0.8 : 1) * (1 - Math.pow(Math.max(0, fwd) / maxVr, 2) * 0.85) * dt);
    } else if (brk || hard) {
      const dec = st.brake * (hard ? 1.6 : 1) * (S.broken.pad ? 0.35 : lerp(0.75, 1, S.parts.pad)) * Math.min(1, grip * 1.1);
      if (fwd > 0.25) fwd = Math.max(0, fwd - dec * dt);
      else if (brk && !hard) fwd = Math.max(-2.6, fwd - 3.5 * dt);
      else fwd = 0;
    }
    if (!thr) fwd -= Math.sign(fwd) * Math.min(Math.abs(fwd), (0.5 + 0.004 * fwd * fwd) * dt);
    fwd -= 9.8 * 0.6 * slope * dt;   // 오르막은 느려지고 내리막은 빨라진다
    if (fwd > maxVr) fwd = Math.max(maxVr, fwd - 7 * dt);
    const k = 14 * grip * grip * (hard && va > 4 ? 0.35 : 1) * (P.rough === 'grass' || P.rough === 'dirt' ? 0.7 : 1);   // 잔디·흙은 옆으로 잘 미끄러진다
    lat *= Math.exp(-k * dt);
    if (Math.abs(lat) > 3.4 && va > 7) { crash('미끄러져 넘어졌다!'); return; }
    if (Math.abs(lat) > 1.3 && va > 5) { P.slipT -= dt; if (P.slipT <= 0) { UI.warn('미끄러진다!'); P.slipT = 2.5; } }
    P.lat = lat;
    P.v = fwd; P.vx = P.hx * fwd + rx * lat; P.vz = P.hz * fwd + rz * lat;
    const ox = P.x, oz = P.z;
    P.x += P.vx * dt; P.z += P.vz * dt;

    // 건물
    World.elevate(P, 0.3);
    if (P.railHit) { const lat2 = P.vx * -P.hz + P.vz * P.hx; P.vx -= -P.hz * lat2 * 0.6; P.vz -= P.hx * lat2 * 0.6; }
    const hit = World.collide(P, 0.3);
    if (hit && hit.gate && G.gateWarnT <= 0) { G.gateWarnT = 6; UI.warn('🚧 오토바이 출입 금지!'); UI.toast('👮 경비원: "배달 오토바이는 단지 안에 못 들어갑니다. 세워 두고 걸어가세요!"', 'bad'); Fx.sfx('alert'); }
    if (hit) {
      const vn = P.vx * hit.nx + P.vz * hit.nz;
      if (vn < 0) {
        P.vx -= vn * hit.nx; P.vz -= vn * hit.nz;
        P.vx *= 0.9; P.vz *= 0.9;
        if (-vn > 2) damageBike((-vn - 2) / 9, '벽 충돌');
        if (-vn > 7.5) crash('벽에 들이받았다!'); else if (-vn > 2) { Fx.sfx('bump'); P.shake = 0.4; }
      }
    }
    // 🚧 공사 구간: 바리케이드·중장비·흙더미는 벽처럼, 라바콘은 툭 (works.js)
    const wh = Works.collide(P, 0.3);
    if (wh) {
      const vn = P.vx * wh.nx + P.vz * wh.nz;
      if (vn < 0) {
        P.vx -= vn * wh.nx; P.vz -= vn * wh.nz;
        if (wh.kind === 'cone') { P.vx *= 0.85; P.vz *= 0.85; if (-vn > 2.5) { damageBike((-vn - 2.5) / 30, '라바콘'); Fx.sfx('bump'); P.shake = 0.3; P.wobW = Math.min(1, (P.wobW || 0) + 0.4); } }
        else {
          P.vx *= 0.8; P.vz *= 0.8;
          const what = wh.kind === 'heavy' ? '공사 장비 충돌' : wh.kind === 'bar' ? '바리케이드 충돌' : wh.kind === 'dirt' ? '흙더미 충돌' : '공사 표지판 충돌';
          if (-vn > 1.5) damageBike((-vn - 1.5) / 8, what);
          if (-vn > 5.5) crash(wh.kind === 'heavy' ? '🚜 공사 장비에 들이받았다!' : wh.kind === 'dirt' ? '흙더미에 걸려 넘어졌다!' : '🚧 바리케이드에 부딪혀 넘어졌다!');
          else if (-vn > 1.5) { Fx.sfx('bump'); P.shake = 0.5; }
        }
      }
    }
    if (G.mode === 'play' && P.onBike && Math.abs(P.v) > 2) {
      const zn = Works.inZone(P.x, P.z);
      if (zn && !(G.workWarnT > 0)) { G.workWarnT = 8; UI.warn('🚧 공사 구간! 장비·인부 조심'); Fx.sfx('alert'); }
    }
    if (G.workWarnT > 0) G.workWarnT -= dt;
    // 차량·택시 문·경쟁 라이더
    const ch = Traffic.collide(P, 0.3);
    if (ch) {
      const c = ch.car;
      if (ch.door) {
        c.doorT = Math.min(c.doorT, 0.3);
        if (va > 3.5) {
          damageBike(0.35, '택시 문 충돌');
          accidentCar(c, Math.max(4, va), ch);
          crash('🚕 택시 문에 부딪혔다!');
        } else { P.vx *= 0.4; P.vz *= 0.4; Fx.sfx('bump'); P.shake = 0.4; Fx.bubble(c.x, 2.3, c.z, '어이쿠, 미안해요!', 1.5); }
      } else {
        const rv = (P.vx - c.hx * c.v) * ch.nx + (P.vz - c.hz * c.v) * ch.nz;
        if (rv < 0) {
          P.vx -= rv * ch.nx; P.vz -= rv * ch.nz; P.vx *= 0.92; P.vz *= 0.92;
          const imp = -rv;
          if (c.kind === 1) { Traffic.startBeef(c); P.shake = 0.4; }
          else if (imp > 5.2) {
            damageBike((imp - 2) / 10, '차량 충돌');
            accidentCar(c, imp, ch);
            if (imp > 7) crash('차와 충돌했다!'); else { Fx.sfx('bump'); P.shake = 0.6; }
          } else if (imp > 1.5) {
            // 경미한 접촉: 사고 처리 없이 지나간다
            damageBike((imp - 1.5) / 25, '가벼운 접촉'); Fx.sfx('bump'); P.shake = 0.35; Traffic.angry(c, true);
            if (!(G.minorT > 0)) { G.minorT = 5; UI.toast('살짝 스쳤다 — 경미한 접촉이라 서로 그냥 지나간다'); }
          } else if (imp > 0.8) Traffic.angry(c);
        }
      }
    }
    if (P.fallT <= 0) {
      const ped = Traffic.hitPerson(P, 0.34, va);
      if (ped) {
        damageBike((va - 2) / 16, '보행자 충돌');
        accidentPed(ped, va);
        P.vx *= 0.45; P.vz *= 0.45; Fx.sfx('crash'); P.shake = 0.8;
        if (va > 8) crash('사람을 치고 넘어졌다!');
      }
    }
    P.v = P.vx * P.hx + P.vz * P.hz;
    trackLaw(dt);

    // 연석·과속방지턱·포트홀
    const slab = !P.up && World.onSlab(P.x, P.z);
    if (slab !== P.slab) { P.slab = slab; if (va > 4) { jolt(va / 12); if (va > 9) tireStress(va / 20); } }
    let inB = null;
    for (const b of World.bumps) if (P.x > b.x0 && P.x < b.x1 && P.z > b.z0 && P.z < b.z1 && World.inBump(b, P.x, P.z)) { inB = b; break; }
    if (inB && inB !== P.lastBump) {
      if (inB.kind === 'bump' && va > 7) { jolt(va / 10); tireStress(va / 22); if (va > 14) UI.toast('과속방지턱! 타이어에 무리가 간다', 'bad'); }
      else if (inB.kind === 'pothole' && va > 5) { jolt(va / 8); tireStress(va / 13); UI.toast('포트홀을 밟았다!', 'bad'); }
    }
    P.lastBump = inB;
    // 노면 요철 (2026-11-24): 보도블록·잔디(공원·둔치)·흙(운동장)은 제한 속도 대신 핸들이 휘청인다
    //  ~25km/h: 이따금 툭툭 (예전 인도 수준) · 25km/h부터 점점 세지고 잦아져서 · 45km/h면 최대 (35km/h쯤이면 이미 크게 휘청)
    const surf = P.up ? 'road' : World.groundAt(P.x, P.z);
    P.rough = surf === 'pave' || surf === 'grass' || surf === 'dirt' ? surf : null;
    const wob = P.rough ? clamp((va * 3.6 - 25) / 20, 0, 1) : 0;
    P.wobW = wob;
    if (P.rough && va > 1.2 && P.fallT <= 0) {
      P.paveT = (P.paveT || 0) - dt;
      if (P.paveT <= 0) {
        P.paveT = lerp(0.25 + Math.random() * 0.55, 0.07 + Math.random() * 0.14, wob);
        const k = Math.min(1, va / 4), lo = clamp(va / (25 / 3.6), 0, 1), soft = P.rough === 'pave' ? 1 : 0.75;
        // 덜컹 (차체가 튐)
        P.shake = Math.max(P.shake, (0.22 + 0.45 * wob) * k * soft); P.bumpV = Math.max(P.bumpV, (0.35 + 0.6 * wob) * k * soft);
        // 핸들이 휙 돌아감: 25km/h까지는 살짝, 그 위로는 크게
        if (Math.random() < 0.35 + 0.6 * wob) {
          const sg = Math.random() < 0.5 ? -1 : 1;
          P.kickV = sg * (0.04 + 0.1 * lo * lo + 1.3 * wob); P.kickT = 0.08 + 0.04 * lo + 0.16 * wob;
          P.yaw += sg * (0.003 + 0.015 * lo * lo + 0.09 * wob * wob); P.hx = Math.sin(P.yaw); P.hz = Math.cos(P.yaw);
          if (wob > 0) { P.vx += -P.hz * sg * va * 0.035 * wob; P.vz += P.hx * sg * va * 0.035 * wob; }   // 옆으로 튕겨 나감
        }
        const nm = { pave: '🧱 보도블록', grass: '🌱 잔디밭', dirt: '🟫 흙바닥' }[P.rough];
        if (!(G.paveWarnT > G.clock)) { G.paveWarnT = G.clock + 25; UI.toast(nm + '은 울퉁불퉁하다 — 25km/h를 넘기면 핸들이 휘청이고, 45km/h면 제어가 거의 안 된다!' + (P.rough === 'pave' ? ' (인도 사고는 과실 +3)' : ''), 'bad'); }
      }
      if (wob > 0.45 && !(G.wobWarnT > G.clock)) { G.wobWarnT = G.clock + 4; UI.warn('⚠ 핸들이 휘청인다! 속도를 줄여라'); }
      // 최대에 가까우면 버티지 못하고 넘어질 수도 있다
      if (wob > 0.75 && Math.random() < (wob - 0.75) * 0.2 * dt) crash('울퉁불퉁한 길에서 휘청이다 넘어졌다!');
    }

    // 연료·마모
    const moved = Math.hypot(P.x - ox, P.z - oz), dkm = km(moved);
    D.st.dist += dkm;
    if (S.fuel > 0) { S.fuel = Math.max(0, S.fuel - dkm / st.kmpl * (nit ? 3 : 1)); if (S.fuel <= 0) { UI.toast('⛽ 기름이 떨어졌다!', 'bad'); Fx.sfx('bad'); } }
    for (const pt of PARTS) {
      let m = 1;
      if (pt.id === 'oil') m = ((S.broken.filter || S.parts.filter < 0.2) ? 2.5 : 1) * (va > st.maxV * 0.92 ? 1.8 : 1);
      if (!S.broken[pt.id]) wearPart(pt.id, dkm / pt.life * m);
    }
    if (S.broken.plug && va > 3 && P.stallT <= 0 && Math.random() < 0.035 * dt * (wet ? 2 : 1)) { P.stallT = 1.8; UI.toast('⚡ 시동이 꺼졌다! (점화플러그)', 'bad'); Fx.sfx('bad'); }
  }
  function jolt(s) { P.bumpV = Math.min(2.2, 0.8 + s); P.shake = Math.max(P.shake, Math.min(0.7, s * 0.4)); Fx.sfx('bump'); }
  function nitro() {
    if (!up('nitro') || !P.onBike || P.nitroCd > 0 || S.fuel <= 0 || P.fallT > 0) return;
    P.nitroT = 3; P.nitroCd = 20; Fx.sfx('nitro'); UI.toast('🚀 니트로!', 'gold');
  }
  // 큰 사고: 넘어지고, 들고 있던 음식은 엎어진다
  function crash(msg) {
    if (P.fallT > 0) return;
    P.fallT = 2.3; P.v = P.vx = P.vz = 0; P.shake = 1; D.st.falls++; breakCombo('넘어짐');
    damageBike(0.18, '넘어짐');
    Fx.sfx('crash'); UI.toast('💥 ' + msg, 'bad');
    let spilled = 0;
    for (const o of G.active) {
      if (o.state !== 'carry') continue;
      if (o.kind === 'ride') { o.comfort = Math.max(0, (o.comfort || 100) - 60); UI.toast('🤕 뒤에 탄 손님이 다쳤다! (별점 크게 깎임)', 'bad'); continue; }
      if (!o.damaged) { o.damaged = true; spilled++; }
    }
    if (spilled) { UI.toast(`🍜 배달통 속 ${spilled}건이 엎어졌다… (별점 -2)`, 'bad'); UI.warn('배달품이 엎어졌다!'); }
    tryBreak('tire', 0.012);
  }

  /* ---------- 사고 처리 ---------- */
  // 사고 순간 주인공이 어디를 달리고 있었는지
  function laneState() {
    if (World.onSlab(P.x, P.z)) return 'sidewalk';
    const r = World.roadAt(P.x, P.z, P.up ? P.upE : null); if (!r || r.cross) return 'lane';
    const road = r.e, al = Math.abs(r.lat);
    const dl = Math.min(...road.lanes.map(o => Math.abs(al - o))), lw = road.lanes.length > 1 ? road.lanes[1] - road.lanes[0] : 3;
    return dl > lw * 0.4 ? 'split' : 'lane';
  }
  function accidentCar(c, imp, ch) {
    if (c.accident || P.accCd > 0 || c.patrol) return;
    P.accCd = 2.5;
    let u;
    const why = [], where = laneState(), kmh = Math.abs(P.v) * 3.6;
    const rr = World.roadAt(P.x, P.z, P.up ? P.upE : null), lim = rr ? World.limitAt(rr.e, rr.u) : 50;
    const meWrong = P.wrongT > 2.5 ? '역주행' : (P.wrongT > 0 || P.wrongRecent > 0) ? '중앙선 침범' : null;
    const meRed = P.redT > 0, carRed = c.redT > 0;
    // 1) 사고 유형별 기본 과실
    if (ch.door) { u = 2; why.push('개문 사고 — 문을 열 때 뒤를 살피지 않음 (도로교통법 제49조)'); }
    else if (ch.f > c.hl - 0.45 && c.v > 1.5) { u = 0; why.push('상대가 뒤에서 추돌 — 안전거리 미확보 (제19조)'); }
    else if (ch.f < -c.hl + 0.45) { u = c.v < 0.5 ? 10 : 9; why.push(c.v < 0.5 ? '정차한 차 뒤를 추돌 — 안전거리 미확보 (제19조)' : '앞차 뒤를 추돌 — 안전거리 미확보 (제19조)'); }
    else if (c.cutT > 0) { u = 2; why.push(c.aggr ? '상대의 난폭운전·급차로변경 (제19조 3항·제46조의3)' : '상대의 무리한 진로 변경·끼어들기 (제19조 3항)'); }
    else {
      // 옆에서 부딪힘: 누가 진로를 바꿨는지·교차로에서 돌던 중인지로 나눈다
      let myAng = 0; if (rr && !rr.cross) myAng = Math.acos(clamp(Math.abs(P.hx * rr.tx + P.hz * rr.tz), 0, 1));
      const carLC = c.offT !== undefined && Math.abs(c.offT - c.off) > 0.25;
      if (c.mode === 1) { u = (rr && rr.cross) ? 5 : 3; why.push(c.plan === 'L' ? '교차로에서 좌회전하던 차와 충돌 — 좌회전 차는 직진 차에 양보해야 함 (제26조)' : c.plan === 'R' ? '교차로에서 우회전하던 차와 충돌 — 회전 차의 진로 주의 의무 (제25조)' : '교차로 안에서 지나가던 차와 측면 충돌 (제25조)'); }
      else if (carLC) { u = 2; why.push('상대 차가 차로를 바꾸다 내 옆을 침 — 진로 변경 시 주의 의무 (제19조 3항)'); }
      else if (myAng > 0.2 && kmh > 5) { u = 7; why.push(`내가 비스듬히(${Math.round(myAng * 57)}°) 끼어들며 진로를 바꿈 (제19조 3항)`); }
      else { u = 5; why.push(`나란히 달리다 측면 접촉 (상대 차 ${ch.l > 0 ? '왼쪽' : '오른쪽'}) — 기본 5:5`); }
    }
    // 2) 중대 위반 (교통사고처리 특례법 12대 중과실) — 기본 비율을 덮어쓴다
    if (meWrong) { u = carRed ? 8 : 10; why.push(`내가 ${meWrong} 중 (제13조 3항 · 12대 중과실)`); }
    else if (meRed && carRed) { u = 5; why.push('양쪽 모두 신호위반 (제5조)'); }
    else if (meRed) { u = Math.max(u, 9); why.push('내가 신호위반 (제5조 · 12대 중과실)'); }
    else if (carRed) { u = Math.min(u, 1); why.push('상대 차량 신호위반 (제5조)'); }
    // 3) 가감 요소
    if (where === 'sidewalk') { u += 3; why.push('보도 주행 중 +3 (제13조 1항 · 12대 중과실)'); }
    if (where === 'split') { u += 1; why.push('차로 사이로 빠져나가던 중 +1 (제19조 3항)'); }
    if (kmh > lim + 40) { u += 2; why.push(`과속 ${Math.round(kmh)}km/h · 제한 ${lim} +2 (제17조)`); }
    else if (kmh > lim + 20) { u += 1; why.push(`과속 ${Math.round(kmh)}km/h · 제한 ${lim} +1 (제17조 · 12대 중과실)`); }
    if (c.aggr && !ch.door && !meWrong) { u -= 1; why.push('상대 난폭운전 차량 −1'); }
    u = clamp(Math.round(u), 0, 10);
    // 상황 요약 (맨 위): 다음엔 비슷한 상황에서 더 조심하게
    const part = ch.door ? '택시 문' : ch.f > c.hl - 0.45 ? '상대 차 앞' : ch.f < -c.hl + 0.45 ? '상대 차 뒤' : `상대 차 ${ch.l > 0 ? '왼쪽' : '오른쪽'} 옆`;
    const place = rr && rr.cross ? '교차로 안' : where === 'sidewalk' ? '보도 위' : where === 'split' ? '차로 사이' : '차로';
    why.unshift(`상황: 내 속도 ${Math.round(kmh)}km/h (제한 ${lim}) · 상대 ${Math.round(c.v * 3.6)}km/h · ${place} · 부딪힌 곳 ${part}`);
    // 비용: 배달 한 건(4~5천 원)에 맞춘 규모
    const lux = c.aggr || c.color === 0x222226;
    let cost = 25000 + imp * 12000 * (0.8 + Math.random() * 0.4);
    if (c.type.id === 'bus' || c.type.id === 'truck') cost *= 1.2;
    if (lux) cost *= 1.6;
    cost = r1000(clamp(cost, 30000, 400000));
    const myCost = r1000(clamp(10000 + imp * 4000 * (0.8 + Math.random() * 0.4), 10000, 80000));
    const car = c.type.id === 'taxi' ? '택시' : c.type.id === 'bus' ? '버스' : c.type.id === 'truck' ? '트럭' : lux ? '수입 세단' : c.type.id === 'suv' ? 'SUV' : '승용차';
    c.accident = true; c.held = true;
    const lx = c.hwid + 0.5;
    const owner = { active: false, x: c.x + lx * c.hz, z: c.z - lx * c.hx, hx: c.hz, hz: -c.hx, col: pick([0x4a5a7a, 0x7a4a4a, 0x5a5a5a, 0x2a2a2a, 0x8a7a5a]), down: 0, sp: 1, phase: 0 };
    Traffic.owners.push(owner);
    const acc = { kind: 'car', car: c, carName: car, x: P.x, z: P.z, u, why, cost, myCost, t: 0, wait: 0.9, owner, said: false };
    acc.thug = Duel.rollThug(c, D.time); if (acc.thug) { acc.pers = 'thug'; owner.col = 0x141418; }   // 👊 호전적인 운전자 (맞짱)
    G.accs.push(acc); D.st.acc++;
    if (u >= 5) breakCombo(`사고 (내 과실 ${u * 10}%)`);
    Traffic.angry(c, true);
    Fx.sfx('alert');
    UI.toast(`💥 ${car}와(과) 사고! 멈춰서 차주와 이야기하세요 — 도망치면 뺑소니`, 'bad');
  }
  function accidentPed(p, va) {
    if (P.accCd > 0) return;
    P.accCd = 2.5;
    const crowd = Traffic.crowd.includes(p) || Traffic.workers.includes(p);
    if (Traffic.workers.includes(p)) UI.toast('🦺 공사장 인부를 쳤다! 통행 금지 구간에 들어간 거라 과실이 크다', 'bad');
    if (p.cross) p.cross = null;
    const where = laneState();
    let u = 8; const why = [];
    if (where === 'sidewalk') { u = 10; why.push('보도 위에서 보행자를 침 (제13조 1항 · 12대 중과실)'); }
    else if (crowd) { u = 10; why.push('통제 구간에 들어가 사람을 침 (제6조 통행 금지 위반)'); }
    else if (P.redT > 0) { u = 10; why.push('신호위반 중 보행자 사고 (제5조 · 12대 중과실)'); }
    else if (P.wrongT > 0 || P.wrongRecent > 0) { u = 10; why.push('역주행·중앙선 침범 중 보행자 사고 (제13조 3항)'); }
    else why.push('차도 보행자 사고 — 운전자의 보행자 보호 의무 (제27조)');
    why.unshift(`상황: 내 속도 ${Math.round(Math.abs(va) * 3.6)}km/h · ${where === 'sidewalk' ? '보도 위' : '차도'}${p.xing ? ' · 상대는 횡단보도를 건너던 중' : ''}`);
    if (p.xing && p.xing.ph === 2) { u = 10; why.push('횡단보도를 건너던 보행자를 침 — 보행자 보호 의무 위반 (제27조 · 12대 중과실)'); }
    const kid = Traffic.students.includes(p), rz = World.roadAt(P.x, P.z, P.up ? P.upE : null), inZone = rz && World.zoneAt(rz.e, rz.u);
    if (inZone || (kid && G.zone)) { u = 10; why.push(kid ? '어린이보호구역에서 어린이를 침 (12대 중과실 · 특가법 \'민식이법\' 가중처벌)' : '어린이보호구역 안전운전 의무 위반 (12대 중과실)'); }
    if (Math.abs(va) * 3.6 > 40) why.push('빠른 속도로 충돌');
    let cost = r1000(clamp(60000 + va * 15000 * (0.8 + Math.random() * 0.4), 60000, 400000));
    if (kid) cost = r1000(cost * (inZone ? 2 : 1.4));
    p.keep = true; p.down = 99;
    const owner = { active: false, x: p.x, z: p.z, hx: 0, hz: 1, col: p.col, down: 0, sp: 1, phase: 0 };
    Traffic.owners.push(owner);
    const acc = { kind: 'ped', ped: p, carName: '보행자', x: P.x, z: P.z, u, why, cost, t: 0, wait: 2.6, owner, said: false };
    G.accs.push(acc); D.st.acc++; breakCombo('인명사고');
    Fx.sfx('alert');
    UI.toast('🚑 인명사고! 멈춰서 피해자를 살피세요 — 도망치면 뺑소니', 'bad');
  }
  function updateAccidents(dt) {
    for (const a of G.accs.slice()) {
      a.t += dt;
      const o = a.owner;
      if (a.leaving) {
        a.leaveT -= dt;
        if (a.car) { const dx = a.car.x - o.x, dz = a.car.z - o.z, d = Math.hypot(dx, dz); if (d > 0.8) { o.x += dx / d * 2 * dt; o.z += dz / d * 2 * dt; } }
        if (a.leaveT <= 0) { o.active = false; Traffic.owners.splice(Traffic.owners.indexOf(o), 1); G.accs.splice(G.accs.indexOf(a), 1); }
        continue;
      }
      if (!o.active && a.t > a.wait) {
        o.active = true;
        if (a.ped) { a.ped.active = false; }
        Fx.bubble(o.x, 2.3, o.z, a.kind === 'ped' ? '아야야…' : '잠깐만요!', 1.6, 0.8);
      }
      const dP = Math.hypot(P.x - a.x, P.z - a.z);
      if (typeof AccUI !== 'undefined') AccUI.prefetch(a);   // 상대가 걸어오는 동안 사고 화면 그림을 미리 읽는다
      if (o.active) {
        const dx = P.x - o.x, dz = P.z - o.z, d = Math.hypot(dx, dz);
        o.hx = dx / (d || 1); o.hz = dz / (d || 1);
        const sp = a.kind === 'ped' ? 1.3 : 2.0;
        if (d > 1.6) { o.x += o.hx * sp * dt; o.z += o.hz * sp * dt; o.sp = 1; } else o.sp = 0;
        if (d < 2.6 && Math.abs(P.v) < 1.5 && P.fallT <= 0 && G.mode === 'play' && !G.curAcc) { openAcc(a); return; }
      }
      if (dP > 70 || (a.t > 45 && dP > 20)) { hitAndRun(a); continue; }
      if (G.warnT <= 0 && dP > 12) { G.warnT = 4; UI.warn(`⚠ 사고 현장 이탈 중! ${Math.round(70 - dP)}m 더 가면 뺑소니`); }
    }
    if (G.warnT > 0) G.warnT -= dt;
  }
  function openAcc(a) {
    G.curAcc = a; G.mode = 'modal'; P.v = P.vx = P.vz = 0;
    const line = a.thug ? a.thug.line : a.kind === 'ped' ? pick(OWNER_LINES.ped) : a.u >= 7 ? pick(OWNER_LINES.angry) : a.u <= 3 ? pick(OWNER_LINES.sorry) : pick(OWNER_LINES.calm);
    a.line = line;
    UI.accident(a);
  }
  function accAmounts(a) {
    const fs = faultShare(a.u), share = r1000(fs * (fs > 0 ? a.cost : (a.myCost || a.cost)));
    const deduct = share > 0 ? Math.min(share, r1000(clamp(share * INS.DEDUCT_RATE, INS.DEDUCT_MIN, INS.DEDUCT_MAX))) : 0;
    const gradeUp = a.u > 5 ? a.u * INS.PER_FAULT : a.u === 5 ? 0.1 : 0;
    const newGrade = Math.min(INS.MAX, S.ins.grade + gradeUp);
    return { share, deduct, gradeUp, newGrade, prem: premium(), newPrem: r100(INS.BASE * newGrade) };
  }
  function resolveAcc(a, how) {
    const m = accAmounts(a), st = D.st;
    let msg;
    if (how === 'deal') {
      if (m.share > 0) { S.money -= m.share; st.spend.acc += m.share; msg = `🤝 합의 완료 — 합의금 ${fmtWon(m.share)} 지급`; }
      else if (m.share < 0) { S.money -= m.share; st.accIn -= m.share; msg = `🤝 합의 완료 — 합의금 ${fmtWon(-m.share)} 받음`; }
      else msg = '🤝 서로 각자 처리하기로 했다';
    } else {
      S.ins.claims++;
      if (m.share > 0) { S.money -= m.deduct; st.spend.acc += m.deduct; msg = `🛡 보험 접수 — 자기부담금 ${fmtWon(m.deduct)}, 보험료 ${fmtWon(m.prem)} → ${fmtWon(m.newPrem)}/일`; }
      else if (m.share < 0) { S.ins.refund += -m.share; msg = `🛡 보험 접수 — 상대 보험사가 ${fmtWon(-m.share)}을 정산 때 입금`; }
      else msg = '🛡 보험 접수 — 쌍방 과실, 보험료 소폭 인상';
      S.ins.grade = m.newGrade;
    }
    st.accLog.push({ t: D.time, what: a.carName, u: a.u, cost: a.cost, how, share: m.share });
    S.ins.log.push({ day: S.day, what: a.carName, u: a.u, how }); if (S.ins.log.length > 20) S.ins.log.shift();
    endAcc(a, a.u <= 3 ? '죄송했습니다, 조심히 가세요.' : a.u >= 7 ? '다음부턴 조심하세요!' : '수고하세요.');
    UI.toast(msg, m.share > 0 ? 'bad' : 'good');
    G.curAcc = null; UI.close(); G.mode = 'play';
    save();
  }
  function endAcc(a, say) {
    const o = a.owner;
    if (say && o.active) Fx.bubble(o.x, 2.3, o.z, say, 1.8, 0.8);
    if (a.car) { a.car.held = false; a.car.accident = false; a.car.stunT = 1.5; }
    if (a.ped) { a.ped.keep = false; a.ped.active = false; }
    a.leaving = true; a.leaveT = 2.5;
    if (!o.active) { o.active = true; }
  }
  function hitAndRun(a) {
    const o = a.owner;
    if (o.active) Fx.bubble(o.x, 2.4, o.z, pick(OWNER_LINES.run), 2.5);
    endAcc(a, '');
    Wd.stars = Math.min(3, Math.max(Wd.stars + 1, a.kind === 'ped' ? 2 : 1));
    Wd.until = Math.max(Wd.until, D.time + 240); Wd.cost += a.cost; Wd.by = '뺑소니';
    D.st.hitrun++;
    UI.toast(`🚨 ${a.kind === 'ped' ? '인명 피해 ' : ''}뺑소니로 신고되었다! 순찰차·검문소에 걸리면 추격이 시작된다`, 'bad');
    Fx.sfx('alert');
  }

  /* ---------- 도보 ---------- */
  function footUpdate(dt) {
    const K = G.keys;
    let mx = ((K.KeyD || K.ArrowRight) ? 1 : 0) - ((K.KeyA || K.ArrowLeft) ? 1 : 0), mz = ((K.KeyW || K.ArrowUp) ? 1 : 0) - ((K.KeyS || K.ArrowDown) ? 1 : 0);
    if (G.stick && G.stick.on && Math.hypot(G.stick.x, G.stick.y) > 0.25) { mx = G.stick.x; mz = -G.stick.y; }   // 📱 터치 조이스틱: 아무 방향으로나 걷기 (touch.js)
    const fx = -Math.sin(G.camYaw), fz = -Math.cos(G.camYaw), rx = Math.cos(G.camYaw), rz = -Math.sin(G.camYaw);
    let dx = fx * mz + rx * mx, dz = fz * mz + rz * mx;
    P.walking = !!(mx || mz) && !(P.stagT > 0); P.sprint = P.walking && !P.guard && (K.ShiftLeft || K.ShiftRight) && D.hp > 5;
    if (P.walking) {
      const n = Math.hypot(dx, dz); dx /= n; dz /= n;
      const sp = P.sprint ? 8.5 : P.guard ? 1.8 : 4.0;
      P.x += dx * sp * dt; P.z += dz * sp * dt;
      P.footYaw = Math.atan2(dx, dz); P.hx = dx; P.hz = dz; P.walkT += dt * 10;
    }
    if (P.jumpY > 0 || P.jumpV > 0) { P.jumpV -= 15 * dt; P.jumpY += P.jumpV * dt; if (P.jumpY <= 0) { P.jumpY = 0; P.jumpV = 0; Fx.sfx('step'); } }
    P.v = 0; P.vx = P.vz = 0;
    World.elevate(P, 0.25);
    World.collide(P, 0.25, true); Traffic.collide(P, 0.25); Traffic.hitPerson(P, 0.21, 0);
    P.slab = !P.up && World.onSlab(P.x, P.z);
    if (G.restLeft && Math.hypot(P.x - G.restLeft.door.x, P.z - G.restLeft.door.z) > 3.5) G.restLeft = null;

    for (const o of G.active.slice()) {
      if (o.kind === 'ride') continue;   // 손님은 오토바이로 태우고 내린다
      if (o.kind === 'quick' && o.state === 'toRest' && Math.hypot(P.x - o.rest.door.x, P.z - o.rest.door.z) < 2.5 && D.time >= o.readyAt) {
        o.state = 'carry'; o.pickedAt = D.time;
        UI.toast(o.kind === 'quick' ? `📄 ${o.rest.name.replace(' (퀵 접수)', '')}에서 서류 봉투를 받았다 — ${o.dest.name.replace(/ \(.*\)/, '')}까지!` : `${o.rest.rest.icon} ${o.rest.name} 픽업 완료!`, 'good'); Fx.sfx('ok');
        questEvent('pickup');
      } else if (o.state === 'carry' && Math.hypot(P.x - o.dest.door.x, P.z - o.dest.door.z) < (o.dest.picnic ? 3.2 : 2.5)) {
        if (o.dest.picnic) handover(o); else beginDropoff(o);
        break;
      }
    }
  }
  function interact() {
    if (P.onBike) {
      if (P.fallT > 0) return;
      if (Math.abs(P.v) > 1.6) { UI.toast('먼저 멈추세요'); return; }
      P.onBike = false; P.bx = P.x; P.bz = P.z; P.byaw = P.yaw; P.bLift = P.up ? P.ySurf - Terrain.h(P.x, P.z) : 0; P.v = P.vx = P.vz = 0;
      const side = { x: P.x - P.hz * 0.76, z: P.z + P.hx * 0.76 };
      World.collide(side, 0.35); P.x = side.x; P.z = side.z; P.footYaw = P.yaw;
      UI.fade();
    } else {
      if (Secret.tryTalk()) return;
      if (Side.tryTalk()) return;   // ❗ 특수 퀘스트 (side.js)   // 🌙 창고길 밤 의뢰 (secret.js)
      const rr = nearRest(), bikeNear = Math.hypot(P.x - P.bx, P.z - P.bz) <= 3.2;
      if (rr && (G.restLeft !== rr || !bikeNear)) { enterRest(rr); return; }
      if (!bikeNear) { UI.toast('오토바이가 너무 멀다'); return; }
      P.onBike = true; P.x = P.bx; P.z = P.bz; P.yaw = P.byaw; P.hx = Math.sin(P.yaw); P.hz = Math.cos(P.yaw); P.v = P.vx = P.vz = 0; P.steer = 0;
      P.slab = World.onSlab(P.x, P.z);
      tryBreak('plug', D.weather === 'rain' ? 0.12 : 0.05);
      if (S.broken.plug && Math.random() < 0.6) { P.stallT = 2.0; UI.toast('⚡ 시동이 잘 안 걸린다…', 'bad'); }
      UI.fade();
    }
  }
  /* ---------- 음식점 안 (rest.js): 문 앞에서 E → 사장/직원과 대화 · 픽업 ---------- */
  function nearRest() {
    if (P.onBike) return null;
    let best = null, bd = 2.6;
    for (const r of World.restaurants) { const d = Math.hypot(P.x - r.door.x, P.z - r.door.z); if (d < bd) { bd = d; best = r; } }
    return best;
  }
  function enterRest(r) {
    if (Wd.chase) { UI.toast('경찰에 쫓기는 중에는 가게에 들어갈 수 없다!', 'bad'); return; }
    G.mode = 'rest'; G.restIn = r; P.v = P.vx = P.vz = 0; P.walking = false;
    Fx.sfx('ok'); UI.fade(); Rest.open(r);
  }
  // 시설 안 (편의점·카페·주유소·병원·센터·옷가게·장비 매장): 문 앞에서 F → 점원과 대화 · 구매 화면 (rest.js 공용)
  function enterShop(p) {
    G.mode = 'rest'; G.restIn = null; G.shopIn = p; P.v = P.vx = P.vz = 0; P.walking = false;
    Fx.sfx('ok'); UI.fade(); Rest.openShop(p);
  }
  function leaveRest() {
    if (G.mode !== 'rest') return;
    if (G.shopIn) { G.shopIn = null; G.mode = 'play'; Rest.close(); UI.fade(); Fx.sfx('step'); save(); return; }
    const r = G.restIn; G.restIn = null; G.restLeft = r; G.mode = 'play';
    Rest.close(); UI.fade(); Fx.sfx('step');
  }
  // 이 가게에서 받을 음식(다 된 것)을 모두 받는다
  function restPickup(r) {
    const os = G.active.filter(o => o.rest === r && o.state === 'toRest' && D.time >= o.readyAt);
    for (const o of os) { o.state = 'carry'; o.pickedAt = D.time; }
    if (os.length) { UI.toast(`${r.rest.icon} ${r.name} 픽업 완료!${os.length > 1 ? ' (' + os.length + '건)' : ''}`, 'good'); Fx.sfx('ok'); questEvent('pickup'); G.routeT = 0; save(); }
    return os.length;
  }
  function nearPlace() {
    let best = null, bd = 1e9;
    const bx = P.onBike ? P.x : P.bx, bz = P.onBike ? P.z : P.bz;
    for (const p of World.places) {
      if (!p.r) continue;
      const d = Math.min(Math.hypot(P.x - p.x, P.z - p.z), p.kind === 'cvs' || p.kind === 'cafe' || p.kind === 'home' || p.kind === 'house' || p.kind === 'cloth' || p.kind === 'gear' ? 1e9 : Math.hypot(bx - p.x, bz - p.z));
      if (d < p.r && d < bd) { bd = d; best = p; }
    }
    return best;
  }
  function service() {
    const p = nearPlace();
    if (!p) { UI.toast('근처에 이용할 시설이 없다'); return; }
    if (P.onBike && Math.abs(P.v) > 2) { UI.toast('먼저 멈추세요'); return; }
    if ((p.kind === 'gas' || p.kind === 'garage') && Math.hypot((P.onBike ? P.x : P.bx) - p.x, (P.onBike ? P.z : P.bz) - p.z) > p.r + 3) { UI.toast('오토바이를 가져와야 한다'); return; }
    if (Wd.chase) { UI.toast('경찰에 쫓기는 중에는 이용할 수 없다!', 'bad'); return; }
    G.place = p; P.v = P.vx = P.vz = 0;
    saveCheckpoint(p.name);
    if (Rest.KIND[p.kind]) { enterShop(p); return; }
    if (p.kind === 'house') { Home.visit(p); return; }
    G.mode = 'modal';
    UI.service(p.kind);
  }
  function emergency() {
    if (S.fuel <= 0) {
      if (S.money < 15000) { UI.toast('돈이 부족하다 (15,000원)', 'bad'); return; }
      S.money -= 15000; D.st.spend.fuel += 15000; S.fuel = Math.min(stats().tank, 1.5);
      UI.toast('⛽ 긴급 주유 1.5L (-15,000원)', 'gold'); return;
    }
    const br = PARTS.filter(p => S.broken[p.id]);
    if (!br.length) { UI.toast('긴급출동이 필요한 상황이 아니다'); return; }
    const cost = br.reduce((a, p) => a + p.price, 0) * 2;
    if (S.money < cost) { UI.toast(`돈이 부족하다 (긴급출동 ${fmtWon(cost)})`, 'bad'); return; }
    S.money -= cost; D.st.spend.repair += cost; D.time += 20;
    for (const p of br) { S.parts[p.id] = 1; delete S.broken[p.id]; }
    UI.toast(`🔧 긴급출동 수리 완료 (-${fmtWon(cost)}, 20분 소요)`, 'gold');
  }

  /* ---------- 연속 배달 콤보: 늦지 않고·안 엎고·별 4개 이상이면 이어지고, 이어질수록 수입 배율이 오른다 ---------- */
  const comboMul = n => n >= 2 ? Math.min(1.5, 1 + 0.05 * n) : 1;   // 2연속 ×1.10 … 10연속 ×1.50
  function breakCombo(why) {
    if (!D || !D.combo) return;
    if (D.combo >= 2) { UI.toast(`🔥 콤보 끊김 (${D.combo}연속) — ${why}`, 'bad'); Fx.sfx('bad'); }
    D.combo = 0;
  }

  /* ---------- 단골손님: 같은 집 같은 호수에 3번 배달하면 단골 (팁 · 3분 여유 · 가끔 부탁 · 선물) ---------- */
  const REG_N = 3, REG_GRACE = 3;
  const SURN = ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임', '한', '오', '서', '신', '권', '황', '안', '송', '류', '홍'];
  const GIVEN = ['민준', '서연', '지호', '하은', '도윤', '지우', '예준', '수아', '현우', '지민', '유진', '태희', '성민', '은정', '동현', '미숙', '영수', '정희', '재원', '소영', '경자', '봉수'];
  const PERSONA = ['야근 많은 회사원', '자취하는 대학생', '쌍둥이 엄마', '치킨 마니아', '동네 할아버지', '재택 개발자', '3교대 간호사', '수험생', '혼밥 고수', '신혼부부'];
  const REG_LINES = ['역시 기사님이 제일 빨라요!', '오늘도 고마워요~', '기사님 오시는 날은 음식이 따뜻해요', '단골 서비스 감사합니다 ㅎㅎ', '조심히 다니세요!', '이거 받으세요, 팁이에요'];
  const custKey = b => Math.round(b.door.x) + ',' + Math.round(b.door.z);
  let custMap = null;
  const custB = k => { if (!custMap) { custMap = new Map(); for (const b of World.customers) custMap.set(custKey(b), b); } return custMap.get(k.split('#')[0]); };
  function pickRegular(rest) {
    const busy = new Set(G.offers.concat(G.active).map(o => o.cust && o.cust.key));
    const c = []; let tot = 0;
    for (const k in S.regs) {
      const r = S.regs[k], b = custB(k); if (!b || busy.has(k) || !Nav.reachable(b.door)) continue;
      const d = manh(rest.door, b.door); if (d < 60 || d > 1200) continue;
      const w = Math.min(9, r.n * r.n); c.push({ r, b, w }); tot += w;
    }
    let x = Math.random() * tot;
    for (const q of c) if ((x -= q.w) < 0) return { b: q.b, c: q.r };
    return null;
  }
  function attachCust(o, c) {
    if (!c) {
      const key = custKey(o.dest) + '#' + o.floor;
      c = S.regs[key] || { key, nm: pick(SURN) + pick(GIVEN), floor: o.floor, unit: o.dest.type === 'house' ? '' : o.floor + '0' + (1 + Math.floor(Math.random() * 4)), n: 0, bn: o.dest.name };
    }
    o.cust = c; o.unit = c.unit; o.reg = c.n >= REG_N;
    if (o.reg && Math.random() < 0.35) o.ask = pick(FOODS).id;   // "오는 길에 ○○ 하나만 사다 주세요"
  }
  // 배달을 마치면: 방문 수 +1, 단골이면 팁, 부탁한 걸 가방에서 꺼내 주면 심부름 값
  function custDone(o, stars) {
    const c = o.cust, was = c.n, nm = c.nm + ' 님'; let tip = 0, ask = 0;
    if (!S.regs[c.key]) S.regs[c.key] = c;
    c.n++; c.last = S.day;
    if (o.ask) {
      const f = FOODS.find(q => q.id === o.ask);
      if (S.inv[f.id] > 0) { S.inv[f.id]--; ask = f.price * 2 + 2000; c.n++; UI.toast(`🛒 ${nm}: "${f.name}까지 챙겨 주셨네요! 최고예요" — 심부름 값 +${fmtWon(ask)}`, 'gold'); }
      else UI.toast(`😢 ${nm}: "부탁한 ${f.name}은(는) 없네요…" — 다음엔 가방에 챙겨 두자`, 'bad');
    }
    if (o.reg && stars >= 4) tip = 1000 + 500 * Math.min(6, was - REG_N);
    if (o.reg && stars <= 2) { c.n = Math.max(REG_N, c.n - 2); UI.toast(`💔 단골 ${nm}이(가) 실망했다…`, 'bad'); }
    else if (was < REG_N && c.n >= REG_N) { c.who = c.who || pick(PERSONA); UI.toast(`💛 ${nm}(${c.who})이(가) 단골이 되었다! 다음부터 팁 · 3분 여유 · 가끔 부탁`, 'gold'); Fx.sfx('coin'); }
    else if (o.reg && stars >= 4) UI.toast(`💛 ${nm}: "${pick(REG_LINES)}" (단골 팁 +${fmtWon(tip)})`, 'good');
    // 사연: 오래 거래하면 선물
    if (c.n >= 6 && !c.g1) {
      c.g1 = true; const f = pick(FOODS);
      if (bagRoomFor(f)) { S.inv[f.id] = (S.inv[f.id] || 0) + 2; UI.toast(`🎁 ${nm}(${c.who || '단골'}): "늘 고마워서요. 일하면서 드세요!" — ${f.icon} ${f.name} 2개를 가방에 받았다`, 'gold'); }
      else { tip += 5000; UI.toast(`🎁 ${nm}: "늘 고마워서요. 음료값 하세요!" (+5,000원)`, 'gold'); }
    }
    if (c.n >= 12 && !c.g2) { c.g2 = true; tip += 20000; UI.toast(`🎁 ${nm}(${c.who || '단골'}): "이사 가요… 그동안 정말 고마웠어요" — 상품권 2만 원`, 'gold'); }
    // 손님 기록이 너무 많아지면 한 번만 시킨 오래된 손님부터 지운다
    const ks = Object.keys(S.regs);
    if (ks.length > 80) ks.filter(k => S.regs[k].n <= 1).sort((a, b) => (S.regs[a].last || 0) - (S.regs[b].last || 0)).slice(0, ks.length - 80).forEach(k => delete S.regs[k]);
    return { tip, ask };
  }

  /* ---------- 문 앞 해프닝: 배달지 문 앞에서 가끔 생기는 일 — 둘 중 하나를 고르면 결과 ---------- */
  const DOOR_P = 0.22;
  const addMin = m => { D.time += m; };
  const heal = v => { D.hp = Math.min(100, D.hp + v); };
  const tipAdd = (o, v) => { o.tipAdd = (o.tipAdd || 0) + v; };
  const starAdj = (o, v) => { o.starAdj = (o.starAdj || 0) + v; };
  const DOOR_EV = [
    { icon: '🔐', t: '공동현관 비밀번호가 안 맞는다', d: '요청사항에 적힌 번호를 눌렀는데 "삐-" 소리만 난다.', ok: o => ['apt', 'office', 'villa'].includes(o.dest.type),
      c: [{ l: '고객에게 전화한다', h: '⏱ +2분 · 확실', f: () => { addMin(2); return '📞 "아, 비밀번호 바뀌었어요!" 새 번호로 들어갔다. (+2분)'; } },
        { l: '주민이 올 때까지 기다렸다 따라 들어간다', h: '⏱ +1분 또는 +6분 · 운', f: () => Math.random() < 0.55 ? (addMin(1), '마침 주민이 나와서 바로 들어갔다! (+1분)') : (addMin(6), '아무도 안 온다… 결국 전화했다. (+6분)') }] },
    { icon: '🐕', t: '문 앞에서 큰 개가 짖는다', d: '현관문이 살짝 열려 있고, 그 틈으로 큰 개가 으르렁거린다.',
      c: [{ l: '멀찍이 내려놓고 문자를 남긴다', h: '⏱ +1분 · 안전', f: () => { addMin(1); return '고객: "앗 죄송해요! 잘 받을게요" (+1분)'; } },
        { l: '얼른 문고리에 걸고 돌아선다', h: '⏱ 0분 · 물릴 수도', f: () => Math.random() < 0.35 ? (hurt(12, '개'), '으악! 종아리를 물렸다… (체력 -12)') : '휙— 무사히 걸고 빠져나왔다.' }] },
    { icon: '🍼', t: '요청사항: "아기가 자요. 벨·노크 금지"', d: '문 앞에 와서 요청사항을 다시 보니 이렇게 적혀 있다.',
      c: [{ l: '조용히 두고 문자로 알린다', h: '⏱ +1분 · 팁 기대', f: o => { addMin(1); if (Math.random() < 0.6) { tipAdd(o, 1000); return '고객: "배려해 주셔서 감사해요 🙏" (팁 +1,000원)'; } return '살금살금 내려놓았다. 문자 전송 완료. (+1분)'; } },
        { l: '평소처럼 벨 누르고 간다', h: '⏱ 0분 · 손님이 화날 수도', f: o => Math.random() < 0.7 ? (starAdj(o, -2), '띵동— 안에서 아기 울음소리가… 😱 (별점 -2)') : '다행히 아기가 안 깼다…' }] },
    { icon: '🧾', t: '"콜라가 빠졌는데요?"', d: '음식을 건네자 고객이 봉투를 뒤적이더니 말한다.',
      c: [{ l: '사과하고 가게에 대신 연락해 준다', h: '⏱ +3분 · 별점 지킴', f: o => { addMin(3); if (Math.random() < 0.4) { tipAdd(o, 1000); return '"친절하시네요!" (팁 +1,000원 · +3분)'; } return '가게가 콜라를 따로 보내 주기로 했다. (+3분)'; } },
        { l: '"가게 실수라서요" 하고 떠난다', h: '⏱ 0분 · 별점 깎일 수도', f: o => Math.random() < 0.5 ? (starAdj(o, -1), '고객 표정이 안 좋다… (별점 -1)') : '"네, 가게에 말할게요." 별일 없었다.' }] },
    { icon: '👵', t: '할머니가 무거운 장바구니에 쩔쩔맨다', d: '현관 앞 계단에서 할머니가 장바구니를 들었다 놨다 하신다.',
      c: [{ l: '들어 드린다', h: '⏱ +3분 · 체력 조금', f: () => {
          addMin(3); hurt(3, '짐');
          const f = FOODS.find(q => q.id === 'tonic');
          if (Math.random() < 0.5 && bagRoomFor(f)) { S.inv.tonic = (S.inv.tonic || 0) + 1; return '"아이고 고마워라" 할머니가 자양강장제를 쥐여 주셨다. (가방에 💊 +1)'; }
          heal(10); return '"아이고 고마워라" 할머니가 요구르트를 주셨다. (체력 +10)'; } },
        { l: '배달 중이라 지나간다', h: '⏱ 0분', f: () => '…괜히 마음이 무겁다.' }] },
    { icon: '🔕', t: '벨을 눌러도, 전화해도 응답이 없다', d: '문 안쪽은 조용하다. 샤워 중인가?',
      c: [{ l: '조금 더 기다린다', h: '⏱ +4분 · 별점 지킴', f: () => { addMin(4); return '"아 죄송해요, 씻고 있었어요!" 무사히 전달. (+4분)'; } },
        { l: '문 앞에 두고 사진을 남긴다', h: '⏱ 0분 · 분실 위험', f: o => Math.random() < 0.3 ? (starAdj(o, -2), '나중에 "음식이 없어졌어요!" 컴플레인… (별점 -2)') : '사진을 남기고 떠났다. 잘 받았다는 문자가 왔다.' }] },
    { icon: '🛂', t: '경비원: "배달은 경비실에 맡기세요"', d: '경비원이 앞을 막아선다. 요청사항엔 "문 앞에 놔 주세요".', ok: o => o.dest.type === 'apt' || o.dest.type === 'office',
      c: [{ l: '경비실에 맡긴다', h: '⏱ 0분 · 별점 깎일 수도', f: o => Math.random() < 0.4 ? (starAdj(o, -1), '고객: "문 앞까지라고 했잖아요…" (별점 -1)') : '고객이 경비실에서 찾아갔다.' },
        { l: '고객 요청이라고 설명하고 올라간다', h: '⏱ +2분 · 확실', f: () => { addMin(2); return '"그럼 얼른 다녀오세요." 문 앞까지 전달. (+2분)'; } }] },
    { icon: '🥤', t: '고객: "날씨 궂은데 고생 많으셨죠"', d: '문을 연 고객이 시원한 음료를 내민다.', ok: () => D.weather !== 'clear',
      c: [{ l: '감사히 받아 마신다', h: '체력 +15', f: () => { heal(15); return '시원~하다! (체력 +15)'; } },
        { l: '괜찮다며 사양한다', h: '팁 기대', f: o => { if (Math.random() < 0.6) { tipAdd(o, 1500); return '"그럼 이거라도…" 팁을 주셨다. (+1,500원)'; } return '"조심히 가세요!"'; } }] },
  ];
  function doorChoose(i) {
    const m = G.mini; if (!m || m.type !== 'door' || m.res) return;
    const c = m.ev.c[i]; if (!c) return;
    m.res = c.f(m.o); m.resT = 2.6; Fx.sfx('ok'); UI.mini();
  }
  function doorNext() { const m = G.mini; if (m && m.type === 'door' && m.res) m.resT = 0; }

  /* ---------- 주문 ---------- */
  function makeOffer() {
    // 걸어서 닿을 수 없는 문(지도 밖을 보는 집, 사방이 막힌 필지)은 빼고 고른다
    const ok = b => b.lux || Nav.reachable(b.door);
    const rests = World.restaurants.filter(ok), custs = World.customers;
    // 콜의 65%는 내 근처 음식점에서 (가까울수록 자주), 나머지는 지도 아무 곳에서
    const from = P.onBike ? P : { x: P.bx, z: P.bz };
    let rest = pick(rests);
    if (Math.random() < 0.65) {
      const near = rests.map(r => ({ r, d: Math.hypot(r.door.x - from.x, r.door.z - from.z) })).sort((a, b) => a.d - b.d);
      const pool = near.filter(n => n.d < 150), cand = pool.length >= 2 ? pool : near.slice(0, 3);
      let tot = 0;
      for (const c of cand) { c.w = 1 / (1 + (c.d / 70) ** 2); tot += c.w; }
      let r = Math.random() * tot;
      for (const c of cand) { if ((r -= c.w) < 0) { rest = c.r; break; } }
    }
    // 오늘의 유행 메뉴: 그 브랜드 콜이 몰린다 (market.js — 가맹 본사 달빛푸드 주가도 오른다)
    { const cz = Market.craze(); if (cz && Math.random() < 0.35) { const L = rests.filter(q => q.rest.name === cz.brand).sort((a, b) => Math.hypot(a.door.x - from.x, a.door.z - from.z) - Math.hypot(b.door.x - from.x, b.door.z - from.z)); if (L.length) rest = L[Math.floor(Math.random() * Math.min(4, L.length))]; } }
    let dest = null, md = 0;
    const fine = D.weather === 'clear' || D.weather === 'heat', daytime = D.time > 10.5 * 60 && D.time < 20 * 60;
    let long = G.forceLong || Math.random() < LONG_P;   // 장거리 할증 콜
    let cust = null;   // 단골(예전 손님)이 다시 주문하기도 한다
    if (!long && Math.random() < Math.min(0.35, 0.08 + 0.02 * Object.keys(S.regs).length)) { const r = pickRegular(rest); if (r) { dest = r.b; cust = r.c; } }
    if (!dest && !long && fine && daytime && Math.random() < 0.12) dest = picnicDest(rest);
    if (dest) { md = manh(rest.door, dest.door); long = false; }
    else {
      const lo = long ? 900 : 120, hi = long ? 1800 : 520;
      for (let t = 0; t < (long ? 150 : 60); t++) { dest = pick(custs); md = manh(rest.door, dest.door); if (md > lo && md < hi && ok(dest)) break; }
      if (!ok(dest)) for (let t = 0; t < 200 && !ok(dest); t++) { dest = pick(custs); md = manh(rest.door, dest.door); }
      if (md < 900) long = false;
    }
    if (long) G.forceLong = false;
    const ck = rest.rest.cook, cook = Math.round((ck[0] + Math.floor(Math.random() * (ck[1] - ck[0] + 1))) * 1.25) + 1;
    const slot = paySlot(D.time), base = r100((3000 + Math.max(0, km(md) - 1.2) * 650 + (long ? 1500 + km(md) * 450 : 0)) * ECON.PAY_MUL), surge = r100(base * (slot.mult - 1));
    const floor = cust ? cust.floor : dest.type === 'house' ? 1 : 1 + Math.floor(Math.random() * dest.floors);
    let stairs = 0, hidden = 0;
    if (dest.type === 'villa') stairs = floor - 1;
    else if (floor > 1 && Math.random() < (dest.type === 'apt' ? 0.14 : 0.06)) hidden = Math.min(floor - 1, 8);
    const o = {
      id: G.oid++, rest, dest, cook, created: D.time, readyAt: D.time + cook, base, surge, wb: WEATHER[D.weather].bonus * ECON.PAY_MUL,
      floor, stairs, hidden, md, state: 'offer', born: G.clock, ttl: long ? 90 : 60, damaged: false, long,
    };
    if (!dest.picnic) attachCust(o, cust);
    G.offers.push(o); Fx.sfx('call');
    G.notif = { id: o.id, t: G.clock };
  }
  /* ---------- 가방: 편의점·카페에서 먹을 것을 사 두고, 숫자 키로 꺼내 먹는다 ---------- */
  const FOODS = [
    { id: 'tonic', name: '자양강장제', icon: '💊', shop: 'cvs', price: 3000, hp: 50, note: '체력 +50' },
    { id: 'gimbap', name: '삼각김밥', icon: '🍙', shop: 'cvs', price: 1500, hp: 18, note: '체력 +18' },
    { id: 'hotbar', name: '핫바', icon: '🌭', shop: 'cvs', price: 2000, hp: 24, note: '체력 +24' },
    { id: 'energy', name: '에너지드링크', icon: '⚡', shop: 'cvs', price: 2500, hp: 20, buff: 15, note: '체력 +20 · 15분간 덜 지친다' },
    { id: 'americano', name: '아메리카노', icon: '☕', shop: 'cafe', price: 3500, hp: 15, buff: 30, note: '체력 +15 · 30분간 덜 지친다' },
    { id: 'latte', name: '라떼', icon: '🥛', shop: 'cafe', price: 4000, hp: 32, note: '체력 +32' },
    { id: 'bread', name: '빵', icon: '🥐', shop: 'cafe', price: 3000, hp: 28, note: '체력 +28' },
  ];
  const BAG_MAX = 25, STACK = 5;   // 가방 25칸 (음식은 5개까지 한 칸에 쌓인다)
  const GEAR_BY = {}; for (const g of GEAR) GEAR_BY[g.id] = g;
  function bagItems() {
    const out = [];
    FOODS.forEach((f, fi) => { let n = (S.inv && S.inv[f.id]) || 0; while (n > 0) { out.push({ kind: 'food', id: f.id, n: Math.min(STACK, n), key: fi + 1, f }); n -= STACK; } });
    for (const t of Argue.TOOLS) { let n = (S.tools && S.tools[t.id]) || 0; while (n > 0) { out.push({ kind: 'tool', id: t.id, n: Math.min(STACK, n), t }); n -= STACK; } }
    for (const id of (S.gear && S.gear.own) || []) if (GEAR_BY[id]) out.push({ kind: 'gear', id, g: GEAR_BY[id] });
    return out;
  }
  const bagCount = () => bagItems().length;
  const bagCap = () => Math.min(BAG_MAX, 5 + 5 * up('pack'));   // 처음엔 5칸만 열림, 사이드 수납함 개조로 5칸씩
  const bagRoomFor = f => bagCount() < bagCap() || ((S.inv[f.id] || 0) % STACK !== 0);
  const toolRoom = id => bagCount() < bagCap() || (((S.tools || {})[id] || 0) % STACK !== 0);
  // 🎒 설전 아이템 사기 (가방에 5개씩 한 칸)
  function buyTool(id) {
    const t = Argue.TB[id]; if (!t) return;
    if (S.money < t.price) { UI.toast('돈이 부족하다', 'bad'); return; }
    if (!toolRoom(id)) { UI.toast('가방이 가득 찼다', 'bad'); return; }
    S.money -= t.price; D.st.spend.etc += t.price; S.tools = S.tools || {}; S.tools[id] = (S.tools[id] || 0) + 1;
    UI.toast(`${t.icon} ${t.name} 가방에 넣었다 — 사고 설전 때 쓴다`, 'good'); Fx.sfx('ok'); save();
  }
  // 장비: 입은 것들의 보호력 합 (같은 수트는 한 번만), 최대 60%
  function gearDef() { const seen = new Set(); let d = 0; for (const k in S.gear.eq) { const id = S.gear.eq[k]; if (id && !seen.has(id) && GEAR_BY[id]) { seen.add(id); d += GEAR_BY[id].def; } } return Math.min(0.6, d); }
  function gearLook() {
    const L = { shirt: 0xe8e8e8, sleeve: 'short', pants: 0x3a3a44, leg: 'short', shoe: 0xe8b898 };   // 아무것도 안 입으면 러닝셔츠·사각팬티·맨발
    for (const k of ['head', 'top', 'bottom', 'hands', 'feet', 'acc']) { const g = GEAR_BY[S.gear.eq[k]]; if (g) Object.assign(L, g.look); }
    return L;
  }
  function applyLook() { if (playerH && S) { const L = gearLook(); Human.restyle(playerH, L); dashRestyle(L); } }
  function buyGear(id) {
    const g = GEAR_BY[id]; if (!g) return;
    if (bagCount() >= bagCap()) { UI.toast('🎒 가방이 가득 찼다 — 안 쓰는 걸 정리하자', 'bad'); return; }
    if (S.money < g.price) { UI.toast('돈이 부족하다', 'bad'); return; }
    S.money -= g.price; D.st.spend.etc += g.price; S.gear.own.push(id);
    UI.toast(`${g.icon} ${g.name} 구입 — 가방에 넣었다 (Tab › 🎒 가방에서 입기)`, 'gold'); Fx.sfx('coin'); save();
  }
  function equipGear(id) {
    const g = GEAR_BY[id], i = S.gear.own.indexOf(id); if (!g || i < 0) return;
    const slots = g.covers || [g.slot], off = new Set();
    for (const k of slots) if (S.gear.eq[k]) off.add(S.gear.eq[k]);
    if (bagCount() - 1 + off.size > bagCap()) { UI.toast('🎒 벗은 옷을 넣을 가방 자리가 없다', 'bad'); return; }
    S.gear.own.splice(i, 1);
    for (const c of off) { for (const k in S.gear.eq) if (S.gear.eq[k] === c) S.gear.eq[k] = null; S.gear.own.push(c); }
    for (const k of slots) S.gear.eq[k] = id;
    applyLook(); Fx.sfx('ok'); UI.toast(`${g.icon} ${g.name} 착용${g.def ? ` — 사고 충격 -${Math.round(gearDef() * 100)}%` : ''}`, 'good'); save();
  }
  function unequipGear(slot) {
    const id = S.gear.eq[slot]; if (!id) return;
    if (bagCount() >= bagCap()) { UI.toast('🎒 가방이 가득 찼다', 'bad'); return; }
    for (const k in S.gear.eq) if (S.gear.eq[k] === id) S.gear.eq[k] = null;
    S.gear.own.push(id); applyLook(); Fx.sfx('step'); save();
  }
  function buyFood(id) {
    const f = FOODS.find(q => q.id === id); if (!f) return;
    if (!bagRoomFor(f)) { UI.toast(`🎒 가방이 가득 찼다 (${bagCap()}칸 — 오토바이 센터 🧳 사이드 수납함으로 늘리기)`, 'bad'); return; }
    if (S.money < f.price) { UI.toast('돈이 부족하다', 'bad'); return; }
    S.money -= f.price; D.st.spend.etc += f.price; S.inv[id] = (S.inv[id] || 0) + 1;
    UI.toast(`${f.icon} ${f.name} 가방에 넣었다 (${FOODS.indexOf(f) + 1}번 키로 먹기)`, 'good'); Fx.sfx('ok'); save();
  }
  function eatFood(i) {
    const f = FOODS[i]; if (!f || (G.mode !== 'play' && G.mode !== 'map')) return;
    if (!(S.inv[f.id] > 0)) { UI.toast(`${f.icon} ${f.name}이(가) 가방에 없다 — 🏪 편의점·☕ 카페에서 사 두자`); return; }
    if (P.onBike && Math.abs(P.v) > 1.5) { UI.toast('🛑 멈춘 다음에 먹자 (신호 대기 때 좋다)'); return; }
    if (D.hp >= 99.5 && !f.buff) { UI.toast('체력이 이미 가득하다'); return; }
    S.inv[f.id]--; healHp(f.hp); D.time += 0.5;
    if (f.buff) D.buffUntil = Math.max(D.buffUntil || 0, D.time) + f.buff;
    UI.toast(`${f.icon} ${f.name} 냠냠 — ${f.note}`, 'good'); Fx.sfx('ok');
    questEvent('eat'); save();
  }

  /* ---------- 장거리 콜 · 특별 의뢰 (퀵서비스 대행 · 손님 태우기) ----------
     장거리 콜: 보통 콜(직선 거리 120~520m)보다 훨씬 먼(900~1800m) 곳으로, 장거리 할증이 붙는다.
     특별 의뢰: 하루 3번쯤(오전·오후·저녁) 뜨는 큰 일감. 다른 동네 랜드마크(시청·병원·대학·운동장·물류센터·호텔…)까지 간다.
       · 퀵서비스 대행: 근처 사무실에서 서류를 받아 먼 곳 사무실·시설로 (배달처럼 사진으로 완료)
       · 손님 태우기: 역 출구에서 기다리는 손님을 태워 목적지 앞에 내려 준다. 넘어지거나 너무 빨리 달리거나 급브레이크를 밟으면 손님이 불편해한다 */
  const LONG_P = 0.14;
  let LANDMARKS = null;
  function landmarks() {
    if (LANDMARKS) return LANDMARKS;
    const USE = { '시청': '🏛', '병원': '🏥', '경기장': '🏟', '대학': '🎓', '물류창고': '📦', '공장': '🏭', '차고지': '🚌', '호텔': '🏨', '컨벤션': '🏛', '랜드마크': '🗼' };
    LANDMARKS = World.buildings.filter(b => USE[b.use] && b.door && !b.lux && World.nearestEdge(b.door.x, b.door.z, 35) && Nav.reachable(b.door)).map(b => ({ b, icon: USE[b.use] }));
    return LANDMARKS;
  }
  // 랜드마크 앞 차도 바깥 차로 자리 (오토바이를 세울 곳)
  function curbPoint(x, z) {
    const ne = World.nearestEdge(x, z, 80); if (!ne) return { x, z, nx: 0, nz: 1 };
    const dx = x - ne.x, dz = z - ne.z, l = Math.hypot(dx, dz) || 1, off = Math.max(0.5, ne.e.hw - 1.4);
    return { x: ne.x + dx / l * off, z: ne.z + dz / l * off, nx: dx / l, nz: dz / l, edge: ne.e };
  }
  function makeSpecial(kind) {
    const from = P.onBike ? P : { x: P.bx, z: P.bz };
    const L = landmarks(); if (!L.length) return false;
    const farFrom = p => L.filter(l => { const d = manh(l.b.door, p); return d > 850 && d < 1900; });
    let pickup, dest;
    if (kind === 'quick') {
      const offs = World.customers.filter(b => b.type === 'office' && !b.lux && Math.hypot(b.door.x - from.x, b.door.z - from.z) < 280 && Nav.reachable(b.door));
      if (!offs.length) return false;
      const ob = pick(offs), far = farFrom(ob.door); if (!far.length) return false;
      pickup = { name: ob.name.replace(/ \(.*\)/, '') + ' (퀵 접수)', door: ob.door, rest: { icon: '📄', cook: [0, 0] } };
      dest = pick(far).b;
    } else {
      const ex = []; for (const s of World.stations) for (const X of s.exits || []) ex.push({ s, X, d: Math.hypot(X.x - from.x, X.z - from.z) });
      ex.sort((a, b) => a.d - b.d); if (!ex.length || ex[0].d > 650) return false;
      const q = pick(ex.slice(0, 3).filter(e => e.d < 650)), pd = curbPoint(q.X.x, q.X.z), far = farFrom(pd); if (!far.length) return false;
      const lm = pick(far);
      pickup = { name: `${q.s.name} ${q.X.no}번 출구 손님`, door: pd, rest: { icon: '🧑', cook: [0, 0] }, wait: { x: q.X.x, z: q.X.z } };
      dest = { name: lm.icon + ' ' + lm.b.name.replace(/ \(.*\)/, ''), door: curbPoint(lm.b.door.x, lm.b.door.z), type: 'house', floors: 1, ride: true };
    }
    const md = manh(pickup.door, dest.door), k = km(md);
    const base = (kind === 'quick' ? r1000(8000 + k * 1500) : r1000(10000 + k * 1800)) * ECON.PAY_MUL;
    const o = { id: G.oid++, kind, special: true, rest: pickup, dest, cook: 0, created: D.time, readyAt: D.time, base, surge: 0, wb: 0,
      floor: 1, stairs: 0, hidden: 0, md, state: 'offer', born: G.clock, ttl: 150, damaged: false, comfort: 100 };
    if (kind === 'quick' && dest.floors > 1) o.floor = 1 + Math.floor(Math.random() * Math.min(dest.floors, 12));
    G.offers.push(o); Fx.sfx('call'); G.notif = { id: o.id, t: G.clock };
    UI.toast(kind === 'quick' ? `⭐ 특별 의뢰 — 퀵서비스 대행: ${dest.name.replace(/ \(.*\)/, '')}까지 서류 배송 (${fmtWon(base)})` : `⭐ 특별 의뢰 — 손님 태우기: ${dest.name}까지 (${fmtWon(base)})`, 'gold');
    return true;
  }
  // 하루 특별 의뢰 시간표: 오전·오후·저녁 한 번씩 (종류는 무작위)
  function planSpecials() {
    const R = (a, b) => (a + Math.random() * (b - a)) * 60;
    return [R(9.6, 11.5), R(14, 16.5), R(19, 21.5)].map(t => ({ t, kind: Math.random() < 0.5 ? 'quick' : 'ride', tries: 0 }));
  }
  function updateSpecials() {
    if (G.mode !== 'play' || !D.spec) return;
    const sp = D.spec[0];
    if (sp && D.time >= sp.t) {
      const busy = G.offers.some(o => o.special) || G.active.some(o => o.special);
      if (!busy && makeSpecial(sp.kind)) D.spec.shift();
      else if (++sp.tries > 4) D.spec.shift(); else sp.t = D.time + 8;
    }
    // 튜토리얼이 특별 의뢰 차례면 곧 하나 띄운다
    const q = TUT[S.tut];
    if (q && q.id === 'special' && !G.offers.some(o => o.special) && !G.active.some(o => o.special)) {
      if (D.tutSpecT == null) D.tutSpecT = D.time + 4;
      else if (D.time >= D.tutSpecT) { if (!makeSpecial(Math.random() < 0.5 ? 'quick' : 'ride')) makeSpecial('quick'); D.tutSpecT = D.time + 30; }
    }
  }
  // 손님 태우기: 오토바이를 손님 앞에 세우면 탑승, 목적지 앞에 세우면 하차. 가는 동안 승차감
  function updateRides(dt) {
    for (const o of G.active) {
      if (o.kind !== 'ride') continue;
      const stopped = P.onBike && Math.abs(P.v) < 1.5 && P.fallT <= 0;
      if (o.state === 'toRest') {
        if (stopped && Math.hypot(P.x - o.rest.door.x, P.z - o.rest.door.z) < 6) {
          o.state = 'carry'; o.pickedAt = D.time; o.lastV = P.v; if (o.fig) o.fig.active = false;
          UI.toast('🧑 손님이 뒤에 탔다 — 부드럽게 달리자 (과속·급브레이크·넘어짐은 별점 깎임)', 'good'); Fx.sfx('ok'); G.routeT = 0;
        }
      } else if (o.state === 'carry') {
        if (P.onBike) {
          const kmh = Math.abs(P.v) * 3.6, decel = ((o.lastV || 0) - P.v) / Math.max(dt, 1e-3);
          if (kmh > 62) { o.comfort -= 5 * dt; if (!(G.clock - (o.fastT || -99) < 7)) { o.fastT = G.clock; UI.toast('😨 손님: "좀 천천히 가요!"', 'bad'); } }
          if (decel > 9 && P.v > 2) { o.comfort -= 6; if (!(G.clock - (o.brakeT || -99) < 4)) { o.brakeT = G.clock; UI.toast('😵 손님: "아이고! 살살요!"', 'bad'); } }
          o.lastV = P.v; o.comfort = Math.max(0, o.comfort);
        }
        if (stopped && Math.hypot(P.x - o.dest.door.x, P.z - o.dest.door.z) < 7) { complete(o); return; }
      }
    }
  }

  /* ---------- 튜토리얼 퀘스트: 하나씩 해 보며 배운다 (끝내면 보상) ---------- */
  const TUT = [
    { id: 'accept', t: '첫 콜 받기', h: '폰 위에 콜 알림이 뜨면 <kbd>Y</kbd> 수락 (<kbd>O</kbd> 주문확인에서 골라도 된다)', r: 2000 },
    { id: 'pickup', t: '음식 픽업', h: '폰 내비 파란 선을 따라 <b style="color:#ff9a3a">주황 기둥</b> 음식점으로 → 멈추고 <kbd>E</kbd>로 내려 문 앞(주황 원)에서 <kbd>E</kbd> — 가게에 들어가 "픽업"', r: 2000 },
    { id: 'deliver', t: '첫 배달 완료', h: '<b style="color:#3ad0ff">하늘색 기둥</b> 배달지 문 앞(하늘색 원)에 서서, 음식이 가운데 올 때 <kbd>Space</kbd>로 사진', r: 3000 },
    { id: 'map', t: '지도 보기', h: '<kbd>M</kbd>으로 전체 지도를 열어 보자 — 지도를 찍으면 경유지가 된다', r: 1000 },
    { id: 'eat', t: '체력 관리', h: '❤️ 체력은 시간·걷기·계단·사고로 준다. 🏪 편의점이나 ☕ 카페 앞에서 <kbd>F</kbd>로 먹을 것을 사 두고, 멈춘 뒤 숫자 키(<kbd>1</kbd>~<kbd>7</kbd>)로 꺼내 먹기', r: 2000 },
    { id: 'multi', t: '묶음 배달', h: '콜을 2건 받아 동시에 진행해 보자 — <kbd>Z</kbd>로 목적지 전환', r: 3000 },
    { id: 'fuel', t: '주유하기', h: '⛽ 주유소 앞에 오토바이를 세우고 <kbd>F</kbd> → 주유', r: 2000 },
    { id: 'garage', t: '오토바이 점검', h: '🔧 오토바이 센터에서 <kbd>F</kbd> → 닳은 소모품을 하나 교체 (<kbd>Tab</kbd> 상태 메뉴에서 닳은 정도 확인)', r: 4000 },
    { id: 'long', t: '장거리 콜', h: '🚀 <b>장거리 할증</b> 콜을 1건 완료하자 — 멀지만 배달료가 크다', r: 5000 },
    { id: 'special', t: '특별 의뢰', h: '⭐ <b>퀵서비스 대행</b>이나 <b>손님 태우기</b> 의뢰를 1건 완료하자 — 다른 동네까지 간다', r: 10000 },
  ];
  function questEvent(ev, o) {
    if (!S || S.tut == null || S.tut >= TUT.length) return;
    const q = TUT[S.tut];
    const hit = q.id === ev || (ev === 'complete' && (q.id === 'deliver' || (q.id === 'long' && o && o.long) || (q.id === 'special' && o && o.special)));
    if (!hit) return;
    S.tut++; S.money += q.r;
    UI.toast(`📘 튜토리얼 완료: ${q.t} (+${fmtWon(q.r)})`, 'gold'); Fx.sfx('coin');
    const nx = TUT[S.tut];
    if (nx) setTimeout(() => UI.toast(`📘 다음: ${nx.t}`, 'good'), 1600);
    else setTimeout(() => UI.toast('📘 튜토리얼 끝! 이제 은하시를 마음껏 달리자', 'gold'), 1600);
    save();
  }
  function updateTutorial() {
    const q = S && TUT[S.tut]; if (!q) return;
    if (q.id === 'multi' && G.active.length >= 2) questEvent('multi');
    if (q.id === 'long' && !G.offers.some(o => o.long) && !G.active.some(o => o.long)) G.forceLong = true;
  }
  const quest = () => (S && S.tut < TUT.length ? { ...TUT[S.tut], i: S.tut, n: TUT.length } : null);

  /* ---------- 피크닉 손님: 천변 둔치·공원 돗자리에서 직접 만나 건넨다 ---------- */
  const picnicGroups = new Map();   // 자리 → { mat, people }
  let matMat = null;
  function picnicMat() {
    if (matMat) return matMat;
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.fillStyle = (i + j) % 2 ? '#e8e2d0' : '#d0453a'; g.fillRect(i * 8, j * 8, 8, 8); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter;
    return (matMat = new THREE.MeshLambertMaterial({ map: t }));
  }
  function picnicGroup(spot) {
    if (picnicGroups.has(spot)) return picnicGroups.get(spot);
    const yaw = Math.random() * 6.28, mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.0), picnicMat());
    mesh.rotation.set(-Math.PI / 2, 0, yaw); mesh.position.set(spot.x, CURB + 0.04, spot.z); scene.add(mesh);
    const people = [], n = 2 + Math.floor(Math.random() * 2), COL = [0xf0c060, 0x7ab0e0, 0xe08090, 0xffffff, 0x90d090];
    for (let i = 0; i < n; i++) {
      const a = yaw + i * 2.4, r = 0.9;
      const p = { active: true, x: spot.x + Math.cos(a) * r, z: spot.z + Math.sin(a) * r, hx: -Math.cos(a), hz: -Math.sin(a), col: COL[(i + Math.floor(spot.x)) % COL.length], down: i === 1 ? 1 : 0, sp: 0, phase: a, wave: false };
      if (i === 1) p.keep = true;   // 한 사람은 돗자리에 누워 있다
      people.push(p); Traffic.picnics.push(p);
    }
    const gp = { spot, mesh, people };
    picnicGroups.set(spot, gp);
    return gp;
  }
  function clearPicnics() {
    for (const g of picnicGroups.values()) { scene.remove(g.mesh); g.mesh.geometry.dispose(); }
    picnicGroups.clear(); Traffic.picnics.length = 0;
  }
  // 하루 시작: 둔치·공원 곳곳에 피크닉 나온 사람들 (일부가 주문을 한다)
  function resetPicnics() {
    clearPicnics();
    const spots = World.picnicSpots.slice().sort(() => Math.random() - 0.5);
    for (const s of spots.slice(0, Math.min(14, Math.ceil(spots.length * 0.4)))) picnicGroup(s);
  }
  function picnicDest(rest) {
    const busy = new Set([...G.offers, ...G.active].filter(o => o.dest.picnic).map(o => o.dest.spot));
    const cands = World.picnicSpots.filter(s => !busy.has(s) && manh(rest.door, s) > 120 && manh(rest.door, s) < 600);
    if (!cands.length) return null;
    return picnicDestAt(pick(cands));
  }
  function picnicDestAt(s) {
    const ne = World.nearestEdge(s.x, s.z, 80);
    picnicGroup(s);
    return { picnic: true, type: 'picnic', floors: 1, spot: s, name: s.name + ' 피크닉 손님', door: { x: s.x, z: s.z, fx: s.x, fz: s.z, nx: 0, nz: 1, edge: ne ? ne.e : null } };
  }
  // 배달 중인 피크닉 손님은 일어서서 손을 흔든다
  function updatePicnics() {
    for (const g of picnicGroups.values()) {
      const o = G.active.find(q => q.dest.picnic && q.dest.spot === g.spot);
      const c = g.people[0], waiting = !!(o && o.state === 'carry');
      c.wave = waiting;
      if (waiting) {
        const d = Math.hypot(P.x - c.x, P.z - c.z);
        if (d < 25) { c.hx = (P.x - c.x) / (d || 1); c.hz = (P.z - c.z) / (d || 1); }
        if (d < 22 && !o.hailed) { o.hailed = true; Fx.bubble(c.x, 2.3, c.z, '여기요~! 🙋', 2.2); }
      }
    }
  }
  function handover(o) {
    const g = picnicGroups.get(o.dest.spot), c = g && g.people[0];
    if (c) Fx.bubble(c.x, 2.3, c.z, pick(['감사합니다! 😋', '와 빨리 왔네요!', '잘 먹을게요~', '고생하셨어요!']), 2.2);
    UI.toast('🧺 피크닉 손님에게 직접 건넸다', 'good');
    complete(o);
  }
  function estimate(o) {
    const pos = P.onBike ? P : { x: P.bx, z: P.bz };
    const tRest = toMin(manh(pos, o.rest.door)), wait = Math.max(0, o.readyAt - (D.time + tRest)), tDel = toMin(o.md);
    const wet = D.weather === 'rain' || D.weather === 'snow' ? 1.15 : 1;
    const extra = (usesElevator(o) ? 2 + o.floor * 0.45 : 0) + (o.dest.lux ? 2.5 : 0) + (o.dest.picnic ? 1.5 : 0);
    return {
      eta: Math.round((tRest + wait + tDel) * wet + o.stairs * 0.8 + 3 + extra),
      limit: Math.round((Math.max(o.readyAt - D.time, tRest) + tDel * 1.4 * wet + 10 + o.stairs * 1.2 + extra * 1.3) * 1.2),
      pickKm: km(manh(pos, o.rest.door)), delKm: km(o.md),
    };
  }
  function accept(i) {
    const o = G.offers[i]; if (!o || (G.mode !== 'play' && G.mode !== 'map')) return;
    if (G.active.some(q => q.kind === 'ride')) { UI.toast('🧑 손님을 태우는 중에는 다른 콜을 받을 수 없다', 'bad'); Fx.sfx('bad'); return; }
    if (o.kind === 'ride' && G.active.length) { UI.toast('🧑 손님을 태우려면 진행 중인 배달을 먼저 끝내야 한다', 'bad'); Fx.sfx('bad'); return; }
    if (G.active.length >= stats().bag) { UI.toast(`배달통이 가득 찼다 (최대 ${stats().bag}건)`, 'bad'); Fx.sfx('bad'); return; }
    const e = estimate(o);
    o.state = 'toRest'; o.acceptAt = D.time; o.deadline = D.time + e.limit;
    G.offers.splice(i, 1); G.active.push(o); G.routeT = 0;
    if (o.kind === 'ride' && o.rest.wait) {   // 역 출구 앞에서 손 흔들며 기다리는 손님
      const w = o.rest.wait, d = o.rest.door, a = Math.atan2(d.x - w.x, d.z - w.z);
      o.fig = { active: true, x: w.x + Math.sin(a) * 1.5, z: w.z + Math.cos(a) * 1.5, hx: Math.sin(a), hz: Math.cos(a), col: 0x6a8ad0, down: 0, sp: 0, phase: Math.random() * 6, wave: true };
      Traffic.picnics.push(o.fig);
    }
    UI.toast(`콜 수락: ${o.rest.rest.icon} ${o.rest.name} → ${o.dest.name}`, 'good'); Fx.sfx('ok');
    questEvent('accept');
  }
  function reject(i) {
    const o = G.offers[i]; if (!o || (G.mode !== 'play' && G.mode !== 'map')) return;
    G.offers.splice(i, 1); Fx.sfx('step');
    if (G.notif && G.notif.id === o.id) G.notif = null;
  }
  const acceptId = id => accept(G.offers.findIndex(o => o.id === id));
  const rejectId = id => reject(G.offers.findIndex(o => o.id === id));
  // 상단 알림에 떠 있는 콜 (알림 시간이 지나면 주문확인 페이지에서만 보인다)
  function notifOffer() {
    if (!G.notif || G.clock - G.notif.t > CFG.NOTIF_SEC) return null;
    return G.offers.find(o => o.id === G.notif.id) || null;
  }
  function setPage(p) { G.page = p; Fx.sfx('step'); }
  function updateOrders(dt) {
    for (let i = G.offers.length - 1; i >= 0; i--) if (G.clock - G.offers[i].born > G.offers[i].ttl) G.offers.splice(i, 1);
    updateSpecials(); updateTutorial();
    G.nextOffer -= dt;
    if (G.nextOffer <= 0) {
      const dem = demandAt(D.time) * (0.6 + 0.1 * rating());
      if (G.offers.length < 4 && D.time < CFG.DAY_END - 15) makeOffer();
      G.nextOffer = Math.min(70, 8 / Math.max(0.05, dem)) * (0.5 + Math.random());
    }
  }
  function navTarget() {
    if (!G.active.length) return null;
    let o = G.active.find(a => a.id === G.navSel);
    if (!o) o = G.active.slice().sort((a, b) => a.deadline - b.deadline)[0];
    const d = o.state === 'toRest' ? o.rest.door : o.dest.door;
    return { o, x: d.x, z: d.z, door: d };
  }
  function cycleNav() {
    if (G.active.length < 2) return;
    const cur = navTarget().o, i = G.active.indexOf(cur);
    G.navSel = G.active[(i + 1) % G.active.length].id; G.routeT = 0;
  }
  function selectNav(id) { G.navSel = id; refreshRoute(); }
  // 경로: 지도에서 찍은 경유지들을 순서대로 거쳐 → 현재 배달 목적지(있으면)
  function updateRoute(dt) {
    G.routeT -= dt;
    if (G.routeT > 0) return;
    G.routeT = 0.35;
    if (G.wps.length && Math.hypot(P.x - G.wps[0].x, P.z - G.wps[0].z) < 11) {
      const w = G.wps.shift();
      UI.toast(G.wps.length ? `📍 경유지 도착 (${w.name}) — 다음 경유지로 안내합니다` : `🏁 목적지 도착 (${w.name})`, 'good'); Fx.sfx('ok');
    }
    const t = navTarget();
    const lux = t && t.o.state === 'carry' && t.o.dest.lux ? t.o.dest : null;
    if (lux && !G.wps.length && inComplex(lux)) {
      const pts = complexPath(lux, t);
      let d = 0; for (let k = 1; k < pts.length; k++) d += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      G.route = { pts, dist: d, legs: [d], turn: { dir: 'S', dist: d, road: '', arrive: true }, o: t.o, nwp: 0, walk: true };
      return;
    }
    const targets = G.wps.map(w => ({ x: w.x, z: w.z }));
    if (t) targets.push(lux ? lux.gate : t.door);
    if (!targets.length) { G.route = null; return; }
    G.route = Nav.routeMulti(P.x, P.z, targets, P.onBike ? { hx: P.hx, hz: P.hz } : null); G.route.o = t ? t.o : null; G.route.nwp = G.wps.length; G.route.gate = !!lux;
  }
  // 아파트 단지 울타리 안에 있는지
  function inComplex(b) { return MapGen.geo.inside([P.x, P.z], b.cluster.fence); }
  // 단지 안 걷는 길: 지금 블록 → (쪽문들) → 배달할 동이 있는 블록 → 현관
  function complexPath(b, t) {
    const C = b.cluster, L = C.loop, tgt = [t.x, t.z];
    if (!L || L.length < 3) return [[P.x, P.z], tgt];
    const near = (x, z) => { let bi = 0, bd = 1e9, bt = 0; for (let i = 0; i < L.length; i++) { const a = L[i], c = L[(i + 1) % L.length], dx = c[0] - a[0], dz = c[1] - a[1], l2 = dx * dx + dz * dz || 1, k = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l2, 0, 1), d = Math.hypot(x - a[0] - dx * k, z - a[1] - dz * k); if (d < bd) { bd = d; bi = i; bt = k; } } return { i: bi, t: bt, p: [L[bi][0] + (L[(bi + 1) % L.length][0] - L[bi][0]) * bt, L[bi][1] + (L[(bi + 1) % L.length][1] - L[bi][1]) * bt] }; };
    const a = near(P.x, P.z), z = near(tgt[0], tgt[1]);
    if (Math.hypot(P.x - tgt[0], P.z - tgt[1]) < Math.hypot(P.x - a.p[0], P.z - a.p[1]) + Math.hypot(tgt[0] - z.p[0], tgt[1] - z.p[1])) return [[P.x, P.z], tgt];
    const fw = [a.p], bw = [a.p];
    for (let i = a.i; i !== z.i; i = (i + 1) % L.length) fw.push(L[(i + 1) % L.length]);
    for (let i = a.i; i !== z.i; i = (i - 1 + L.length) % L.length) bw.push(L[i]);
    if (z.i === a.i) { fw.length = 1; bw.length = 1; }
    fw.push(z.p); bw.push(z.p);
    const len = p => p.reduce((s, q, k) => s + (k ? Math.hypot(q[0] - p[k - 1][0], q[1] - p[k - 1][1]) : 0), 0);
    return [[P.x, P.z], ...(len(fw) <= len(bw) ? fw : bw), tgt];
  }
  function refreshRoute() { G.routeT = 0; updateRoute(0); }
  function addWp(x, z) {
    if (G.wps.length >= 8) { UI.toast('경유지는 8곳까지 등록할 수 있다', 'bad'); return; }
    const a = Nav.attach(clamp(x, 1, World.SX - 1), clamp(z, 1, World.SZ - 1));
    let name = a.name || '골목';
    const st = World.stations.find(s => Math.hypot(s.x - a.x, s.z - a.z) < 40);
    if (st) name = st.name + ' 부근';
    G.wps.push({ id: G.wpId++, x: a.x, z: a.z, name });
    UI.toast(`📍 ${G.wps.length === 1 ? '목적지' : '경유지 ' + G.wps.length} 등록 — ${name}`, 'good'); Fx.sfx('ok');
    refreshRoute();
  }
  function removeWp(id) {
    const i = G.wps.findIndex(w => w.id === id); if (i < 0) return;
    const w = G.wps.splice(i, 1)[0];
    UI.toast(`📍 삭제 — ${w.name}`); Fx.sfx('step');
    refreshRoute();
  }
  function clearWps() {
    if (!G.wps.length) return;
    G.wps = []; UI.toast('📍 등록한 목적지를 모두 지웠다'); Fx.sfx('step');
    refreshRoute();
  }
  function beginDropoff(o) {
    const fl = o.stairs || o.hidden;
    if (o.hidden) UI.toast('🛗 엘리베이터 고장! 계단으로 올라가야 한다…', 'bad');
    if (fl > 0) { G.mini = { type: 'stairs', o, floors: fl, cur: 0, prog: 0, t: 0 }; G.mode = 'stairs'; }
    else if (usesElevator(o)) {
      o.usedElev = true;
      const top = Math.max(o.floor, o.dest.floors);
      G.mini = { type: 'elevator', o, phase: 'call', cur: 2 + Math.floor(Math.random() * (top - 1)), acc: 0, hold: 0.6 + Math.random() * 1.2, stop: 0, t: 0, t0: D.time };
      G.mode = 'elevator';
    }
    else startPhoto(o);
    UI.mini();
  }
  const usesElevator = o => !o.stairs && !o.hidden && o.floor >= 2 && (o.dest.type === 'apt' || o.dest.type === 'office');
  const ELEV_SPF = 0.32;   // 한 층 지나는 데 걸리는 실제 초
  // 엘리베이터 진행: 1층까지 내려오기(중간에 다른 층에서 서기도 함) → 문 열림 → 목적 층까지 올라가기
  function updateElevator(m, dt) {
    if (m.stop > 0) { m.stop -= dt; return; }
    if (m.phase === 'call') {
      if (m.cur > 1) {
        m.acc += dt;
        if (m.acc >= ELEV_SPF) {
          m.acc = 0; m.cur--;
          if (m.cur > 1 && Math.random() < 0.12) { m.stop = 1.1 + Math.random() * 0.8; m.msg = `🚪 ${m.cur}층에서 누가 타는 중…`; }
          else m.msg = '';
        }
      } else {
        m.hold -= dt;
        if (m.hold <= 0) { m.phase = 'up'; m.acc = 0; m.msg = ''; Fx.sfx('ok'); }
      }
    } else if (m.phase === 'up') {
      m.acc += dt;
      if (m.acc >= ELEV_SPF) { m.acc = 0; m.cur++; if (m.cur >= m.o.floor) { m.cur = m.o.floor; m.phase = 'arrive'; m.hold = 0.8; Fx.sfx('coin'); } }
    } else if (m.phase === 'arrive') {
      m.hold -= dt;
      if (m.hold <= 0) { startPhoto(m.o); UI.mini(); }
    }
  }
  function stairPress() {
    const m = G.mini; if (!m || m.type !== 'stairs') return;
    m.prog += 0.17; Fx.sfx('step');
    if (m.prog >= 1) { m.prog = 0; m.cur++; hurt(1.1, '계단'); if (G.mode === 'gameover') return; if (m.cur >= m.floors) { startPhoto(m.o); UI.mini(); } }
  }
  function startPhoto(o) {
    if (!o.evDone) {
      o.evDone = true;
      if (o.kind !== 'ride' && S.total >= 2 && Math.random() < DOOR_P) {
        const pool = DOOR_EV.filter(e => !e.ok || e.ok(o));
        if (pool.length) { G.mini = { type: 'door', o, ev: pick(pool), t: 0 }; G.mode = 'door'; return; }
      }
    }
    G.mini = { type: 'photo', o, t: Math.random() * 6, tries: 0, flash: 0 }; G.mode = 'photo';
  }
  function photoShoot() {
    const m = G.mini; if (!m || m.type !== 'photo') return;
    Fx.sfx('shutter'); m.flash = 1;
    const off = UI.photoOffset(m.t);
    if (Math.abs(off) < 48 || m.tries >= 2) complete(m.o);
    else { m.tries++; UI.toast('📸 음식이 잘렸다! 다시 찍자'); }
  }
  function complete(o) {
    const late = D.time - o.deadline - (o.reg ? REG_GRACE : 0);   // 단골은 3분쯤 늦어도 이해해 준다
    let stars = late <= 0 ? 5 : late <= 5 ? 4 : late <= 15 ? 3 : late <= 25 ? 2 : 1;
    if (o.damaged) stars = Math.max(1, stars - 2);
    if (o.kind === 'ride') { const c = o.comfort; stars = Math.min(stars, c >= 80 ? 5 : c >= 60 ? 4 : c >= 40 ? 3 : c >= 20 ? 2 : 1); if (o.fig) o.fig.active = false; }
    if (o.starAdj) stars = clamp(stars + o.starAdj, 1, 5);   // 문 앞 해프닝 결과
    let pay = o.base + o.surge + o.wb;
    if (stars <= 2) pay = r100(pay * 0.7);
    { const rb = ECON.RATING.find(q => rating() >= q[0]); if (rb) pay = r100(pay * (1 + rb[1])); }   // 평점 보너스 (4.8↑ +15% · 4.5↑ +5%)
    let tip = o.kind === 'ride' ? (o.comfort >= 90 ? pick([2000, 3000, 5000]) : 0)   // 편안하게 태워 주면 손님 팁
      : stars === 5 && Math.random() < (up('neon') ? 0.5 : 0.25) ? pick([500, 1000, 1000, 2000]) : 0;
    tip += o.tipAdd || 0;
    const st = D.st;
    // 연속 배달 콤보
    let cb = 0;
    if (late <= 0 && !o.damaged && stars >= 4) {
      D.combo = (D.combo || 0) + 1; st.bestCombo = Math.max(st.bestCombo || 0, D.combo);
      cb = r100(pay * (comboMul(D.combo) - 1));
    } else breakCombo(late > 0 ? '배달 지연' : o.damaged ? '음식이 엎어짐' : `별점 ${stars}개`);
    // 단골손님
    let ask = 0;
    if (o.cust) { const r = custDone(o, stars); tip += r.tip; ask = r.ask; }
    const rk = RANKS[S.rank || 0], rkB = rk.bonus ? r100(pay * rk.bonus) : 0;   // 🏅 등급 보너스
    let msn = 0; { const mi = MISSIONS.find(q => q.n === st.count + 1); if (mi) msn = r1000(mi.cash * (1 + rk.bonus)); }   // 🎯 오늘의 목표
    const total = pay + tip + cb + ask + rkB + msn;
    S.money += total; S.ratings.push(stars); if (S.ratings.length > 40) S.ratings.shift(); S.total++;
    st.count++; st.income += total; st.base += o.base; st.surge += o.surge; st.wbonus += o.wb; st.adj = (st.adj || 0) + pay - (o.base + o.surge + o.wb); st.rankB = (st.rankB || 0) + rkB; st.mission = (st.mission || 0) + msn; st.tips += tip;   // 별점 2개 이하 -30% · 평점 보너스 (BUG-0003: 명세에 안 보이던 것) st.comboB = (st.comboB || 0) + cb; st.ask = (st.ask || 0) + ask;
    st.stars.push(stars); st.mins.push(D.time - o.acceptAt); st.hourly[Math.floor(D.time / 60) % 24] += total;
    G.active.splice(G.active.indexOf(o), 1); G.mini = null; G.mode = 'play'; UI.mini(); G.routeT = 0;
    if (o.stairs || o.hidden) hurt((o.stairs || o.hidden) * 0.35, '계단');
    if (o.usedElev) { const down = (1.5 + o.floor * ELEV_SPF + 1) / SEC_PER_MIN; D.time += down; UI.toast(`🛗 엘리베이터로 ${o.floor}층에서 내려왔다 (+${Math.max(1, Math.round(down))}분)`); }
    const what = o.kind === 'ride' ? '🧑 손님 하차 — 운행 완료' : o.kind === 'quick' ? '📄 퀵 배송 완료' : '✅ 배달 완료';
    UI.toast(`${what}! +${fmtWon(pay)}${tip ? ' (팁 +' + fmtWon(tip) + ')' : ''}  ${'★'.repeat(stars)}${'☆'.repeat(5 - stars)}`, stars >= 4 ? 'gold' : 'bad');
    if (msn) setTimeout(() => { UI.toast(`🎯 오늘의 목표 ${st.count}건 달성! 보너스 +${fmtWon(msn)}`, 'gold'); Fx.sfx('coin'); }, 900);
    if (cb) UI.toast(`🔥 ${D.combo}연속 배달! ×${comboMul(D.combo).toFixed(2)} — 콤보 보너스 +${fmtWon(cb)}`, 'gold');
    else if (D.combo === 1) UI.toast('🔥 콤보 시작 — 늦지 않고·안 엎고·별 4개 이상으로 이어 가면 수입이 불어난다', 'good');
    if (o.kind === 'ride' && stars <= 3) UI.toast('😠 손님: "다시는 안 타요…" — 거칠게 달려서 별점이 깎였다', 'bad');
    if (o.damaged) UI.toast(o.kind === 'quick' ? '😡 고객: "서류가 다 구겨졌잖아요!" — 별점 하락' : '😡 고객: "음식이 다 엎어져서 왔어요!" — 별점 하락', 'bad');
    questEvent('complete', o);
    if (o.kind === 'quick') { const lt = Market.link('quick', { ok: true, name: o.rest.name }); if (lt) setTimeout(() => UI.toast(lt, 'gold'), 2500); }   // 퀵 서류 → 그 회사 주가 (30%)
    if (late > 0) UI.toast(`${Math.ceil(late)}분 지연 — 별점이 깎였다`, 'bad');
    Fx.sfx('coin'); save(); UI.saved();   // 배달 한 건 끝날 때마다 자동 저장
  }
  // 🏅 라이더 등급: 출근한 날·누적 배달이 둘 다 차면 승급 (하루에 한 단계) — 축하금·선물은 이날 정산에 들어간다
  function checkRank(st) {
    if (st.count > 0) S.workDays = (S.workDays || 0) + 1;
    const cur = S.rank || 0, nx = RANKS[cur + 1];
    if (!nx || (S.workDays || 0) < nx.days || S.total < nx.deliv) return null;
    S.rank = cur + 1;
    let gift = nx.giftTxt, extra = 0;
    if (nx.gift.up) { const u = UPGRADES.find(x => x.id === nx.gift.up), lv = up(nx.gift.up); if (lv < u.max) S.up[nx.gift.up] = lv + 1; else { extra = 1000000; gift = `${u.icon} ${u.name}은 이미 최고 단계 → 대신 100만 원`; } }
    if (nx.gift.bike) { if (!S.owned.includes(nx.gift.bike)) { S.owned.push(nx.gift.bike); S.bike = nx.gift.bike; S.parts = { tire: 1, oil: 1, filter: 1, pad: 1, plug: 1, frame: 1 }; S.broken = {}; S.fuel = BIKES.find(b => b.id === nx.gift.bike).tank; } else { extra = 2000000; gift = '이미 가진 바이크 → 대신 200만 원'; } }
    const cash = nx.cash + extra;
    S.money += cash; st.rankGift = cash; st.income += cash;
    return { rank: S.rank, icon: nx.icon, name: nx.name, bonus: nx.bonus, cash, gift, next: RANKS[S.rank + 1] || null };
  }
  function failAll(why) {
    for (const o of G.active) if (o.kind === 'quick') { const lt = Market.link('quick', { ok: false, name: o.rest.name }); if (lt) setTimeout(() => UI.toast(lt, 'bad'), 2500); }
    if (G.active.length) breakCombo('배달 실패');
    for (const o of G.active) { S.ratings.push(1); D.st.failed++; D.st.stars.push(1); }
    if (G.active.length) UI.toast(`${why} — 진행 중이던 ${G.active.length}건 배달 실패 (별점 1점)`, 'bad');
    G.active = [];
  }

  /* ---------- 수배·순찰·검문 ---------- */
  function updateCheckpoints() {
    const on = D.cps.filter(c => D.time >= c.start && D.time < c.end);
    const key = on.map(c => c.name).join(',');
    if (key !== D.cpOn) { D.cpOn = key; Traffic.setCheckpoints(on); }
  }
  function startChase(by) {
    Wd.chase = true; Wd.evade = 0;
    UI.toast(`🚓 ${by}에 걸렸다! 경찰 추격 시작 — 따돌리거나 멈춰서 처분을 받자`, 'bad'); Fx.sfx('alert');
  }
  function updateWanted(dt) {
    if (P.accCd > 0) P.accCd -= dt; if (P.ramCd > 0) P.ramCd -= dt;
    for (const cp of Traffic.checkpoints) if (!cp.seen && Math.hypot(P.x - cp.ox, P.z - cp.oz) < 60) { cp.seen = true; if (Wd.stars > 0) UI.toast(`⚠ 앞에 ${cp.name} 중인 경찰이 있다!`, 'bad'); }
    if (Wd.stars <= 0) return;
    if (!Wd.chase && D.time > Wd.until) { Wd.stars = 0; Wd.cost = 0; UI.toast('수배가 풀렸다… (사건 종결)', 'good'); return; }
    const pol = Traffic.police;
    if (!Wd.chase) {
      for (const c of Traffic.patrols()) {
        const d = Math.hypot(c.x - P.x, c.z - P.z);
        if (d < 34 && Traffic.sameCorridor(c.x, c.z, P.x, P.z)) { Traffic.convertPatrol(c); startChase('순찰차'); return; }
      }
      for (const cp of Traffic.checkpoints) {
        if (Math.hypot(cp.ox - P.x, cp.oz - P.z) < 22) { Traffic.spawnPoliceAt(cp.cx, cp.cz, cp.hx, cp.hz); startChase(cp.name + ' 경찰'); return; }
      }
      return;
    }
    if (!pol.active) { Wd.chase = false; return; }
    if (pol.leaving) return;
    const d = Math.hypot(P.x - pol.x, P.z - pol.z);
    if (d > 95 || (!pol.sees && d > 30)) Wd.evade += dt; else Wd.evade = Math.max(0, Wd.evade - dt * 2);
    if (Wd.evade > 9) {
      Wd.evade = 0; pol.leaving = true; Wd.chase = false;
      UI.toast(`🙌 추격을 따돌렸다! 하지만 ${fmtTime(Wd.until)}까지 수배 중 — 순찰차를 피하자`, 'good'); Fx.sfx('ok');
    }
  }
  const fineAmount = () => Math.round((Wd.cost + 300000 * Math.max(1, Wd.stars)) * ((up('muffler') || up('nitro') || up('neon')) ? 1.2 : 1) / 1000) * 1000;

  /* ---------- 날씨·행사·하늘 ---------- */
  function updateHeat(dt) {
    if (D.weather !== 'heat') return;
    let cooling = false;
    if (!P.onBike) for (const o of G.active) if (o.state === 'toRest' && Math.hypot(P.x - o.rest.door.x, P.z - o.rest.door.z) < 3) cooling = true;
    if (cooling) D.heat = Math.max(0, D.heat - 5 * dt);
    else D.heat += dt * (100 / 250) * (up('cool') ? 0.65 : 1) * (G.mode === 'stairs' ? 2.2 : 1);
    if (D.heat >= 70 && D.heatWarn < 1) { D.heatWarn = 1; UI.toast('🥵 어지럽다… 편의점에서 쉬어가자', 'bad'); }
    if (D.heat >= 90 && D.heatWarn < 2) { D.heatWarn = 2; UI.toast('🥵 열사병 직전! 당장 쉬어야 한다', 'bad'); Fx.sfx('alert'); }
    if (D.heat < 60) D.heatWarn = 0;
    if (D.heat >= 100) endDay('heat');
  }
  function updateEvent() {
    const ev = D.event; if (!ev) return;
    if (!D.eventOn && D.time >= ev.start && D.time < ev.end) {
      D.eventOn = true; Traffic.setClosure(ev); G.routeT = 0;
      UI.toast(`🚧 ${ev.name} 시작 — ${ev.where} 통제 (지도 빨간선)`, 'bad'); Fx.sfx('alert');
    } else if (D.eventOn && D.time >= ev.end) {
      D.eventOn = false; Traffic.setClosure(null); G.routeT = 0; UI.toast(`✅ ${ev.name} 종료 — 통제 해제`, 'good');
    }
  }
  const cDay = new THREE.Color(), cSet = new THREE.Color(0xe8905a), cNight = new THREE.Color(0x0b0f1c), cTmp = new THREE.Color();
  function updateSky() {
    const t = D.time / 60, w = D.weather;
    const night = clamp((t - 17.6) / 2.2, 0, 1);
    const warm = w === 'clear' || w === 'heat';
    cDay.setHex({ clear: 0x8ec5ee, rain: 0x68727e, snow: 0xc3ccd6, heat: 0xb4dcf4 }[w]);
    if (warm) { if (night < 0.5) cTmp.copy(cDay).lerp(cSet, night * 1.6); else cTmp.copy(cDay).lerp(cSet, 0.8).lerp(cNight, (night - 0.5) * 2); }
    else cTmp.copy(cDay).lerp(cNight, night);
    scene.background.copy(cTmp); scene.fog.color.copy(cTmp);
    const fog = { clear: [70, 220], rain: [35, 150], snow: [30, 135], heat: [70, 220] }[w];
    scene.fog.near = fog[0]; scene.fog.far = fog[1];
    const dim = w === 'rain' ? 0.72 : w === 'snow' ? 0.85 : w === 'heat' ? 1.15 : 1;
    hemi.intensity = lerp(2.2, 0.55, night) * dim; sun.intensity = lerp(2.0, 0.05, night) * dim;
    for (const m of World.facadeMats) m.emissiveIntensity = night * 0.85;
    Traffic.setNight(night);
    headlight.intensity = P.onBike ? night * 260 : 0;
    neon.intensity = up('neon') ? night * 30 + 4 : 0;
    G.night = night;
  }

  // 하늘(sky.js): 해·달·별·구름·비둘기. 카메라 월드 위치를 따라다닌다
  const camW = new THREE.Vector3();
  function updateSkyDome(dt) { camera.getWorldPosition(camW); Sky.update(dt, camW, D ? D.time / 60 : 12, D ? D.weather : 'clear', scene.background, World.surfY(P)); }

  /* ---------- 카메라·마커 ---------- */
  function updateCamera(dt) {
    P.bumpV -= 26 * dt; P.bumpY += P.bumpV * dt; if (P.bumpY < 0) { P.bumpY = 0; P.bumpV = 0; } if (P.bumpY > 0.25) P.bumpY = 0.25;
    P.gy += ((P.slab ? CURB : 0) - P.gy) * Math.min(1, 14 * dt);
    if (P.shake > 0) P.shake = Math.max(0, P.shake - dt * 1.6);
    const sx = (Math.random() - 0.5) * P.shake * 0.12, sy = (Math.random() - 0.5) * P.shake * 0.12;
    if (P.onBike) {
      World.clip.constant = 1000;
      const fall = P.fallT > 0 ? Math.min(1, (2.3 - P.fallT) * 5) * Math.min(1, P.fallT * 2.5) : 0;
      const va = Math.abs(P.v);
      const wob = (S && S.broken.tire ? Math.sin(G.clock * 14) * 0.012 * Math.min(1, va / 4) : 0);
      G.lookIdle = (G.lookIdle || 0) + dt;
      if (G.lookIdle > 1 || P.fallT > 0) { const k = Math.min(1, 2.6 * dt); P.lookYaw -= P.lookYaw * k; P.lookPitch -= P.lookPitch * k; }
      rig.position.set(P.x + P.hx * 0.08 + sx, EYE + P.gy + P.bumpY - fall * 0.55 + sy + World.surfY(P), P.z + P.hz * 0.08);
      P.pitchS = (P.pitchS || 0) + (Math.atan(World.slopeAt(P, P.hx, P.hz)) * 0.85 - (P.pitchS || 0)) * Math.min(1, 5 * dt);
      camera.position.set(0, 0, 0);
      camera.rotation.set(P.lookPitch, P.lookYaw, 0);
      {
        const mount = PHONE_MOUNT.clone(), tf = Math.tan(camera.fov * Math.PI / 360), asp = camera.aspect;
        const v = mount.clone().applyAxisAngle(AX_Y, -P.lookYaw).applyAxisAngle(AX_X, -P.lookPitch);
        const proj = q => [q.x / -q.z / (tf * asp), q.y / -q.z / tf];
        if (v.z > -0.05) G.phoneOff = { hide: true };
        else { const a = proj(v), b = proj(mount); G.phoneOff = { x: (a[0] - b[0]) * window.innerWidth / 2, y: -(a[1] - b[1]) * window.innerHeight / 2 }; }
      }
      const roll = P.steer * Math.min(1, va / 11) * 0.3 + fall * 1.15 + wob - clamp(P.lat * 0.05, -0.2, 0.2);
      rig.rotation.set(-0.06 - fall * 0.3 - P.bumpY * 0.2 + P.pitchS, P.yaw + Math.PI, roll);
      const fov = UI.set.fov + Math.min(12, va * 0.3) + (P.nitroT > 0 ? 8 : 0);
      if (Math.abs(camera.fov - fov) > 0.1) { camera.fov += (fov - camera.fov) * Math.min(1, 6 * dt); camera.updateProjectionMatrix(); }
      dash.visible = true; dash.rotation.y = P.steer * 0.24; dash.position.y = -0.29 - P.bumpY * 0.3;
      bikeMesh.visible = false; footMesh.visible = false;
      // 주행 중 주먹: 경쟁 라이더 쪽 손을 옆으로 휘두른다
      for (const s of [-1, 1]) {
        const k = P.punchT >= 0 && P.punchSide === s ? Math.sin(Math.min(1, P.punchT / PUNCH_DUR) * Math.PI) : 0;
        for (const m of dashHands[s]) { const b = m.userData.b; if (b) m.position.set(b.x + s * 0.34 * k, b.y + 0.1 * k, b.z - 0.22 * k); }
      }
      fitArms();
    } else {
      // 쿼터뷰: 캐릭터 뒤쪽 위에서 가깝게
      //   2026-11-27: 예전엔 카메라~주인공 사이 높은 건물을 잘라 냈다(벽에 구멍) → 이제 건물에 막히면 막힌 곳 앞까지 카메라를 당겨 온다(확대)
      World.clip.constant = 1000;
      if (camera.fov !== 50) { camera.fov = 50; camera.updateProjectionMatrix(); }
      rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); P.lookYaw = P.lookPitch = 0;
      const CD = 9.6;
      // 하늘 보기: 마우스를 더 내리면(camPitch < 0.12) 카메라는 낮게 두고 시선만 위로 든다
      const LOW = 0.12, lookUp = Math.max(0, LOW - G.camPitch);
      const pit = Math.max(LOW, G.camPitch);
      G.camPitchEff = G.camPitchEff === undefined ? pit : G.camPitchEff + (pit - G.camPitchEff) * Math.min(1, 10 * dt);
      // 건물에 막히면 바로 당기고, 트이면 천천히 다시 물러난다
      const want = CD * camReach(G.camPitchEff, CD);
      G.camDistEff = G.camDistEff === undefined || want < G.camDistEff ? want : G.camDistEff + (want - G.camDistEff) * Math.min(1, 2.5 * dt);
      const CDe = G.camDistEff, hz = Math.cos(G.camPitchEff) * CDe;
      const th = World.surfY(P);
      camera.position.set(P.x + Math.sin(G.camYaw) * hz, Math.sin(G.camPitchEff) * CDe + (P.slab ? CURB : 0) + th, P.z + Math.cos(G.camYaw) * hz); camera.lookAt(P.x, 0.6 + P.jumpY * 0.5 + (P.slab ? CURB : 0) + th, P.z);
      G.lookUpEff = (G.lookUpEff || 0) + (lookUp - (G.lookUpEff || 0)) * Math.min(1, 8 * dt);
      if (G.lookUpEff > 0.001) camera.rotateX(G.lookUpEff);
      neon.position.y = 0.25 + Terrain.h(P.bx, P.bz) + (P.bLift || 0);
      dash.visible = false;
      bikeMesh.visible = true; bikeMesh.position.set(P.bx, P.bLift ? P.bLift : World.onSlab(P.bx, P.bz) ? CURB : 0, P.bz); bikeMesh.rotation.y = P.byaw; bikeMesh.rotation.z = 0.12;
      footMesh.visible = true; footMesh.position.set(P.x, (P.up ? P.ySurf - Terrain.h(P.x, P.z) : P.slab ? CURB : 0) + P.jumpY, P.z); footMesh.rotation.y = P.footYaw;
      animPlayer(dt);
      footBag.visible = G.active.some(o => o.state === 'carry');
    }
  }
  // 도보 시점: 카메라 → 캐릭터 시선이 건물 벽(잘린 높이 아래)을 지나는지 (평면 좌표로 판단)
  // 주인공 머리에서 카메라 쪽으로 나아가다 건물(벽·지붕 아래)에 처음 닿는 곳까지의 비율 (0~1, 안 닿으면 1)
  //   벽에서 0.45m 앞에 멈춰 벽이 화면을 덮지 않게 (벽에 바짝 붙으면 0.6m 까지 당긴다)
  function camReach(pitch, CD) {
    const hz = Math.cos(pitch) * CD, cx = P.x + Math.sin(G.camYaw) * hz, cz = P.z + Math.cos(G.camYaw) * hz, cy = Math.sin(pitch) * CD;
    const ty = 1.0, N = 48, M = 0.45;
    for (let i = 1; i <= N; i++) {
      const t = i / N, x = P.x + (cx - P.x) * t, z = P.z + (cz - P.z) * t, y = ty + (cy - ty) * t;
      for (const s of World.solidsNear(x, z)) if (s.h !== undefined && y < s.h + M && x > s.x0 - M && x < s.x1 + M && z > s.z0 - M && z < s.z1 + M && (MapGen.geo.inside([x, z], s.poly) || MapGen.geo.polyDist([x, z], s.poly) < M)) return Math.max(0.6 / CD, (i - 1) / N);
    }
    return 1;
  }
  function sightBlocked(pitch, CD) {
    const hz = Math.cos(pitch) * CD, cx = P.x + Math.sin(G.camYaw) * hz, cz = P.z + Math.cos(G.camYaw) * hz, cy = Math.sin(pitch) * CD;
    const CUT = CURB + 2.6, M = 0.35;   // 발끝까지 보이게, 건물 둘레는 조금 넉넉히
    for (const ty of [0.25, 1.0]) for (let i = 1; i < 20; i++) {
      const t = i / 20, x = cx + (P.x - cx) * t, z = cz + (P.z - cz) * t, y = cy + (ty - cy) * t;
      if (y >= CUT) continue;
      for (const s of World.solidsNear(x, z)) if (s.h !== undefined && y < s.h && x > s.x0 - M && x < s.x1 + M && z > s.z0 - M && z < s.z1 + M && (MapGen.geo.inside([x, z], s.poly) || MapGen.geo.polyDist([x, z], s.poly) < M)) return true;
    }
    return false;
  }
  // 음식점 간판 아래에 조리 진행 표시기 (주문 받은 음식점만)
  const cookBars = [];
  function buildCookBars() {
    for (let i = 0; i < 6; i++) {
      const cv = document.createElement('canvas'); cv.width = 320; cv.height = 72;
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.81), new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide }));
      m.visible = false; scene.add(m);
      cookBars.push({ m, cv, tex, key: '' });
    }
  }
  function updateCookBars() {
    let i = 0;
    const seen = new Set();
    for (const o of G.active) {
      if (o.state !== 'toRest' || seen.has(o.rest) || i >= cookBars.length) continue;
      seen.add(o.rest);
      const cb = cookBars[i++], d = o.rest.door, left = o.readyAt - D.time, prog = clamp(1 - left / o.cook, 0, 1), ready = left <= 0;
      cb.m.position.set(d.fx + d.nx * 0.3, CURB + 2.85, d.fz + d.nz * 0.3); cb.m.rotation.y = Math.atan2(d.nx, d.nz); cb.m.visible = true;
      const key = ready ? 'R' : Math.round(prog * 60) + '|' + Math.ceil(left);
      if (cb.key === key) continue;
      cb.key = key;
      const g = cb.cv.getContext('2d');
      g.clearRect(0, 0, 320, 72);
      g.fillStyle = 'rgba(10,14,20,.88)'; g.beginPath(); g.roundRect(2, 2, 316, 68, 14); g.fill();
      g.fillStyle = 'rgba(255,255,255,.14)'; g.beginPath(); g.roundRect(14, 44, 292, 16, 8); g.fill();
      g.fillStyle = ready ? '#3ad06a' : '#ff9a3a'; g.beginPath(); g.roundRect(14, 44, Math.max(16, 292 * prog), 16, 8); g.fill();
      g.fillStyle = '#fff'; g.font = 'bold 24px "Malgun Gothic", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(ready ? '✅ 준비 완료! 픽업하세요' : `🍳 조리 중 · ${Math.ceil(left)}분 남음`, 160, 23);
      cb.tex.needsUpdate = true;
    }
    for (; i < cookBars.length; i++) cookBars[i].m.visible = false;
  }
  function updateBeams() {
    const nav = navTarget();
    let i = 0;
    for (const o of G.active) {
      if (i >= beams.length) break;
      const b = beams[i++], d = o.state === 'toRest' ? o.rest.door : o.dest.door, col = o.state === 'toRest' ? 0xff9a3a : 0x3ad0ff;
      b.g.visible = true; b.g.position.set(d.x, 0, d.z);
      b.cyl.material.color.setHex(col); b.ring.material.color.setHex(col);
      b.cyl.material.opacity = (nav && nav.o === o ? 0.42 : 0.2) + Math.sin(G.clock * 4) * 0.05;
      b.cyl.visible = P.onBike;
      const s = 1 + Math.sin(G.clock * 4) * 0.08; b.ring.scale.set(s, s, 1);
    }
    for (; i < beams.length; i++) beams[i].g.visible = false;
  }

  /* ---------- 고지서(벌금·과태료): 그 자리에서 내지 않고 하루 정산 때 한꺼번에 날아온다 ---------- */
  function addTicket(what, detail, amount) { (D.tickets || (D.tickets = [])).push({ what, detail, amount, time: D.time }); }
  /* ---------- 하루 종료 ---------- */
  function endDay(reason) {
    if (G.mode === 'summary') return;
    D.over = true;
    failAll(reason === 'heat' ? '열사병으로 쓰러졌다' : '퇴근');
    for (const a of G.accs.slice()) if (!a.leaving) hitAndRun(a);
    const st = D.st;
    // 오늘 받은 고지서를 정산
    st.tickets = (D.tickets || []).slice();
    for (const t of st.tickets) { S.money -= t.amount; st.spend.fine += t.amount; }
    if (reason === 'heat') { const extra = Math.min(Math.max(0, S.money), 30000); S.money -= extra; st.spend.etc += extra; }
    if (S.ins.refund > 0) { S.money += S.ins.refund; st.accIn += S.ins.refund; S.ins.refund = 0; }
    if (st.acc === 0) S.ins.grade = Math.max(1, S.ins.grade - INS.DECAY);
    const rankUp = checkRank(st);
    const spend = Object.values(st.spend).reduce((a, b) => a + b, 0);
    const income = st.income + st.accIn;
    S.history.push({
      day: S.day, weather: D.weather, count: st.count, income, spend, net: income - spend,
      avgStar: st.stars.length ? st.stars.reduce((a, b) => a + b, 0) / st.stars.length : 0, dist: st.dist, reason, acc: st.acc,
    });
    if (S.history.length > 30) S.history.shift();
    G.lastDay = { day: S.day, reason, st, weather: D.weather, endTime: D.time, rankUp };
    S.day += reason === 'heat' ? 2 : 1;
    Traffic.removePolice(); Wd.stars = 0; Wd.chase = false;
    for (const a of G.accs) { if (a.car) { a.car.held = false; a.car.accident = false; } }
    G.accs = []; Traffic.owners.length = 0;
    Fx.engine(0, false, false); Fx.siren(false, 0);
    save();
    G.mode = 'summary';
    UI.bigMap(false);
    UI.summary();
  }

  /* ---------- 창 버튼 동작 ---------- */
  function act(name, arg) {
    const st = S ? stats() : null;
    switch (name) {
      case 'new': S = newSave(); save(); UI.hideTitle(); startDay(); break;
      case 'continue': { const sn = readSlot(0); UI.hideTitle(); if (sn && sn.day) { S = sn.S; enterDay(sn.day); } else startDay(); break; }
      case 'slotSave': {
        const why = saveBlock(); if (why) { UI.toast(why, 'bad'); Fx.sfx('bad'); return; }
        if (writeSlot(arg)) { UI.toast(`💾 ${arg}번 칸에 저장했다 — ${S.day}일차 ${fmtTime(D.time)}`, 'good'); Fx.sfx('ok'); }
        else UI.toast('저장하지 못했다 (브라우저 저장 공간 문제)', 'bad');
        UI.refreshSave(); break;
      }
      case 'slotLoad': if (!loadSlot(arg)) return; break;
      case 'slotDel': try { localStorage.removeItem(slotKey(arg)); } catch (e) { /* 무시 */ } UI.toast(`🗑 ${arg}번 칸을 지웠다`); UI.refreshSave(); if (G.mode === 'title') UI.titleSlots(); return;
      case 'go': UI.close(); G.mode = 'play'; break;
      case 'close': UI.close(); G.mode = G.mini ? G.mini.type : 'play'; break;
      case 'accDeal': if (G.curAcc) resolveAcc(G.curAcc, 'deal'); break;
      case 'accIns': if (G.curAcc) resolveAcc(G.curAcc, 'ins'); break;
      case 'accArgue': if (G.curAcc && !G.curAcc.argued) { UI.close(); Argue.start(G.curAcc); } return;   // 🗣 설전 (argue.js)
      case 'accDuel': if (G.curAcc && G.curAcc.thug && !G.curAcc.duelDone) Duel.start(G.curAcc); return;   // 👊 맞짱 (duel.js)
      case 'spar': { if (S.money < 10000) { UI.toast('돈이 부족하다', 'bad'); break; } S.money -= 10000; D.st.spend.etc += 10000; leaveRest(); Duel.start(null, { practice: true }); return; }
      case 'fuelFull': case 'fuel5000': {
        const need = st.tank - S.fuel; if (need < 0.05) { UI.toast('이미 가득 찼다'); break; }
        let liters = name === 'fuelFull' ? need : Math.min(need, 5000 / CFG.FUEL_PRICE);
        let cost = Math.ceil(liters * CFG.FUEL_PRICE / 100) * 100;
        if (cost > S.money) { cost = Math.floor(Math.max(0, S.money) / 100) * 100; liters = cost / CFG.FUEL_PRICE; }
        if (cost <= 0) { UI.toast('돈이 없다…', 'bad'); break; }
        S.money -= cost; S.fuel = Math.min(st.tank, S.fuel + liters); D.st.spend.fuel += cost;
        UI.toast(`⛽ ${liters.toFixed(1)}L 주유 (-${fmtWon(cost)})`, 'gold'); Fx.sfx('coin'); questEvent('fuel'); break;
      }
      case 'buyFood': buyFood(arg); break;
      case 'buyTool': buyTool(arg); break;
      case 'buyGear': buyGear(arg); break;
      case 'equipGear': equipGear(arg); break;
      case 'repair': {
        const pt = PARTS.find(p => p.id === arg); if (S.money < pt.price) { UI.toast('돈이 부족하다', 'bad'); break; }
        S.money -= pt.price; D.st.spend.repair += pt.price; S.parts[arg] = 1; delete S.broken[arg];
        UI.toast(`${pt.icon} ${pt.name} 교체 완료`, 'good'); Fx.sfx('ok'); questEvent('garage'); break;
      }
      case 'upgrade': {
        const u = UPGRADES.find(x => x.id === arg), lv = up(arg); if (lv >= u.max) break;
        const price = u.price[lv]; if (S.money < price) { UI.toast('돈이 부족하다', 'bad'); break; }
        S.money -= price; D.st.spend.etc += price; S.up[arg] = lv + 1;
        UI.toast(arg === 'pack' ? `${u.icon} ${u.name} ${lv + 1}단계 — 소지품 ${bagCap()}칸으로 늘었다` : `${u.icon} ${u.name} 장착!`, 'gold'); Fx.sfx('coin'); break;
      }
      case 'buyBike': {
        const b = BIKES.find(x => x.id === arg);
        if (!S.owned.includes(arg)) {
          if (S.money < b.price) { UI.toast('돈이 부족하다', 'bad'); break; }
          S.money -= b.price; D.st.spend.etc += b.price; S.owned.push(arg);
          S.parts = { tire: 1, oil: 1, filter: 1, pad: 1, plug: 1, frame: 1 }; S.broken = {}; S.fuel = b.tank * 0.5;
          UI.toast(`${b.icon} ${b.name} 구입! 새 차라 소모품도 새것`, 'gold'); Fx.sfx('coin');
        }
        S.bike = arg; S.fuel = Math.min(S.fuel, b.tank);
        if (G.active.length > stats().bag) UI.toast('배달통보다 많은 건을 들고 있다 — 서둘러 배달하자', 'bad');
        break;
      }
      case 'drink': {
        if (S.money < 2000) { UI.toast('돈이 부족하다', 'bad'); break; }
        S.money -= 2000; D.st.spend.etc += 2000; D.heat = Math.max(0, D.heat - 70);
        UI.toast('🥤 이온음료 벌컥벌컥 — 체온이 내려갔다', 'good'); Fx.sfx('ok'); break;
      }
      case 'restCvs': D.time += 10; D.heat = Math.max(0, D.heat - 45); healHp(20); UI.toast('🪑 10분 쉬었다 (체력 +20)', 'good'); break;
      case 'tonic': {
        if (S.money < 3000) { UI.toast('돈이 부족하다', 'bad'); break; }
        if (D.hp >= 99) { UI.toast('체력이 이미 가득하다'); break; }
        S.money -= 3000; D.st.spend.etc += 3000; healHp(55);
        UI.toast('💊 자양강장제 원샷! 체력 +55', 'good'); Fx.sfx('ok'); break;
      }
      case 'revive': wakeAtHospital(); break;
      case 'treat': {
        if (S.money < 30000) { UI.toast('돈이 부족하다', 'bad'); break; }
        if (D.hp >= 99) { UI.toast('지금은 치료가 필요 없다'); break; }
        S.money -= 30000; D.st.spend.etc += 30000; D.time += 20; D.hp = 100; D.hpWarn = 0; D.heat = 0;
        UI.toast('🩺 치료 완료 — 체력 100 (20분 소요)', 'good'); Fx.sfx('ok'); break;
      }
      case 'payFine': {
        const f = fineAmount(); addTicket('🚓 경찰 단속', '뺑소니·도주 등 벌금·피해보상', f);
        Object.assign(Wd, { stars: 0, cost: 0, chase: false, until: 0 }); Traffic.removePolice(); UI.close(); G.mode = 'play';
        UI.toast(`📮 벌금·피해보상 ${fmtWon(f)} — 고지서로 오늘 정산 때 낸다. 사건 종결`, 'bad'); break;
      }
      case 'jail': {
        const f = Math.min(Math.max(0, S.money), Math.round(fineAmount() * 0.3 / 1000) * 1000); S.money -= f; D.st.spend.fine += f;
        failAll('유치장에 갇혔다'); D.time += 180;
        Object.assign(Wd, { stars: 0, cost: 0, chase: false, until: 0 }); Traffic.removePolice(); UI.close(); G.mode = 'play';
        UI.toast('🚔 유치장에서 3시간… 풀려났다', 'bad'); break;
      }
      case 'endDay': UI.close(); endDay('quit'); break;
      case 'nextDay': UI.close(); startDay(); break;
    }
    save();
  }

  /* ---------- 교통 모듈이 부르는 콜백 ---------- */
  function onBusted() {
    if (G.mode !== 'play') return;
    Secret.onBusted();
    G.mode = 'modal'; P.v = P.vx = P.vz = 0; Fx.siren(false, 0);
    UI.busted(fineAmount(), S.money >= fineAmount());
  }
  function onRammed() {
    if (P.ramCd > 0) return; P.ramCd = 1.5;
    P.vx *= 0.25; P.vz *= 0.25; P.shake = 1; Fx.sfx('crash'); UI.warn('경찰차가 들이받았다!');
    damageBike(0.3, '경찰차 충돌');
  }
  function onShove(nx, nz) {
    const g = P.guard ? 0.35 : 1;
    P.vx += nx * 3.4 * g; P.vz += nz * 3.4 * g; P.shake = 0.7 * g; Fx.sfx(P.guard ? 'block' : 'bump'); UI.warn(P.guard ? '막았다!' : '퍽!');
    hurt(P.guard ? 1 : 3, '경쟁 라이더');
  }

  /* ---------- 주먹다짐 ---------- */
  const pst = { t: 0, move: 0, ph: 0 }, fst = { t: 0, move: 0, ph: 0 };
  function animPlayer(dt) {
    P.guardK = clamp(P.guardK + (P.guard ? 9 : -9) * dt, 0, 1);
    const near = fighters.some(f => (f.st === 'fight' || f.st === 'approach') && Math.hypot(f.x - P.x, f.z - P.z) < 6);
    pst.t = G.clock; pst.move = P.walking ? (P.sprint ? 2 : 1) : 0; pst.ph = P.walkT * (P.sprint ? 1.1 : 0.7);
    pst.jump = P.jumpY > 0.05; pst.guard = P.guardK; pst.fight = near || P.fightT > 0 || P.guardK > 0.5;
    pst.punch = P.punchT >= 0 ? Math.min(1, P.punchT / punchDur()) : -1; pst.side = P.punchSide; pst.pk = P.punchK;
    pst.stagger = P.stagT > 0 ? Math.min(1, P.stagT * 3) : 0; pst.hitSide = P.hitSide || 0; pst.down = false; pst.wave = false;
    Human.animate(playerH, pst);
  }
  // 주먹: 도보에선 잽 → 스트레이트 → 훅 → 어퍼컷 콤보 (끝나고 0.45초 안에 다시 누르면 다음 기술, 동작 중에 누르면 이어서)
  const PUNCH_MUL = [0.75, 1, 1.25, 1.45], PUNCH_NAME = ['잽', '스트레이트', '훅', '어퍼컷'];
  const punchDur = () => P.onBike ? PUNCH_DUR : Human.PUNCH[P.punchK];
  function punch() {
    if (P.fallT > 0 || P.stagT > 0) return;
    if (P.punchT >= 0) { if (!P.onBike && P.punchT / punchDur() > 0.25) P.punchQ = true; return; }
    startPunch();
  }
  function startPunch() {
    P.punchT = 0; P.punchHit = false; P.punchQ = false;
    if (P.onBike) {
      const c = bikePunchTarget();
      P.punchSide = c && ((c.x - P.x) * -P.hz + (c.z - P.z) * P.hx) < 0 ? -1 : 1;
    } else {
      P.combo = P.comboT > 0 ? (P.combo + 1) % 4 : 0; P.comboT = 0;
      P.punchK = P.combo; P.punchSide = P.punchK === 0 || P.punchK === 2 ? -1 : 1; P.fightT = 3;
      let tgt = null, bd = 2.6;   // 가까운 싸움 상대 쪽으로 몸을 돌린다
      for (const f of fighters) if (f.st === 'fight' || f.st === 'approach' || (f.q && f.st === 'idle')) { const d = Math.hypot(f.x - P.x, f.z - P.z); if (d < bd) { bd = d; tgt = f; } }
      if (tgt) P.footYaw = Math.atan2(tgt.x - P.x, tgt.z - P.z);
      hurt(0.2, '주먹질');
    }
    Fx.sfx('step');
  }
  function updatePunch(dt) {
    if (P.stagT > 0) P.stagT -= dt;
    if (P.comboT > 0) P.comboT -= dt;
    if (P.fightT > 0) P.fightT -= dt;
    if (!(P.punchT >= 0)) return;
    P.punchT += dt;
    const dur = punchDur(), p = P.punchT / dur;
    if (!P.onBike && p > 0.1 && p < Human.HIT) {   // 뻗는 동안 앞으로 한 발 파고든다 (상대에 붙어 있으면 그대로)
      const fx = Math.sin(P.footYaw), fz = Math.cos(P.footYaw);
      if (!fighters.some(f => f.st !== 'down' && Math.hypot(f.x - P.x, f.z - P.z) < 0.88)) {
        const sp = [0.18, 0.34, 0.2, 0.14][P.punchK] / ((Human.HIT - 0.1) * dur);
        P.x += fx * sp * dt; P.z += fz * sp * dt; World.collide(P, 0.3, true);
      }
    }
    if (!P.punchHit && p >= (P.onBike ? 0.3 : Human.HIT)) { P.punchHit = true; if (P.onBike) bikePunchHit(); else footPunchHit(); }
    if (P.punchT >= dur) { P.punchT = -1; if (!P.onBike) { P.comboT = 0.45; if (P.punchQ) startPunch(); } }
  }
  function bikePunchTarget() {
    let best = null, bd = 2.6;
    for (const c of Traffic.cars) if (c.active && c.kind === 1 && c.mode === 2) { const d = Math.hypot(c.x - P.x, c.z - P.z); if (d < bd) { bd = d; best = c; } }
    return best;
  }
  function bikePunchHit() {
    const c = bikePunchTarget(); if (!c) return;
    const dx = c.x - P.x, dz = c.z - P.z, d = Math.hypot(dx, dz) || 1;
    if (d > 2.3) return;
    Fx.sfx('punch'); P.shake = 0.3;
    if (Traffic.hitRider(c, dx / d, dz / d)) UI.toast('🥊 경쟁 라이더가 휘청이더니 물러난다!', 'good');
  }
  function footPunchHit() {
    const fx = Math.sin(P.footYaw), fz = Math.cos(P.footYaw);
    for (const f of fighters) {
      if (f.st !== 'fight' && f.st !== 'approach' && !(f.q && f.st === 'idle')) continue;
      const dx = f.x - P.x, dz = f.z - P.z, d = Math.hypot(dx, dz);
      if (d < 1.32 && (dx * fx + dz * fz) / (d || 1) > 0.3) { hitFighter(f, fx, fz, P.punchK); return; }
    }
    const p = Traffic.punchPerson(P.x, P.z, fx, fz, 1.3);
    if (p) {
      Fx.sfx('punch');
      Wd.stars = Math.min(3, Math.max(Wd.stars, 1)); Wd.until = Math.max(Wd.until, D.time + 180); Wd.cost += 50000; Wd.by = '폭행';
      UI.toast('🚨 지나가던 사람을 때렸다! 폭행으로 신고되었다', 'bad');
    }
  }
  function hitFighter(f, fx, fz, k) {
    k = k || 0;
    const blocked = f.guardT > 0 && k < 2, push = blocked ? 0.15 : [0.3, 0.45, 0.6, 0.75][k];   // 훅·어퍼컷은 가드 옆·아래로 파고든다
    f.hp -= blocked ? 3 : (15 + Math.random() * 7) * PUNCH_MUL[k];
    f.stagT = blocked ? 0.15 : [0.3, 0.4, 0.5, 0.6][k]; f.hitSide = k === 2 ? 1 : k === 3 ? 0 : (Math.random() < 0.5 ? -0.4 : 0.4);
    if (!blocked) { f.punchT = -1; f.guardT = 0; }
    f.x += fx * push; f.z += fz * push;
    Fx.sfx(blocked ? 'block' : 'punch');
    if (!blocked) { G.hitStop = 0.04 + 0.025 * k; P.shake = Math.max(P.shake, 0.2 + 0.12 * k); }
    if (!blocked && k >= 2) Fx.bubble(f.x, 2.3, f.z, k === 3 ? '💥 어퍼컷!' : '💥 훅!', 0.8, 0.8);
    else if (!blocked && Math.random() < 0.35) Fx.bubble(f.x, 2.2, f.z, pick((f.q && f.q.ouch) || ['윽!', '크헉', '이 자식이!']), 1);
    if (f.q && f.q.onHit) f.q.onHit(f);
    if (f.hp <= 0 && f.q) {
      f.st = 'down'; f.t = 0; f.punchT = -1; D.st.fights = (D.st.fights || 0) + 1;
      if (f.q.onDown) f.q.onDown(f);
      return;
    }
    if (f.hp <= 0) {
      f.st = 'down'; f.t = 0; f.punchT = -1;
      Fx.bubble(f.x, 2.2, f.z, '아이고…', 1.6);
      UI.toast('🥊 경쟁 라이더를 때려눕혔다! (정당방위)', 'good');
      D.st.fights = (D.st.fights || 0) + 1;
    }
  }
  function playerPunched(f, nx, nz) {
    if (P.guard) { hurt(1, '주먹다짐'); Fx.sfx('block'); f.stagT = 0.25; return; }
    hurt((5 + Math.random() * 2) * (f.dmgMul || 1), (f.q && f.q.who) || '주먹다짐');
    P.stagT = 0.35; P.x += nx * 0.35; P.z += nz * 0.35; P.shake = 0.5; P.punchT = -1; P.punchQ = false; P.comboT = 0; P.hitSide = f.pk === 2 ? -1 : 0;
    Fx.sfx('punch'); UI.warn('퍽!');
  }
  // 시비 중에 내가 내리면, 경쟁 라이더도 내려서 덤빈다
  function onRivalDismount(c) {
    if (fighters.some(f => f.c === c) || fighters.filter(f => f.c).length >= 2 || fighters.some(f => f.q)) return;
    const h = Human.build({ shirt: c.color, pants: 0x2a2a34, helmet: 0x26262a });
    h.root.scale.setScalar(CFG.HSCALE); scene.add(h.root);
    const f = { c, h, x: c.x - c.hz * 0.7, z: c.z + c.hx * 0.7, yaw: Math.atan2(c.hx, c.hz), hp: 100, st: 'dis', t: 0, punchT: -1, side: 1, pk: 0, hitSide: 0, atkCd: 1.0, stagT: 0, guardT: 0, walkT: 0, hitDone: false };
    fighters.push(f);
    Fx.bubble(c.x, 2.5, c.z, pick(['내려! 한판 붙자!', '너 이리 와 봐!', '오늘 제대로 걸렸다!']), 2);
    UI.toast('😠 경쟁 라이더가 오토바이에서 내렸다! 🖱 좌클릭 주먹 · 우클릭(누르고 있기) 가드', 'bad'); Fx.sfx('alert');
  }
  function removeFighter(f, remount) {
    scene.remove(f.h.root);
    const i = fighters.indexOf(f); if (i >= 0) fighters.splice(i, 1);
    if (remount && f.c && f.c.active && f.c.mode === 3) Traffic.endBeef(f.c);
  }
  // 퀘스트 싸움 상대 (side.js): q = { who, ouch, onHit, onDown }, 처음엔 'idle'(제자리에 서 있음)
  function spawnFighter(o) {
    const h = Human.build(o.look); if (h.visor) h.visor.visible = false;
    h.root.scale.setScalar(CFG.HSCALE * (o.scale || 1)); scene.add(h.root);
    const f = { c: null, h, x: o.x, z: o.z, yaw: o.yaw || 0, hp: o.hp || 100, st: o.st || 'idle', t: 0, punchT: -1, side: 1, pk: 0, hitSide: 0, atkCd: 1 + Math.random(), stagT: 0, guardT: 0, walkT: 0, hitDone: false,
      q: o.q, home: { x: o.x, z: o.z }, face: o.face, dmgMul: o.dmgMul || 1, slow: o.slow || 1, speed: o.speed || 1, name: o.name || '' };
    fighters.push(f); return f;
  }
  function clearFights() { for (const f of fighters.slice()) removeFighter(f, true); P.punchT = -1; P.guard = false; P.stagT = 0; }
  function updateFighters(dt) {
    for (const f of fighters.slice()) {
      f.t += dt; if (f.stagT > 0) f.stagT -= dt; if (f.guardT > 0) f.guardT -= dt;
      const dx = P.x - f.x, dz = P.z - f.z, d = Math.hypot(dx, dz) || 0.01;
      let mvx = 0, mvz = 0, sp = 0;
      if (f.q && (f.st === 'approach' || f.st === 'fight') && (P.onBike || d > 30)) {
        f.st = 'idle'; f.punchT = -1;
        Fx.bubble(f.x, 2.2, f.z, (f.q.flee && pick(f.q.flee)) || '도망가냐?!', 1.6);
      }
      if (f.q && f.st === 'idle') {
        const hx = f.home.x - f.x, hz = f.home.z - f.z, hd = Math.hypot(hx, hz);
        if (hd > 1.2) { f.yaw = Math.atan2(hx, hz); mvx = hx / hd; mvz = hz / hd; sp = 1.6; }
        else f.yaw = d < 14 ? Math.atan2(dx, dz) : f.face != null ? f.face : f.yaw;
      } else if (f.q && f.st === 'run') {   // 도망 (소매치기): 주인공 반대쪽으로 뛴다
        const ax = -dx / d, az = -dz / d, w = Math.sin(f.t * 0.7 + f.home.x) * 0.6;
        mvx = ax * Math.cos(w) - az * Math.sin(w); mvz = ax * Math.sin(w) + az * Math.cos(w); sp = 6.4 * f.speed; f.yaw = Math.atan2(mvx, mvz);
      }
      if ((f.st === 'approach' || f.st === 'fight') && (P.onBike || d > 30)) {
        f.st = 'back'; f.punchT = -1;
        Fx.bubble(f.x, 2.2, f.z, P.onBike ? '도망가냐?!' : '흥, 운 좋은 줄 알아', 1.6);
      }
      if (f.st === 'dis') { if (f.t > 0.7) f.st = 'approach'; }
      else if (f.st === 'approach' || f.st === 'fight') {
        f.yaw = Math.atan2(dx, dz);
        // 퀘스트 패거리: 두 명이 붙어 있으면 나머지는 2.4m 밖에서 빙 둘러 기회를 본다
        const wait = f.q && fighters.filter(g => g !== f && g.q && g.st === 'fight').length >= 2 && d < 2.8;
        if (d > 1.0 && f.stagT <= 0 && f.punchT < 0 && !wait) { mvx = dx / d; mvz = dz / d; sp = (d > 3 ? 4.2 : 2.0) * f.speed; }
        else if (wait && d < 2.3) { mvx = -dx / d; mvz = -dz / d; sp = 1.2; }
        f.st = d < 1.4 ? 'fight' : 'approach';
        if (f.st === 'fight' && f.stagT <= 0) {
          if (P.punchT >= 0 && P.punchT < 0.08 && f.guardT <= 0 && f.punchT < 0 && Math.random() < 0.3) f.guardT = 0.5;
          f.atkCd -= dt;
          if (f.atkCd <= 0 && f.punchT < 0 && f.guardT <= 0) {
            f.punchT = 0; f.hitDone = false;
            f.pk = f.pk === 0 && Math.random() < 0.6 ? 1 : pick([0, 0, 1, 2, 3]);   // 잽 다음엔 스트레이트가 잘 이어진다
            f.side = f.pk === 0 || f.pk === 2 ? -1 : 1;
          }
        }
      } else if (f.st === 'down') {
        if (f.q) { /* 퀘스트 상대는 그대로 쓰러져 있다 (퀘스트가 치운다) */ }
        else if (f.t > 3.5) { f.st = 'back'; Fx.bubble(f.x, 2.2, f.z, '알았어, 알았다고…', 1.8); }
      } else if (f.st === 'back') {
        const bx = f.c.x - f.x, bz = f.c.z - f.z, bd = Math.hypot(bx, bz) || 0.01;
        if (bd < 0.9 || !f.c.active) { removeFighter(f, true); continue; }
        f.yaw = Math.atan2(bx, bz); mvx = bx / bd; mvz = bz / bd; sp = 2.6;
      }
      const fdur = Human.PUNCH[f.pk] * 1.25;
      if (f.punchT >= 0) {
        f.punchT += dt;
        if (!f.hitDone && f.punchT > fdur * Human.HIT) { f.hitDone = true; if (d < 1.36 && f.stagT <= 0 && !P.onBike) playerPunched(f, dx / d, dz / d); }
        if (f.punchT > fdur) { f.punchT = -1; f.atkCd = (f.pk === 0 ? 0.25 + Math.random() * 0.3 : 0.7 + Math.random() * 0.9) * f.slow; }
      }
      if (f.q && f.st !== 'down') for (const g of fighters) {   // 패거리끼리 겹치지 않게
        if (g === f || !g.q || g.st === 'down') continue;
        const ox = f.x - g.x, oz = f.z - g.z, od = Math.hypot(ox, oz);
        if (od < 0.75 && od > 0.001) { f.x += ox / od * (0.75 - od) * 0.5; f.z += oz / od * (0.75 - od) * 0.5; }
      }
      if (sp) { f.x += mvx * sp * dt; f.z += mvz * sp * dt; f.walkT += dt * 10; World.collide(f, 0.28, true); }
      const h = f.h;
      h.root.position.set(f.x, (World.onSlab(f.x, f.z) ? CURB : 0) + (f.st === 'down' ? 0.1 : 0), f.z); h.root.rotation.y = f.yaw;
      if (f.q && f.q.anim) f.q.anim(f, fst);
      fst.t = G.clock; fst.move = sp ? (sp > 3 ? 2 : 1) : 0; fst.ph = f.walkT * (sp > 3 ? 1.1 : 0.7);
      fst.fight = f.st === 'fight' || (f.st === 'approach' && d < 4); fst.guard = f.guardT > 0 ? 1 : 0;
      fst.punch = f.punchT >= 0 ? Math.min(1, f.punchT / fdur) : -1; fst.side = f.side; fst.pk = f.pk; fst.hitSide = f.hitSide;
      fst.stagger = f.stagT > 0 ? Math.min(1, f.stagT * 3) : 0; fst.down = f.st === 'down'; fst.jump = false; fst.wave = false;
      Human.animate(h, fst);
    }
  }

  /* ---------- 교통법규 위반 기록 (사고 과실 판단용) ---------- */
  function trackLaw(dt) {
    if (P.redT > 0) P.redT -= dt;
    if (P.wrongRecent > 0) P.wrongRecent -= dt;
    if (P.wrongWarnT > 0) P.wrongWarnT -= dt;
    const leaveWrong = () => { if (P.wrongT > 0) P.wrongRecent = 2; P.wrongT = 0; };
    const r = World.roadAt(P.x, P.z, P.up ? P.upE : null), va = Math.abs(P.v);
    // 제한속도·어린이보호구역 (교차로 안에서는 직전 길 기준)
    const re = r && !r.cross ? r : null;
    if (re) { G.lim = World.limitAt(re.e, re.u); G.zone = World.zoneAt(re.e, re.u); }
    else if (!r) { G.lim = null; G.zone = null; }
    if (r && r.e.path) { leaveWrong(); P.inX = false; return; }   // 둔치 경사로: 역주행·신호 판단 없음
    if (G.zoneWarnT > 0) G.zoneWarnT -= dt;
    if (P.onBike && G.zone && va * 3.6 > 33 && !(G.zoneWarnT > 0)) { G.zoneWarnT = 7; UI.warn('🚸 어린이보호구역 — 30km/h 이하로!'); Fx.sfx('alert'); }
    // 단속카메라: 보호구역 들어서는 곳. 30km/h 넘게 지나가면 과태료
    if (P.onBike && re) for (const cm of World.cams) {
      if (cm.e !== re.e || (cm.dir > 0) !== ((P.hx * re.tx + P.hz * re.tz) * Math.sign(P.v) > 0)) continue;
      const passed = (re.u - cm.u) * cm.dir, key = cm.e.id + ':' + cm.dir;
      if (passed > -1 && passed < 3 && G.camKey !== key) {
        G.camKey = key; G.camKeyT = 4;
        const kmh = va * 3.6;
        if (kmh > 30) {
          const over = kmh - 30, fine = over <= 20 ? 60000 : over <= 40 ? 90000 : 120000;
          D.st.zoneCam = (D.st.zoneCam || 0) + 1;
          addTicket('📸 어린이보호구역 과속', `${Math.round(kmh)}km/h (제한 30) · ${cm.e.name || '골목'}`, fine);
          Fx.sfx('alert'); UI.warn('📸 단속카메라 찰칵!');
          UI.toast(`📸 어린이보호구역 과속 ${Math.round(kmh)}km/h (제한 30) — 과태료 ${fmtWon(fine)} 고지서가 정산 때 날아온다`, 'bad');
        }
      }
    }
    if (G.camKeyT > 0) { G.camKeyT -= dt; if (G.camKeyT <= 0) G.camKey = null; }
    if (!r || P.slab) { leaveWrong(); P.inX = false; return; }
    if (r.cross) {
      if (!P.inX && va > 2) {
        P.inX = true;
        // 들어온 길(직전 간선) 기준 신호
        const e = P.lastEdge, N = World.nodes[r.node];
        if (e && N.signal && (e.a === N.id || e.b === N.id) && World.lightState(N.id, e, G.clock) === 'R') {
          P.redT = 6; UI.warn('🚦 신호위반!'); Fx.sfx('alert'); D.st.red = (D.st.red || 0) + 1;
        }
      }
      return;
    }
    P.inX = false; P.lastEdge = r.e;
    if (va < 1.5) { leaveWrong(); return; }
    // 진행 방향이 간선(a→b)과 같으면 오른쪽(lat>0)이 내 차로. 일방통행은 방향만 본다
    const along = (P.hx * r.tx + P.hz * r.tz) * Math.sign(P.v);
    let wrong;
    if (r.e.oneway) wrong = Math.abs(along) > 0.5 && Math.sign(along) !== r.e.oneway;
    else wrong = Math.abs(along) > 0.5 && Math.abs(r.lat) > 0.3 && Math.sign(along) !== Math.sign(r.lat);
    if (wrong) {
      P.wrongT += dt;
      if (P.wrongT > 2.5 && !(P.wrongWarnT > 0)) { P.wrongWarnT = 6; UI.warn(r.e.oneway ? '⛔ 일방통행 역주행 중!' : '⛔ 역주행 중!'); Fx.sfx('alert'); }
    } else leaveWrong();
  }

  /* ---------- 메인 루프 ---------- */
  function step(dt) {
    if (G.hitStop > 0) { G.hitStop -= dt; dt *= 0.12; }   // 묵직하게 맞는 순간 아주 잠깐 멈칫
    G.clock += dt;
    D.time += dt / SEC_PER_MIN;
    if (G.hornCd > 0) G.hornCd -= dt;
    const level = clamp(trafficAt(D.time) + (D.eventOn ? 0.12 : 0), 0, 1);
    if (G.mode === 'play') { if (P.onBike) rideUpdate(dt); else footUpdate(dt); updateRides(dt); updatePunch(dt); updateFighters(dt); }
    else { P.v = P.vx = P.vz = 0; const m = G.mini; if (m) { m.t += dt; if (m.type === 'stairs') m.prog = Math.max(0, m.prog - 0.2 * dt); if (m.type === 'elevator') updateElevator(m, dt); if (m.type === 'door' && m.res && (m.resT -= dt) <= 0 && G.mode === 'door') { startPhoto(m.o); UI.mini(); } if (m.flash > 0) m.flash -= dt * 4; } }
    if (G.minorT > 0) G.minorT -= dt;
    World.updateLights(G.clock);
    updatePicnics();
    const dem = demandAt(D.time);
    Traffic.dayMin = D.time;
    Traffic.update(dt, P, level, G.clock, Wd.stars, Math.round(20 + dem * 26), Math.round(2 + dem * 3), Wd.stars > 0 ? 3 : 2);
    if (G.mode === 'summary' || G.mode === 'modal') return;
    flushDamage(dt);
    if (G.gateWarnT > 0) G.gateWarnT -= dt;
    if (G.slopeWarnT > 0) G.slopeWarnT -= dt;
    if (G.mode === 'play' || G.mode === 'stairs') drainHp(dt);
    if (G.mode === 'gameover') return;
    updateOrders(dt); updateAccidents(dt); updateWanted(dt); updateEvent(); updateCheckpoints(); updateHeat(dt); updateRoute(dt);
    if (G.mode === 'summary') return;
    updateSky(); updateCamera(dt); updateSkyDome(dt); updateBeams(); updateCookBars(); updateFacMarks(); Secret.update(dt, G.clock); Side.update(dt, G.clock); Market.update();
    const st = stats();
    Fx.engine(Math.abs(P.v) / st.maxV, G.keys.KeyW && P.onBike, P.onBike && G.mode === 'play' && P.fallT <= 0, !!up('muffler'));
    if (D.time >= CFG.DAY_END && (!G.active.length || D.time >= CFG.DAY_END + 90) && G.mode === 'play') endDay('time');
  }
  // 👊 맞짱: 시간·차는 멈추고(사람만 그린다), 카메라·싸움은 duel.js
  function duelStep(dt) {
    G.clock += dt;
    Duel.update(dt);
    footMesh.visible = false; bikeMesh.visible = false; dash.visible = false;
    World.updateLights(G.clock);
    Traffic.update(0.0001, P, Traffic.level, G.clock, 0, 46, 5, 2);
  }
  function titleStep(dt) {
    G.clock += dt; G.titleT += dt * 0.05;
    World.updateLights(G.clock);
    updatePicnics();
    Traffic.update(dt, P, 0.5, G.clock, 0, 30, 3, 1);
    World.clip.constant = 1000;
    camera.fov = 55; camera.updateProjectionMatrix();
    rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
    camera.position.set(P.x + Math.cos(G.titleT) * 70, 34, P.z + Math.sin(G.titleT) * 70);
    camera.lookAt(P.x, 6, P.z);
    dash.visible = false;
    updateSkyDome(dt);
  }
  let last = 0;
  const camWorld = new THREE.Vector3();
  function tick(dt) {
    if (G.mode === 'play' || G.mode === 'stairs' || G.mode === 'photo' || G.mode === 'elevator' || G.mode === 'door') step(dt);
    if (G.mode === 'play' && (G.pfT = (G.pfT || 0) - dt) <= 0) { G.pfT = 1; Rest.preloadNear(P.x, P.z); }   // 가까운 가게 그림 미리 읽기
    else if (G.mode === 'title') titleStep(dt);
    else if (G.mode === 'rest') Rest.update(dt);
    else if (G.mode === 'home') Home.update(dt);
    else if (G.mode === 'duel') duelStep(dt);
    if (World.caps) World.caps.visible = false;
    camera.getWorldPosition(camWorld);
    Fx.update(dt, camWorld);
    UI.update(dt);
    if (UI.set.mirrors && P.onBike && dash.visible && G.mode !== 'title' && G.mode !== 'map') renderMirrors();
    if (G.mode === 'home') { renderer.render(Home.scene, Home.cam); return; }   // 집 안 (home.js 의 따로 된 장면)
    // 지도·메뉴·가게 화면이 3D 를 거의 덮고 있으면 뒤 배경은 1초에 8번만 다시 그린다 (발열·배터리)
    if ((G.mode === 'map' || G.mode === 'rest') && !G.debugCam) { if ((G.bgT = (G.bgT || 0) + dt) < 0.125) return; G.bgT = 0; }
    // 개발용: G.debugCam = [x, y, z, 보는x, 보는y, 보는z] 이면 그 자리에서 본다
    if (G.debugCam) {
      const d = G.debugCam; if (!G._dc) G._dc = new THREE.PerspectiveCamera(55, camera.aspect, 0.5, 4000);
      G._dc.aspect = camera.aspect; G._dc.updateProjectionMatrix();
      G._dc.position.set(d[0], d[1], d[2]); G._dc.lookAt(d[3], d[4], d[5]); G._dc.updateMatrixWorld();
      World.clip.constant = 1000; if (World.caps) World.caps.visible = false;
      renderer.render(scene, G._dc); return;
    }
    renderer.render(scene, camera);
  }
  function shot(w) {
    const cv = renderer.domElement;
    if (G.mode === 'home') renderer.render(Home.scene, Home.cam); else renderer.render(scene, camera);
    const k = Math.min(1, (w || 800) / cv.width), c = document.createElement('canvas');
    c.width = Math.round(cv.width * k); c.height = Math.round(cv.height * k);
    c.getContext('2d').drawImage(cv, 0, 0, c.width, c.height);
    return c;
  }
  let shown = false;
  function frame(ts) {
    requestAnimationFrame(frame);
    // 🔥 프레임 제한 (설정 '화면 갱신'): 120Hz 휴대폰이 1초에 120번 그리면 금방 뜨거워진다 — 기본은 휴대폰 30·PC 제한 없음
    const cap = +UI.set.fps || 0;
    if (cap && last && ts - last < 1000 / cap - 3) return;
    const dt = Math.min(0.05, Math.max(0.001, (ts - last) / 1000)); last = ts;
    tick(dt);
    if (!shown) { shown = true; if (window.Loading) window.Loading.done(); }   // 첫 화면을 그린 뒤 로딩 화면을 걷는다
  }

  // 로딩 화면이 스크립트를 나중에 붙이므로 DOMContentLoaded 가 이미 지났을 수 있다
  const start = () => init().catch(e => { if (window.Loading) window.Loading.fail(e); else throw e; });
  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', start); else start();

  return {
    G, P, Wd, get S() { return S; }, get D() { return D; }, get camera() { return camera; },
    act, WEAR_MUL, damageBike, hurt, applyGfx, save: () => save(), applyLook: () => applyLook(), usesElevator, nearRest, leaveRest, restPickup, FOODS, BAG_MAX, bagCap, bagCount, comboMul, doorChoose, doorNext, REG_N, bagItems, eatFood, buyFood, quest, gearDef, gearLook, buyGear, equipGear, unequipGear, GEAR_BY, camYaw: () => G.camYaw, addWp, removeWp, clearWps, accept, reject, acceptId, rejectId, notifOffer, setPage, estimate, stats, bike, up, rating, navTarget, selectNav, nearPlace, fineAmount, km, tick, newSave, accAmounts, premium, toggleMap, slotInfo, saveBlock, SLOTS, shot, toolRoom,
    warn: t => UI.warn(t), toast: (t, c) => UI.toast(t, c),
    onAngry: () => { if (D && D.st) D.st.fingers = (D.st.fingers || 0) + 1; },
    onBeef: () => { UI.toast('😡 경쟁 라이더가 시비를 건다! 따돌리거나 버텨라', 'bad'); Fx.sfx('alert'); },
    onBeefEnd: () => UI.toast('경쟁 라이더가 제 갈 길을 간다'),
    onShove, onRammed, onBusted, onRivalDismount, fighters, spawnFighter, removeFighter: f => removeFighter(f, false),
    // 💰 경제 시뮬레이션(econsim.js) 시험용 — 진짜 콜·정산·하루 시작/끝 함수를 그대로 부른다
    _eco: { makeOffer, makeSpecial: k => makeSpecial(k), complete, startDay, endDay, toMin, manh, hurt, comboMul, demandAt: t => demandAt(t), paySlot: t => paySlot(t), WEAR_MUL },
  };
})();
