// 🚧 도로 공사 (2026-11-24) — 날마다 1~4곳, 간선 하나를 통째로 막는다
//  · 차·버스·내비는 그 길을 피해 돌아간다 (Traffic.onClosed · Nav 의 closed 가 Traffic.works 를 본다)
//  · 양 끝: 교차로 바로 바깥에 바리케이드 줄(틈 0.7m)·"도로 공사 중" 안내판·신호수 인부
//  · 가운데 공사 구간: 굴착기·덤프트럭·롤러·흙더미·라바콘(빽빽)·인부 4~7명, 바닥은 흙(휘청 — World.groundAt 'dirt')
//  · 주인공은 지나갈 수는 있지만 장애물이 촘촘해 부딪히면 벽처럼 손상·넘어짐, 인부를 치면 보행자 사고(통제 구간 위반 = 과실 100%)
//  저장: D.works = [{ e: 간선 id, seed }] (불러오면 같은 자리에 다시 세운다)
const Works = (() => {
  const W = {};
  let scene = null, group = null, zones = [], cols = [], dirt = [];
  const CURB = CFG.CURB;
  W.zones = () => zones;
  function rng(seed) { let a = seed | 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  W.init = function (sc) {
    scene = sc; group = new THREE.Group(); scene.add(group);
    // 공사 구간 바닥은 흙 (휘청거림 — game.js 가 World.groundAt 으로 판정)
    const orig = World.groundAt;
    World.groundAt = function (x, z) { for (const d of dirt) if (inRect(d, x, z)) return 'dirt'; return orig(x, z); };
  };
  const inRect = (d, x, z) => { const dx = x - d.x, dz = z - d.z, a = dx * d.tx + dz * d.tz, b = -dx * d.tz + dz * d.tx; return Math.abs(a) < d.hl && Math.abs(b) < d.hw; };

  /* ---------- 오늘 공사할 곳 고르기 ---------- */
  W.plan = function () {
    const bus = new Set(); for (const r of World.busRoutes || []) for (const q of r.path) bus.add(q.e.id);
    const home = World.home && World.home.door, deg = n => World.nodes[n].out.length;
    const cand = World.edges.filter(e => !e.deck && !e.under && !e.ys && e.kind !== 'xway' && e.kind !== 'ramp' && !e.path && !e.oneway && !e.over && e.len >= 55 && e.len <= 220
      && !bus.has(e.id) && deg(e.a) >= 3 && deg(e.b) >= 3 && !(World.isCut && World.isCut(e)) && e.dead === undefined
      && !(home && Math.hypot(World.ept(e, e.len / 2)[0] - home.x, World.ept(e, e.len / 2)[1] - home.z) < 160));
    const n = 1 + Math.floor(Math.random() * 4), out = [];
    for (let k = 0; k < 200 && out.length < n && cand.length; k++) {
      const e = cand[Math.floor(Math.random() * cand.length)];
      const m = World.ept(e, e.len / 2);
      if (out.some(o => { const q = World.ept(World.edges[o.e], World.edges[o.e].len / 2); return Math.hypot(q[0] - m[0], q[1] - m[1]) < 250; })) continue;   // 서로 떨어진 곳
      out.push({ e: e.id, seed: (Math.random() * 1e9) | 0 });
    }
    return out;
  };

  /* ---------- 세우기 ---------- */
  W.build = function (list) {
    while (group.children.length) { const c = group.children[0]; group.remove(c); if (c.geometry) c.geometry.dispose(); }
    zones = []; cols = []; dirt = [];
    Traffic.works = new Set((list || []).map(q => q.e));
    Traffic.workers.length = 0;
    const g = new World.GB();
    for (const q of list || []) { const e = World.edges[q.e]; if (e) zones.push(buildZone(g, e, rng(q.seed))); }
    group.add(new THREE.Mesh(g.build(), new THREE.MeshLambertMaterial({ vertexColors: true })));
    for (const z of zones) for (const s of z.signs) group.add(s);
    Traffic.reroute && Traffic.reroute();
  };
  const C = { orange: [1, .45, .08], white: [.95, .95, .95], yellow: [.98, .76, .1], dark: [.13, .13, .15], steel: [.55, .57, .6], dirt: [.47, .36, .24], dirt2: [.4, .3, .2], red: [.85, .15, .12], cab: [.25, .35, .45], glass: [.35, .5, .6] };
  function buildZone(g, e, R) {
    const at = (u, off) => { const A = World.ept(e, Math.max(0, Math.min(e.len, u))); return { x: A[0] - A[3] * off, z: A[1] + A[2] * off, tx: A[2], tz: A[3] }; };
    const hw = e.hw, ca = World.clr(e.a, e), cb = World.clr(e.b, e);
    const uA = ca + 1.2, uB = e.len - cb - 1.2, z = { e, name: e.name || '골목', signs: [], uA, uB };
    const col = (x, zz, r, kind) => cols.push({ x, z: zz, r, kind });
    // 바리케이드 줄 (길을 가로질러, 틈 0.7m) + 안내판 + 신호수
    for (const [u, s] of [[uA, 1], [uB, -1]]) {
      const P0 = at(u, 0), rx = -P0.tz, rz = P0.tx;   // 길을 가로지르는 방향
      for (let o = -hw + 0.3; o < hw - 1.0; o += 2.6) {
        const cx = P0.x + rx * -(o + 0.95), cz = P0.z + rz * -(o + 0.95);
        g.obox(cx, cz, rx, rz, 0.95, 0.1, 0.35, 0.95, C.orange); g.obox(cx, cz, rx, rz, 0.96, 0.11, 0.55, 0.75, C.white);
        g.obox(cx + rx * 0.8, cz + rz * 0.8, P0.tx, P0.tz, 0.3, 0.05, 0, 0.35, C.dark); g.obox(cx - rx * 0.8, cz - rz * 0.8, P0.tx, P0.tz, 0.3, 0.05, 0, 0.35, C.dark);
        for (const k of [-0.65, 0, 0.65]) col(cx + rx * k, cz + rz * k, 0.3, 'bar');
      }
      // 안내판 (바깥을 보게)
      const sp = at(u - s * 1.6, hw * 0.55);
      const sg = World.signMesh('🚧 도로 공사 중 · 통행 금지', '#f2a01a', '#1a1a1a', 3.2, 0.7);
      sg.position.set(sp.x, 1.9, sp.z); sg.rotation.y = Math.atan2(-s * sp.tx, -s * sp.tz); z.signs.push(sg);
      g.obox(sp.x, sp.z, sp.tx, sp.tz, 0.05, 0.05, 0, 1.55, C.steel);
      col(sp.x, sp.z, 0.2, 'sign');
      // 화살표 깜빡이 트레일러 대신 라바콘 몇 개
      for (let k = 0; k < 4; k++) cone(g, at(u + s * (1.5 + k * 1.2), -hw + 0.8 + R() * (hw * 2 - 1.6)), col);
      const fp = at(u + s * 2.4, hw * 0.35);
      worker(fp.x, fp.z, -s * fp.tx, -s * fp.tz, true);
    }
    // 공사 구간 (가운데)
    const span = uB - uA, Lz = Math.min(64, span - 8), uc = (uA + uB) / 2, u0 = uc - Lz / 2, u1 = uc + Lz / 2;
    const Pc = at(uc, 0);
    dirt.push({ x: Pc.x, z: Pc.z, tx: Pc.tx, tz: Pc.tz, hl: Lz / 2, hw: hw - 0.3 });
    // 흙바닥 (얇게) + 파헤친 자리
    for (let u = u0; u < u1; u += 4) { const p = at(u + 2, 0); g.obox(p.x, p.z, p.tx, p.tz, 2.05, hw - 0.3, 0, 0.09, (Math.floor(u) % 8 < 4) ? C.dirt : C.dirt2); }
    // 양옆 라바콘 줄 (빽빽)
    for (let u = u0; u <= u1; u += 2.2) for (const s of [-1, 1]) cone(g, at(u, s * (hw - 0.55)), col);
    // 장비: 굴착기 · 덤프트럭 · (길면) 롤러, 흙더미
    const slots = [];
    const place = (len, w) => { for (let t = 0; t < 30; t++) { const u = u0 + 4 + R() * (Lz - 8), off = (R() * 2 - 1) * Math.max(0, hw - w - 0.8); if (!slots.some(q => Math.abs(q.u - u) < (q.len + len) / 2 + 1.5 && Math.abs(q.off - off) < (q.w + w) + 0.6)) { slots.push({ u, off, len, w }); return at(u, off); } } return null; };
    const ex = place(5.5, 1.5); if (ex) excavator(g, ex, R, col);
    const tr = place(7.5, 1.3); if (tr) dumpTruck(g, tr, R, col);
    if (Lz > 40) { const ro = place(4.5, 1.1); if (ro) roller(g, ro, col); }
    for (let k = 0; k < 3; k++) { const p = place(2.4, 1.2); if (p) { mound(g, p, R); col(p.x, p.z, 1.15, 'dirt'); } }
    for (let k = 0; k < 6; k++) { const p = place(0.6, 0.3); if (p) cone(g, p, col); }
    // 인부
    const nW = 4 + Math.floor(R() * 4);
    for (let k = 0; k < nW; k++) { const p = place(0.8, 0.4); if (p) { const a = R() * 6.28; worker(p.x, p.z, Math.sin(a), Math.cos(a), false); } }
    return z;
  }
  function cone(g, p, col) {
    const s = 0.16; g.box(p.x - 0.22, 0, p.z - 0.22, p.x + 0.22, 0.05, p.z + 0.22, C.orange);
    g.prism(oct(p.x, p.z, s), 0.05, 0.7, C.orange); g.prism(oct(p.x, p.z, s * 0.75), 0.32, 0.46, C.white);
    col(p.x, p.z, 0.22, 'cone');
  }
  const oct = (x, z, r) => { const P = []; for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; P.push([x + Math.cos(a) * r, z + Math.sin(a) * r]); } return P; };
  function excavator(g, p, R, col) {
    const yaw = R() * Math.PI * 2, tx = Math.sin(yaw), tz = Math.cos(yaw), rx = -tz, rz = tx;
    for (const s of [-1, 1]) g.obox(p.x + rx * s * 1.0, p.z + rz * s * 1.0, tx, tz, 2.0, 0.35, 0, 0.75, C.dark);   // 궤도
    g.obox(p.x, p.z, tx, tz, 1.5, 1.2, 0.75, 1.0, C.dark);
    g.obox(p.x - tx * 0.3, p.z - tz * 0.3, tx, tz, 1.4, 1.15, 1.0, 2.0, C.yellow, { topCol: [.85, .65, .08] });   // 몸통
    g.obox(p.x + tx * 0.4 + rx * 0.5, p.z + tz * 0.4 + rz * 0.5, tx, tz, 0.55, 0.45, 2.0, 3.0, C.glass);   // 운전석
    // 붐·암 (계단식으로 기울인 상자)
    for (let i = 0; i < 6; i++) { const d = 1.3 + i * 0.55, y = 2.0 + (i < 3 ? i * 0.55 : (5 - i) * 0.45 + 0.4); g.obox(p.x + tx * d - rx * 0.4, p.z + tz * d - rz * 0.4, tx, tz, 0.35, 0.2, y, y + 0.45, C.yellow); }
    g.obox(p.x + tx * 4.6 - rx * 0.4, p.z + tz * 4.6 - rz * 0.4, tx, tz, 0.35, 0.4, 0.3, 1.2, C.steel);   // 버킷
    for (const d of [-1.6, -0.5, 0.6, 1.7]) for (const s of [-1, 1]) col(p.x + tx * d + rx * s * 0.6, p.z + tz * d + rz * s * 0.6, 0.85, 'heavy');
    col(p.x + tx * 4.6 - rx * 0.4, p.z + tz * 4.6 - rz * 0.4, 0.55, 'heavy');
  }
  function dumpTruck(g, p, R, col) {
    const tx = p.tx * (R() < 0.5 ? 1 : -1), tz = p.tz * (Math.sign(tx) === Math.sign(p.tx) ? 1 : -1), rx = -tz, rz = tx;
    for (const d of [-2.6, -1.4, 2.4]) for (const s of [-1, 1]) g.obox(p.x + tx * d + rx * s * 1.15, p.z + tz * d + rz * s * 1.15, tx, tz, 0.5, 0.18, 0, 1.0, C.dark);   // 바퀴
    g.obox(p.x, p.z, tx, tz, 3.7, 1.2, 0.6, 1.1, C.dark);   // 차대
    g.obox(p.x + tx * 2.7, p.z + tz * 2.7, tx, tz, 0.95, 1.25, 1.1, 3.0, C.orange, { topCol: [.85, .38, .06] });   // 운전석
    g.obox(p.x + tx * 3.55, p.z + tz * 3.55, tx, tz, 0.12, 1.05, 2.0, 2.8, C.glass);
    g.obox(p.x - tx * 0.9, p.z - tz * 0.9, tx, tz, 2.6, 1.3, 1.1, 2.6, C.steel, { topCol: C.dirt });   // 짐칸 (흙이 실렸다)
    for (const d of [-3.0, -1.5, 0, 1.5, 3.0]) col(p.x + tx * d, p.z + tz * d, 1.25, 'heavy');
  }
  function roller(g, p, col) {
    const tx = p.tx, tz = p.tz, rx = -tz, rz = tx;
    g.obox(p.x + tx * 1.4, p.z + tz * 1.4, rx, rz, 1.0, 0.6, 0, 1.2, C.steel);   // 앞 롤러
    g.obox(p.x - tx * 0.6, p.z - tz * 0.6, tx, tz, 1.4, 0.9, 0.5, 1.6, C.yellow);
    g.obox(p.x - tx * 1.0, p.z - tz * 1.0, tx, tz, 0.7, 0.75, 1.6, 2.6, C.cab);
    for (const d of [-1.4, 0, 1.4]) col(p.x + tx * d, p.z + tz * d, 1.05, 'heavy');
  }
  function mound(g, p, R) { for (let i = 0; i < 3; i++) { const r = 1.2 - i * 0.35; g.prism(oct(p.x + (R() - 0.5) * 0.3, p.z + (R() - 0.5) * 0.3, r), i * 0.3, i * 0.3 + 0.35, i % 2 ? C.dirt : C.dirt2); } }
  function worker(x, z, hx, hz, flag) {
    Traffic.workers.push({ active: true, x, z, hx, hz, col: 0xff8a1a, pants: 0x2a3550, down: 0, sp: 0, phase: Math.random() * 6, wave: flag, keep: true, worker: true });
  }

  /* ---------- 충돌 (game.js 주행에서) ---------- */
  W.collide = function (pos, r) {
    if (pos.up) return null;
    let hit = null;
    for (const c of cols) {
      const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz), rr = r + c.r;
      if (d < rr && d > 0.0001) { const k = rr - d, nx = dx / d, nz = dz / d; pos.x += nx * k; pos.z += nz * k; if (!hit || c.kind !== 'cone') hit = { nx, nz, kind: c.kind }; }
    }
    return hit;
  };
  // 주인공이 공사 구간 차도 위에 있나 (경고용)
  W.inZone = function (x, z) {
    for (const zn of zones) { const e = zn.e, r = World.roadAt(x, z); if (r && !r.cross && r.e === e && r.u > zn.uA - 1 && r.u < zn.uB + 1) return zn; }
    return null;
  };
  return W;
})();
