// 👊 맞짱 (2026-11-25) — 호전적인 운전자(양아치·건달)와 사고가 나면 "맞짱"으로 과실을 정한다: 이기면 과실 0, 지면 10
//  · 사고 난 자리의 길을 따라 싸움터를 만들고 카메라를 옆에 고정 (2D 대전 액션, 스트리트 파이터처럼). 뒤편에 구경꾼이 응원
//  · 조작: A ← / D → (걷기) · W 점프 · S 앉기 · Q 도발 · Space 가드(누르고 있기) · 좌클릭 약공격 · 우클릭 강공격
//    가드: 받는 피해 20%. 맞기 직전 0.15초 안에 Space를 누르면 '패링' — 상대가 잠깐 주춤 (반격 기회). 하단 공격은 앉아서 막아야 한다. 잡기는 못 막는다
//  · 커맨드 (→ = 상대 쪽, 복싱장에서 배워야 나간다)
//    → → 좌클릭 원투 · ↓ → 우클릭 로우킥(하단, 맞으면 주춤) · ← → 좌클릭 어퍼컷(맞으면 뜬다) · → ← → 우클릭 잡기(헛치면 빈틈 큼 / 잡으면 좌클릭 연타, 우클릭 엎어치기)
//  · 60초, KO 또는 시간이 다 되면 체력 많은 쪽이 이긴다. 시작 체력 = 지금 체력(최소 40)
//  · 은하 복싱클럽(지도 🥊): 기술 배우기(돈·시간) · 스파링(연습 대전)
const Duel = (() => {
  const U = {};
  const HS = CFG.HSCALE, ARENA = 4.6, GRAV = 16, JUMPV = 6.2, WALK = 2.3, DASH = 3.2;
  let scene = null, st = null, hud = null;
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const now = () => performance.now() / 1000;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // 기술: 앞 시간(뻗기 전) · 맞는 시간 · 뒤 시간, 거리, 피해, 경직, 높이(mid/low/high), 자세
  const MOVES = {
    L: { name: '잽', st: 0.075, act: 0.06, rec: 0.13, range: 1.0, dmg: 5, stun: 0.24, h: 'mid', pk: 0, push: 0.15 },
    H: { name: '스트레이트', st: 0.15, act: 0.07, rec: 0.3, range: 1.1, dmg: 10, stun: 0.38, h: 'mid', pk: 1, push: 0.45 },
    cL: { name: '앉아 잽', st: 0.08, act: 0.06, rec: 0.15, range: 0.95, dmg: 4, stun: 0.22, h: 'low', pk: 0, crouch: true, push: 0.1 },
    cH: { name: '앉아 스트레이트', st: 0.15, act: 0.07, rec: 0.32, range: 1.05, dmg: 8, stun: 0.34, h: 'low', pk: 1, crouch: true, push: 0.3 },
    jL: { name: '점프 훅', st: 0.07, act: 0.12, rec: 0.1, range: 1.0, dmg: 6, stun: 0.3, h: 'high', pk: 2, air: true, push: 0.2 },
    jH: { name: '점프 내려찍기', st: 0.12, act: 0.12, rec: 0.12, range: 1.1, dmg: 10, stun: 0.42, h: 'high', pk: 1, air: true, push: 0.35 },
    onetwo: { name: '원투!', st: 0.07, act: 0.06, rec: 0.12, range: 1.15, dmg: 6, stun: 0.3, h: 'mid', pk: 0, push: 0.1, lunge: 1.4, next: 'onetwo2', skill: true },
    onetwo2: { name: '원투!', st: 0.09, act: 0.07, rec: 0.32, range: 1.2, dmg: 9, stun: 0.42, h: 'mid', pk: 1, push: 0.5, lunge: 0.6 },
    lowkick: { name: '로우킥!', st: 0.14, act: 0.08, rec: 0.3, range: 1.15, dmg: 9, stun: 0.75, h: 'low', kick: true, push: 0.25, skill: true },
    upper: { name: '어퍼컷!', st: 0.12, act: 0.08, rec: 0.42, range: 0.95, dmg: 13, stun: 0.5, h: 'mid', pk: 3, launch: true, push: 0.2, skill: true },
    grab: { name: '잡기!', st: 0.12, act: 0.08, rec: 0.75, range: 0.85, dmg: 0, stun: 0, h: 'grab', grab: true, skill: true },
  };
  const SKILLS = [
    { id: 'onetwo', name: '원투', cmd: '→ → 좌클릭', price: 50000, desc: '앞으로 파고들며 잽-스트레이트 2연타' },
    { id: 'lowkick', name: '로우킥', cmd: '↓ → 우클릭', price: 80000, desc: '하단 발차기 — 서서 막을 수 없고, 맞으면 크게 주춤' },
    { id: 'upper', name: '어퍼컷', cmd: '← → 좌클릭', price: 120000, desc: '아래에서 올려 치기 — 맞으면 공중에 뜬다 (뜬 상대를 더 때릴 수 있다)' },
    { id: 'grab', name: '잡기', cmd: '→ ← → 우클릭', price: 150000, desc: '가드를 무시하고 붙잡는다 · 잡으면 좌클릭 연타(잡고 때리기) / 우클릭 엎어치기 · 헛치면 빈틈이 크다' },
  ];
  U.SKILLS = SKILLS;
  const THUGS = [
    { kind: '양아치', av: '😤', hp: 95, agg: 0.5, guard: 0.38, react: 0.24, dmg: 1.0, skills: ['lowkick'], look: { shirt: 0xf2f2f2, pants: 0x2a3550, helmet: 0xd8b050 }, names: ['양아치 박씨', '츄리닝 김씨', '금목걸이 최씨'] },
    { kind: '건달', av: '😠', hp: 125, agg: 0.62, guard: 0.5, react: 0.18, dmg: 1.25, skills: ['lowkick', 'onetwo', 'grab'], look: { shirt: 0x141418, pants: 0x1a1a1e, helmet: 0x0e0e10 }, names: ['건달 정씨', '문신 강씨', '검은 셔츠 오씨'] },
    { kind: '행동대장', av: '👹', hp: 150, agg: 0.72, guard: 0.6, react: 0.14, dmg: 1.4, skills: ['lowkick', 'onetwo', 'upper', 'grab'], look: { shirt: 0x5a1a1a, pants: 0x101012, helmet: 0x0a0a0a }, names: ['행동대장 황씨', '빡빡이 윤씨'] },
  ];
  const TAUNT = ['덤벼 봐!', '그게 다야?', '배달이나 해라 ㅋ', '어디 한번 쳐 봐!', '우리 형님이 누군지 알아?'];
  const CHEER = ['때려!!', '우와아!', '오오오!', '한 방 더!', '라이더 이겨라!', '피해!', '헐…', '대박!', '찍어 찍어!'];

  /* ---------- 사고 운전자가 호전적인지 (사고 때 정해진다) ---------- */
  U.rollThug = function (car, time) {
    const night = time >= 22 * 60 || time < 4 * 60, lux = car.aggr || car.color === 0x222226;
    const p = (lux ? 0.35 : 0.1) * (night ? 1.8 : 1);
    if (Math.random() > p) return null;
    const r = Math.random(), T = r < 0.55 ? THUGS[0] : r < 0.9 ? THUGS[1] : THUGS[2];
    return { kind: T.kind, name: pick(T.names), av: T.av, line: pick(['야 이 XX야, 내려. 말로 할 거 없고 맞짱 떠.', '보험? 그런 거 필요 없어. 한판 붙어서 이기는 놈이 다 먹는 거야.', '배달 기사 양반, 나랑 맞짱 한번 뜨자. 이기면 내가 다 물어 줄게.', '어디서 눈을 똑바로 떠? 내려, 붙어 보자.']) };
  };

  /* ---------- 은하 복싱클럽 (시설) ---------- */
  U.initWorld = function (sc) {
    scene = sc;
    const home = World.home && World.home.door, used = new Set(World.places.map(p => p.b));
    let best = null, bd = 1e9;
    for (const B of World.buildings) {
      if (!B.door || B.lux || used.has(B) || !/근린상가|상가주택|상가/.test(B.use || '')) continue;
      const d = home ? Math.hypot(B.door.x - home.x, B.door.z - home.z) : 0;
      if (d > 120 && d < bd) { bd = d; best = B; }
    }
    if (!best) return;
    best.name = '은하 복싱클럽';
    World.places.push({ kind: 'gym', x: best.door.x, z: best.door.z, r: 6, name: '은하 복싱클럽', icon: '🥊', b: best });
    U.gym = best;
  };
  const S = () => Game.S, D = () => Game.D;
  U.has = id => !!(S().skills && S().skills[id]);
  U.learn = function (id) {
    const s = S(), d = D(), k = SKILLS.find(q => q.id === id); if (!k || U.has(id) || s.money < k.price) return;
    s.money -= k.price; d.st.spend.etc += k.price; d.time += 60; s.skills = s.skills || {}; s.skills[id] = true;
    UI.toast(`🥊 '${k.name}' 습득! (${k.cmd}) — 1시간 훈련했다`, 'gold'); Fx.sfx('ok');
  };
  U.active = () => !!st;
  U._st = () => st;   // 시험용

  /* ---------- 싸움 시작 ---------- */
  U.start = function (acc, opt) {
    opt = opt || {};
    const G = Game.G, P = Game.P, d = D();
    // 싸움터: 가장 가까운 길 가운데 선을 따라 (없으면 주인공이 보는 방향)
    const ne = World.nearestEdge(P.x, P.z, 30);
    let C, ax, az;
    if (ne && !ne.e.deck) { const A = World.ept(ne.e, ne.u); C = { x: A[0], z: A[1] }; ax = A[2]; az = A[3]; }
    else { C = { x: P.x, z: P.z }; ax = Math.sin(P.footYaw || P.yaw || 0); az = Math.cos(P.footYaw || P.yaw || 0); }
    const nx = -az, nz = ax;
    // 카메라는 길 옆 중 덜 막힌 쪽
    let side = 1, camD = 5.6;
    const clear = s => { let ok = 0; for (const t of [-2, 0, 2]) { const px = C.x + ax * t, pz = C.z + az * t; if (World.los(px, pz, px + nx * s * camD, pz + nz * s * camD)) ok++; } return ok; };
    if (clear(-1) > clear(1)) side = -1;
    const T = acc ? THUGS.find(q => q.kind === acc.thug.kind) || THUGS[0] : { kind: '스파링 파트너', av: '🥊', hp: 100, agg: 0.5, guard: 0.3, react: 0.3, dmg: 0.6, skills: ['onetwo', 'lowkick'], look: { shirt: 0x8a1a1a, pants: 0x1a1a1e, helmet: 0x1a1410 } };
    st = {
      acc, practice: !!opt.practice, T, C, ax, az, nx: nx * side, nz: nz * side, t: 0, phase: 'intro', phaseT: 0, timer: 60, hitStop: 0, shake: 0, msg: null, msgT: 0, log: [],
      hidden: [], crowd: [], buf: [], fov0: Game.camera.fov, cheerT: 1,
    };
    const hp0 = Math.max(40, Math.round(d.hp));
    st.me = fighter(true, -1.6, hp0, Human.build({ shirt: 0x2ac1bc, pants: 0x2a2f3a }));
    Human.restyle(st.me.h, Game.gearLook());
    st.op = fighter(false, 1.6, T.hp, Human.build(T.look));
    st.op.name = acc ? acc.thug.name : '스파링 파트너'; st.me.name = '나 (라이더)';
    // 싸움터 비우기: 가까운 차·사람은 잠깐 숨긴다
    for (const c of Traffic.cars) if (c.active && Math.hypot(c.x - C.x, c.z - C.z) < 12) { c.active = false; st.hidden.push(c); }
    for (const list of [Traffic.peds, Traffic.students, Traffic.owners]) for (const p of list) if (p.active && Math.hypot(p.x - C.x, p.z - C.z) < 9) { p.active = false; st.hidden.push(p); }
    // 구경꾼 (뒤편)
    for (let i = 0, k = 0; i < 16 && k < 80; k++) {
      const a = (Math.random() - 0.5) * 11, b = -(2.6 + Math.random() * 2.4);
      const x = C.x + ax * a + st.nx * b, z = C.z + az * a + st.nz * b;
      if (!(World.onSlab(x, z) || World.onRoad(x, z, 0))) continue;   // 건물 안에는 세우지 않는다
      i++;
      const p = { active: true, x, z, hx: st.nx, hz: st.nz, col: pick([0xe06a5a, 0x5a8ae0, 0xf0d060, 0x6ad08a, 0xf0f0f0, 0x2a2a30, 0xb07ad0]), down: 0, sp: 0, phase: Math.random() * 6, wave: Math.random() < 0.6, duelCrowd: true };
      Traffic.statics.push(p); st.crowd.push(p);
    }
    G.mode = 'duel'; G.keys = {};
    document.body.classList.add('induel');
    buildHud();
    UI.close();
    Fx.sfx('alert');
    return true;
  };
  function fighter(me, x, hp, h) {
    h.root.scale.setScalar(HS); if (h.visor) h.visor.visible = false; scene.add(h.root);
    return { me, x, y: 0, vx: 0, vy: 0, hp, hpMax: hp, h, face: me ? 1 : -1, state: 'idle', t: 0, mv: null, mvT: 0, hit: false, crouch: false, guard: false, guardT: -9, stun: 0, air: false, combo: 0, walkT: 0, grabbed: null, mash: 0, ai: { t: 0.6, plan: null, guardT: 0 }, dmgTaken: 0, tauntT: 0, launched: false };
  }

  /* ---------- 입력 ---------- */
  U.key = function (code) {
    if (!st || st.phase !== 'fight') { if (st && st.phase === 'end' && (code === 'Enter' || code === 'Space')) finish(); return; }
    const me = st.me, f = me.face, t = now();
    if (code === 'KeyD') st.buf.push({ d: f > 0 ? 'F' : 'B', t });
    else if (code === 'KeyA') st.buf.push({ d: f > 0 ? 'B' : 'F', t });
    else if (code === 'KeyS') st.buf.push({ d: 'D', t });
    else if (code === 'KeyW') jump(me);
    else if (code === 'KeyQ') { if (canAct(me) && !me.air) { me.state = 'taunt'; me.t = 0; Fx.bubble(wx(me), 2.3, wz(me), pick(['덤벼!', '어서 와!', '쫄았냐?', '배달 늦었다고!']), 1.2); } }
    else if (code === 'Space') me.guardT = t;
    if (st.buf.length > 8) st.buf.shift();
  };
  U.mouse = function (btn) {
    if (!st || st.phase !== 'fight') return;
    const me = st.me;
    if (me.state === 'grabbing') { if (btn === 0) grabPunch(me); else if (btn === 2) grabThrow(me); return; }
    const t = now(), B = st.buf.filter(q => t - q.t < 0.45).map(q => q.d).join('');
    let mv = null;
    const want = (id, ok) => { if (!ok) return false; if (!U.has(id) && !st.practice) { hint(`${SKILLS.find(s => s.id === id).name}: 복싱장에서 배워야 쓸 수 있다`); return false; } mv = id; return true; };
    if (btn === 2 && /FBF$/.test(B) && want('grab', true)) { }
    else if (btn === 2 && /DF$/.test(B) && want('lowkick', true)) { }
    else if (btn === 0 && /BF$/.test(B) && want('upper', true)) { }
    else if (btn === 0 && /FF$/.test(B) && want('onetwo', true)) { }
    if (!mv) mv = me.air ? (btn === 0 ? 'jL' : 'jH') : me.crouch ? (btn === 0 ? 'cL' : 'cH') : (btn === 0 ? 'L' : 'H');
    if (mv && MOVES[mv].skill && !U.has(mv) && st.practice) { /* 스파링에선 배우기 전에도 연습 가능 */ }
    attack(me, mv);
    st.buf.length = 0;
  };
  let hintT = 0;
  function hint(t) { if (now() - hintT < 1.5) return; hintT = now(); msg('🔒 ' + t, 1.4, true); }

  /* ---------- 동작 ---------- */
  const canAct = f => !(f.recoil > 0) && (['idle', 'walk', 'crouch'].includes(f.state) || (f.state === 'jump' && !f.mv));
  function jump(f) { if (!canAct(f) || f.air) return; f.air = true; f.vy = JUMPV; f.vx = (f.me ? (Game.G.keys.KeyD ? 1 : Game.G.keys.KeyA ? -1 : 0) : f.ai.jdir || 0) * WALK * 1.1; f.state = 'jump'; f.t = 0; }
  function attack(f, id) {
    const m = MOVES[id]; if (!m) return;
    if (!canAct(f)) return;
    if (m.air && !f.air) return; if (!m.air && f.air) return;
    f.mv = id; f.mvT = 0; f.hit = false; f.state = f.air ? 'jump' : 'attack';
    if (f.me) { st.atk = (st.atk || []).filter(t => st.t - t < 1.5); st.atk.push(st.t); }
    if (m.skill || m.name.endsWith('!')) say(f, m.name);
  }
  function say(f, t) { if (f.me) msg(t, 0.6, true); }
  function msg(t, dur, small) { st.msg = t; st.msgT = dur || 0.8; st.msgSmall = !!small; }
  function grabPunch(f) {
    const o = other(f); if (o.state !== 'grabbed') return;
    if (f.mash >= 6) { release(f); return; }
    f.mash++; f.mvT = 0; f.punchAnim = 0.001;
    deal(f, o, 3.2, 'mid', 0.0, true); Fx.sfx('punch'); st.hitStop = 0.03;
    f.grabT = Math.max(f.grabT, 0.5);
  }
  function grabThrow(f) {
    const o = other(f); if (o.state !== 'grabbed') return;
    f.state = 'throw'; f.t = 0; o.state = 'thrown'; o.t = 0; o.air = true; o.vy = 5.5; o.vx = -f.face * 3.4;
    deal(f, o, 14, 'mid', 0, true); msg('엎어치기!', 0.8, true); Fx.sfx('crash'); st.shake = 0.6; st.hitStop = 0.08;
  }
  function release(f) { const o = other(f); f.state = 'idle'; f.mv = null; if (o.state === 'grabbed') { o.state = 'idle'; o.vx = f.face * 2.5; o.stun = 0.25; } }
  const other = f => f === st.me ? st.op : st.me;
  // 피해 주기 (막기·패링 판정 포함). 돌려주는 값: 'hit' | 'block' | 'parry'
  function deal(a, b, dmg, h, stun, unblock) {
    const t = now();
    const facingA = Math.sign(a.x - b.x) === b.face || Math.abs(a.x - b.x) < 0.05;
    const guarding = !unblock && b.guard && facingA && !b.air && ['idle', 'walk', 'crouch', 'block'].includes(b.state);
    if (guarding) {
      const okH = (h === 'low' && b.crouch) || (h === 'high' && !b.crouch) || h === 'mid';
      if (okH) {
        if (t - b.guardT < 0.15) {   // 패링
          a.state = 'stun'; a.stun = 0.55; a.mv = null; b.guardT = -9;
          if (b.me) { msg('패링!', 0.7); Fx.sfx('ok'); } else Fx.sfx('block');
          Fx.bubble(wx(b), 2.3, wz(b), '탁!', 0.6);
          return 'parry';
        }
        hurt(b, dmg * 0.2, a); b.state = 'block'; b.stun = 0.16; b.vx = -b.face * 1.2; Fx.sfx('block');
        a.recoil = 0.22; if (!b.me) { b.ai.t = 0; b.ai.guarding = Math.min(b.ai.guarding || 0, 0.12); b.ai.counter = true; }   // 막힌 쪽은 잠깐 굳고, 막은 상대(AI)는 가드를 풀고 곧장 반격 (BUG-0002)
        return 'block';
      }
    }
    // 연타 제한: 한 번 이어 맞는 동안(0.9초 안) 맞을수록 피해·경직이 줄고, 4대째엔 밀쳐 내고 잠깐 무적 (연타만으로 가둬 두기 방지)
    if (b.inv > 0 && !unblock) return 'block';
    b.chain = b.chainT > 0 ? b.chain + 1 : 1; b.chainT = 0.9;
    const sc = Math.max(0.45, 1 - 0.14 * (b.chain - 1));
    hurt(b, dmg * sc, a);
    if (b.chain >= 4 && b.hp > 0 && !unblock) {
      b.state = 'idle'; b.stun = 0; b.mv = null; b.inv = 0.7; b.chain = 0; a.vx = -a.face * 3.2; a.state = 'stun'; a.stun = 0.3; a.mv = null;
      Fx.bubble(wx(b), 2.3, wz(b), b.me ? '이얍!' : '비켜!!', 0.8); if (!b.me) msg('밀쳐냈다!', 0.6, true); else msg('버텼다!', 0.6, true);
      if (!b.me) b.ai.t = 0;   // 바로 반격
      return 'hit';
    }
    if (stun > 0) { b.state = 'stun'; b.stun = stun * (b.chain >= 3 ? 0.5 : 1); b.mv = null; }
    return 'hit';
  }
  function hurt(b, dmg, a) {
    const k = b.me ? (1 - Game.gearDef() * 0.5) * st.T.dmg : 1;
    const v = dmg * k; b.hp = Math.max(0, b.hp - v); b.dmgTaken += v;
    if (b.hp <= 0 && b.state !== 'ko') ko(b);
  }
  function ko(b) {
    b.state = 'ko'; b.t = 0; b.mv = null; b.air = b.y > 0.05; st.phase = 'ko'; st.phaseT = 0;
    msg('K.O.!', 2.2); Fx.sfx('crash'); st.shake = 1; st.hitStop = 0.25;
  }

  /* ---------- 매 프레임 ---------- */
  U.update = function (dt) {
    if (!st) return;
    st.t += dt;
    if (st.msgT > 0) st.msgT -= dt;
    if (st.shake > 0) st.shake = Math.max(0, st.shake - dt * 2.5);
    if (st.phase === 'intro') {
      st.phaseT += dt;
      if (st.phaseT < 0.1 && !st.introSaid) { st.introSaid = true; msg('ROUND 1', 1.1); }
      if (st.phaseT > 1.2 && !st.fightSaid) { st.fightSaid = true; msg('FIGHT!', 0.8); Fx.sfx('alert'); }
      if (st.phaseT > 1.6) st.phase = 'fight';
    }
    if (st.hitStop > 0) { st.hitStop -= dt; draw(dt * 0.15); return; }
    if (st.phase === 'fight') {
      st.timer -= dt;
      if (st.timer <= 0) { st.timer = 0; const w = st.me.hp / st.me.hpMax >= st.op.hp / st.op.hpMax ? st.op : st.me; msg('TIME UP!', 1.5); ko(w); }
      st.cheerT -= dt; if (st.cheerT <= 0) { st.cheerT = 1.2 + Math.random() * 1.8; if (st.crowd.length) { const p = pick(st.crowd); Fx.bubble(p.x, 2.3, p.z, pick(CHEER), 1.2, 0.7); } }   // 좁은 골목이면 구경꾼이 0명일 수 있다 (BUG-0001)
    }
    if (st.phase === 'fight' || st.phase === 'ko') {
      if (st.phase === 'fight') { control(st.me, dt); ai(st.op, dt); }
      for (const f of [st.me, st.op]) physics(f, dt);
      if (st.phase === 'fight') { resolve(st.me, dt); resolve(st.op, dt); }
      if (st.phase === 'ko') { st.phaseT += dt; if (st.phaseT > 2.4 && !st.ended) endShow(); }
    }
    draw(dt);
  };
  function control(f, dt) {
    const K = Game.G.keys;
    f.guard = !!K.Space;
    if (f.state === 'grabbing') { f.grabT -= dt; if (f.grabT <= 0) release(f); return; }
    if (!canAct(f) || f.air) return;
    f.crouch = !!K.KeyS;
    if (f.state === 'taunt') return;
    const dir = (K.KeyD ? 1 : 0) - (K.KeyA ? 1 : 0);
    if (f.crouch) { f.vx = 0; f.state = 'crouch'; }
    else if (dir && !f.guard) { f.vx = dir * WALK * (dir === f.face ? 1 : 0.8); f.state = 'walk'; f.walkT += dt * 10; }
    else { f.vx = 0; f.state = 'idle'; }
  }
  // 상대 AI: 거리 재며 다가오고, 사정거리 안이면 공격·가드·점프를 섞는다
  function ai(f, dt) {
    const T = st.T, me = st.me, d = Math.abs(me.x - f.x), A = f.ai;
    if (f.state === 'grabbing') {   // 잡았으면 몇 대 치다가 던진다
      A.t -= dt; if (A.t <= 0) { if (f.mash < 3 && Math.random() < 0.6) { grabPunch(f); A.t = 0.28; } else grabThrow(f); }
      return;
    }
    // 가드: 내가 공격을 뻗으면 반응 속도에 맞춰 막는다
    //  (BUG-0002) 잽은 뻗는 시간(0.075초)이 상대 반응(0.13초~)보다 짧아 연타를 절대 못 막았다 →
    //   공격이 이어지는 동안(0.35초 안에 다음 공격)은 반응 시간을 이어서 센다 = 연타할수록 읽힌다
    if (me.mv) A.mvSeen = st.t;
    if (me.mv && me.mvT < MOVES[me.mv].st + MOVES[me.mv].act && d < 1.6 && !A.guarding && canAct(f) && !f.air) {
      if (A.reactT === undefined) A.reactT = T.react * (0.7 + Math.random() * 0.6);
      A.reactT -= dt;
      if (A.reactT <= 0) { A.reactT = undefined; if (Math.random() < T.guard) { A.guarding = 0.45; f.crouch = MOVES[me.mv].h === 'low' && Math.random() < 0.7; if (Math.random() < 0.18) f.guardT = now(); } }
    } else if (!me.mv && st.t - (A.mvSeen || -9) > 0.35) A.reactT = undefined;
    if (A.guarding) { A.guarding -= dt; f.guard = true; f.vx = 0; if (A.guarding <= 0) { A.guarding = 0; f.guard = false; f.crouch = false; } return; }
    f.guard = false;
    if (!canAct(f) || f.air) return;
    // 막은 직후 반격: 빠른 잽(가끔 스트레이트) — 연타하던 쪽은 막혀 굳어 있어 이걸 못 피한다
    if (A.counter) { A.counter = false; if (d < 1.15 && Math.random() < 0.55 + T.guard * 0.5) { attack(f, Math.random() < 0.75 ? 'L' : 'H'); return; } }
    // 빈틈 응징: 내 공격이 끝나 가는 중(또는 막혀 굳음)이면 빠른 잽
    if (d < 1.05 && ((me.mv && me.mvT > MOVES[me.mv].st + MOVES[me.mv].act) || me.recoil > 0) && Math.random() < 0.08 + T.agg * 0.1) { attack(f, Math.random() < 0.7 ? 'L' : 'H'); return; }
    // 연타 읽기: 1.5초 안에 3번 넘게 치면 더 자주 막는다
    if (d < 1.4 && (st.atk || []).filter(t => st.t - t < 1.5).length >= 3 && Math.random() < T.guard * 0.12) { A.guarding = 0.4; f.crouch = me.crouch; return; }
    A.t -= dt;
    if (A.t > 0) { if (f.state === 'walk' && d < 0.9) { f.vx = 0; f.state = 'idle'; } return; }
    A.t = 0.25 + Math.random() * 0.45 / (0.5 + T.agg);
    const low = f.hp / f.hpMax < 0.3;
    if (d > 1.15) {
      if (Math.random() < 0.08) { A.jdir = f.face; jump(f); return; }
      if (low && Math.random() < 0.25) { f.vx = -f.face * WALK * 0.7; f.state = 'walk'; return; }
      f.vx = f.face * WALK * (0.75 + T.agg * 0.4); f.state = 'walk'; f.walkT += dt * 10; f.crouch = false;
      if (d < 2.0 && T.skills.includes('onetwo') && Math.random() < 0.18) attack(f, 'onetwo');
      return;
    }
    f.vx = 0;
    if (Math.random() < T.guard * 0.55) { A.guarding = 0.35 + Math.random() * 0.3; f.crouch = me.crouch; return; }   // 미리 막고 있기
    if (Math.random() > T.agg) { f.state = 'idle'; if (Math.random() < 0.35) { A.guarding = 0.35; } else if (Math.random() < 0.2) { f.vx = -f.face * WALK; f.state = 'walk'; } else if (Math.random() < 0.15) { f.state = 'taunt'; f.t = 0; Fx.bubble(wx(f), 2.3, wz(f), pick(TAUNT), 1.1); } return; }
    const r = Math.random(), sk = T.skills;
    if (me.crouch && r < 0.3) attack(f, Math.random() < 0.5 ? 'cL' : 'cH');
    else if (r < 0.12 && sk.includes('grab') && d < 0.9) attack(f, 'grab');
    else if (r < 0.26 && sk.includes('lowkick')) attack(f, 'lowkick');
    else if (r < 0.34 && sk.includes('upper')) attack(f, 'upper');
    else if (r < 0.7) attack(f, 'L');
    else attack(f, 'H');
  }
  function physics(f, dt) {
    const o = other(f);
    if (f.state !== 'grabbed' && f.state !== 'ko' && st.phase === 'fight') f.face = o.x >= f.x ? 1 : -1;
    if (f.chainT > 0) f.chainT -= dt; if (f.inv > 0) f.inv -= dt; if (f.recoil > 0) f.recoil -= dt;
    if (f.stun > 0) { f.stun -= dt; if (f.stun <= 0 && ['stun', 'block'].includes(f.state)) { f.state = f.air ? 'jump' : 'idle'; if (!f.me && Math.random() < 0.55) f.ai.t = 0; } }   // 상대는 경직이 풀리면 자주 바로 반격
    if (f.state === 'taunt') { f.t += dt; if (f.t > 0.9) f.state = 'idle'; }
    if (f.state === 'knock') { f.t += dt; if (f.t > 1.1) { f.state = 'idle'; f.launched = false; } }
    if (f.state === 'throw') { f.t += dt; if (f.t > 0.5) { f.state = 'idle'; f.mv = null; } }
    if (f.state === 'grabbing') f.mvT += dt;
    // 이동 (공격 중엔 앞으로 파고들기만)
    if (f.mv && !f.air) { const m = MOVES[f.mv]; f.vx = m.lunge && f.mvT < m.st + m.act ? f.face * m.lunge * DASH * 0.5 : 0; }
    if (['stun', 'block'].includes(f.state) && !f.air) f.vx *= Math.exp(-6 * dt);
    if (f.state === 'grabbed' || f.state === 'grabbing') f.vx = 0;
    f.x += f.vx * dt;
    if (f.air) {
      f.vy -= GRAV * dt; f.y += f.vy * dt;
      if (f.y <= 0) {
        f.y = 0; f.vy = 0; f.air = false;
        if (f.state === 'thrown' || f.launched) { f.state = f.hp > 0 ? 'knock' : 'ko'; f.t = 0; st.shake = Math.max(st.shake, 0.5); Fx.sfx('crash'); f.vx = 0; }
        else if (f.state === 'jump') { f.state = 'idle'; f.mv = null; f.vx = 0; }
        else if (f.state === 'ko') { f.vx = 0; }
        else f.vx = 0;
      }
    }
    // 서로 밀어내기 · 싸움터 밖으로 못 나감
    f.x = clamp(f.x, -ARENA, ARENA);
    const gap = 0.55;
    if (!f.air && !o.air && Math.abs(f.x - o.x) < gap && f.state !== 'grabbed' && o.state !== 'grabbed' && f.state !== 'grabbing' && o.state !== 'grabbing') { const push = (gap - Math.abs(f.x - o.x)) / 2 * Math.sign(f.x - o.x || -f.face); f.x += push; }
    f.x = clamp(f.x, -ARENA, ARENA);
  }
  // 공격 진행·맞힘
  function resolve(f, dt) {
    if (!f.mv) return;
    const m = MOVES[f.mv], o = other(f);
    f.mvT += dt;
    const ready = f.mvT >= m.st, done = f.mvT >= m.st + m.act;
    if (ready && !done && !f.hit) {
      const d = Math.abs(o.x - f.x), front = Math.sign(o.x - f.x) === f.face || d < 0.3, yok = Math.abs((o.y || 0) - (f.y || 0)) < 1.2;
      if (d <= m.range && front && yok && !['ko', 'knock', 'thrown', 'grabbed'].includes(o.state) && !(o.inv > 0 && !m.grab)) {
        f.hit = true;
        if (m.grab) {
          if (o.air) return;
          f.state = 'grabbing'; f.grabT = 2.0; f.mash = 0; f.mv = null; o.state = 'grabbed'; o.mv = null; o.x = f.x + f.face * 0.55;
          if (f.me) msg('잡았다! 좌클릭 연타 / 우클릭 엎어치기', 1.6, true); else msg('잡혔다!', 0.8, true);
          f.ai.t = 0.3; Fx.sfx('punch'); return;
        }
        const res = deal(f, o, m.dmg, m.h, m.stun, false);
        if (res === 'hit') {
          Fx.sfx('punch'); st.hitStop = 0.04 + m.dmg * 0.004; st.shake = Math.max(st.shake, m.dmg * 0.03);
          o.vx = f.face * (m.push || 0.2) * 3;
          if (m.launch || (o.launched && o.air)) { o.air = true; o.launched = true; o.vy = m.launch ? 6.5 : 3.2; o.vx = f.face * 1.2; o.state = 'stun'; o.stun = 1.5; }
          if (f.me) { st.combo = (st.lastHitT && st.t - st.lastHitT < 1.0) ? st.combo + 1 : 1; st.lastHitT = st.t; if (st.combo >= 2) msg(`${st.combo} HIT!`, 0.6, true); }
        } else if (res === 'parry') return;
      }
    }
    if (f.mvT >= m.st + m.act + m.rec) {
      const nx = m.next && f.hit ? m.next : null;
      f.mv = null; f.state = f.air ? 'jump' : 'idle';
      if (nx) { f.mv = nx; f.mvT = 0; f.hit = false; f.state = 'attack'; }
      else if (m.grab && !f.hit) { f.state = 'stun'; f.stun = 0.35; }   // 헛잡기 후딜
    }
  }

  /* ---------- 그리기: 카메라·사람 자세 ---------- */
  const wx = f => st.C.x + st.ax * f.x * HS, wz = f => st.C.z + st.az * f.x * HS;
  const BASE = { t: 0, move: 0, ph: 0, jump: false, fight: true, guard: 0, punch: -1, side: 1, pk: 0, stagger: 0, hitSide: 0, down: false, wave: false };
  function draw(dt) {
    const cam = Game.camera, C = st.C;
    const mid = clamp((st.me.x + st.op.x) / 2, -ARENA + 2.6, ARENA - 2.6) * HS;
    const fx = C.x + st.ax * mid, fz = C.z + st.az * mid, th = Terrain.h(fx, fz);
    const camD = 5.6, sx = (Math.random() - 0.5) * st.shake * 0.08, sy = (Math.random() - 0.5) * st.shake * 0.08;
    const rig = cam.parent; if (rig && rig !== scene) { rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); }
    if (cam.fov !== 42) { cam.fov = 42; cam.updateProjectionMatrix(); }
    cam.position.set(fx + st.nx * camD + sx, th + 1.55 + sy, fz + st.nz * camD);
    cam.lookAt(fx, th + 0.62, fz);
    // 카메라~싸움터 사이 건물은 바닥 가까이까지 잘라 낸다 (좁은 골목에서도 보이게) — 싸움터 뒤 건물은 배경으로 남는다
    World.clip.constant = 0.25; World.setClipBox(cam.position.x, cam.position.z, fx - st.nx * 0.6, fz - st.nz * 0.6);
    for (const f of [st.me, st.op]) pose(f);
    drawHud();
  }
  function pose(f) {
    const h = f.h, s = Object.assign({}, BASE, { t: st.t + (f.me ? 0 : 1.3) });
    const m = f.mv ? MOVES[f.mv] : null;
    s.fight = !['ko', 'knock', 'thrown'].includes(f.state);
    s.move = f.state === 'walk' ? 1 : 0; s.ph = f.walkT;
    s.guard = f.guard && !f.mv ? 1 : 0;
    s.jump = f.air && f.state !== 'thrown' && !f.launched;
    if (m && !m.kick && !m.grab) { const total = m.st / 0.34; s.punch = clamp(f.mvT / total, 0, 0.999); s.pk = m.pk; s.side = m.pk === 0 || m.pk === 2 ? -1 : 1; }
    if (f.state === 'grabbing' && f.mvT < 0.3) { s.punch = clamp(f.mvT / 0.3, 0, 0.999); s.pk = f.mash % 2; s.side = 1; }
    if (['stun', 'block'].includes(f.state)) s.stagger = f.state === 'block' ? 0.3 : clamp(f.stun * 2, 0, 1);
    if (f.state === 'taunt') s.wave = true;
    if (['ko', 'knock'].includes(f.state) && !f.air) s.down = true;
    const o = Human.pose(h.pose, s);
    // 추가 자세: 앉기 · 발차기 · 잡기 · 던지기 · 맞아서 뜸
    if (f.crouch && !f.air && ['idle', 'crouch', 'attack', 'block'].includes(f.state)) { o.bob -= 0.3; o.thL -= 1.05; o.thR -= 0.85; o.shL += 1.85; o.shR += 1.65; o.lean += 0.25; }
    if (m && m.kick) {
      const p = clamp(f.mvT / (m.st + m.act + m.rec), 0, 1), k = p < 0.45 ? Math.sin(p / 0.45 * Math.PI / 2) : 1 - (p - 0.45) / 0.55;
      o.thR = -1.15 * k; o.shR = 0.15 + 0.4 * (1 - k); o.hipYaw += -0.6 * k; o.lean -= 0.12 * k; o.bob -= 0.06 * k; o.thL = 0.1;
    }
    if (m && m.grab || f.state === 'grabbing' && !(f.mvT < 0.3)) { o.uaLx = o.uaRx = -1.45; o.uaLz = 0.15; o.uaRz = -0.15; o.faL = o.faR = -0.55; o.lunge = 0.18; o.hipYaw = 0; o.twist = 0; }
    if (f.state === 'throw') { const k = Math.sin(clamp(f.t / 0.5, 0, 1) * Math.PI); o.twist += 1.2 * k; o.lean += 0.4 * k; o.uaLx = o.uaRx = -2.2 * k - 0.5; }
    if (f.state === 'grabbed') { o.lean -= 0.3; o.headX -= 0.3; o.uaLx = o.uaRx = -0.4; }
    Human.apply(h.nodes, o);
    // 위치·방향
    const yaw = Math.atan2(st.ax * f.face, st.az * f.face) + (f.state === 'grabbed' ? 0.3 : 0);
    const base = World.onSlab(wx(f), wz(f)) ? CFG.CURB : 0;
    h.root.position.set(wx(f), base + f.y * HS + (['ko', 'knock'].includes(f.state) && !f.air ? 0.06 : 0), wz(f));
    h.root.rotation.y = yaw;
    let rx = 0;
    if (['ko', 'knock'].includes(f.state) && !f.air) rx = -Math.PI / 2;
    else if (f.state === 'thrown' || (f.launched && f.air)) rx = -clamp((st.t * 6) % (Math.PI * 2), 0, Math.PI * 2) * (f.state === 'thrown' ? 1 : 0.3);
    h.root.rotation.x = rx;
  }

  /* ---------- 화면 (체력 막대·시간·글자·조작 안내) ---------- */
  function buildHud() {
    if (!hud) { hud = document.createElement('div'); hud.id = 'duelHud'; document.body.appendChild(hud); }
    hud.style.display = 'block';
    const cmd = c => window.TOUCH ? c.replace(/좌클릭/g, '👊약공').replace(/우클릭/g, '🦵강공') : c;   // 📱 터치: 버튼 이름으로 (touch.js)
    const sk = SKILLS.map(k => `<span class="${U.has(k.id) || st.practice ? 'on' : ''}">${cmd(k.cmd)} <b>${k.name}</b>${U.has(k.id) ? '' : st.practice ? ' (연습)' : ' 🔒'}</span>`).join('');
    hud.innerHTML = `<div class="dtop"><div class="dside me"><div class="nm">${st.me.name}</div><div class="bar"><i id="dHp0"></i><u id="dHpD0"></u></div></div><div class="dtime" id="dTime">60</div><div class="dside op"><div class="nm">${st.T.av} ${st.op.name} <small>${st.T.kind}</small></div><div class="bar"><i id="dHp1"></i><u id="dHpD1"></u></div></div></div>
      <div class="dmsg" id="dMsg"></div>
      <div class="dkeys"><span>${window.TOUCH ? '🕹 조이스틱 ←→ 이동 · ↑ 점프 · ↓ 앉기 · 🛡 가드 (맞기 직전 = 패링) · 😤 도발 · 👊 약공 · 🦵 강공' : '<kbd>A</kbd><kbd>D</kbd> 이동 · <kbd>W</kbd> 점프 · <kbd>S</kbd> 앉기 · <kbd>Space</kbd> 가드 (맞기 직전 = 패링) · <kbd>Q</kbd> 도발 · 🖱 좌 약공격 · 우 강공격'}</span><span class="sk">${sk}</span></div>`;
    st.dmgShow = [st.me.hp, st.op.hp];
  }
  function drawHud() {
    if (!hud) return;
    const a = [st.me, st.op];
    for (let i = 0; i < 2; i++) {
      const f = a[i], e1 = document.getElementById('dHp' + i), e2 = document.getElementById('dHpD' + i);
      st.dmgShow[i] = Math.max(f.hp, st.dmgShow[i] - 40 * 0.016);
      if (e1) e1.style.width = (f.hp / f.hpMax * 100) + '%';
      if (e2) e2.style.width = (st.dmgShow[i] / f.hpMax * 100) + '%';
    }
    const tm = document.getElementById('dTime'); if (tm) tm.textContent = Math.ceil(st.timer);
    const mg = document.getElementById('dMsg');
    if (mg && st.phase !== 'end') { const t = st.msgT > 0 ? st.msg : ''; if (mg._t !== t) { mg._t = t; mg.textContent = t; mg.className = 'dmsg' + (st.msgSmall ? ' sm' : '') + (t ? ' on' : ''); } }
  }

  /* ---------- 끝 ---------- */
  function endShow() {
    st.ended = true;
    const win = st.op.state === 'ko' || st.op.hp <= 0 || (st.me.hp > 0 && st.op.hp / st.op.hpMax < st.me.hp / st.me.hpMax);
    st.win = win; st.phase = 'end';
    const el = document.getElementById('dMsg');
    const body = st.practice ? (win ? '스파링 승리! 감 잡았다' : '스파링 패배… 더 연습하자')
      : win ? `${st.op.name}: "…아이고, 내가 졌소. 내가 다 물어 주리다." — 내 과실 0` : `${st.op.name}: "배달이나 똑바로 해라." — 내 과실 10`;
    if (el) { el._t = 'x'; el.className = 'dmsg on end ' + (win ? 'win' : 'lose'); el.innerHTML = `${win ? '🏆 YOU WIN' : '💀 YOU LOSE'}<small>${body}</small><small class="k">Enter / Space</small>`; }
    if (win) Fx.sfx('coin'); else Fx.sfx('bad');
  }
  function finish() {
    if (!st) return;
    const G = Game.G, d = D(), win = st.win, acc = st.acc;
    // 정리
    for (const f of [st.me, st.op]) scene.remove(f.h.root);
    for (const x of st.hidden) x.active = true;
    for (const p of st.crowd) { const i = Traffic.statics.indexOf(p); if (i >= 0) Traffic.statics.splice(i, 1); }
    const cam = Game.camera; cam.fov = st.fov0; cam.updateProjectionMatrix();
    document.body.classList.remove('induel'); if (hud) hud.style.display = 'none';
    // 결과
    const lost = st.me.dmgTaken;
    d.hp = Math.max(5, d.hp - lost * 0.45); d.time += 4;
    d.st.fights = (d.st.fights || 0) + (win ? 1 : 0);
    const s = st; st = null;
    if (s.practice) { G.mode = 'play'; UI.toast(win ? '🥊 스파링 승리!' : '🥊 스파링 패배 — 기술을 더 익히자', win ? 'good' : 'bad'); return; }
    acc.duelDone = true; acc.argued = true;
    acc.u = win ? 0 : 10;
    acc.why.push(win ? `👊 맞짱 승리 — ${s.op.name}이(가) 잘못을 다 떠안았다 (과실 0)` : `👊 맞짱 패배 — 과실 10, 맞은 만큼 체력 −${Math.round(lost * 0.45)}`);
    G.mode = 'modal'; UI.accident(acc);
  }
  return U;
})();
