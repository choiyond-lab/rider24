'use strict';
/* 라이더 24시 — 차량·경쟁 라이더·보행자·행사 인파·순찰/검문·추격 경찰·사고 차주 */

const Traffic = (function () {
  const { CURB } = CFG;
  const SX = World.SX, SZ = World.SZ, NODES = World.nodes, EDGES = World.edges;
  const MAXC = 900, MAXP = 80, MAXCROWD = 150, MAXEXTRA = 24, MAXSTU = 90, MAXPAX = 70;
  const TYPES = [
    { id: 'sedan', len: 4.5, wid: 1.85, h: 1.45, weight: 52 },
    { id: 'taxi', len: 4.6, wid: 1.85, h: 1.45, weight: 16 },
    { id: 'suv', len: 4.8, wid: 1.95, h: 1.78, weight: 18 },
    { id: 'truck', len: 5.3, wid: 1.9, h: 2.2, weight: 9 },
    { id: 'bus', len: 10.5, wid: 2.5, h: 3.1, weight: 0 },   // 시내버스는 노선을 따라서만 (spawnBus)
    { id: 'rider', len: 1.9, wid: 0.7, h: 1.7, weight: 0 },
    { id: 'patrol', len: 4.6, wid: 1.9, h: 1.5, weight: 0 },
  ];
  const TY = id => TYPES.find(t => t.id === id);
  const PAINT = [0xf2f2f2, 0x222226, 0x8a8f96, 0xc0c4c8, 0x2a3f6a, 0x7a1f1f, 0x3a5a48, 0xd8d0b8, 0xffffff, 0x9a9da2];
  const AGGR_COL = [0x111111, 0xb01010, 0xf5f5f5, 0x1a1a40, 0xe0e000];
  const RIDER_COL = [0x2ac1bc, 0xfa6a2a, 0xffd400, 0x4a7aff];

  // 크기 배율 (모델을 만든 뒤 줄인다). 차로가 좁아져서(골목 1.6m) 차는 0.62, 사람은 0.7
  const K = CFG.VSCALE, KH = CFG.HSCALE;
  const T = { cars: [], peds: [], students: [], pax: [], crowd: [], owners: [], statics: [], picnics: [], workers: [], works: null, checkpoints: [], closed: null, police: null, level: 0.3, count: 0 };
  let busT = 0, scene, tsec = 0, angryCd = 0, cutCd = 5, doorCd = 0, nearCd = 0, aggrWarnCd = 0, redWarnCd = 0;
  const tmpColor = new THREE.Color(), dummy = new THREE.Object3D();
  const PANTS = [0x2a3550, 0x3a3a40, 0x5a4a3a, 0x1e1e24, 0x6a6a70, 0x2f4a3a];
  const pedSt = { t: 0, move: 0, ph: 0 };

  /* ---------- 도로 도우미 (그래프) ----------
     차는 간선 e 위를 dir(+1: a→b, -1: b→a) 방향으로 달린다. s = 출발 노드부터 달린 거리, off = 진행 방향 오른쪽으로 비킨 거리 */
  const uOf = c => (c.dir > 0 ? c.s : c.e.len - c.s);
  function place(c) {
    const A = World.ept(c.e, uOf(c)), hx = A[2] * c.dir, hz = A[3] * c.dir;
    c.hx = hx; c.hz = hz; c.x = A[0] - hz * c.off; c.z = A[1] + hx * c.off;
    c.ay = c.e.ys ? World.edgeY(c.e, uOf(c)) : undefined;   // 다리·고가 위 노면 높이
  }
  // 높이가 2.2m 넘게 다르면(고가 위 ↔ 아래 길, 다리 위 ↔ 둔치) 서로 부딪히지 않는다
  const hY = o => (o.ay !== undefined ? o.ay : o.up ? o.ySurf : null);
  function sameLevel(a, b) {
    const ya = hY(a), yb = hY(b); if (ya === null && yb === null) return true;
    return Math.abs((ya !== null ? ya : Terrain.h(a.x, a.z)) - (yb !== null ? yb : Terrain.h(b.x, b.z))) < 2.2;
  }
  T.sameLevel = sameLevel;
  const jn = c => NODES[c.nn];
  // 정지선까지 거리(진행 좌표). 교차로가 아니면 간선 끝
  const stopS = c => { const N = jn(c); return N.deg >= 3 ? c.e.len - World.clr(N.id, c.e) - World.stopGap(N.id) : c.e.len; };
  const onClosed = e => !!(T.closed && T.closed.edges.has(e.id)) || !!(T.works && T.works.has(e.id));   // 행사 통제 + 🚧 도로 공사 (works.js)
  // 공사 구간이 바뀌면: 그 길 위 차는 치우고, 다음 교차로 계획을 다시 세운다
  T.reroute = function () {
    for (const c of T.cars) if (c.active && c.mode !== 2 && !c.route && c.e && onClosed(c.e)) c.active = false;
    for (const c of T.cars) if (c.active && c.mode === 0 && !c.route) choosePlan(c);
  };
  T.onClosed = onClosed;
  function enterEdge(c, e, dir, s) {
    c.e = e; c.dir = dir; c.s = s; c.nn = dir > 0 ? e.b : e.a; place(c);
    if (c.route) {   // 노선 위 몇 번째 간선인지 따라간다 (벗어나면 노선 없는 버스가 된다)
      const P = c.route.path, n = P.length; let hit = -1;
      for (let k = 0; k <= 3 && hit < 0; k++) { const q = P[(c.ri + k) % n]; if (q.e === e && q.dir === dir) hit = (c.ri + k) % n; }
      if (hit < 0) c.route = null; else { if (hit < c.ri) c.lap = (c.lap || 0) + 1; c.ri = hit; }
    }
    choosePlan(c);
  }

  /* ---------- 차량 모델 ----------
     2026-11-27: 상자 → 옆모습 윤곽을 밀어낸 차체(범퍼·보닛·트렁크 경사, 모서리 깎기) + 좁아지는 차창 + 둥근 바퀴(휠·허브)
     앞 = +z, 차 폭 방향 = x. 색 1 = 차 색(인스턴스 색이 곱해진다), 어두운 색은 그대로 남는다 */
  const WSEG = window.TOUCH ? 10 : 12;   // 바퀴 둘레 조각 (휴대폰은 조금 적게)
  function carGeo(t) {
    const g = new World.GB(), l = t.len / 2, w = t.wid / 2, Wt = [1, 1, 1], GL = [.1, .12, .15], TYc = [.07, .07, .08], RIM = [.62, .64, .68], BMP = [.2, .2, .22], DK = [.08, .08, .09];
    const wheels = (zf, zr, r, wd) => { for (const sx of [-1, 1]) for (const z of [zf, zr]) g.wheel(sx * (w - wd / 2 + .02), r, z, r, wd, WSEG, TYc, RIM, sx, true); };
    // 아래쪽(바퀴 높이)은 안으로 들어가고 위쪽은 꽉 찬 차체 — 바퀴가 옆으로 보인다
    const tuck = (yTop, d) => y => (y < yTop ? w - d : w);
    // 사이드미러: 차체에서 나온 팔 + 차 색 하우징 + 뒤를 보는 거울면 (z: 앞유리 아래 끝 바로 뒤, y: 창 아래선)
    const mirrors = (z, y, sz) => {
      const k = (sz || 1) * 1.25, hw2 = .085 * k, hh = .065 * k, d = .05 * k;
      for (const s of [-1, 1]) {
        const x0 = s * (w - .06), xm = s * (w + .07 * k), xc = s * (w + .07 * k + hw2);
        g.box(Math.min(x0, xm), y - .015, z - .03, Math.max(x0, xm), y + .015, z + .03, DK);                                    // 팔
        g.rbox(xc - hw2, y - hh + .02, z - d, xc + hw2, y + hh + .02, z + d, Wt, { seg: 1, r: .6, b: .3, bottom: true });     // 하우징 (차 색)
        g.box(xc - hw2 + .015, y - hh + .035, z - d - .006, xc + hw2 - .015, y + hh + .005, z - d, [.32, .4, .5]);         // 거울면 (뒤쪽)
      }
    };
    if (t.id === 'sedan' || t.id === 'taxi' || t.id === 'patrol') {
      const h = t.h;
      g.extX([[-l + .06, .27], [l - .08, .27], [l, .42], [l - .02, .66], [l - .28, .82], [l * .3 + .12, .93], [-l * .58, .95], [-l + .14, .9], [-l, .74], [-l + .01, .42]], tuck(.55, .16), Wt,
        { bev: .07, soft: 50, cols: [DK, BMP, Wt, Wt, Wt, Wt, Wt, Wt, BMP, BMP] });
      g.extX([[l * .32, .92], [-l * .02, h], [-l * .44, h], [-l * .64, .94]], y => w - .1 - (y - .92) * .42, GL,
        { cols: [GL, Wt, GL, GL], cap: GL, soft: 20 });
      mirrors(l * .26, .98);
      g.box(-.42, .5, l - .015, .42, .62, l + .01, DK);                                  // 앞 그릴
      wheels(l * .62, -l * .62, .32, .22);
      const rz = -l * .23;   // 지붕 가운데 (지붕은 -l*.44 ~ -l*.02)
      if (t.id === 'taxi') g.rbox(-.3, h, rz - .16, .3, h + .22, rz + .16, [1.4, 1.4, 1.2], { seg: 1, r: .4 });
      if (t.id === 'patrol') { g.box(-w - .01, .55, -l + .3, w + .01, .75, l - .3, [.1, .22, .62]); g.box(-.7, h, rz - .2, .7, h + .05, rz + .2, [.2, .2, .2]); }
    } else if (t.id === 'suv') {
      const h = t.h;
      g.extX([[-l + .05, .36], [l - .1, .36], [l, .52], [l - .02, .86], [l - .3, 1.05], [l * .36, 1.1], [-l + .1, 1.1], [-l, .95], [-l, .5]], tuck(.66, .17), Wt,
        { bev: .08, soft: 50, cols: [DK, BMP, Wt, Wt, Wt, Wt, Wt, Wt, BMP] });
      g.extX([[l * .38, 1.08], [l * .12, h], [-l * .9, h], [-l + .06, 1.08]], y => w - .09 - (y - 1.08) * .3, GL, { cols: [GL, Wt, GL, GL], cap: GL, soft: 20 });
      mirrors(l * .3, 1.14);
      g.box(-.45, .62, l - .015, .45, .8, l + .01, DK);
      g.rbox(-w + .12, h, -l * .7, -w + .2, h + .06, l * .1, DK, { seg: 1 }); g.rbox(w - .2, h, -l * .7, w - .12, h + .06, l * .1, DK, { seg: 1 });   // 루프랙
      wheels(l * .62, -l * .62, .38, .25);
    } else if (t.id === 'truck') {
      // 앞: 운전석(캡) · 뒤: 짐칸
      g.extX([[l * .34, .48], [l - .05, .48], [l, .62], [l, 1.15], [l - .12, 1.82], [l - .42, 1.92], [l * .34, 1.92]], tuck(.75, .14), Wt,
        { bev: .07, soft: 30, cols: [DK, BMP, Wt, GL, Wt, Wt, Wt] });
      g.box(-w + .04, 1.15, l - .3, -w + .1, 1.72, l * .4, GL, { top: false }); g.box(w - .1, 1.15, l - .3, w - .04, 1.72, l * .4, GL, { top: false });   // 옆 창
      g.box(-.5, .7, l - .01, .5, 1.0, l + .01, DK);
      mirrors(l - .32, 1.4, 1.5);
      g.rbox(-w, .72, -l, w, t.h, l * .31, [.85, .88, .9], { seg: 1, r: .08, b: .06 });                         // 짐칸
      g.box(-w + .05, .5, -l + .05, w - .05, .72, l * .33, DK, { top: false });                                  // 짐칸 아래 틀
      wheels(l * .68, -l * .6, .38, .26);
    } else if (t.id === 'bus') {
      g.extX([[-l, .4], [l, .4], [l, 2.85], [l - .18, t.h], [-l + .15, t.h], [-l, 2.9]], w, Wt, { bev: .1, soft: 30, cols: [DK, Wt, Wt, Wt, Wt, Wt] });
      g.box(-w - .02, 1.3, -l + .4, w + .02, 2.4, l - .3, GL);
      g.box(-w + .1, 1.2, l - .02, w - .1, 2.5, l + .03, GL);
      g.box(-.7, .55, l - .01, .7, .8, l + .02, DK);
      mirrors(l - .15, 2.3, 1.8);
      wheels(l * .7, -l * .65, .48, .3);
    } else { // 경쟁 라이더의 스쿠터
      g.wheel(0, .3, .7, .3, .11, WSEG, TYc, RIM, 0, true); g.wheel(0, .3, -.66, .3, .12, WSEG, TYc, RIM, 0, true);
      g.rbox(-.16, .32, -.75, .16, .62, .62, [.25, .25, .27], { seg: 2, r: .7, b: .5 });                          // 발판·차체
      g.rbox(-.15, .55, -.95, .15, .85, -.35, Wt, { seg: 2, r: .6 });                                           // 뒤 카울
      g.rbox(-.17, .86, -.75, .17, .95, -.2, DK, { seg: 2, r: .6 });                                            // 시트
      g.rbox(-.05, .4, .55, .05, 1.0, .68, DK, { seg: 1, r: 1 });                                               // 조향축
      g.rbox(-.2, .55, .58, .2, .95, .72, Wt, { seg: 2, r: .5 });                                               // 앞 레그실드
      g.rbox(-.3, .95, -1.0, .3, 1.42, -.42, Wt, { seg: 1, r: .25, b: .3 });                                    // 배달통
      g.rbox(-.33, 1.0, .5, .33, 1.06, .58, [.2, .2, .2], { seg: 1, r: 1 });                                    // 핸들
    }
    return g.build();
  }
  function riderBodyGeo() {
    const g = new World.GB(), SK = [1.0, .8, .66], o = { seg: 2, r: .8, b: .6, bottom: true };
    g.rbox(-.23, .82, -.3, .23, 1.42, .1, [1, 1, 1], o);                                  // 몸통
    g.rbox(-.07, 1.4, -.13, .07, 1.47, -.01, SK, o);                                       // 목
    g.rbox(-.15, 1.45, -.2, .15, 1.76, .12, [.12, .12, .14], { seg: 3, r: 1, b: .9, bottom: true });   // 헬멧
    for (const s of [-1, 1]) {
      g.rbox(s * .23 - .055, 1.08, .0, s * .23 + .055, 1.2, .55, [1, 1, 1], o);           // 팔
      g.rbox(s * .14 - .075, .62, -.15, s * .14 + .075, .8, .45, [.22, .24, .3], o);       // 허벅지
    }
    return g.build();
  }
  function lightGeo(t) {
    const g = new World.GB(), l = t.len / 2, w = t.wid / 2;
    if (t.id === 'rider') { g.box(-.08, .8, 1.0, .08, .95, 1.03, [1, 1, .85]); g.box(-.06, .7, -1.0, .06, .8, -.97, [1, .1, .1]); return g.build(); }
    const y = t.id === 'bus' ? .9 : .62;
    for (const sx of [-1, 1]) {
      g.box(sx * (w - .35) - .22, y, l, sx * (w - .35) + .22, y + .18, l + .03, [1, 1, .85]);
      g.box(sx * (w - .35) - .22, y + .05, -l - .03, sx * (w - .35) + .22, y + .23, -l, [1, .08, .08]);
    }
    if (t.id === 'patrol') { const rz = -l * .23; g.box(-.6, t.h + .05, rz - .15, -.05, t.h + .25, rz + .15, [1, .1, .1]); g.box(.05, t.h + .05, rz - .15, .6, t.h + .25, rz + .15, [.15, .3, 1]); }   // 경광등도 지붕 가운데
    return g.build();
  }
  function pedGeo() {
    const g = new World.GB();
    g.box(-.17, 0, -.11, .17, .85, .11, [.3, .3, .36]);
    g.box(-.23, .85, -.14, .23, 1.48, .14, [1, 1, 1]);
    g.box(-.13, 1.48, -.13, .13, 1.76, .13, [1.1, .9, .78]);
    return g.build();
  }

  /* ---------- 공간 해시 ---------- */
  const HC = 22, HO = 66, HNX = Math.ceil((SX + 2 * HO) / HC), HNZ = Math.ceil((SZ + 2 * HO) / HC);
  const hash = Array.from({ length: HNX * HNZ }, () => []), used = [];
  const hx_ = v => clamp(Math.floor((v + HO) / HC), 0, HNX - 1), hz_ = v => clamp(Math.floor((v + HO) / HC), 0, HNZ - 1);
  function hclear() { for (const c of used) c.length = 0; used.length = 0; }
  function hadd(o) { const cell = hash[hx_(o.x) * HNZ + hz_(o.z)]; if (!cell.length) used.push(cell); cell.push(o); }
  function near(x, z, rad, fn) {
    const x0 = hx_(x - rad), x1 = hx_(x + rad), z0 = hz_(z - rad), z1 = hz_(z + rad);
    for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
      const cell = hash[ix * HNZ + iz];
      for (let k = 0; k < cell.length; k++) if (fn(cell[k]) === true) return true;
    }
    return false;
  }

  /* ---------- 초기화 ---------- */
  T.init = function (sc) {
    scene = sc;
    T.lightMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    for (const t of TYPES) {
      const cap = t.id === 'rider' ? 14 : t.id === 'patrol' ? 8 : MAXC;
      const cg = carGeo(t), lg = lightGeo(t); cg.scale(K, K, K); lg.scale(K, K, K);
      // 차마다 (1, 0) 이면 땅 높이를 더하지 않고 절대 높이로 그린다 (다리·고가 위) — 꼭짓점마다 땅 높이를 더하면
      // 둔치 비탈 위 다리에서 차 앞뒤가 다른 높이로 휘어 보인다
      t.lev = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2); t.lev.setUsage(THREE.DynamicDrawUsage);
      cg.setAttribute('tLev', t.lev); lg.setAttribute('tLev', t.lev);
      t.mesh = new THREE.InstancedMesh(cg, new THREE.MeshLambertMaterial({ vertexColors: true }), cap);
      t.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
      t.mesh.frustumCulled = false; t.mesh.count = 0; scene.add(t.mesh);
      t.lmesh = new THREE.InstancedMesh(lg, T.lightMat, cap);
      t.lmesh.instanceMatrix = t.mesh.instanceMatrix; t.lmesh.frustumCulled = false; t.lmesh.count = 0; scene.add(t.lmesh);
      t.hl = t.len * K / 2; t.hwid = t.wid * K / 2; t.h *= K; t.cap = cap;
      if (t.id === 'rider') {
        const rg = riderBodyGeo(); rg.scale(K, K, K); rg.setAttribute('tLev', t.lev);
        t.rmesh = new THREE.InstancedMesh(rg, t.mesh.material, cap);
        t.rmesh.instanceColor = t.mesh.instanceColor; t.rmesh.frustumCulled = false; t.rmesh.count = 0; scene.add(t.rmesh);
      }
    }
    for (let i = 0; i < MAXC; i++) T.cars.push({ active: false, kind: 0 });
    const NP = MAXP + MAXCROWD + MAXEXTRA + MAXSTU + MAXPAX;
    T.crowdR = Human.crowd(scene, NP, KH);
    for (let i = 0; i < MAXP; i++) T.peds.push({ active: false });
    for (let i = 0; i < MAXSTU; i++) T.students.push({ active: false });
    for (let i = 0; i < MAXPAX; i++) T.pax.push({ active: false });

    // 택시 문
    T.doors = [];
    const dm = new THREE.MeshLambertMaterial({ color: 0xf28a1a });
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.07 * K, 0.95 * K, 1.05 * K), dm); m.visible = false; scene.add(m); T.doors.push(m); }

    T.police = makePoliceCar();
    T.police.mesh.visible = false;
    T.barriers = new THREE.Group(); scene.add(T.barriers);
    T.cpGroup = new THREE.Group(); scene.add(T.cpGroup);
  };
  function makePoliceCar() {
    const pg = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.65, 4.6), new THREE.MeshLambertMaterial({ color: 0xf4f4f4 })); body.position.y = 0.65;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.93, 0.22, 4.62), new THREE.MeshLambertMaterial({ color: 0x1a3fa0 })); stripe.position.y = 0.7;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.55, 2.2), new THREE.MeshLambertMaterial({ color: 0x1a2030 })); cab.position.set(0, 1.25, -0.2);
    const lr = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.2, 0.3), new THREE.MeshBasicMaterial({ color: 0xff2020 })); lr.position.set(-0.4, 1.63, -0.2);
    const lb = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.2, 0.3), new THREE.MeshBasicMaterial({ color: 0x2040ff })); lb.position.set(0.4, 1.63, -0.2);
    pg.add(body, stripe, cab, lr, lb); pg.scale.setScalar(K); scene.add(pg);
    return { active: false, mesh: pg, lr, lb, x: 0, z: 0, hx: 0, hz: 1, v: 0, kind: 3, hl: 2.3 * K, hwid: 0.95 * K, tx: 0, tz: 0, leaving: false, catchT: 0 };
  }

  /* ---------- 진행 계획: 다음 교차로에서 어느 길로 갈지 ---------- */
  function choosePlan(c) {
    c.runRed = c.aggr && Math.random() < 0.5;
    const N = jn(c);
    c.next = null;
    if (N.deg <= 2) { c.plan = N.deg === 1 ? (N.edge ? 'X' : 'U') : 'S'; return; }
    const A = World.ept(c.e, c.dir > 0 ? c.e.len : 0), hx = A[2] * c.dir, hz = A[3] * c.dir;
    const big = c.type && (c.type.id === 'bus' || c.type.id === 'truck');
    if (c.route) {
      const P = c.route.path, q = P[(c.ri + 1) % P.length], o = N.out.find(o2 => o2.e === q.e && o2.dir === q.dir);
      if (o && o.e !== c.e) {
        const cr = hx * o.dz - hz * o.dx, dt = hx * o.dx + hz * o.dz, L = o.e.lanes.length;
        c.plan = dt > 0.7 ? 'S' : cr > 0 ? 'R' : 'L';
        c.next = { e: o.e, dir: o.dir, lane: c.plan === 'L' ? 0 : L - 1 };
        return;
      }
      if (o && o.e === c.e) { c.plan = 'U'; return; }
      c.route = null;
    }
    const opts = [];
    for (const o of N.out) {
      if (o.e === c.e) continue;
      if (o.e.oneway && o.e.oneway !== o.dir) continue;
      if (onClosed(o.e) || (big && o.e.t === 'C')) continue;
      const cr = hx * o.dz - hz * o.dx, dt = hx * o.dx + hz * o.dz;
      const turn = dt > 0.7 ? 'S' : cr > 0 ? 'R' : 'L';
      const w = (turn === 'S' ? 6 : turn === 'R' ? 2.5 : 1.4) * (o.e.t === 'C' && c.e.t !== 'C' ? 0.35 : 1) * (c.type && c.type.id === 'bus' && turn !== 'S' ? 0.2 : 1)
        * (o.e.dead !== undefined && o.e !== c.e ? 0.08 : 1);   // 막다른 길은 거의 들어가지 않는다 (끝에서 돌아 나와야 해서 막힌다)
      opts.push({ o, turn, w, dt });
    }
    if (!opts.length) { c.plan = 'U'; return; }
    // 지하차도 갈림목: 안쪽 차로는 지하로, 바깥 차로는 땅 위로 (차로를 가로지르지 않게)
    // 갈림목은 교차로가 아니다 — 앞으로 가는 길만 고른다. 예전엔 지하차도에서 나온 차가 옆의 지상 길(반대 방향)을
    // 좌·우회전으로 골라 갈림목 한가운데서 중앙선을 넘어 유턴했다
    if (N.fork) {
      const ss = opts.filter(q => q.dt > 0);
      if (ss.length) {
        let best = ss[0], bd = 1e9;
        for (const q of ss) { const d = Math.min(...q.o.e.lanes.map(l => Math.abs(l - c.off))); if (d < bd) { bd = d; best = q; } }
        c.plan = 'S'; c.next = { e: best.o.e, dir: best.o.dir, lane: nearLane(best.o.e, c.off) }; return;
      }
    }
    // 유턴 허용 교차로: 1차로 차가 가끔 유턴
    if (N.uturn && N.uturn.has(c.e.id) && !big && !c.bike && c.lane === 0 && Math.random() < 0.08) { c.plan = 'U'; return; }
    let r = Math.random() * opts.reduce((a, q) => a + q.w, 0), pick = opts[0];
    for (const q of opts) { r -= q.w; if (r <= 0) { pick = q; break; } }
    c.plan = pick.turn;
    const L = pick.o.e.lanes.length;
    c.next = { e: pick.o.e, dir: pick.o.dir, lane: c.plan === 'R' ? L - 1 : c.plan === 'L' ? 0 : nearLane(pick.o.e, c.off) };
  }
  // 다음 길에서 지금 옆 위치(off)와 가장 가까운 차로 (차로 수가 바뀌는 곳에서 엉키지 않게)
  function nearLane(e, off) { let b = 0, bd = 1e9; e.lanes.forEach((l, i) => { const d = Math.abs(l - off); if (d < bd) { bd = d; b = i; } }); return b; }
  // 교차로를 지나는 곡선 (지금 자리 → 다음 길 들어갈 자리). 직진도 곡선으로 이어 붙인다
  function startCurve(c) {
    c.mode = 1; c.t = 0; c.p0x = c.x; c.p0z = c.z;
    let n = c.next, ghost = false;
    if (c.plan === 'U' || !n) {
      const back = c.e.oneway ? null : { e: c.e, dir: -c.dir, lane: 0 };
      n = back || { e: c.e, dir: -c.dir, lane: 0 };
      ghost = true;
    }
    const e = n.e, N = jn(c), L = e.lanes.length;
    const off = c.bike ? (e.rider || 0) : e.lanes[Math.min(n.lane, L - 1)];
    const sIn = (c.plan === 'U' ? (e.len - c.s) + 1.5 : World.clr(N.id, e) + 1.0 + c.hl);
    const s2 = clamp(sIn, 0.5, e.len - 0.5), u2 = n.dir > 0 ? s2 : e.len - s2, B = World.ept(e, u2);
    const hx = B[2] * n.dir, hz = B[3] * n.dir;
    c.p2x = B[0] - hz * off; c.p2z = B[1] + hx * off;
    // 조절점: 들어오는 직선과 나가는 직선이 만나는 곳 (없거나 멀면 가운데)
    const den = c.hx * hz - c.hz * hx;
    let p1x = (c.p0x + c.p2x) / 2, p1z = (c.p0z + c.p2z) / 2;
    if (Math.abs(den) > 0.15) {
      const t = ((c.p2x - c.p0x) * hz - (c.p2z - c.p0z) * hx) / den;
      if (t > 0 && t < 40) { p1x = c.p0x + c.hx * t; p1z = c.p0z + c.hz * t; }
    } else if (c.plan === 'U') { p1x += c.hx * 8; p1z += c.hz * 8; }
    c.p1x = p1x; c.p1z = p1z;
    // 곡선 위 높이: 다리·고가·지하차도가 끼면 나가는 길 높이 → 들어가는 길 높이로 이어 준다
    // (예전엔 곡선 동안 높이를 그대로 두거나 지형을 따라가서, 다리 끝 교차로에서 차가 땅에 박히거나 하천 바닥으로 꺼졌다)
    c.cyUp = !!(c.e.ys || e.ys); c.cyUnder = !!(c.e.under || e.under);
    if (c.cyUp) { c.cy0 = c.e.ys ? World.edgeY(c.e, uOf(c)) : Terrain.h(c.p0x, c.p0z); c.cy2 = e.ys ? World.edgeY(e, u2) : Terrain.h(c.p2x, c.p2z); }
    c.next = { e, dir: n.dir, lane: Math.min(n.lane, L - 1), off, s: s2 };
    c.ghost = ghost || c.plan === 'L';
    const h = Math.hypot;
    c.clen = Math.max(1, (h(c.p1x - c.p0x, c.p1z - c.p0z) + h(c.p2x - c.p1x, c.p2z - c.p1z) + h(c.p2x - c.p0x, c.p2z - c.p0z)) / 2);
  }

  /* ---------- 스폰 ---------- */
  function pickType(art, outer) {
    let r = Math.random() * 100;
    for (const t of TYPES) { if ((r -= t.weight) < 0) { if (t.id === 'bus' && !(art && outer)) return TYPES[0]; return t; } }
    return TYPES[0];
  }
  // 두 지점이 서로 보이는 곳인지 (건물이 가리지 않음)
  function sameCorridor(ax, az, bx, bz) { return World.los(ax, az, bx, bz); }
  T.sameCorridor = sameCorridor;
  // kind: 0 일반차, 1 경쟁 라이더, 4 순찰차
  // 주인공 근처 간선 후보 (큰길 가중치)
  const WGT = { A: 8, B: 4, C: 1 };
  function spawn(pl, initial, kind, force) {
    const c = T.cars.find(o => !o.active); if (!c) return false;
    let e, dir, sp;
    if (force) { e = force.e; dir = force.dir; sp = force.s; }
    else {
      // 뽑는 자리는 지도 안에서만 — 지도 밖 점을 고르면 가장 가까운 지도 끝 길로 몰려서, 끝 골목에 차가 쌓인다
      const rx0 = Math.max(0, pl.x - 200), rx1 = Math.min(World.SX, pl.x + 200), rz0 = Math.max(0, pl.z - 200), rz1 = Math.min(World.SZ, pl.z + 200);
      const ne0 = World.nearestEdge(rx0 + Math.random() * (rx1 - rx0), rz0 + Math.random() * (rz1 - rz0), 40, () => true);
      if (!ne0) return false;
      e = ne0.e;
      if (kind !== 1 && Math.random() * 8 > WGT[e.t]) return false;
      if (e.dead !== undefined && Math.random() < 0.8) return false;   // 막다른 길에는 드물게
      dir = e.oneway ? e.oneway : Math.random() < 0.5 ? 1 : -1;
      sp = clamp(dir > 0 ? ne0.u : e.len - ne0.u, 0, e.len);
    }
    const ca = World.clr(dir > 0 ? e.a : e.b, e), cb = World.clr(dir > 0 ? e.b : e.a, e);
    if (sp < ca + 6 || sp > e.len - cb - CFG.STOPGAP - 8) return false;
    if (onClosed(e)) return false;
    const lanes = e.lanes, lane = force ? lanes.length - 1 : Math.floor(Math.random() * lanes.length);
    c.e = e; c.dir = dir; c.s = sp; c.lane = lane; c.nn = dir > 0 ? e.b : e.a;
    c.bike = kind === 1; c.off = c.bike ? e.rider : lanes[lane]; c.offT = c.off; c.offRate = 1.5;
    place(c);
    const road = e;
    const d = Math.hypot(c.x - pl.x, c.z - pl.z);
    if (d > 205) return false;
    if (initial) { if (d < 25) return false; }
    else if (d < 168) {
      // 가까운 곳은 주인공 눈에 안 보일 때만: 건물 뒤이거나 등 뒤
      const same = sameCorridor(pl.x, pl.z, c.x, c.z);
      if (d < 45 || (same && !(pl.onBike && pl.v > 3 && ((c.x - pl.x) * pl.hx + (c.z - pl.z) * pl.hz) / d < -0.5 && d > 60))) return false;
    }
    c.type = force ? TY('bus') : kind === 1 ? TY('rider') : kind === 4 ? TY('patrol') : pickType(road.t === 'A', lane === lanes.length - 1);
    if (!force && e.kind === 'alley1' && c.type.id !== 'rider' && c.type.id !== 'sedan' && c.type.id !== 'taxi') c.type = TYPES[0];
    if (!force && road.t === 'C' && (c.type.id === 'bus' || c.type.id === 'truck')) c.type = TYPES[0];
    const thl = c.type.hl;
    if (near(c.x, c.z, thl + 9, o => { if (o === c) return; const dx = o.x - c.x, dz = o.z - c.z; return Math.abs(-dx * c.hz + dz * c.hx) < 1.2 && Math.abs(dx * c.hx + dz * c.hz) < thl + (o.hl || 2) + 2.6; })) return false;
    c.active = true; c.kind = kind === 1 ? 1 : 0; c.patrol = kind === 4; c.mode = 0; c.ghost = false;
    c.hl = c.type.hl; c.hwid = c.type.hwid;
    c.aggr = kind === 0 && road.t !== 'C' && T.level < 0.55 && (c.type.id === 'sedan' || c.type.id === 'suv') && Math.random() < 0.08;
    c.vf = c.aggr ? 1.4 + Math.random() * 0.2 : 0.85 + Math.random() * 0.3;
    c.route = force ? force.route : null; c.ri = force ? force.ri : 0; c.dwell = 0; c.atStop = null; c.lap = 0;
    if (force) { c.vf = 0.82 + Math.random() * 0.12; c.nextStop = firstStop(force.route, force.ri, sp + c.type.hl); }
    c.v = initial ? 0 : 5;
    c.color = force ? force.route.hex : c.patrol ? 0xf4f4f4 : c.aggr ? AGGR_COL[Math.floor(Math.random() * AGGR_COL.length)]
      : c.bike ? RIDER_COL[Math.floor(Math.random() * RIDER_COL.length)]
        : c.type.id === 'taxi' ? 0xf28a1a : c.type.id === 'bus' ? (Math.random() < .5 ? 0x3a9a4a : 0x2a5ab0)
          : c.type.id === 'truck' ? (Math.random() < .6 ? 0xf0f0f0 : 0x2a50a0) : PAINT[Math.floor(Math.random() * PAINT.length)];
    c.angryCd = 0; c.stopT = 0; c.stunT = 0; c.doorT = 0; c.doorSide = 1; c.doorChk = false; c.lcCd = c.aggr ? 2 : 3 + Math.random() * 10;
    c.beefT = 0; c.shoveCd = 0; c.ghostT = 0; c.stuckT = 0; c.boxT = 0; c.forceT = 0; c.hesT = 0; c.cutT = 0; c.redT = 0; c.hornCd = 0; c.held = false; c.aggrSeen = false;
    choosePlan(c);
    hadd(c);
    return true;
  }
  T.fill = function (pl, level) {
    T.level = level;
    for (const c of T.cars) c.active = false;
    for (const p of T.peds) p.active = false;
    for (const p of T.students) p.active = false;
    hclear();
    const target = targetCount(level, pl);
    for (let n = 0, tries = 0; n < target && tries < 20000; tries++) if (spawn(pl, true, 0)) n++;
    for (const p of T.pax) p.active = false;
    for (const st of World.busStops || []) st.near = false;
    busTargets(pl);
    for (const R of World.busRoutes || []) for (let k = 0, t = 0; k < R.want && t < 30; t++) if (spawnBus(pl, R, true)) k++;
  };
  // 주인공 둘레 400m 네모 중 지도 안인 몫만큼만 (지도 끝에 서 있으면 길이 반밖에 없으니 차도 반)
  const inMap = pl => pl ? Math.max(0.3, (Math.min(World.SX, pl.x + 200) - Math.max(0, pl.x - 200)) * (Math.min(World.SZ, pl.z + 200) - Math.max(0, pl.z - 200)) / 160000) : 1;
  const targetCount = (L, pl) => Math.round(lerp(30, 860, Math.pow(clamp(L, 0, 1), 1.3)) * inMap(pl));

  /* ---------- 시내버스 ----------
     노선(World.busRoutes)마다 주인공 둘레 노선 길이 320m 에 한 대꼴. 정류장마다 서서 손님을 내리고 태운다 */
  function firstStop(R, ri, front) {
    for (let k = 0; k < R.stops.length; k++) { const q = R.stops[k]; if (q.i > ri || (q.i === ri && q.st.d > front - 2)) return k; }
    return 0;
  }
  function spawnBus(pl, R, initial) {
    const cand = [];
    for (const q of R.path) { const m = World.ept(q.e, q.e.len / 2); if (Math.hypot(m[0] - pl.x, m[1] - pl.z) < 215) cand.push(q); }
    if (!cand.length) return false;
    const q = cand[Math.floor(Math.random() * cand.length)], e = q.e;
    const ca = World.clr(q.dir > 0 ? e.a : e.b, e), cb = World.clr(q.dir > 0 ? e.b : e.a, e);
    if (e.len - cb - ca < 30) return false;
    const s = ca + 8 + Math.random() * (e.len - cb - ca - 26);
    return spawn(pl, initial, 0, { e, dir: q.dir, s, route: R, ri: q.i });
  }
  function busTargets(pl) {
    for (const R of World.busRoutes || []) {
      let near = 0, have = 0;
      for (const q of R.path) { const m = World.ept(q.e, q.e.len / 2); if (Math.hypot(m[0] - pl.x, m[1] - pl.z) < 200) near += q.e.len; }
      for (const c of T.cars) if (c.active && c.route === R) have++;
      R.want = Math.round(near / 320 + 0.3);
      R.have = have;
    }
  }
  // 버스 문 위치 (앞문 = 타는 곳, 가운데 문 = 내리는 곳)
  const busDoor = (c, front) => { const f = front ? c.hl - 0.9 * K : -0.4 * K, r = c.hwid + 0.25; return [c.x + c.hx * f - c.hz * r, c.z + c.hz * f + c.hx * r]; };
  T.busDoor = busDoor;
  // 정류장 도착: 내릴 손님을 문에서 내보내고, 기다리던 손님은 앞문으로 걸어간다
  function busArrive(c, st, pl) {
    c.atStop = st; c.dwell = 5 + Math.random() * 4; c.dwellTot = 0; c.why = 'bus';
    const far = Math.hypot(st.x - pl.x, st.z - pl.z) > 160;
    if (!far) {
      const nOff = Math.random() < 0.25 ? 0 : 1 + Math.floor(Math.random() * 4);
      for (let i = 0; i < nOff; i++) {
        const p = newPax(); if (!p) break;
        const d = busDoor(c, false);
        Object.assign(p, { state: 'off', x: d[0] - c.hx * i * 0.5, z: d[1] - c.hz * i * 0.5, delay: i * 0.7, st, tx: st.x + c.hx * (Math.random() * 6 - 3), tz: st.z + c.hz * (Math.random() * 6 - 3) });
      }
      c.dwell += nOff * 0.6;
    }
    for (const p of T.pax) if (p.active && p.st === st && p.state === 'wait' && (!p.want || p.want === c.route)) { p.state = 'board'; p.bus = c; p.delay = Math.random() * 1.2; c.dwell += 0.8; }
    c.dwell = Math.min(c.dwell, 22);
  }
  function newPax() {
    const p = T.pax.find(o => !o.active); if (!p) return null;
    Object.assign(p, { active: true, down: 0, keep: false, dodgeT: 0, ox: 0, oz: 0, stagT: 0, phase: Math.random() * 6, sp: 1.15 + Math.random() * 0.35, delay: 0, bus: null, want: null, life: 0, loop: null, sc: undefined, bag: undefined });
    p.col = [0xe8b0a0, 0xa0c0e8, 0xd8d8a0, 0xb0e0b0, 0xe0a0d0, 0xf0f0f0, 0x8090b0, 0xd09060, 0x404858][Math.floor(Math.random() * 9)];
    p.pants = undefined;
    return p;
  }
  function updatePax(dt, pl) {
    if (!LOOPS.length) buildLoops();
    const tm = T.dayMin == null ? 12 * 60 : T.dayMin, rush = (tm > 7 * 60 && tm < 9.5 * 60) || (tm > 17 * 60 && tm < 19.5 * 60) ? 1.8 : tm > 23 * 60 ? 0.4 : 1;
    for (const st of World.busStops || []) {
      const d = Math.hypot(st.x - pl.x, st.z - pl.z);
      if (d > 170) { st.near = false; continue; }
      let n = 0; for (const p of T.pax) if (p.active && p.st === st && p.state === 'wait') n++;
      const want = Math.round((1 + (st.id * 7 % 4)) * rush), burst = !st.near; st.near = true;
      st.popT = (st.popT || 0) - dt;
      if (n < want && (burst || (st.popT <= 0 && d > 35))) {
        st.popT = 6 + Math.random() * 10;
        for (let k = 0; k < (burst ? want - n : 1); k++) {
          const p = newPax(); if (!p) break;
          const nx = -st.hz, nz = st.hx, a = Math.random() * 5 - 2.5, b = 0.1 + Math.random() * 1.1;
          Object.assign(p, { state: 'wait', st, x: st.x + st.hx * a - nx * b, z: st.z + st.hz * a - nz * b, hx: -st.hx, hz: -st.hz, sp: 0, want: Math.random() < 0.5 ? st.routes[Math.floor(Math.random() * st.routes.length)] : null });
          if (Math.random() < 0.4) { p.hx = -nx; p.hz = -nz; }   // 길 쪽을 보고 서 있기도
        }
      }
    }
    for (const p of T.pax) {
      if (!p.active) continue;
      if (p.down > 0) { if (!p.keep) { p.down -= dt; if (p.down <= 0) p.active = false; } continue; }
      if (Math.hypot(p.x - pl.x, p.z - pl.z) > 230) { p.active = false; continue; }
      if (p.delay > 0) { p.delay -= dt; continue; }
      if (p.state === 'board') {
        const c = p.bus; if (!c || !c.active || c.atStop !== p.st) { p.state = 'wait'; p.bus = null; p.sp = 0; continue; }
        const d = busDoor(c, true), dx = d[0] - p.x, dz = d[1] - p.z, L = Math.hypot(dx, dz);
        p.sp = 1.4;
        if (L < 0.45) { p.active = false; continue; }   // 탔다
        p.hx = dx / L; p.hz = dz / L; p.x += p.hx * Math.min(L, p.sp * dt); p.z += p.hz * Math.min(L, p.sp * dt);
      } else if (p.state === 'off') {
        const dx = p.tx - p.x, dz = p.tz - p.z, L = Math.hypot(dx, dz);
        if (L < 0.4) {   // 보도에 올라서면 근처 보도를 따라 걸어간다
          const nl = nearLoop(p.x, p.z, 7); p.state = 'walk';
          if (nl) { const px = p.x, pz = p.z; p.loop = nl.lp; p.t = nl.t; p.sgn = Math.random() < 0.5 ? 1 : -1; p.ox = p.oz = 0; pedPos(p); p.ox = px - p.bx; p.oz = pz - p.bz; pedPos(p); }
          else p.active = false;
          continue;
        }
        p.hx = dx / L; p.hz = dz / L; p.x += p.hx * Math.min(L, p.sp * dt); p.z += p.hz * Math.min(L, p.sp * dt);
      } else if (p.state === 'walk') {
        p.life += dt; if (p.life > 90) { p.active = false; continue; }
        if (p.dodgeT > 0) { p.dodgeT -= dt; const k = Math.min(1, 6 * dt); p.ox += (p.tox - p.ox) * k; p.oz += (p.toz - p.oz) * k; }
        else { const k = Math.min(1, 1.5 * dt); p.ox -= p.ox * k; p.oz -= p.oz * k; p.t += p.sp * p.sgn * dt; }
        pedPos(p);
      } else if (p.dodgeT > 0) {   // 기다리다 비키기
        p.dodgeT -= dt; const k = Math.min(1, 6 * dt); p.x += (p.tox || 0) * k * 0.3; p.z += (p.toz || 0) * k * 0.3;
      }
    }
  }

  /* ---------- 운전자 반응 ---------- */
  function angry(c, force) {
    if (c.angryCd > 0 || (!force && angryCd > 0)) return;
    c.angryCd = 7; angryCd = 1.3;
    const lx = c.hwid + 0.2, bx = c.x + lx * c.hz + 0.4 * c.hx, bz = c.z - lx * c.hx + 0.4 * c.hz;
    if (c.kind === 1) Fx.bubble(c.x, 2.4, c.z, TAUNTS[Math.floor(Math.random() * TAUNTS.length)], 2.2);
    else {
      Fx.bubble(bx, c.type.h + 0.9, bz, '🖕', 2.0, 0.9);
      if (Math.random() < 0.6) Fx.bubble(c.x, c.type.h + 1.9, c.z, DRIVER_SHOUTS[Math.floor(Math.random() * DRIVER_SHOUTS.length)], 1.6, 0.8);
      Fx.sfx('horn');
    }
    if (typeof Game !== 'undefined') Game.onAngry(c);
  }
  T.angry = angry;

  /* ---------- 차량 갱신 ---------- */
  let sGap = 1e9, sWho = null;
  // 진행 방향 look(m) 안에서 가장 가까운 장애물. onlyHard면 주인공·경찰만 본다
  function scanAhead(c, look, onlyHard, ignoreCars) {
    sGap = 1e9; sWho = null;
    near(c.x + c.hx * look * 0.5, c.z + c.hz * look * 0.5, look * 0.5 + 8, o => {
      if (o === c || (ignoreCars && o.kind === 0) || (onlyHard && o.kind < 2)) return;
      if ((c.ay !== undefined || o.ay !== undefined || o.up) && !sameLevel(c, o)) return;
      const dx = o.x - c.x, dz = o.z - c.z, f = dx * c.hx + dz * c.hz;
      if (f <= 0 || f > look + o.hl) return;
      const l = -dx * c.hz + dz * c.hx;
      const cs = Math.abs(o.hx * c.hx + o.hz * c.hz), sn = Math.sqrt(Math.max(0, 1 - cs * cs));
      if (Math.abs(l) > c.hwid + o.hwid * cs + o.hl * sn + 0.22) return;
      const g = f - c.hl - (o.hl * cs + o.hwid * sn);
      if (g < sGap) { sGap = g; sWho = o; }
    });
  }
  function updateCar(c, dt, pl, jamF) {
    if (c.angryCd > 0) c.angryCd -= dt;
    if (c.lcCd > 0) c.lcCd -= dt;
    if (c.cutT > 0) c.cutT -= dt;
    if (c.redT > 0) c.redT -= dt;
    if (c.hornCd > 0) c.hornCd -= dt;
    if (c.mode === 2) return updateBeef(c, dt, pl);
    if (c.mode === 3) { c.v = Math.max(0, c.v - 12 * dt); c.x += c.hx * c.v * dt; c.z += c.hz * c.v * dt; return; }
    const road = c.e, alley = road.t === 'C';
    let vmax = road.speed * c.vf * (1 - (c.aggr ? 0.4 : 0.72) * jamF);
    if (c.bike) vmax = alley ? Math.min(9, road.speed * 1.2) : Math.max(vmax, lerp(13, 8, jamF));
    if (c.mode === 1) vmax = Math.min(vmax, 5.5);
    if (c.hesT > 0) { c.hesT -= dt; vmax *= 0.3; }
    if (c.held) vmax = 0;

    // 앞 장애물까지 거리
    let gap = 1e9, who = null;
    if (c.ghostT > 0) c.ghostT -= dt;
    if (!c.ghost) { scanAhead(c, (c.aggr ? 6 : 9) + c.v * (c.aggr ? 1.5 : 2.4), c.ghostT > 0, c.bike && !alley); gap = sGap; who = sWho; }
    // 신호·교차로
    let front = 0, distStop = 1e9;
    c.why = '';
    const N = c.mode === 0 ? jn(c) : null;
    if (c.mode === 0 && N.deg >= 3) {
      front = c.s + c.hl;
      distStop = stopS(c) - front;
      if (c.forceT > 0) c.forceT -= dt;
      let hold = false;
      if (N.signal) {
        const st = World.lightState(N.id, c.e, tsec);
        hold = distStop > -0.6 && (st === 'R' || (st === 'Y' && distStop > c.v * 1.1)) && !c.runRed;
        if (hold) c.why = 'light';
        c.lightNow = st;
        // 꼬리물기 방지: 교차로 건너편에 자리가 없으면 정지선에서 기다린다
        if (!hold && !c.bike && !c.aggr && !(c.ghostT > 0) && !(c.forceT > 0) && distStop > -0.6 && distStop < 6 && c.plan === 'S') {
          const need = distStop + CFG.STOPGAP + 2 * World.clr(N.id, c.e) + 2.6 + c.type.len;
          scanAhead(c, need, false, false);
          if (sWho && sWho.kind === 0 && sWho.v < 2.5 && sGap < need) { hold = true; c.why = 'box'; }
        }
      } else if (!(c.forceT > 0) && !(c.ghostT > 0) && distStop > -0.6 && distStop < 3.5) {
        // 신호 없는 교차로: 작은 길에서 나가는 차가 양보 (교차로 안에 다른 차가 있으면 기다림)
        const maxR = Math.max(...N.out.filter(o => o.e !== c.e).map(o => o.e.rank));
        if (c.e.rank <= maxR && c.e.kind !== 'xway' && !N.fork) {
          const R2 = Math.max(4, World.clr(N.id, c.e) + 1.5);
          // 교차로 안에 움직이는 차가 있거나, 교차로를 지나다 멈춘 차(mode 1)가 있으면 기다린다
          if (near(N.x, N.z, R2 + 4, o => o !== c && o.kind < 2 && (o.mode === 1 || o.e !== c.e) && (o.v > 0.3 || o.mode === 1) && Math.hypot(o.x - N.x, o.z - N.z) < R2)) { hold = true; c.why = 'yield'; }
        }
        // 꼬리물기 방지 (신호 없는 교차로도): 건너편에 자리가 없으면 들어가지 않는다 — 들어가 멈추면 옆길 차까지 막는다
        if (!hold && !c.bike && !c.aggr && N.deg >= 3 && c.plan === 'S' && c.e.kind !== 'xway' && !N.fork) {
          const need = distStop + 2 * World.clr(N.id, c.e) + 2.6 + c.type.len;
          scanAhead(c, need, false, false);
          if (sWho && sWho.kind === 0 && sWho.v < 1.5 && sGap < need) { hold = true; c.why = 'box'; }
        }
      }
      // 돌아 나가는 길의 횡단보도에 사람이 건너는 중이면 정지선에서 기다린다 (우회전·좌회전 차)
      if (!hold && N.signal && c.next && c.plan !== 'U' && distStop > -0.6 && distStop < 5) {
        const xn = pedXAt(N.id, c.next.e); if (xn && xn.busy > 0) { hold = true; c.why = 'ped'; }
      }
      if (hold && c.why !== 'light' && c.why !== 'ped') {   // 건너는 사람은 기다려 준다 (밀고 들어가지 않음)
        c.boxT += dt;
        if (c.boxT > (c.why === 'yield' ? 6 : 22)) { c.forceT = 5; c.boxT = 0; hold = false; }
      }
      if (hold && distStop < gap) { gap = distStop + 1.4; who = null; }
      if (c.plan !== 'S' && distStop < 14) vmax = Math.min(vmax, 5.5);
    } else if (c.mode === 0 && N.deg === 1 && !N.edge) {
      distStop = c.e.len - 4 - (c.s + c.hl);   // 막다른 골목: 끝에서 돌아 나온다
      if (distStop < 10) vmax = Math.min(vmax, 4);
    }
    if (c.mode === 0) { const xg = xwalkGap(c); if (xg < gap) { gap = xg; who = null; c.why = 'kids'; } }
    // 횡단보도를 건너는 사람이 바로 앞(돌아 나가는 중 포함)에 있으면 선다
    for (const p of CROSSERS) {
      const dx = p.x - c.x, dz = p.z - c.z, f = dx * c.hx + dz * c.hz; if (f < 0 || f > 14) continue;
      if (Math.abs(-dx * c.hz + dz * c.hx) > c.hwid + 1.1) continue;
      const g2 = f - c.hl - 1.2; if (g2 < gap) { gap = Math.max(0, g2); who = null; c.why = 'ped'; }
    }
    if (c.route && c.mode === 0) {
      const R = c.route, ns = R.stops[c.nextStop];
      if (c.dwell > 0) {   // 정류장에서 손님 타고 내리는 중
        c.dwell -= dt; c.dwellTot += dt; gap = 0; who = null; c.why = 'bus';
        const boarding = T.pax.some(p => p.active && p.bus === c && p.state === 'board');
        if (c.dwell <= 0 && boarding && c.dwellTot < 26) c.dwell = 0.3;   // 타는 손님을 기다린다 (너무 오래면 출발)
        if (c.dwell <= 0) { c.dwell = 0; c.atStop = null; c.nextStop = (c.nextStop + 1) % R.stops.length; c.hesT = 0.6; }
      } else if (ns && ns.i === c.ri) {
        const g2 = ns.st.d + 3.2 - (c.s + c.hl);
        if (g2 < -4) c.nextStop = (c.nextStop + 1) % R.stops.length;   // 지나쳤다
        else if (g2 < 1.2 && c.v < 0.5) busArrive(c, ns.st, pl);
        else if (g2 + 1.6 < gap) { gap = Math.max(0, g2) + 1.6; who = null; c.why = 'bus'; }
      }
    }
    if (c.mode === 0 && c.e.zone && World.limitAt(c.e, uOf(c)) === 30) vmax = Math.min(vmax, 8.3 * c.vf);   // 어린이보호구역 30km/h
    let vt = gap <= 1.6 ? 0 : Math.min(vmax, Math.sqrt(2 * 3.6 * (gap - 1.6)));
    if (c.stopT > 0) { c.stopT -= dt; vt = 0; }
    if (c.stunT > 0) { c.stunT -= dt; vt = 0; }
    if (who && who.kind === 2 && c.v > 3 && gap < 6 && c.v * c.v / (2 * Math.max(gap, 0.4)) > 6.5) angry(c);
    if (c.aggr && who && who.kind === 0 && gap < 9 && c.hornCd <= 0 && Math.hypot(c.x - pl.x, c.z - pl.z) < 45) { c.hornCd = 6; Fx.bubble(c.x, c.type.h + 1.2, c.z, '빵빵!', 1.2, 0.7); }
    if (c.v < vt) c.v = Math.min(vt, c.v + (c.bike ? 4 : c.aggr ? 4.2 : 2.6) * dt); else c.v = Math.max(vt, c.v - 10 * dt);
    // 서로 가로막고 멈춘 경우(교착) 잠깐 비켜 지나가게 한다
    // (나란히 선 두 차가 서로를 앞차로 보는 경우 — 안쪽 차로에서 우회전하다 옆 차로를 막은 때 — 도 교착으로 본다)
    c.blk = who;
    // 꼬리 물기 고리: 앞차의 앞차의 … 를 따라가면 내게 돌아오는 경우 (짧은 길이 촘촘한 교차로에서 서로 물고 멈춤)
    let loop = false;
    if (c.v < 0.1 && who && who.kind <= 1) { let w = who; for (let k = 0; k < 14 && w && w.kind <= 1 && w.v < 0.1; k++) { if (w.blk === c) { loop = true; break; } w = w.blk; } }
    if (c.v < 0.1 && who && who.kind <= 1 && ((who.hx * c.hx + who.hz * c.hz) < 0.5 || (who.blk === c && who.v < 0.1) || loop)) { c.stuckT += dt; if (c.stuckT > (loop ? 5 : 8)) { c.ghostT = 3; c.stuckT = 0; } }
    else c.stuckT = 0;

    if (c.mode === 0) {
      c.s += c.v * dt;
      let lv = 0;
      if (c.off !== c.offT) {
        const d = c.offT - c.off, st = c.offRate * dt;
        if (Math.abs(d) <= st) c.off = c.offT; else { c.off += Math.sign(d) * st; lv = Math.sign(d) * c.offRate; }
      }
      const N2 = jn(c);
      if (N2.deg === 2 && c.s >= c.e.len) {
        // 이어지는 길(굽은 길의 이음매): 그대로 넘어간다
        const o = N2.out.find(q => q.e !== c.e) || N2.out[0], over = c.s - c.e.len, ne = o.e, L = ne.lanes.length;
        c.lane = Math.min(nearLane(ne, c.offT), L - 1); if (c.offT === c.off) c.off = c.offT = c.bike ? ne.rider : ne.lanes[c.lane];
        enterEdge(c, ne, o.dir, over);
      } else place(c);
      if (lv) { // 차선 변경 중 차체를 살짝 튼다
        const rx = -c.hz, rz = c.hx, f = Math.max(c.v, 3), n = Math.hypot(f, lv);
        const hx = (c.hx * f + rx * lv) / n, hz = (c.hz * f + rz * lv) / n; c.hx = hx; c.hz = hz;
      }
      const N3 = jn(c);
      if (N3.deg >= 3) {
        front = c.s + c.hl;
        if (stopS(c) - front <= 0) {
          c.boxT = 0;
          // 빨간불에 그대로 통과 = 신호위반
          if (N3.signal && c.lightNow === 'R' && c.runRed) {
            c.redT = 4;
            if (redWarnCd <= 0 && Math.hypot(c.x - pl.x, c.z - pl.z) < 45 && typeof Game !== 'undefined') { redWarnCd = 10; Game.warn('🚨 신호위반 차량!'); Fx.sfx('horn'); }
          }
          startCurve(c);
        }
      } else if (N3.deg === 1) {
        if (N3.edge) { if (c.s > c.e.len + 24) { c.active = false; return; } }
        else if (c.s + c.hl >= c.e.len - 4) startCurve(c);
      }

      if (!c.bike) {
        // 택시: 손님 태우려고 갑자기 정차
        if (c.type.id === 'taxi' && c.stopT <= 0 && c.v > 3 && c.lane === road.lanes.length - 1 && road.lanes.length > 1 && distStop > 25 && Math.random() < 0.012 * dt) c.stopT = 4 + Math.random() * 3;
        // 차선 변경 — 주인공 앞으로 갑자기 끼어들기도 한다. 난폭운전 차는 수시로 칼치기
        if (c.route && c.lane < road.lanes.length - 1 && c.off === c.offT && distStop > 22 && c.lcCd <= 0) {
          const tOff = road.lanes[c.lane + 1];
          const blocked = near(c.x, c.z, 16, o => o !== c && o.kind === 0 && o.mode === 0 && o.e === c.e && o.dir === c.dir && Math.abs(o.offT - tOff) < 1.0 && Math.abs(o.s - c.s) < 13);
          if (!blocked) { c.lane++; c.offT = tOff; c.offRate = 1.1; c.lcCd = 3; } else c.lcCd = 1.5;
        }
        const busAhead = who && who.route && (who.dwell > 0 || (who.why === 'bus' && who.v < 1.5)) && gap < 32 && who.e === c.e;
        if (busAhead && road.lanes.length > 1 && c.lcCd > 1) c.lcCd = Math.min(c.lcCd, 0.4 + Math.random());
        if (road.lanes.length > 1 && c.lcCd <= 0 && c.off === c.offT && distStop > (busAhead ? 9 : c.aggr ? 10 : 28) && c.type.id !== 'bus') {
          const dx = pl.x - c.x, dz = pl.z - c.z, f = dx * c.hx + dz * c.hz, l = -dx * c.hz + dz * c.hx;
          const other = busAhead ? (c.lane > 0 ? c.lane - 1 : 1) : c.lane === 0 ? 1 : c.lane === road.lanes.length - 1 ? c.lane - 1 : c.lane + (Math.random() < 0.5 ? -1 : 1);
          const tOff = road.lanes[other], shift = tOff - c.off; // +면 오른쪽으로
          const plInTarget = pl.onBike && f < -5 && f > -24 && Math.abs(l - shift) < 2.0 && pl.v > c.v + 2 && (pl.hx * c.hx + pl.hz * c.hz) > 0.7;
          let p = plInTarget && cutCd <= 0 ? 0.45 * dt : 0.01 * dt;
          if (c.aggr) p = (who && who.kind === 0 && gap < 22) ? 1.2 * dt : 0.25 * dt;
          if (busAhead) p = 3 * dt;   // 정류장에 선 버스 뒤: 옆 차로가 비면 앞지른다
          if (Math.random() < p) {
            const win = c.aggr ? 5.5 : 9.5;
            const blocked = near(c.x, c.z, 14, o => o !== c && o.kind === 0 && o.mode === 0 && o.e === c.e && o.dir === c.dir && Math.abs(o.offT - tOff) < 1.0 && Math.abs(o.s - c.s) < win);
            if (!blocked) {
              c.lane = other; c.offT = tOff; c.offRate = c.aggr ? 5 : plInTarget ? 3.6 : 1.5; c.lcCd = c.aggr ? 1.5 + Math.random() * 2.5 : 10 + Math.random() * 10;
              const dpl = Math.hypot(dx, dz);
              if (plInTarget || (c.aggr && dpl < 25)) c.cutT = 3;
              if (plInTarget) { cutCd = 9; if (typeof Game !== 'undefined') Game.warn('⚠ 끼어들기!'); }
            } else c.lcCd = c.aggr || busAhead ? 0.6 : 2;
          }
        }
        if (c.aggr && !c.aggrSeen && Math.hypot(pl.x - c.x, pl.z - c.z) < 35 && aggrWarnCd <= 0 && typeof Game !== 'undefined') {
          c.aggrSeen = true; aggrWarnCd = 25; Game.toast('⚠ 난폭운전 차량이 근처에 있다! 조심하자', 'bad');
          Fx.bubble(c.x, c.type.h + 1.2, c.z, '💨', 1.4, 0.8);
        }
      }
    } else {
      c.t += c.v * dt / c.clen;
      if (c.t >= 1) {
        const n = c.next; c.lane = n.lane; c.off = c.offT = n.off;
        c.mode = 0; c.ghost = false; enterEdge(c, n.e, n.dir, n.s);
      } else {
        const t = c.t, u = 1 - t;
        c.x = u * u * c.p0x + 2 * u * t * c.p1x + t * t * c.p2x; c.z = u * u * c.p0z + 2 * u * t * c.p1z + t * t * c.p2z;
        const dx = 2 * u * (c.p1x - c.p0x) + 2 * t * (c.p2x - c.p1x), dz = 2 * u * (c.p1z - c.p0z) + 2 * t * (c.p2z - c.p1z), n = Math.hypot(dx, dz) || 1;
        c.hx = dx / n; c.hz = dz / n;
        if (c.cyUp) { const y = c.cy0 + (c.cy2 - c.cy0) * t; c.ay = c.cyUnder ? y : Math.max(y, Terrain.h(c.x, c.z)); }   // 땅보다 낮아지지 않게, 하천 위에선 다리 높이로
        else c.ay = undefined;
      }
    }

    // 택시 문 열림
    if (c.type.id === 'taxi') {
      if (c.doorT > 0) c.doorT -= dt;
      const dx = pl.x - c.x, dz = pl.z - c.z, d2 = dx * dx + dz * dz;
      if (d2 > 900) c.doorChk = false;
      else if (!c.doorChk && c.v < 0.4 && c.doorT <= 0 && pl.onBike && pl.v > 4.5 && doorCd <= 0) {
        const f = dx * c.hx + dz * c.hz, l = dx * c.hz - dz * c.hx; // l: +왼쪽
        if (f < -3.5 && f > -13 && Math.abs(l) > 0.9 && Math.abs(l) < 2.5 && (pl.hx * c.hx + pl.hz * c.hz) > 0.75) {
          c.doorChk = true;
          if (Math.random() < 0.42) { c.doorT = 3.2; c.doorSide = l > 0 ? 1 : -1; doorCd = 8; if (typeof Game !== 'undefined') Game.warn('🚕 택시 문!'); Fx.sfx('alert'); }
        }
      }
    }
    // 경쟁 라이더: 바짝 붙으면 시비
    if (c.bike && pl.onBike && c.beefT <= 0) {
      const dx = pl.x - c.x, dz = pl.z - c.z, d = Math.hypot(dx, dz);
      if (d < 1.5) startBeef(c);
      else if (d < 3.5 && who && who.kind === 2 && c.v > 4 && Math.random() < 0.6 * dt) startBeef(c);
    }
    if (c.beefT < 0) c.beefT += dt;
  }

  function startBeef(c) {
    if (c.beefT !== 0 || c.mode === 2) return;
    c.mode = 2; c.beefT = 11 + Math.random() * 4; c.shoveCd = 1.2; c.ghost = false;
    Fx.bubble(c.x, 2.5, c.z, TAUNTS[Math.floor(Math.random() * TAUNTS.length)], 2.4);
    if (typeof Game !== 'undefined') Game.onBeef(c);
  }
  T.startBeef = startBeef;
  function updateBeef(c, dt, pl) {
    c.beefT -= dt; c.shoveCd -= dt;
    const dx = pl.x - c.x, dz = pl.z - c.z, d = Math.hypot(dx, dz);
    const prx = -pl.hz, prz = pl.hx, side = (dx * prx + dz * prz) > 0 ? -1 : 1;
    const tx = pl.x + prx * side * 1.15 + pl.hx * 0.3, tz = pl.z + prz * side * 1.15 + pl.hz * 0.3;
    let ex = tx - c.x, ez = tz - c.z; const ed = Math.hypot(ex, ez) || 1; ex /= ed; ez /= ed;
    const k = Math.min(1, 4.5 * dt);
    let hx = c.hx + (ex - c.hx) * k, hz = c.hz + (ez - c.hz) * k; const hn = Math.hypot(hx, hz) || 1; c.hx = hx / hn; c.hz = hz / hn;
    const want = ed > 3 ? Math.min(19, pl.v + 5) : Math.max(0, pl.v + (ed > 1 ? 1.5 : -0.5));
    c.v += clamp(want - c.v, -9 * dt, 6 * dt);
    c.x += c.hx * c.v * dt; c.z += c.hz * c.v * dt;
    World.collide(c, 0.5);
    if (d < 1.55 && c.shoveCd <= 0 && pl.onBike) {
      c.shoveCd = 2.4;
      Fx.bubble(c.x, 2.5, c.z, TAUNTS[Math.floor(Math.random() * TAUNTS.length)], 1.8);
      if (typeof Game !== 'undefined') Game.onShove(dx / (d || 1), dz / (d || 1));
    }
    if (!pl.onBike && d < 30 && c.beefT > 0 && typeof Game !== 'undefined') { c.mode = 3; c.dismount = true; Game.onRivalDismount(c); return; }
    if (c.beefT <= 0 || d > 48 || !pl.onBike) endBeef(c);
  }
  // 시비 끝: 가까운 차로로 돌아가 다시 달린다
  function endBeef(c) {
    {
      c.dismount = false;
      const ne = World.nearestEdge(c.x, c.z);
      const e = ne.e, dot = c.hx * ne.tx + c.hz * ne.tz;
      let dir = dot >= 0 ? 1 : -1; if (e.oneway) dir = e.oneway;
      c.off = clamp(dir > 0 ? ne.lat : -ne.lat, -e.hw + 0.5, e.hw - 0.5); c.offT = e.rider; c.offRate = 2.5;
      c.mode = 0; c.beefT = -20; enterEdge(c, e, dir, dir > 0 ? ne.u : e.len - ne.u);
      if (typeof Game !== 'undefined') Game.onBeefEnd();
    }
  }
  T.endBeef = endBeef;
  // 주행 중 반격: 맞은 경쟁 라이더는 휘청이고, 여러 번 맞으면 물러난다
  T.hitRider = function (c, nx, nz) {
    c.beefHp = (c.beefHp === undefined ? 3 : c.beefHp) - 1;
    c.x += nx * 0.7; c.z += nz * 0.7; c.v *= 0.6; c.shoveCd = Math.max(c.shoveCd, 1.4);
    const a = (Math.random() < 0.5 ? 1 : -1) * 0.25, hx = c.hx * Math.cos(a) - c.hz * Math.sin(a), hz = c.hx * Math.sin(a) + c.hz * Math.cos(a); c.hx = hx; c.hz = hz;
    if (c.beefHp <= 0) { Fx.bubble(c.x, 2.5, c.z, '아 알았어, 알았다고!', 2); c.beefHp = undefined; endBeef(c); c.stunT = 2; return true; }
    Fx.bubble(c.x, 2.5, c.z, ['윽!', '어쭈?', '이게 미쳤나!'][Math.floor(Math.random() * 3)], 1.2);
    return false;
  };

  /* ---------- 클락션 ---------- */
  // 주인공 앞쪽 차는 잠깐 주춤, 보행자는 비켜선다. 일부는 무시한다.
  T.horn = function (pl) {
    let cars = 0, ignored = 0, peds = 0;
    near(pl.x, pl.z, 32, c => {
      if (c.kind > 1 || !c.active) return;
      const dx = c.x - pl.x, dz = c.z - pl.z, d = Math.hypot(dx, dz);
      if (d > 30) return;
      const f = (dx * pl.hx + dz * pl.hz) / (d || 1);
      if (f < 0.3 && d > 6) return;
      cars++;
      if (Math.random() < 0.25 || c.aggr) {
        ignored++;
        if (Math.random() < 0.4) { c.angryCd = 0; angry(c, true); }
      } else { c.hesT = 1.1 + Math.random() * 0.5; if (Math.random() < 0.35) Fx.bubble(c.x, c.type.h + 1.1, c.z, '!', 0.9, 0.6); }
    });
    const lists = [T.peds, T.crowd, T.students, T.pax];
    for (const L of lists) for (const p of L) {
      if (!p.active || p.down > 0) continue;
      const dx = p.x - pl.x, dz = p.z - pl.z, d = Math.hypot(dx, dz);
      if (d > 15) continue;
      peds++;
      if (Math.random() < 0.3) { if (Math.random() < 0.6) Fx.bubble(p.x, 2.2, p.z, Math.random() < 0.5 ? '🎧' : '📱', 1.4, 0.55); continue; }
      const side = (pl.hx * dz - pl.hz * dx) >= 0 ? 1 : -1;
      p.dodgeT = 2.8; p.tox = -pl.hz * side * 1.7; p.toz = pl.hx * side * 1.7;
      if (Math.random() < 0.3) Fx.bubble(p.x, 2.2, p.z, '!', 0.8, 0.5);
    }
    return { cars, ignored, peds };
  };

  /* ---------- 주인공과의 충돌 ---------- */
  // pos를 밀어내고, 부딪힌 차·법선·접촉 위치(차 기준 f: 앞+, l: 왼쪽+)를 돌려준다
  T.collide = function (pos, r) {
    let res = null;
    near(pos.x, pos.z, 8, c => {
      if (c.kind > 1 || !c.active) return;
      if ((c.ay !== undefined || pos.up) && !sameLevel(c, pos)) return;
      const dx = pos.x - c.x, dz = pos.z - c.z;
      const f = dx * c.hx + dz * c.hz, l = dx * c.hz - dz * c.hx;
      const cf = clamp(f, -c.hl, c.hl), cl = clamp(l, -c.hwid, c.hwid);
      let ef = f - cf, el = l - cl; const d2 = ef * ef + el * el;
      if (d2 >= r * r) return;
      let d = Math.sqrt(d2);
      if (d < 1e-4) {
        const pf = c.hl - Math.abs(f), pw = c.hwid - Math.abs(l);
        if (pw < pf) { el = Math.sign(l) || 1; ef = 0; d = -pw; } else { ef = Math.sign(f) || 1; el = 0; d = -pf; }
      } else { ef /= d; el /= d; }
      const push = r - d;
      const nx = ef * c.hx + el * c.hz, nz = ef * c.hz - el * c.hx;
      pos.x += nx * push; pos.z += nz * push;
      res = { car: c, nx, nz, f, l };
    });
    for (const c of T.cars) {
      if (!c.active || !(c.doorT > 0) || c.type.id !== 'taxi') continue;
      const open = clamp((3.2 - c.doorT) / 0.25, 0, 1) * clamp(c.doorT / 0.3, 0, 1) * 1.15;
      const s = c.doorSide, hxl = s * c.hwid, hzl = 0.45 * K, ddx = s * Math.sin(open) * K, ddz = -Math.cos(open) * K;
      for (const t of [0.35, 0.7, 1.0]) {
        const lx = hxl + ddx * t, lz = hzl + ddz * t;
        const wx = c.x + lx * c.hz + lz * c.hx, wz = c.z - lx * c.hx + lz * c.hz;
        if (Math.hypot(pos.x - wx, pos.z - wz) < r + 0.12 && open > 0.5) { res = { car: c, door: true, nx: s * c.hz, nz: -s * c.hx, f: 0.45, l: s * c.hwid }; }
      }
    }
    return res;
  };
  function nearMiss(pl) {
    if (nearCd > 0 || !pl.onBike || pl.v < 9) return;
    near(pl.x, pl.z, 7, c => {
      if (c.kind !== 0) return;
      if ((c.ay !== undefined || pl.up) && !sameLevel(c, pl)) return;
      const dx = pl.x - c.x, dz = pl.z - c.z, f = dx * c.hx + dz * c.hz, l = dx * c.hz - dz * c.hx;
      if (Math.abs(f) > c.hl + 0.5) return;
      const clear = Math.abs(l) - c.hwid - 0.4;
      const rel = Math.hypot(pl.hx * pl.v - c.hx * c.v, pl.hz * pl.v - c.hz * c.v);
      if (clear < 0.42 && rel > 11.5) { nearCd = 3.5; if (Math.random() < 0.55) angry(c); return true; }
    });
  }

  /* ---------- 보행자 ---------- */
  // 보행자 길: 보도 판마다 한 바퀴 (World.build 뒤에 처음 쓸 때 만든다)
  // 사람은 차도로 다니지 않는다: 인도 안쪽(건물 쪽)으로 걷고, 인도가 없는 골목은 담벼락에 붙어 걷는다.
  // 버스 쉘터·지하철 출입구·건물 모서리처럼 걷는 줄에 걸리는 것은 차도 쪽으로 살짝 비켜 간다 (차도로는 안 나감)
  const LOOPS = [];
  const SW_OF = {}; for (const t in MapGen.RT) if (t !== 'frame') SW_OF[(MapGen.RT[t].w / 2 + MapGen.RT[t].sw).toFixed(2)] = MapGen.RT[t].sw;
  const walkInset = f => { if (!(f > 0)) return 1.0; const sw = SW_OF[f.toFixed(2)]; return sw === undefined ? (f >= 7 ? 2.2 : 0.18) : sw >= 2 ? sw - 0.75 : 0.18; };
  const GEO = MapGen.geo;
  function clearOfSolids(x, z) {
    for (const S of World.solidsNear(x, z)) {
      if (x < S.x0 - 0.6 || x > S.x1 + 0.6 || z < S.z0 - 0.6 || z > S.z1 + 0.6) continue;
      if (GEO.inside([x, z], S.poly) || GEO.polyDist([x, z], S.poly) < 0.42) return false;
    }
    return true;
  }
  function buildLoops() {
    for (const sl of World.slabs) {
      if (!(sl.kind === 'lot' || sl.kind === 'plaza' || sl.kind === 'school' || sl.kind === 'park' || sl.kind === 'apt' || sl.kind === 'campus') || !sl.Q) continue;
      const Q = sl.Q.map(q => ({ p: q.p, f: q.f }));
      const P0 = GEO.insetPoly(Q, Q.map(q => walkInset(q.f))).map(q => q.p);
      if (P0.length < 3) continue;
      // 1.5m 간격으로 잘게 나눈 뒤, 걸리는 점은 길 쪽으로 밀어 비켜 간다
      const P = [];
      for (let i = 0; i < P0.length; i++) {
        const a = P0[i], b = P0[(i + 1) % P0.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5));
        for (let k = 0; k < n; k++) P.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
      }
      for (const p of P) {
        if (clearOfSolids(p[0], p[1])) continue;
        const ne = World.nearestEdge(p[0], p[1], 25, () => true); if (!ne) continue;
        let dx = ne.x - p[0], dz = ne.z - p[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        for (let s = 0.25; s < 4; s += 0.25) {
          const x = p[0] + dx * s, z = p[1] + dz * s;
          if (World.onRoad(x, z, 0.15)) break;
          if (clearOfSolids(x, z)) { p[0] = x; p[1] = z; break; }
        }
      }
      // 교차로 모퉁이(보도 판 모서리를 당겨 깎은 곳)에서 차도로 삐져나온 점은 안쪽으로 당긴다
      const c0 = GEO.centroid(P);
      for (const p of P) {
        if (!World.onRoad(p[0], p[1], 0.05) && World.onSlab(p[0], p[1])) continue;   // 깎인 모서리(보도판 밖)도 안쪽으로
        let dx = c0[0] - p[0], dz = c0[1] - p[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        for (let s = 0.25; s < 10; s += 0.25) { const x = p[0] + dx * s, z = p[1] + dz * s; if (!World.onRoad(x, z, 0.1) && World.onSlab(x, z)) { p[0] = x; p[1] = z; break; } }
      }
      const cum = [0]; for (let i = 1; i <= P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i % P.length][0] - P[i - 1][0], P[i % P.length][1] - P[i - 1][1]));
      if (cum[P.length] < 20) continue;
      const c = GEO.centroid(P);
      LOOPS.push({ P, cum, L: cum[P.length], cx: c[0], cz: c[1], xs: [] });
    }
    // 신호 교차로 횡단보도: 양쪽 끝에서 가장 가까운 보행 고리 자리 (양쪽 다 있어야 건넌다)
    for (const xw of World.xwalks || []) {
      if (!xw.sig) continue;
      const na = nearLoop(xw.a[0], xw.a[1], 6), nb = nearLoop(xw.b[0], xw.b[1], 6);
      if (!na || !nb || na.lp === nb.lp) continue;
      na.lp.xs.push({ t: na.t, xw, from: xw.a, to: xw.b });
      nb.lp.xs.push({ t: nb.t, xw, from: xw.b, to: xw.a });
    }
  }
  function pedPos(p) {
    const lp = p.loop, L = lp.L, t = ((p.t % L) + L) % L, P = lp.P, C = lp.cum;
    let i = 0; while (i < P.length - 1 && C[i + 1] < t) i++;
    const a = P[i], b = P[(i + 1) % P.length], l = C[i + 1] - C[i] || 1, k = (t - C[i]) / l;
    p.bx = a[0] + (b[0] - a[0]) * k; p.bz = a[1] + (b[1] - a[1]) * k;
    p.hx = (b[0] - a[0]) / l * p.sgn; p.hz = (b[1] - a[1]) / l * p.sgn;
    p.x = p.bx + (p.ox || 0); p.z = p.bz + (p.oz || 0);
  }
  // 횡단보도 건너기: 보도 → 연석 앞에서 신호 대기 → 건너기 → 건너편 보도로
  let XAT = null;
  const CROSSERS = [];   // 지금 횡단보도를 건너는 사람 (차가 앞에 있으면 선다)
  function pedXAt(nid, e) {
    if (!XAT) { XAT = new Map(); for (const xw of World.xwalks || []) if (xw.sig) XAT.set(xw.N + ':' + xw.e.id, xw); }
    return XAT.get(nid + ':' + e.id);
  }
  function startCross(p, X) {
    const xw = X.xw, A = World.ept(xw.e, xw.u), j = (Math.random() * 2 - 1) * 0.9;   // 횡단보도 폭 안에서 조금씩 비켜 선다
    const from = [X.from[0] + A[2] * j, X.from[1] + A[3] * j], to = [X.to[0] + A[2] * j, X.to[1] + A[3] * j];
    p.xing = { xw, ph: 0, from, to, wait: 0, sp: p.sp };
    p.ox = p.oz = 0;
  }
  const walkTo = (p, T2, sp, dt) => {
    const dx = T2[0] - p.x, dz = T2[1] - p.z, d = Math.hypot(dx, dz);
    if (d < 0.05) return true;
    p.hx = dx / d; p.hz = dz / d; const s = Math.min(d, sp * dt); p.x += p.hx * s; p.z += p.hz * s;
    return s >= d - 1e-6;
  };
  function pedCross(p, dt) {
    const X = p.xing, xw = X.xw;
    if (X.ph === 0) { p.sp = X.sp; if (walkTo(p, X.from, X.sp, dt)) { X.ph = 1; p.sp = 0; } }
    else if (X.ph === 1) {
      X.wait += dt;
      p.hx = X.to[0] - X.from[0]; p.hz = X.to[1] - X.from[1]; const l = Math.hypot(p.hx, p.hz) || 1; p.hx /= l; p.hz /= l;
      // 빨간불이 2.5초 넘게 이어지고(노란불에 들어온 차가 빠져나간 뒤), 교차로를 지나는 중이거나 달려오는 차가 없을 때 건넌다
      X.redT = World.lightState(xw.N, xw.e, tsec) === 'R' ? (X.redT || 0) + dt : 0;
      const R = xw.e.hw + 4.5;
      const carNear = near(xw.x, xw.z, R + 3, o => o.kind <= 1 && (o.v > 0.8 || o.mode === 1) && Math.hypot(o.x - xw.x, o.z - xw.z) < R);
      if (X.redT > 2.5 && !carNear) { X.ph = 2; p.sp = Math.max(1.25, X.sp); }
      else if (X.wait > 80) { X.ph = 3; X.to = X.from; }   // 너무 오래 안 바뀌면 포기하고 돌아간다
    } else if (X.ph === 2) {
      xw.busy++;
      if (walkTo(p, X.to, p.sp, dt)) X.ph = 3;
    }
    if (X.ph === 3) {   // 건너편(또는 제자리) 보행 고리에 올라탄다
      const nl = nearLoop(p.x, p.z, 7);
      p.xing = null; p.xCd = 30; p.sp = X.sp;
      if (!nl) { p.active = false; return; }
      const px = p.x, pz = p.z;
      p.loop = nl.lp; p.t = nl.t; p.sgn = Math.random() < 0.5 ? 1 : -1;
      p.ox = p.oz = 0; pedPos(p); p.ox = px - p.bx; p.oz = pz - p.bz; pedPos(p);   // 남은 거리는 비켜 걷기처럼 서서히 줄인다
    }
  }
  function spawnPed(pl, initial) {
    const p = T.peds.find(o => !o.active); if (!p) return;
    if (!LOOPS.length) buildLoops();
    const x = pl.x + (Math.random() * 2 - 1) * 170, z = pl.z + (Math.random() * 2 - 1) * 170;
    let lp = null, bd = 60;
    for (const q of LOOPS) { const d = Math.hypot(q.cx - x, q.cz - z); if (d < bd) { bd = d; lp = q; } }
    if (!lp) return;
    p.loop = lp; p.t = Math.random() * lp.L; p.sgn = Math.random() < .5 ? 1 : -1;
    p.ox = p.oz = 0; p.dodgeT = 0; p.xing = null; p.xCd = Math.random() * 8;
    pedPos(p);
    const d = Math.hypot(p.x - pl.x, p.z - pl.z);
    if (d > 190 || (!initial && d < 70)) return;
    p.active = true; p.sp = 1.1 + Math.random() * 0.7; p.down = 0; p.phase = Math.random() * 6;
    p.col = [0xe8b0a0, 0xa0c0e8, 0xd8d8a0, 0xb0e0b0, 0xe0a0d0, 0xf0f0f0, 0x8090b0, 0xd09060][Math.floor(Math.random() * 8)];
  }
  // 주인공이 사람을 쳤는지. 친 사람을 돌려준다
  T.hitPerson = function (pos, r, speed) {
    if (pos.up) return null;   // 다리·고가 위에서는 아래 사람과 안 부딪힌다
    const all = [T.peds, T.crowd, T.students, T.pax, T.workers];
    for (const list of all) for (const p of list) {
      if (!p.active || p.down > 0) continue;
      const dx = pos.x - p.x, dz = pos.z - p.z, d = Math.hypot(dx, dz);
      if (d < r + 0.26) {
        if (speed > 3.6) { p.down = 9; p.hitAt = performance.now(); Fx.bubble(p.x, 2.4, p.z, PED_SHOUTS[Math.floor(Math.random() * PED_SHOUTS.length)], 2); return p; }
        if (speed > 1.2 && !(p.stagT > 0)) {
          p.stagT = 0.6; p.dodgeT = 1.6; p.tox = -dx / (d || 1) * 1.2; p.toz = -dz / (d || 1) * 1.2;
          Fx.bubble(p.x, 2.2, p.z, ['어머!', '아 깜짝이야!', '조심 좀 해요!', '아이씨…'][Math.floor(Math.random() * 4)], 1.4, 0.6);
        }
        const k = (r + 0.26 - d); pos.x += dx / (d || 1) * k; pos.z += dz / (d || 1) * k;
      }
    }
    return null;
  };

  // 주먹질: (x,z)에서 (fx,fz) 방향 앞 reach 안의 사람 하나
  T.punchPerson = function (x, z, fx, fz, reach) {
    let best = null, bd = 1e9;
    for (const list of [T.peds, T.crowd, T.owners, T.students, T.pax, T.workers]) for (const p of list) {
      if (!p.active || p.down > 0) continue;
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
      if (d > reach || (dx * fx + dz * fz) / (d || 1) < 0.35) continue;
      if (d < bd) { bd = d; best = p; }
    }
    if (best) {
      best.stagT = 0.5;
      const owner = T.owners.includes(best);
      if (!owner && Math.random() < 0.5) { best.down = 5; best.hitAt = performance.now(); }
      else { best.dodgeT = 1.2; best.tox = fx * 1.0; best.toz = fz * 1.0; }
      Fx.bubble(best.x, 2.3, best.z, ['악!', '왜 때려요?!', '경찰 불러요!!', '사람 살려!'][Math.floor(Math.random() * 4)], 1.8);
    }
    return best;
  };

  /* ---------- 교통 통제 (마라톤·시위) ---------- */
  T.setClosure = function (cl) {
    T.closed = cl; T.crowd.length = 0;
    while (T.barriers.children.length) T.barriers.remove(T.barriers.children[0]);
    if (!cl) return;
    for (const c of T.cars) if (c.active && c.mode !== 2 && c.e && onClosed(c.e)) c.active = false;
    for (const c of T.cars) if (c.active && c.mode === 0) choosePlan(c);
    const g = new World.GB(), OR = [1, .45, .1], WH = [.95, .95, .95];
    // 길을 가로지르는 바리케이드 줄
    const across = (x, z, rx, rz, hw) => { for (let o = -hw + .3; o < hw - 1.5; o += 2.6) { const cx = x + rx * (o + 0.95), cz = z + rz * (o + 0.95); g.obox(cx, cz, rx, rz, 0.95, 0.1, .35, .95, OR); g.obox(cx, cz, rx, rz, 0.96, 0.11, .55, .75, WH); } };
    const inSet = new Set(cl.edges);
    for (const N of cl.nodes) for (const o of N.out) {
      if (inSet.has(o.e.id) && !cl.ends.has(N.id)) continue;
      // 통제 구간 끝의 큰길, 가운데 노드에 붙은 옆길: 교차로 반경 바로 바깥에서 막는다
      const e = o.e, u = o.dir > 0 ? World.clr(N.id, e) + 1 : e.len - World.clr(N.id, e) - 1, A = World.ept(e, u);
      if (inSet.has(e.id) && !cl.ends.has(N.id)) continue;
      across(A[0], A[1], A[3], -A[2], e.hw);
    }
    T.barriers.add(new THREE.Mesh(g.build(), new THREE.MeshLambertMaterial({ vertexColors: true })));
    cl.len = MapGen.geo.plLen(cl.path);
    const n = cl.kind === 'marathon' ? 120 : 140, h = cl.hw;
    for (let i = 0; i < n; i++) {
      const p = { active: true, down: 0, phase: Math.random() * 6 };
      if (cl.kind === 'marathon') { p.a = Math.random() * cl.len; p.lat = (Math.random() * 2 - 1) * (h - 0.8); p.sp = 3 + Math.random() * 1.6; p.col = [0xff5a5a, 0x5ad0ff, 0xfff05a, 0x7aff8a, 0xffffff, 0xff9a3a][i % 6]; }
      else { const mid = cl.len / 2, span = cl.len * 0.3; p.a = mid + (Math.random() * 2 - 1) * span; p.lat = (Math.random() * 2 - 1) * (h - 0.6); p.sp = 0; p.col = i % 4 === 0 ? 0xd02020 : [0x404858, 0x58504a, 0x6a6a6a][i % 3]; }
      T.crowd.push(p);
    }
  };
  function updateCrowd(dt) {
    const cl = T.closed; if (!cl) return;
    const t = performance.now() / 1000;
    for (const p of T.crowd) {
      if (p.down > 0) { p.down -= dt; continue; }
      if (cl.kind === 'marathon') { p.a += p.sp * dt; if (p.a > cl.len - 2) p.a = 2; }
      const a = clamp(p.a + (cl.kind === 'protest' ? Math.sin(t * 1.3 + p.phase) * 0.25 : 0), 0, cl.len);
      const q = MapGen.geo.alongPl(cl.path, a);
      p.x = q.p[0] - q.d[1] * p.lat; p.z = q.p[1] + q.d[0] * p.lat; p.hx = q.d[0]; p.hz = q.d[1];
    }
  }

  /* ---------- 검문소 ---------- */
  T.setCheckpoints = function (list) {
    T.checkpoints = list || [];
    T.statics.length = 0;
    while (T.cpGroup.children.length) T.cpGroup.remove(T.cpGroup.children[0]);
    for (const cp of T.checkpoints) {
      const car = makePoliceCar(); car.mesh.position.set(cp.cx, CURB, cp.cz); car.mesh.rotation.y = Math.atan2(cp.hx, cp.hz);
      scene.remove(car.mesh); T.cpGroup.add(car.mesh); cp.car = car;
      const g = new World.GB();
      for (let q = -3; q <= 3; q++) {
        const x = cp.ox + cp.hx * q * 2.2, z = cp.oz + cp.hz * q * 2.2;
        g.box(x - .18, 0, z - .18, x + .18, .7, z + .18, [1, .45, .1]); g.box(x - .19, .35, z - .19, x + .19, .48, z + .19, [.95, .95, .95]);
      }
      T.cpGroup.add(new THREE.Mesh(g.build(), new THREE.MeshLambertMaterial({ vertexColors: true })));
      const sg = World.signMesh('🚨 검문 중', '#1a3fa0', '#fff', 2.6, 0.65);
      sg.position.set(cp.cx, CURB + 2.6, cp.cz); sg.rotation.y = Math.atan2(cp.nx, cp.nz); T.cpGroup.add(sg);
      T.statics.push({ active: true, x: cp.px, z: cp.pz, hx: -cp.nx, hz: -cp.nz, col: 0x2a3a8a, down: 0, sp: 0, phase: 0, wave: true });
    }
  };

  /* ---------- 추격 경찰 ---------- */
  T.spawnPoliceAt = function (x, z, hx, hz) {
    const P = T.police;
    P.x = P.tx = x; P.z = P.tz = z; P.hx = hx; P.hz = hz; P.v = 6; P.active = true; P.leaving = false; P.catchT = 0; P.engaged = true; P.hasNode = false;
    P.mesh.visible = true;
  };
  T.removePolice = function () { const P = T.police; P.active = false; P.mesh.visible = false; Fx.siren(false, 0); };
  T.patrols = () => T.cars.filter(c => c.active && c.patrol);
  T.convertPatrol = function (c) { c.active = false; T.spawnPoliceAt(c.x, c.z, c.hx, c.hz); };
  function updatePolice(dt, pl, stars) {
    const P = T.police; if (!P.active) return;
    const dx = pl.x - P.x, dz = pl.z - P.z, d = Math.hypot(dx, dz);
    const vmax = P.leaving ? 10 : [0, 15, 19, 23][clamp(stars, 1, 3)];
    const direct = !P.leaving && sameCorridor(P.x, P.z, pl.x, pl.z);
    P.sees = direct && d < 110;
    let gx, gz;
    if (direct) { gx = dx / (d || 1); gz = dz / (d || 1); P.tx = P.x; P.tz = P.z; P.hasNode = false; }
    else {
      let ex = P.tx - P.x, ez = P.tz - P.z, ed = Math.hypot(ex, ez);
      if (!P.hasNode || ed < 2.5) {
        const N0 = World.nearNode(P.x, P.z);
        if (!P.hasNode && Math.hypot(P.x - N0.x, P.z - N0.z) > 3) { P.tx = N0.x; P.tz = N0.z; }
        else {
          let bs = 1e9, bn = N0;
          for (const o of N0.out) {
            const nn = NODES[o.dir > 0 ? o.e.b : o.e.a];
            let sc = Math.hypot(nn.x - pl.x, nn.z - pl.z); if (P.leaving) sc = -sc;
            if (sc < bs) { bs = sc; bn = nn; }
          }
          P.tx = bn.x; P.tz = bn.z;
        }
        P.hasNode = true;
        ex = P.tx - P.x; ez = P.tz - P.z; ed = Math.hypot(ex, ez);
      }
      gx = ex / (ed || 1); gz = ez / (ed || 1);
    }
    const crs = P.hx * gz - P.hz * gx, dot = P.hx * gx + P.hz * gz, ang = Math.atan2(crs, dot);
    const turn = clamp(ang, -2.6 * dt, 2.6 * dt), cs = Math.cos(turn), sn = Math.sin(turn);
    const hx = P.hx * cs - P.hz * sn, hz = P.hx * sn + P.hz * cs; P.hx = hx; P.hz = hz;
    const want = vmax * (1 - 0.72 * Math.min(1, Math.abs(ang) / 1.1)) * (direct && d < 7 ? Math.max(0.25, d / 7) : 1);
    P.v += clamp(want - P.v, -14 * dt, 6.5 * dt);
    P.x += P.hx * P.v * dt; P.z += P.hz * P.v * dt;
    World.collide(P, 1.1);
    P.mesh.position.set(P.x, 0, P.z); P.mesh.rotation.y = Math.atan2(P.hx, P.hz);
    const blink = Math.floor(performance.now() / 160) % 2;
    P.lr.material.color.setHex(blink ? 0xff2020 : 0x400808); P.lb.material.color.setHex(blink ? 0x081040 : 0x2a50ff);
    Fx.siren(!P.leaving, d);
    if (P.leaving) { if (d > 150) T.removePolice(); return; }
    if (typeof Game !== 'undefined') {
      if (d < 3.0 && pl.onBike && pl.v > 4 && P.v > 3) Game.onRammed(P);
      if (d < (pl.onBike ? 6.5 : 4.5) && Math.abs(pl.v) < 2.8) { P.catchT += dt; if (P.catchT > 1.0) { P.catchT = 0; Game.onBusted(); } }
      else P.catchT = Math.max(0, P.catchT - dt);
    }
  }

  /* ---------- 프레임 갱신 ---------- */
  T.update = function (dt, pl, level, timeSec, stars, pedTarget, riderTarget, patrolTarget) {
    tsec = timeSec; T.level = level;
    angryCd -= dt; cutCd -= dt; doorCd -= dt; nearCd -= dt; aggrWarnCd -= dt; redWarnCd -= dt;
    const jamF = clamp((level - 0.6) / 0.4, 0, 1);
    hclear();
    let n = 0, nr = 0, np = 0;
    for (const c of T.cars) if (c.active) { hadd(c); if (c.kind === 1) nr++; else if (c.patrol) np++; else n++; }
    pl.kind = 2; pl.hl = pl.onBike ? 0.76 : 0.28; pl.hwid = pl.onBike ? 0.32 : 0.28;
    hadd(pl);
    if (T.police.active) hadd(T.police);

    CROSSERS.length = 0; for (const p of T.peds) if (p.active && p.xing && p.xing.ph === 2 && !(p.down > 0)) CROSSERS.push(p);
    for (const c of T.cars) {
      if (!c.active) continue;
      updateCar(c, dt, pl, jamF);
      if (c.active && Math.hypot(c.x - pl.x, c.z - pl.z) > 232 && c.mode < 2 && !c.held) c.active = false;
    }
    nearMiss(pl);
    const target = targetCount(level, pl);
    for (let k = 0; k < 40 && n < target; k++) if (spawn(pl, false, 0)) n++;
    if (n > target + 12) { const far = T.cars.find(c => c.active && c.kind === 0 && !c.patrol && !c.held && Math.hypot(c.x - pl.x, c.z - pl.z) > 150); if (far) far.active = false; }
    if (nr < riderTarget) spawn(pl, false, 1);
    busT -= dt; if (busT <= 0) { busT = 1; busTargets(pl); }
    for (const R of World.busRoutes || []) if (R.have < R.want && spawnBus(pl, R, false)) R.have++;
    if (np < (patrolTarget || 0)) spawn(pl, false, 4);
    T.count = n;

    // 보행자
    let npd = 0;
    for (const L of [T.peds, T.crowd, T.owners, T.students, T.pax]) for (const p of L) if (p.stagT > 0) p.stagT -= dt;
    for (const xw of World.xwalks || []) if (xw.sig) xw.busy = 0;
    for (const p of T.peds) {
      if (!p.active) continue; npd++;
      if (p.down > 0) { if (!p.keep) { p.down -= dt; if (p.down <= 0) p.active = false; } continue; }
      if (p.xing) pedCross(p, dt);
      else if (p.dodgeT > 0) {
        p.dodgeT -= dt;
        const k = Math.min(1, 6 * dt); p.ox += (p.tox - p.ox) * k; p.oz += (p.toz - p.oz) * k;
      } else {
        const k = Math.min(1, 1.5 * dt); p.ox -= p.ox * k; p.oz -= p.oz * k;
        const t0 = p.t, step = p.sp * dt; p.t += step * p.sgn;
        // 횡단보도 자리를 지나면 가끔 길을 건넌다
        if (p.xCd > 0) p.xCd -= dt;
        else if (p.loop.xs.length) {
          const L = p.loop.L;
          for (const X of p.loop.xs) {
            const d = ((((X.t - t0) * p.sgn) % L) + L) % L;
            if (d <= step) { p.xCd = 6; if (Math.random() < 0.45) startCross(p, X); break; }
          }
        }
      }
      if (!p.active) continue;
      if (!p.xing) pedPos(p);
      if (Math.hypot(p.x - pl.x, p.z - pl.z) > 200) p.active = false;
    }
    if (npd < pedTarget) spawnPed(pl, false);
    updateStudents(dt, pl);
    updatePax(dt, pl);
    updateCrowd(dt);
    updatePolice(dt, pl, stars);
    writeInstances();
  };
  T.fillPeds = function (pl, n) { for (let i = 0; i < n * 3; i++) spawnPed(pl, true); };

  /* ---------- 등하교 학생 ----------
     초등학교: 등교 8:15~9:00, 하교 12:40~13:20(저학년)·14:30~15:15
     중학교: 등교 7:50~8:35, 하교 15:40~16:35
     학교 둘레 보도를 무리 지어 걷고, 정문 앞에 모여 있고, 정문 앞 횡단보도를 몇 명씩 건넌다 (차는 멈춘다) */
  const rushBump = (t, a, b, ramp) => clamp(Math.min((t - a) / ramp, (b - t) / ramp), 0, 1);
  T.schoolRush = function (kind, tm) {
    const H = h => h * 60;
    if (kind === 'elem') return Math.max(rushBump(tm, H(8.25), H(9.0), 10), 0.75 * rushBump(tm, H(12.66), H(13.33), 8), rushBump(tm, H(14.5), H(15.25), 10));
    return Math.max(rushBump(tm, H(7.83), H(8.58), 10), rushBump(tm, H(15.66), H(16.58), 12));
  };
  const KID_SHIRT = [0xffd23a, 0xff7a8a, 0x6ac8ff, 0x8ae07a, 0xffffff, 0xff9a3a, 0xc08aff, 0xf0f0f0];
  const BAGS = [0xff4a5a, 0x3a7aff, 0xffc21a, 0x2ab07a, 0xff7ad0, 0x5a4ad0, 0x222630, 0xf08a2a];
  // 고리 위 (x,z)에서 가장 가까운 자리 t
  function loopT(lp, x, z) {
    let bt = 0, bd = 1e9; const P = lp.P;
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
      const k = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / L2, 0, 1), d = Math.hypot(x - a[0] - dx * k, z - a[1] - dz * k);
      if (d < bd) { bd = d; bt = lp.cum[i] + k * Math.sqrt(L2); }
    }
    return { t: bt, d: bd };
  }
  function nearLoop(x, z, maxD) {
    let best = null;
    for (const q of LOOPS) { if (Math.hypot(q.cx - x, q.cz - z) > 220) continue; const r = loopT(q, x, z); if (r.d < (maxD || 8) && (!best || r.d < best.d)) best = { lp: q, t: r.t, d: r.d }; }
    return best;
  }
  function newStudent(S) {
    const p = T.students.find(o => !o.active); if (!p) return null;
    const elem = S.kind === 'elem';
    Object.assign(p, { active: true, school: S, down: 0, keep: false, dodgeT: 0, ox: 0, oz: 0, stagT: 0, phase: Math.random() * 6, guard: false, stand: 0, cross: null, life: 0 });
    p.sc = KH * (elem ? 0.66 + Math.random() * 0.1 : 0.86 + Math.random() * 0.08);
    if (elem) { p.col = KID_SHIRT[Math.floor(Math.random() * KID_SHIRT.length)]; p.pants = [0x2a3550, 0x3a6ad0, 0x5a4a3a, 0xd06a8a, 0x2a2a30][Math.floor(Math.random() * 5)]; }
    else { p.col = Math.random() < 0.55 ? 0xf2f2ee : 0x24305a; p.pants = Math.random() < 0.5 ? 0x1e2438 : 0x3a3f4a; }   // 교복
    p.bag = BAGS[Math.floor(Math.random() * BAGS.length)];
    p.sp = elem ? 0.9 + Math.random() * 0.5 : 1.1 + Math.random() * 0.4;
    if (elem && Math.random() < 0.12) p.sp = 2.7;   // 뛰어다니는 아이
    return p;
  }
  function updateStudents(dt, pl) {
    const tm = T.dayMin; if (tm == null || !World.schools) return;
    if (!LOOPS.length) buildLoops();
    for (const S of World.schools) {
      const k = T.schoolRush(S.kind, tm), dPl = Math.hypot(pl.x - S.gate.x, pl.z - S.gate.z), near = dPl < 300;
      S.rush = k;
      let n = 0, guard = null; for (const p of T.students) if (p.active && p.school === S) { if (p.guard) guard = p; else n++; }
      const want = near ? Math.round(k * (S.kind === 'elem' ? 62 : 48)) : 0;
      if (!S.loops) S.loops = LOOPS.filter(q => Math.hypot(q.cx - S.cx, q.cz - S.cz) < 190);
      // 처음 가까이 왔을 때는 한꺼번에, 그 뒤로는 주인공 눈에 안 띄게 멀리서 조금씩
      const burst = near && !S.wasNear; S.wasNear = near;
      for (let tries = 0; n < want && tries < (burst ? 200 : 3) && S.loops.length; tries++) {
        const lp = S.loops[Math.floor(Math.random() * S.loops.length)], t0 = Math.random() * lp.L, grp = 1 + Math.floor(Math.random() * 3), sgn = Math.random() < 0.5 ? 1 : -1;
        const probe = { loop: lp, t: t0, sgn, ox: 0, oz: 0 }; pedPos(probe);
        if (!burst && Math.hypot(probe.x - pl.x, probe.z - pl.z) < 55) continue;
        let lead = null;
        for (let g = 0; g < grp && n < want; g++) {
          const p = newStudent(S); if (!p) break;
          p.loop = lp; p.t = t0 + g * 1.1 * sgn * -1; p.sgn = sgn; if (lead) p.sp = lead.sp; else lead = p;
          if (Math.random() < 0.18 && !g) { p.stand = 20 + Math.random() * 40; p.sp = 0; }   // 멈춰 서서 수다
          pedPos(p); n++;
        }
      }
      // 사람이 너무 많으면 먼 아이부터 집으로
      if (n > want + 3) { const far = T.students.find(p => p.active && p.school === S && !p.guard && !p.cross && Math.hypot(p.x - pl.x, p.z - pl.z) > 70); if (far) far.active = false; else if (!near) for (const p of T.students) if (p.school === S && !p.keep) p.active = false; }
      // 정문 앞 횡단보도: 교통지도 봉사자 + 몇 명씩 건넌다
      const xw = S.xw;
      if (xw) {
        if (near && k > 0.15 && !guard) { const g = newStudent(S); if (g) { Object.assign(g, { guard: true, sc: KH, col: 0xf2e21a, pants: 0x2a2f3a, bag: null, sp: 0, x: xw.a[0], z: xw.a[1], hx: xw.b[0] - xw.a[0], hz: xw.b[1] - xw.a[1] }); const l = Math.hypot(g.hx, g.hz) || 1; g.hx /= l; g.hz /= l; } }
        if (guard && (!near || k <= 0.05)) guard.active = false;
        S.xwT = (S.xwT || 4) - dt;
        if (near && k > 0.15 && S.xwT <= 0 && n < want + 8) {
          S.xwT = 14 + Math.random() * 14;
          const from = Math.random() < 0.5 ? 0 : 1, A = from ? xw.b : xw.a, B = from ? xw.a : xw.b, cnt = 3 + Math.floor(Math.random() * 5 * k);
          for (let i = 0; i < cnt; i++) {
            const p = newStudent(S); if (!p) break;
            const dx = B[0] - A[0], dz = B[1] - A[1], L = Math.hypot(dx, dz) || 1, j = (i % 3 - 1) * 0.9, back = Math.floor(i / 3) * 1.0;
            p.cross = { ax: A[0] - dx / L * back - dz / L * j, az: A[1] - dz / L * back + dx / L * j, dx: dx / L, dz: dz / L, L: L + back, s: -0.3 * i };
            p.sp = 1.15 + Math.random() * 0.2; p.x = p.cross.ax; p.z = p.cross.az; p.hx = dx / L; p.hz = dz / L;
          }
        }
        xw.busy = 0;
      }
    }
    // 움직이기
    for (const p of T.students) {
      if (!p.active) continue;
      if (p.down > 0) { if (!p.keep) { p.down -= dt; if (p.down <= 0) p.active = false; } continue; }
      if (p.guard) continue;
      if (p.cross) {
        const c = p.cross; c.s += p.sp * dt;
        const s = clamp(c.s, 0, c.L); p.x = c.ax + c.dx * s; p.z = c.az + c.dz * s; p.hx = c.dx; p.hz = c.dz;
        if (c.s > -0.5 && c.s < c.L - 0.6 && p.school.xw) p.school.xw.busy++;
        if (c.s >= c.L) {   // 건넌 뒤에는 그쪽 보도를 따라 걷는다
          const nl = nearLoop(p.x, p.z, 6), px = p.x, pz = p.z; p.cross = null;
          if (nl) { p.loop = nl.lp; p.t = nl.t; p.sgn = Math.random() < 0.5 ? 1 : -1; p.ox = p.oz = 0; pedPos(p); p.ox = px - p.bx; p.oz = pz - p.bz; pedPos(p); p.sp = 0.9 + Math.random() * 0.5; } else p.active = false;
        }
        continue;
      }
      if (p.stand > 0) { p.stand -= dt; if (p.stand <= 0) p.sp = 0.9 + Math.random() * 0.5; }
      if (p.dodgeT > 0) { p.dodgeT -= dt; const k = Math.min(1, 6 * dt); p.ox += (p.tox - p.ox) * k; p.oz += (p.toz - p.oz) * k; }
      else { const k = Math.min(1, 1.5 * dt); p.ox -= p.ox * k; p.oz -= p.oz * k; p.t += p.sp * p.sgn * dt; }
      pedPos(p);
      if (Math.hypot(p.x - pl.x, p.z - pl.z) > 320) p.active = false;
    }
  }
  // 차: 학교 앞 횡단보도에 아이들이 건너는 중이면 멈춘다
  function xwalkGap(c) {
    if (!World.xwalks || c.mode !== 0) return 1e9;
    for (const xw of World.xwalks) {
      if (xw.e !== c.e || !(xw.busy > 0)) continue;
      const d = (xw.u - uOf(c)) * c.dir - c.hl - 3.2;
      if (d > -1.5 && d < 45) return Math.max(0, d);
    }
    return 1e9;
  }
  T.xwalkGap = xwalkGap;

  function writeInstances() {
    for (const t of TYPES) t.n = 0;
    let di = 0;
    for (const c of T.cars) {
      if (!c.active) continue;
      const t = c.type; if (t.n >= t.cap) continue;
      const m = t.mesh.instanceMatrix.array, k = t.n * 16, ca = t.mesh.instanceColor.array;
      m[k] = c.hz; m[k + 1] = 0; m[k + 2] = -c.hx; m[k + 3] = 0;
      m[k + 4] = 0; m[k + 5] = 1; m[k + 6] = 0; m[k + 7] = 0;
      // 다리·고가 위: 절대 높이 + 노면 기울기만큼 앞뒤를 기울인다
      const up = c.ay !== undefined, lv = t.lev.array;
      let pit = 0; if (up && c.mode === 1) pit = (c.cy2 - c.cy0) / c.clen; else if (up && c.e.ys) { const u = uOf(c), d = Math.min(1.5, u, c.e.len - u); if (d > 0.2) pit = (World.edgeY(c.e, u + d) - World.edgeY(c.e, u - d)) / (2 * d) * c.dir; }
      lv[t.n * 2] = up ? 1 : 0;
      m[k + 8] = c.hx; m[k + 9] = pit; m[k + 10] = c.hz; m[k + 11] = 0;
      m[k + 12] = c.x; m[k + 13] = up ? c.ay : 0; m[k + 14] = c.z; m[k + 15] = 1;
      tmpColor.setHex(c.color); ca[t.n * 3] = tmpColor.r; ca[t.n * 3 + 1] = tmpColor.g; ca[t.n * 3 + 2] = tmpColor.b;
      if (t.rmesh) { const r = t.rmesh.instanceMatrix.array; for (let q = 0; q < 16; q++) r[k + q] = c.dismount ? 0 : m[k + q]; }
      t.n++;
      if (t.id === 'taxi' && c.doorT > 0 && di < T.doors.length) {
        const open = clamp((3.2 - c.doorT) / 0.25, 0, 1) * clamp(c.doorT / 0.3, 0, 1) * 1.15;
        const s = c.doorSide, lx = s * c.hwid + s * Math.sin(open) * 0.52 * K, lz = (0.45 - Math.cos(open) * 0.52) * K;
        const d = T.doors[di++];
        d.position.set(c.x + lx * c.hz + lz * c.hx, 0.82 * K, c.z - lx * c.hx + lz * c.hz);
        const wx = s * Math.sin(open) * c.hz - Math.cos(open) * c.hx, wz = -s * Math.sin(open) * c.hx - Math.cos(open) * c.hz;
        d.rotation.y = Math.atan2(wx, wz); d.visible = true;
      }
    }
    for (; di < T.doors.length; di++) T.doors[di].visible = false;
    for (const t of TYPES) {
      t.mesh.count = t.n; t.lmesh.count = t.n;
      if (t.rmesh) { t.rmesh.count = t.n; t.rmesh.instanceMatrix.needsUpdate = true; }
      t.mesh.instanceMatrix.needsUpdate = true; t.mesh.instanceColor.needsUpdate = true; t.lev.needsUpdate = true;
    }
    const tt = performance.now() / 1000, CR = T.crowdR, protest = T.closed && T.closed.kind === 'protest';
    CR.begin();
    const put = (p, wave) => {
      const sp = p.dodgeT > 0 ? 2.2 : (p.sp || 0), move = p.down > 0 ? 0 : sp >= 2.5 ? 2 : sp > 0 ? 1 : 0;
      const pst = pedSt;
      pst.t = tt + p.phase; pst.move = move; pst.ph = tt * (move === 2 ? 11 : 4.6 * Math.max(0.8, sp)) + p.phase * 3;
      pst.down = p.down > 0; pst.wave = wave && !pst.down; pst.stagger = p.stagT > 0 ? Math.min(1, p.stagT * 3) : 0;
      CR.put(p.x, World.onSlab(p.x, p.z) ? CURB : 0, p.z, pst.down ? p.phase : Math.atan2(p.hx || 0, p.hz || 1), pst, p.col, p.pants !== undefined ? p.pants : PANTS[Math.floor(p.phase * 7) % PANTS.length], p.sc, p.bag);
    };
    for (const p of T.peds) if (p.active) put(p, false);
    for (const p of T.students) if (p.active) put(p, !!p.guard);
    for (const p of T.pax) if (p.active) put(p, false);
    for (const p of T.crowd) if (p.active) put(p, protest && Math.floor(p.phase * 10) % 3 === 0);
    for (const p of T.owners) if (p.active) put(p, false);
    for (const p of T.statics) if (p.active) put(p, p.wave);
    for (const p of T.picnics) if (p.active) put(p, p.wave);
    for (const p of T.workers) if (p.active) put(p, p.wave);   // 🚧 공사 인부 (주황 조끼, 신호수는 손을 흔든다)
    CR.end();
  }
  T.setNight = function (k) { T.lightMat.color.setScalar(lerp(0.35, 1, k)); };

  return T;
})();
