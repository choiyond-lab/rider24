// ❗ 특수 건물 특수 퀘스트 (2026-11-24) — 머리 위에 노란 ❗ 가 뜬 사람에게 말을 걸면(E, 걸어서) 시작
//  · 🏫 버들중학교: 우는 학생 — 일진들이 뺏어 간 할머니 유품 되찾기. 학교 뒤편 일진 4명과 주먹다짐(참교육)하거나, 몰래 가방 더미를 뒤져 찾아온다
//  · 🚇 지하철역: 출구 근처를 지나면 가끔 "소매치기야!" — 도망가는 소매치기를 쫓아가 잡아(주먹다짐) 가방을 돌려준다
//  · 🏥 병원: 간호사 — 응급 수술용 혈액을 다른 병원까지 제한 시간 안에 (넘어지면 아이스박스가 깨진다)
//  기록은 S.side, 오늘 한 것은 D.side. 진행 중인 퀘스트는 저장하지 않는다(불러오면 사라짐 — 슬롯 저장은 막힘)
const Side = (() => {
  const X = {};
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const S = () => Game.S, D = () => Game.D, P = () => Game.P, G = () => Game.G;
  const CURB = CFG.CURB, GEO = MapGen.geo;
  const toast = (t, c) => UI.toast(t, c || 'good');
  const toMin = m => m / 8.5 / CFG.SEC_PER_MIN;
  const today = () => { const d = D(); return d.side || (d.side = {}); };
  function rec(id) { const s = S(); if (!s.side) s.side = {}; return s.side[id] || (s.side[id] = { done: 0, next: 1 }); }
  let scene = null, el = null, uiOpen = false, acts = {}, hudEl = null;
  let cur = null;                // 진행 중인 퀘스트
  const givers = [];             // 퀘스트 주는 사람 { id, h, x, z, yaw, mark, name, avail(), talk(), pose }
  const temp = [];               // 퀘스트 동안만 있는 사람(소매치기 피해자 등)

  /* ---------- 자리 찾기: 보도판 위, 차도가 아닌 곳 ---------- */
  function slabSpot(x, z, r0, r1, ok) {
    for (let r = r0; r <= r1; r += 1.5) {
      const n = Math.max(8, Math.round(r * 1.2));
      for (let i = 0; i < n; i++) {
        const a = i / n * Math.PI * 2 + r, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (World.onSlab(px, pz) && !World.onRoad(px, pz, 0.8) && (!ok || ok(px, pz))) return { x: px, z: pz };
      }
    }
    return null;
  }
  const floorY = (x, z) => World.onSlab(x, z) ? CURB : 0;
  function person(look, x, z, yaw, sc) {
    const h = Human.build(look); if (h.visor) h.visor.visible = false;
    h.root.scale.setScalar(CFG.HSCALE * (sc || 1)); h.root.position.set(x, floorY(x, z), z); h.root.rotation.y = yaw || 0;
    scene.add(h.root); return h;
  }
  // ❗ 표시 (노란 원)
  let markTex = null;
  function markSprite() {
    if (!markTex) {
      const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
      g.fillStyle = '#ffd23a'; g.beginPath(); g.arc(32, 32, 28, 0, 7); g.fill(); g.lineWidth = 4; g.strokeStyle = '#7a4a00'; g.stroke();
      g.fillStyle = '#3a2400'; g.font = 'bold 44px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', 32, 34);
      markTex = new THREE.CanvasTexture(c);
    }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: markTex, depthTest: false, transparent: true }));
    s.scale.set(0.9, 0.9, 1); s.renderOrder = 5; scene.add(s); s.visible = false; return s;
  }
  // 반짝이 (찾을 물건)
  let sparkTex = null;
  function sparkSprite() {
    if (!sparkTex) {
      const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d');
      const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,220,1)'); gr.addColorStop(0.35, 'rgba(255,220,120,.8)'); gr.addColorStop(1, 'rgba(255,200,80,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 32, 32); sparkTex = new THREE.CanvasTexture(c);
    }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.scale.set(0.6, 0.6, 1); scene.add(s); s.visible = false; return s;
  }
  // 목적지 빛기둥 (노란색)
  let beam = null;
  function makeBeam() {
    beam = new THREE.Group();
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 30, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xffc23a, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    cyl.position.y = 15; beam.add(cyl); beam.cyl = cyl; beam.visible = false; scene.add(beam);
  }

  /* ---------- 대화 창 ---------- */
  // 장면 화면 (scene.js — 배경 그림 + 인물 + 대화창 + 의뢰서). btns: [[키, 글자, 'pri|warn', 툴팁]] → acts[키]()
  function openScene(spec, a) {
    acts = a;
    const choices = (spec.btns || []).map(([k, label, cls, tip]) => ({ label, tip, pri: /pri/.test(cls || ''), warn: /warn/.test(cls || ''), run: () => acts[k] && acts[k]() }));
    SceneUI.open(Object.assign({ owner: 'side', choices, esc: () => (acts.esc ? acts.esc() : acts.no ? acts.no() : closeUI()) }, spec));
    uiOpen = true;
  }
  function closeUI() { uiOpen = false; SceneUI.close(); }
  X.uiOpen = () => uiOpen && SceneUI.isOpen('side');
  X.key = code => SceneUI.key(code);
  function hud(t) {
    if (!hudEl) { hudEl = document.createElement('div'); hudEl.id = 'sideHud'; document.body.appendChild(hudEl); }
    if (hudEl._t !== t) { hudEl.innerHTML = t; hudEl._t = t; hudEl.style.display = t ? 'block' : 'none'; }
  }
  function setWp(x, z, name) {
    const g = G();
    if (cur && cur.wp) { const i = g.wps.findIndex(w => w.id === cur.wp); if (i >= 0) g.wps.splice(i, 1); }
    Game.addWp(x, z);
    const w = g.wps[g.wps.length - 1]; if (cur) cur.wp = w ? w.id : null; if (w) w.name = '❗ ' + name;
    g.routeT = 0;
  }
  function pay(amount, why) {
    const s = S(), d = D();
    s.money += amount; d.st.income += amount; d.st.side = (d.st.side || 0) + amount;
    Fx.sfx('coin'); toast(`💰 ${why} +${fmtWon(amount)}`, 'gold');
  }
  // 퀘스트 끝: 웨이포인트·HUD·임시 사람 정리
  function endQuest() {
    if (!cur) return;
    const g = G();
    if (cur.wp) { const i = g.wps.findIndex(w => w.id === cur.wp); if (i >= 0) g.wps.splice(i, 1); g.routeT = 0; }
    for (const f of cur.foes || []) Game.removeFighter(f);
    if (cur.bag) { scene.remove(cur.bag); cur.spark.visible = false; }
    for (const t of temp) scene.remove(t.h.root); temp.length = 0;
    cur = null; hud(''); if (beam) beam.visible = false;
  }

  /* ================= 🏫 버들중학교: 일진 참교육 ================= */
  const HEIRLOOM = [
    { nm: '할머니 유품', what: '옥가락지', desc: '할머니가 평생 끼시던 옥가락지예요', icon: '💍' },
    { nm: '할머니 유품', what: '손목시계', desc: '할머니가 저 중학교 들어간다고 물려주신 손목시계예요', icon: '⌚' },
    { nm: '할머니 유품', what: '묵주', desc: '할머니가 매일 쥐고 기도하시던 묵주예요', icon: '📿' },
  ];
  const TAUNT = ['딸배 아저씨 조용히 꺼지세요.', '배운 게 없으니 딸배나 쳐 하고 있지 ㅋㅋㅋ', '아저씨 콜 안 잡고 여기서 뭐함? ㅋ', '헬멧 냄새 나요 저리 가세요', '딸배 주제에 어른 행세 하네 ㅋㅋ', '아 ㅋㅋ 찍어서 올려야지', '배달 늦으면 별점 1점 테러함 ㅋ', '우리 형이 누군 줄 알아요?', '공부 안 하면 저렇게 된대 ㅋㅋㅋ'];
  const OUCH = ['아 씨 아파!', '어른이 애를 때려요?!', '엄마한테 이를 거야!!', '형 살려줘!', '아 잠깐만요!!', '으악 ㅠㅠ', '이거 폭행이에요!!'];
  const DOWN = ['죄송합니다… 잘못했어요 ㅠㅠ', '다신 안 그럴게요…', '으아앙 ㅠㅠ', '그만 때려요… 항복이요…'];
  const FLEE = ['ㅋㅋ 도망가냐 딸배?', '쫄았네 ㅋㅋㅋ', '오토바이 타니까 용감해짐? ㅋ'];
  function bullyInit() {
    const sc = (World.schools || []).find(s => s.kind === 'mid'); if (!sc) return;
    const gt = sc.gate;
    // 학생: 정문 옆 보도 / 일진: 울타리 둘레에서 정문과 가장 먼 쪽(학교 뒤편) 보도
    const st = slabSpot(gt.x, gt.z, 10, 40, (x, z) => GEO.polyDist([x, z], sc.fence) > 1.5 && !GEO.inside([x, z], sc.fence)); if (!st) return;
    let far = null, fd = -1;
    const F = sc.fence;
    for (let i = 0; i < F.length; i++) {
      const a = F[i], b = F[(i + 1) % F.length];
      for (let t = 0; t <= 1; t += 0.1) {
        const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, d = Math.hypot(x - gt.x, z - gt.z);
        if (x < 30 || z < 30 || x > World.SX - 30 || z > World.SZ - 30) continue;   // 지도 가장자리(울타리가 지도 끝에 붙은 쪽)는 빼고
        if (d > fd) { const sp = slabSpot(x, z, 2, 18, (px, pz) => GEO.polyDist([px, pz], F) > 1.5 && !GEO.inside([px, pz], F)); if (sp) { fd = d; far = sp; } }
      }
    }
    if (!far) return;
    const bagP = slabSpot(far.x, far.z, 6, 12, (x, z) => GEO.polyDist([x, z], F) > 1.2 && !GEO.inside([x, z], F) && Math.hypot(x - far.x, z - far.z) > 5.5) || { x: far.x + 6, z: far.z };
    const yaw = Math.atan2(gt.x - st.x, gt.z - st.z);
    const h = person({ shirt: 0xf2f2ee, pants: 0x1e2438, helmet: 0x1a1410 }, st.x, st.z, yaw, 0.86);
    givers.push({ id: 'bully', h, x: st.x, z: st.z, yaw, mark: markSprite(), name: sc.name + ' 앞 우는 학생', school: sc, gang: far, bagP,
      avail: () => { const d = D(); return d.time >= 14.5 * 60 && d.time < 21.5 * 60 && !today().bully && rec('bully').next <= S().day; },
      talk: bullyTalk, pose: { guard: 0.9 }, sob: 0 });
  }
  function bullyTalk(gv) {
    if (cur && cur.id === 'bully') { if (cur.stage === 'return') bullyReturn(gv); else toast('🧒 "학교 뒤편에 있어요… 조심하세요 아저씨…"'); return; }
    if (cur) { toast('다른 일을 하는 중이다 — 먼저 끝내자', 'bad'); return; }
    const it = pick(HEIRLOOM);
    openScene({ bg: 'bg_school_gate', sign: `❗ ${gv.school.name} 앞`, sub: '교복 입은 학생이 담벼락 밑에서 울고 있다', color: '#3a6ab0',
      lines: [{ who: '🧒 울던 학생', img: 'npc_student_0', face: '🧒', emo: 'sad', text: '흑흑 아저씨 저좀 도와주세요... 학교에 일진들이 우리 할머니 유품을 뺏어갔어요....ㅜ' },
        { who: '🧒 울던 학생', img: 'npc_student_0', face: '🧒', emo: 'sad', text: `${it.desc}… 걔네 맨날 학교 뒤편에 모여 있어요. 뺏은 건 가방 더미에 넣어 두고요… 무서워서 아무 말도 못 하겠어요…` }],
      card: { title: '❗ 할머니 유품 찾기', rows: [['🎯 할 일', `${it.icon} ${it.nm} 되찾기`], ['📍 장소', '학교 뒤편 · 일진 4명'], ['💰 사례', `${fmtWon(50000 * ECON.SIDE_MUL)} ~ ${fmtWon(70000 * ECON.SIDE_MUL)}`], ['⏰ 기한', '밤 10시 반']],
        notes: ['👊 참교육: 일진 4명과 주먹다짐 (좌클릭 주먹 연타 콤보 · 우클릭 가드) — 다 눕히면 사례 더', '🎒 몰래: 가방 더미를 뒤져 찾아온다 (E) — 가까이서 뛰거나 오토바이를 타면 들킨다'] },
      btns: [['no', '🙅 바빠서 안 된다', '', '학생이 다시 고개를 숙인다'], ['ok', '💪 도와준다', 'pri', '학교 뒤편이 지도에 찍힌다']] },
      { no: () => { closeUI(); toast('🧒 "…네…"  (학생이 다시 고개를 숙였다)', 'bad'); }, ok: () => bullyAccept(gv, it) });
  }
  function bullyAccept(gv, it) {
    closeUI(); today().bully = true;
    const c = gv.gang, foes = [];
    const looks = [
      { look: { shirt: 0x24305a, pants: 0x1e2438, helmet: 0xd8b050 }, hp: 95, dmg: 1.15, slow: 1.25, sc: 0.98, name: '짱' },
      { look: { shirt: 0xf2f2ee, pants: 0x3a3f4a, helmet: 0x8a5a2a }, hp: 55, dmg: 0.8, slow: 1.7, sc: 0.9, name: '일진' },
      { look: { shirt: 0x24305a, pants: 0x1e2438, helmet: 0x1a1410 }, hp: 55, dmg: 0.8, slow: 1.7, sc: 0.92, name: '일진' },
      { look: { shirt: 0xf2f2ee, pants: 0x1e2438, helmet: 0xa83a2a }, hp: 50, dmg: 0.75, slow: 1.8, sc: 0.88, name: '일진' },
    ];
    cur = { id: 'bully', stage: 'go', item: it, gv, foes, found: false, fought: false, notice: 0, calm: false, tauntT: 2, deadline: 22.5 * 60, center: { x: c.x, z: c.z } };
    const q = { who: '일진', ouch: OUCH, flee: FLEE, onHit: f => { if (!cur.fought) bullyFight('hit'); }, onDown: f => bullyDown(f) };
    looks.forEach((L, i) => {
      const a = i / looks.length * Math.PI * 2, x = c.x + Math.cos(a) * 1.3, z = c.z + Math.sin(a) * 1.3;
      const f = Game.spawnFighter({ look: L.look, x, z, yaw: Math.atan2(c.x - x, c.z - z), face: Math.atan2(c.x - x, c.z - z), hp: L.hp, q, dmgMul: L.dmg, slow: L.slow, scale: L.sc, name: L.name });
      f.boss = i === 0; foes.push(f);
    });
    // 가방 더미
    const bag = new THREE.Group();
    const cols = [0x2a2f3a, 0x6a2a2a, 0x2a4a6a, 0x3a3a3a];
    cols.forEach((col, i) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26 + i * 0.03, 0.18), new THREE.MeshLambertMaterial({ color: col })); m.position.set((i % 2) * 0.3 - 0.15, 0.15 + Math.floor(i / 2) * 0.24, (i % 3) * 0.08); m.rotation.y = i * 0.7; bag.add(m); });
    bag.position.set(gv.bagP.x, floorY(gv.bagP.x, gv.bagP.z), gv.bagP.z); scene.add(bag);
    cur.bag = bag; cur.bagP = gv.bagP; cur.spark = cur.spark || sparkSprite();
    setWp(c.x, c.z, gv.school.name + ' 뒤편');
    toast(`🧒 "정말요…? 고맙습니다 아저씨…!" — ${gv.school.name} 뒤편이 지도에 찍혔다`, 'gold'); Fx.sfx('ok');
  }
  function bullyConfront() {
    cur.calm = true;
    const L = TAUNT.slice().sort(() => Math.random() - 0.5);
    const talkedOnce = cur.talked; cur.talked = true;
    openScene({ bg: 'bg_school_back', sign: '❗ 학교 뒤편', sub: '교복 바지를 줄인 중학생 넷이 쭈그려 앉아 낄낄거리고 있다', color: '#a03a3a',
      lines: [{ who: '😎 일진 짱', img: 'npc_jjang', face: '😎', emo: 'smug', text: '딸배 아저씨 조용히 꺼지세요.' }, { who: '😏 일진', img: 'npc_jjang', face: '😏', emo: 'smug', text: '배운 게 없으니 딸배나 쳐 하고 있지 ㅋㅋㅋ' },
        { who: '🤳 일진', img: 'npc_jjang', face: '🤳', emo: 'smug', text: L.find(t => !t.startsWith('딸배 아저씨') && !t.startsWith('배운')) }],
      btns: [['leave', '🚶 일단 물러난다'], ...(talkedOnce ? [] : [['word', '🗣 "할머니 유품 돌려줘라"', '', '15% 확률로 그냥 내준다']]), ['fight', '👊 참교육한다', 'warn pri', '일진 4명과 주먹다짐']] },
      { leave: () => { closeUI(); bubble(cur.foes[1], 'ㅋㅋㅋ 그렇지 꺼져~'); }, esc: () => { closeUI(); }, word: bullyWord, fight: () => { closeUI(); bullyFight('talk'); } });
  }
  function bullyWord() {
    if (Math.random() < 0.15) {
      closeUI(); cur.found = true; cur.escaped = true; bubble(cur.foes[0], '아 귀찮게… 가져가요 가져가!');
      toast(`${cur.item.icon} 짱이 ${cur.item.what}을(를) 던져 줬다 — 학생에게 돌려주자`, 'gold'); bullyGotIt(); return;
    }
    openScene({ bg: 'bg_school_back', sign: '❗ 학교 뒤편', color: '#a03a3a',
      lines: [{ who: '😎 일진 짱', img: 'npc_jjang', face: '😎', emo: 'smug', text: '할머니 유품? ㅋㅋㅋㅋ 그게 왜 아저씨 건데요?' }, { who: '😏 일진', img: 'npc_jjang', face: '😏', emo: 'smug', text: '딸배가 무슨 정의의 사도임? ㅋㅋ 콜이나 잡으러 가세요~' }],
      btns: [['leave', '🚶 물러난다'], ['fight', '👊 말로 안 되겠다 — 참교육', 'warn pri']] },
      { leave: () => closeUI(), esc: () => closeUI(), fight: () => { closeUI(); bullyFight('talk'); } });
  }
  function bullyFight(why) {
    if (cur.fought) return;
    cur.fought = true; cur.notice = 0;
    for (const f of cur.foes) if (f.st === 'idle') { f.st = 'approach'; f.t = 0; }
    bubble(cur.foes[0], why === 'notice' ? '야 거기 딸배! 뭐 훔쳐 가냐?!' : why === 'hit' ? '아 이 아저씨 미쳤나?! 다 덤벼!' : '얘들아 딸배 참교육 들어간다 ㅋㅋ');
    UI.toast('👊 일진 4명과 주먹다짐! 🖱 좌클릭 주먹(연타 콤보) · 우클릭 누르고 있기 = 가드 · 둘러싸이지 않게 움직이자', 'bad'); Fx.sfx('alert');
  }
  function bullyDown(f) {
    bubble(f, f.boss ? '아 알았어요 알았다고요!! 돌려줄게요…' : pick(DOWN));
    const left = cur.foes.filter(g => g.st !== 'down').length;
    if (left === 0) {
      setTimeout(() => { if (!cur || cur.id !== 'bully') return; cur.found = true; cur.won = true; toast(`🥊 일진들을 전부 눕혔다! 짱이 ${cur.item.icon} ${cur.item.what}을(를) 내놓았다 — 학생에게 돌려주자`, 'gold'); bullyGotIt(); }, 700);
    } else if (f.boss) toast('😎 짱이 쓰러졌다! 남은 놈들이 겁먹었다', 'good');
  }
  function bullyGotIt() {
    cur.stage = 'return';
    if (cur.bag) { scene.remove(cur.bag); cur.bag = null; cur.spark.visible = false; }
    setWp(cur.gv.x, cur.gv.z, '울던 학생');
  }
  function bullyReturn(gv) {
    const it = cur.item, won = !!cur.won, sneak = !cur.fought;
    const reward = (won ? 70000 : 50000) * ECON.SIDE_MUL;
    openScene({ bg: 'bg_school_gate', sign: `❗ ${gv.school.name} 앞`, color: '#3a8a5a',
      lines: [{ who: '🧒 학생', img: 'npc_student_1', face: '🧒', emo: 'happy', text: `아저씨!! 진짜 찾아오셨네요… 우리 할머니 ${it.what}… (훌쩍) 정말 고맙습니다!!` },
        { who: '👩 학생 엄마', img: 'npc_mom', face: '👩', emo: 'happy', text: won ? '애가 맞고 다니는 줄도 몰랐어요… 학교에도 꼭 알릴게요. 이거 얼마 안 되지만 받아 주세요.' : sneak ? '그 애들 모르게 찾아오셨다고요? 세상에… 이거 얼마 안 되지만 받아 주세요.' : '정말 감사합니다… 이거 얼마 안 되지만 받아 주세요.' }],
      card: { title: '🎁 사례', rows: [['💰 사례금', fmtWon(reward)], ...(won ? [['🥊 참교육', '일진 4명 제압']] : [])] },
      btns: [['ok', '😊 받는다', 'pri']] },
      { ok: () => { closeUI(); const r = rec('bully'); r.done++; r.next = S().day + 2; pay(reward, `${it.icon} ${it.nm} 찾아 준 사례금`); bubble(gv, '아저씨 최고예요!!'); endQuest(); }, esc: () => {} });
  }
  function bullyUpdate(dt) {
    const p = P(), d = D(), c = cur.center, dc = Math.hypot(p.x - c.x, p.z - c.z);
    if (d.time > cur.deadline) { toast('🧒 학생이 집에 가 버렸다… (할머니 유품 찾기 실패)', 'bad'); endQuest(); linkToast('bully'); return; }
    // 가방 반짝이
    if (cur.bag) { const s = cur.spark, near = Math.hypot(p.x - cur.bagP.x, p.z - cur.bagP.z) < 12; s.visible = near && !cur.found; if (near) { s.position.set(cur.bagP.x, Terrain.h(cur.bagP.x, cur.bagP.z) + floorY(cur.bagP.x, cur.bagP.z) + 0.75 + Math.sin(G().clock * 3) * 0.08, cur.bagP.z); s.material.opacity = 0.6 + 0.4 * Math.sin(G().clock * 5); } }
    const idle = cur.foes.filter(f => f.st === 'idle');
    // 싸움이 붙은 뒤 오토바이로 달아났다가 걸어서 돌아오면 다시 덤빈다
    if (cur.fought && cur.stage === 'go' && !p.onBike && dc < 9) for (const f of idle) { f.st = 'approach'; f.t = 0; }
    if (!cur.fought && cur.stage === 'go') {
      // 놀리기
      cur.tauntT -= dt;
      if (dc < 14 && cur.tauntT <= 0) { cur.tauntT = 3 + Math.random() * 2; const f = pick(idle); if (f) bubble(f, pick(TAUNT)); }
      // 가까이 오면 시비
      if (dc > 9) cur.calm = false;
      if (dc < 4.2 && !p.onBike && !cur.calm && G().mode === 'play') { bullyConfront(); return; }
      // 몰래 가방 뒤지기: 가까이서 뛰거나 오토바이면 금방 들킨다
      if (dc < 9) {
        cur.notice += dt * (0.14 + (p.onBike ? 1.0 : p.sprint && p.walking ? 0.5 : 0) + (dc < 6 ? 0.2 : 0));
        if (cur.notice >= 1) { bullyFight('notice'); return; }
      } else cur.notice = Math.max(0, cur.notice - dt * 0.15);
    }
    if (cur.stage === 'return' && cur.fought === false && cur.found && dc < 14 && !cur.escaped) {
      // 몰래 찾은 뒤 빠져나가는 중에도 들킬 수 있다
      cur.notice += dt * (dc < 9 ? 0.12 + (p.sprint && p.walking ? 0.3 : 0) : 0);
      if (cur.notice >= 1) { cur.found = false; cur.stage = 'go'; bullyFight('notice'); toast('😠 들켰다! "그거 내놔!" — 싸워서 이겨야 가지고 갈 수 있다', 'bad'); return; }
    }
    if (cur.stage === 'return' && dc > 20 && !cur.escaped && !cur.fought) { cur.escaped = true; toast(`🤫 들키지 않고 빠져나왔다! ${cur.item.icon} 학생에게 돌려주자`, 'good'); }
    // HUD
    const goal = cur.stage === 'go' ? `${cur.item.icon} ${cur.item.what} 되찾기 → ${cur.gv.school.name} 뒤편` : `${cur.item.icon} ${cur.item.what}을(를) 학생에게 돌려주기`;
    const left = Math.max(0, Math.ceil(cur.deadline - d.time));
    const fight = cur.fought && cur.stage === 'go' ? ` · 👊 남은 일진 <b>${cur.foes.filter(f => f.st !== 'down').length}</b>명` : '';
    const sneak = !cur.fought && (cur.stage === 'go' || !cur.escaped) && dc < 14 ? `<br><span class="sus">👀 눈치 <span class="tr"><i style="width:${Math.round(Math.min(1, cur.notice) * 100)}%"></i></span></span>` : '';
    hud(`<b>❗ ${goal}</b> · ⏱ ${Math.floor(left / 60)}시간 ${left % 60}분${fight}${sneak}`);
  }

  /* ================= 🚇 지하철역: 소매치기 ================= */
  function thiefTry() {
    const d = D(), p = P(), t = today();
    if (t.thief || d.time < 10 * 60 || d.time > 20.5 * 60) return;
    t.thiefSeen = t.thiefSeen || {};
    for (const s of World.stations) for (const ex of s.exits || []) {
      const k = s.name + ex.no, dd = Math.hypot(ex.x - p.x, ex.z - p.z);
      if (dd > 55 || dd < 15 || t.thiefSeen[k]) continue;
      t.thiefSeen[k] = true;
      if (Math.random() < 0.3 && Traffic.sameCorridor(p.x, p.z, ex.x, ex.z)) { thiefStart(s, ex); return; }
    }
  }
  function thiefStart(s, ex) {
    const p = P(), vp = slabSpot(ex.x, ex.z, 1, 8); if (!vp) return;
    const tp = slabSpot(vp.x, vp.z, 3, 8, (x, z) => Math.hypot(x - p.x, z - p.z) > Math.hypot(vp.x - p.x, vp.z - p.z)) || { x: vp.x + 3, z: vp.z };
    today().thief = true;
    const vh = person({ shirt: 0xd06a8a, pants: 0x2a2a30, helmet: 0x3a2418 }, vp.x, vp.z, Math.atan2(tp.x - vp.x, tp.z - vp.z), 0.96);
    const victim = { h: vh, x: vp.x, z: vp.z, yaw: Math.atan2(tp.x - vp.x, tp.z - vp.z), pose: { wave: true } };
    temp.push(victim);
    const q = { who: '소매치기', ouch: ['크윽!', '놔! 이거 놔!', '아 재수 없게…'], flee: ['메롱~'], onDown: f => thiefDown(f) };
    const f = Game.spawnFighter({ look: { shirt: 0x2a2a30, pants: 0x1e1e24, helmet: 0x111114 }, x: tp.x, z: tp.z, hp: 70, q, dmgMul: 0.75, slow: 1.5, speed: 1, st: 'run', name: '소매치기' });
    cur = { id: 'thief', stage: 'chase', st: s, ex, victim, thief: f, foes: [f], t0: D().time, lostT: 0, corner: 0 };
    Fx.bubble(vp.x, 2.4, vp.z, '소매치기야!! 내 가방!!', 3);
    UI.toast(`📢 ${s.name} ${ex.no}번 출구: "소매치기야!! 누가 좀 잡아 주세요!!" — 검은 옷 남자를 쫓아가 잡자!`, 'bad'); UI.warn('🏃 소매치기를 잡아라!'); Fx.sfx('alert');
  }
  function thiefDown(f) {
    bubble(f, '아이고 잘못했어요… 가방 여기 있어요…');
    cur.stage = 'return';
    setWp(cur.victim.x, cur.victim.z, cur.st.name + ' ' + cur.ex.no + '번 출구');
    toast('👜 소매치기를 때려눕히고 가방을 되찾았다! 주인에게 돌려주자 (경찰이 곧 데려간다)', 'gold');
  }
  function thiefUpdate(dt) {
    const p = P(), f = cur.thief, d = Math.hypot(f.x - p.x, f.z - p.z);
    if (cur.stage === 'chase') {
      if (f.st === 'idle') f.st = 'run';   // 오토바이 탄 채로는 싸우지 않고 다시 달아난다
      if (f.st === 'run') {
        if (d < 2.6) {
          if (p.onBike) { f.st = 'corner'; cur.corner = 3.5; bubble(f, '헉… 비켜!!'); UI.warn('🏍 앞을 막았다! 내려서(E) 잡자'); }
          else { f.st = 'approach'; bubble(f, '에잇 비켜!!'); UI.toast('👊 소매치기가 덤빈다! 좌클릭 주먹 · 우클릭 가드', 'bad'); }
        }
      } else if (f.st === 'corner') {
        cur.corner -= dt;
        if (!p.onBike && d < 6) { f.st = 'approach'; bubble(f, '에잇 비켜!!'); }
        else if (cur.corner <= 0) f.st = 'run';
      }
      if (d > 110) cur.lostT += dt; else cur.lostT = 0;
      if (cur.lostT > 2 || D().time - cur.t0 > 25) { toast('💨 소매치기를 놓쳤다… 골목으로 사라졌다', 'bad'); endQuest(); linkToast('thief'); return; }
      hud(`<b>❗ 🏃 소매치기 잡기</b> · 거리 <b>${Math.round(d)}m</b>${f.st === 'corner' ? ' · 🏍 막았다! 내려서 잡자' : ''}`);
      // 경유지는 안 쓴다 (도망가는 사람 위치로 계속 옮기면 '도착'·'등록' 알림이 반복된다) — 화면 위 거리로 쫓는다
    } else {
      if (D().time - cur.t0 > 60) { toast('👜 가방 주인이 기다리다 경찰서로 갔다… (가방은 경찰에 맡겼다)', 'bad'); endQuest(); return; }
      hud(`<b>❗ 👜 가방을 주인에게 돌려주기</b> → ${cur.st.name} ${cur.ex.no}번 출구`);
      if (f.st === 'down' && d > 25 && !f.gone) { f.gone = true; Game.removeFighter(f); }
    }
  }
  function thiefReturn() {
    const reward = 40000 * ECON.SIDE_MUL;
    openScene({ bg: 'bg_subway_exit', sign: `❗ ${cur.st.name} ${cur.ex.no}번 출구`, color: '#3a8a5a',
      lines: [{ who: '👩 가방 주인', img: 'npc_victim', face: '👩', emo: 'happy', text: '어머… 진짜 잡으셨어요?! 지갑이랑 폰이 다 들어 있었는데… 정말 감사합니다!!' },
        { who: '👩 가방 주인', img: 'npc_victim', face: '👩', emo: 'happy', text: '배달하시는 분이세요? 이거 얼마 안 되지만 꼭 받아 주세요. 앞으로 배달 시키면 꼭 별 다섯 개 드릴게요!' }],
      card: { title: '🎁 사례', rows: [['💰 사례금', fmtWon(reward)]] },
      btns: [['ok', '😊 받는다', 'pri']] },
      { ok: () => { closeUI(); const r = rec('thief'); r.done++; pay(reward, '👜 소매치기 잡아 준 사례금'); Fx.bubble(cur.victim.x, 2.4, cur.victim.z, '고마워요~!', 2); endQuest(); }, esc: () => {} });
  }

  /* ================= 🏥 병원: 응급 혈액 배송 ================= */
  function bloodInit() {
    const hs = World.places.filter(p => p.kind === 'hospital');
    for (const hp of hs) {
      const d = hp.b && hp.b.door; if (!d) continue;
      const sp = slabSpot(d.x + d.nx * 2, d.z + d.nz * 2, 1, 10); if (!sp) continue;
      const yaw = Math.atan2(d.nx, d.nz);
      const h = person({ shirt: 0xe8f4f4, pants: 0xe8f4f4, helmet: 0x2a1a10 }, sp.x, sp.z, yaw, 0.96);
      givers.push({ id: 'blood', h, x: sp.x, z: sp.z, yaw, mark: markSprite(), name: hp.name + ' 간호사', hosp: hp,
        avail: () => { const dd = D(); return dd.time >= 9 * 60 && dd.time < 22 * 60 && !today().blood; }, talk: bloodTalk, pose: { wave: true } });
    }
  }
  function routeLen(a, b) { try { const r = Nav.route(a.x, a.z, b); let L = 0; for (let i = 1; i < r.pts.length; i++) L += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]); return L; } catch (e) { return Math.abs(a.x - b.x) + Math.abs(a.z - b.z); } }
  function bloodTalk(gv) {
    if (cur) { toast(cur.id === 'blood' ? '🧑‍⚕️ "빨리요! 환자가 기다려요!"' : '다른 일을 하는 중이다 — 먼저 끝내자', 'bad'); return; }
    // 목적지: 다른 병원(건물 용도 '병원') 중 길로 0.8~2.6km
    const from = gv.hosp.b.door, cands = [...new Set([...World.places.filter(p => p.kind === 'hospital').map(p => p.b), ...World.buildings.filter(B => B.use === '병원')])].filter(B => B && B.door && B !== gv.hosp.b && Math.hypot(B.door.x - from.x, B.door.z - from.z) > 500);   // 병원 시설 + 용도 '병원' 건물 (은하 중앙병원은 건물 용도가 오피스)
    let best = null;
    for (let k = 0; k < 8 && cands.length; k++) { const B = pick(cands), L = routeLen(from, B.door); if (L >= 800 && L <= 2600) { best = { B, L }; break; } if (!best || Math.abs(L - 1500) < Math.abs(best.L - 1500)) best = { B, L }; }
    if (!best) { toast('🧑‍⚕️ "지금은 괜찮아요, 고마워요"'); return; }
    const limit = Math.round(toMin(best.L) * 1.0 + 3), reward = Math.round((30000 + best.L * 25) * ECON.SIDE_MUL / 1000) * 1000, nm = best.B.name.replace(/ \(.*\)/, '');
    const type = pick(['O형', 'A형', 'B형', 'AB형', 'Rh- O형']);
    openScene({ bg: 'bg_hospital', sign: `❗ ${gv.hosp.name} 응급실 앞`, sub: '간호사가 아이스박스를 들고 뛰어나왔다', color: '#c0392b',
      lines: [{ who: '🧑‍⚕️ 간호사', img: 'npc_nurse', face: '🧑‍⚕️', emo: 'urgent', text: `기사님! 혹시 지금 가능하세요? ${nm}에서 응급 수술 중인데 ${type} 혈액이 모자라대요! 구급차가 다 나가 있어서…` }],
      card: { title: '🩸 응급 혈액 배송', rows: [['📦 물건', `${type} 혈액팩`], ['📍 갖다 줄 곳', `${nm} (약 ${Game.km(best.L).toFixed(1)}km)`], ['⏱ 제한 시간', `${limit}분`], ['💰 사례', `${fmtWon(reward)} + 빨리 가면 보너스`]],
        notes: ['💥 넘어지면 아이스박스에 금이 간다 (사례 반) · 두 번이면 혈액을 못 쓰게 된다', '⏰ 늦으면 수술에 못 쓴다 — 사례 없음'] },
      btns: [['no', '🙅 지금은 어렵다'], ['ok', '🏍 맡는다!', 'pri', `${limit}분 안에 ${nm}까지`]] },
      { no: () => { closeUI(); toast('🧑‍⚕️ "아… 알겠어요, 다른 분 찾아볼게요"'); }, ok: () => {
        closeUI(); today().blood = true;
        cur = { id: 'blood', stage: 'carry', dest: { x: best.B.door.x, z: best.B.door.z, name: nm }, deadline: D().time + limit, limit, reward, dmg: 0, fallSeen: false, type };
        setWp(cur.dest.x, cur.dest.z, nm + ' 응급실');
        toast(`🩸 혈액팩을 받았다 — ${limit}분 안에 ${nm}까지! (넘어지지 말 것)`, 'gold'); Fx.sfx('ok');
      } });
  }
  function bloodUpdate(dt) {
    const p = P(), d = D(), left = cur.deadline - d.time, dd = Math.hypot(p.x - cur.dest.x, p.z - cur.dest.z);
    beam.visible = dd < 220; beam.position.set(cur.dest.x, 0, cur.dest.z); beam.cyl.material.opacity = 0.15 + Math.sin(G().clock * 3) * 0.06;
    if (left <= 0) { toast('🩸 늦었다… 혈액을 수술에 쓰지 못했다 (사례 없음)', 'bad'); endQuest(); linkToast('blood', { ok: false }); return; }
    if (p.fallT > 0 && !cur.fallSeen) {
      cur.fallSeen = true; cur.dmg++;
      if (cur.dmg >= 2) { toast('💥 아이스박스가 박살 났다… 혈액팩이 터져 쓸 수 없게 됐다 (실패)', 'bad'); endQuest(); linkToast('blood', { ok: false }); return; }
      toast('💥 아이스박스에 금이 갔다! 혈액 일부만 쓸 수 있다 (사례 반) — 한 번 더 넘어지면 끝', 'bad');
    }
    if (p.fallT <= 0) cur.fallSeen = false;
    if (dd < 4.5 && Math.abs(p.v || 0) < 2) {
      const quick = left > cur.limit * 0.35 ? Math.round(cur.reward * 0.3 / 1000) * 1000 : 0;
      const amt = Math.round((cur.reward * (cur.dmg ? 0.5 : 1) + quick) / 1000) * 1000;
      const r = rec('blood'); r.done++;
      Fx.bubble(cur.dest.x, 2.4, cur.dest.z, '받았어요! 바로 수술실로!', 2.2);
      pay(amt, `🩸 응급 혈액 배송${quick ? ' (빨리 와서 보너스 포함)' : ''}${cur.dmg ? ' (금 간 아이스박스)' : ''}`);
      setTimeout(() => toast('🏥 "기사님 덕분에 환자분 살았어요!" — 병원에서 감사 문자가 왔다', 'good'), 1500);
      linkToast('blood', { ok: true }, 3500);
      endQuest(); return;
    }
    hud(`<b>❗ 🩸 ${cur.type} 혈액 → ${cur.dest.name}</b> · ⏱ <b style="color:${left < 3 ? '#ff6a5a' : '#fff'}">${Math.ceil(left)}분</b>${cur.dmg ? ' · <span style="color:#ff8a7a">아이스박스 금 감</span>' : ''}`);
  }

  /* ---------- 공통 ---------- */
  // 사건 → 주가 (30%, market.js) : 힌트를 조금 뒤에 보여 준다
  function linkToast(kind, o, ms) { const t = Market.link(kind, o); if (t) setTimeout(() => UI.toast(t, 'gold'), ms || 2200); }
  function bubble(o, t) { if (o) Fx.bubble(o.x, 2.3, o.z, t, 2.2); }
  X.init = function (sc) {
    scene = sc;
    try { bullyInit(); } catch (e) { console.warn('bully quest', e); }
    try { bloodInit(); } catch (e) { console.warn('blood quest', e); }
    makeBeam();
  };
  const BASE = { t: 0, move: 0, ph: 0, jump: false, guard: 0, fight: false, punch: -1, side: 1, pk: 0, stagger: 0, hitSide: 0, down: false, wave: false };
  X.update = function (dt, clock) {
    if (!scene) return;
    const g = G(), p = P(), mode = g.mode, live = mode !== 'title' && mode !== 'home' && mode !== 'summary';
    if (cur && (mode === 'title' || mode === 'summary')) endQuest();
    // 퀘스트 주는 사람
    for (const gv of givers) {
      const active = cur && cur.gv === gv;
      const show = live && D().prem !== undefined && (gv.avail() || active);
      gv.h.root.visible = show;
      if (!show) { gv.mark.visible = false; continue; }
      const d = Math.hypot(p.x - gv.x, p.z - gv.z);
      Human.animate(gv.h, Object.assign({}, BASE, { t: clock }, gv.pose, gv.id === 'bully' && active && cur.stage === 'return' && d < 10 ? { wave: true, guard: 0 } : {}));
      gv.mark.visible = d < 140 && (!active || cur.stage === 'return');
      if (gv.mark.visible) gv.mark.position.set(gv.x, Terrain.h(gv.x, gv.z) + floorY(gv.x, gv.z) + 1.75 + Math.sin(clock * 2.5) * 0.08, gv.z);
      if (gv.id === 'bully' && !active && d < 16) { gv.sob -= 1 / 60; if (gv.sob <= 0) { gv.sob = 6; bubble(gv, pick(['흑흑…', '흐윽… 할머니…', '(훌쩍)'])); } }
    }
    for (const t of temp) { Human.animate(t.h, Object.assign({}, BASE, { t: clock }, t.pose)); t.h.root.rotation.y = Math.atan2(p.x - t.x, p.z - t.z); }
    if (!cur) { hud(''); if (mode === 'play' && !Secret.active()) thiefTry(); return; }
    if (mode !== 'play' && mode !== 'map') return;
    if (cur.id === 'bully') bullyUpdate(dt);
    else if (cur.id === 'thief') thiefUpdate(dt);
    else if (cur.id === 'blood') bloodUpdate(dt);
  };
  function nearGiver() {
    const p = P(); if (p.onBike) return null;
    for (const gv of givers) if (gv.h.root.visible && Math.hypot(p.x - gv.x, p.z - gv.z) < 2.6) return gv;
    return null;
  }
  const nearBag = () => cur && cur.id === 'bully' && cur.bag && !cur.found && !P().onBike && Math.hypot(P().x - cur.bagP.x, P().z - cur.bagP.z) < 1.8;
  const nearVictim = () => cur && cur.id === 'thief' && cur.stage === 'return' && !P().onBike && Math.hypot(P().x - cur.victim.x, P().z - cur.victim.z) < 2.6;
  X.tryTalk = function () {
    if (nearBag()) {
      cur.notice += 0.3;
      if (cur.notice >= 1) { bullyFight('notice'); return true; }
      cur.found = true; Fx.sfx('ok');
      toast(`🎒 가방 더미를 뒤졌다… ${cur.item.icon} ${cur.item.what} 찾았다! 들키기 전에 빠져나가자`, 'gold');
      bullyGotIt(); return true;
    }
    if (nearVictim()) { thiefReturn(); return true; }
    const gv = nearGiver(); if (!gv) return false;
    if (Secret.active()) { toast('🌙 수상한 상자를 들고는… 먼저 그 일부터 끝내자', 'bad'); return true; }
    gv.talk(gv); return true;
  };
  X.hint = function () {
    if (nearBag()) return '<kbd>E</kbd> 🎒 가방 더미 뒤지기 (들킬 수 있다)';
    if (nearVictim()) return '<kbd>E</kbd> 👜 가방 돌려주기';
    const p = P(), gv = givers.find(q => q.h.root.visible && Math.hypot(p.x - q.x, p.z - q.z) < 2.6);
    if (!gv) return '';
    if (p.onBike) return '❗ …오토바이에서 내려서 말을 걸어 보자 (<kbd>E</kbd>)';
    if (cur && cur.gv === gv && cur.stage === 'return') return `<kbd>E</kbd> ${cur.item.icon} ${cur.item.what} 돌려주기`;
    return `<kbd>E</kbd> ❗ ${gv.name}에게 말 걸기`;
  };
  // 큰 지도에 ❗ (오늘 할 수 있는 퀘스트 주는 사람)
  X.mapMarks = () => givers.filter(gv => D() && D().prem !== undefined && (gv.avail() || (cur && cur.gv === gv))).map(gv => ({ x: gv.x, z: gv.z, name: gv.name, id: gv.id }));
  X.active = () => !!cur;
  X.cur = () => cur;   // 시험용
  X.givers = givers;   // 시험용
  X.reset = () => { endQuest(); if (uiOpen) closeUI(); };
  return X;
})();
