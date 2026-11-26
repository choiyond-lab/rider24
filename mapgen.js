'use strict';
/* 라이더 24시 — 새 월드맵 생성기 (평면도 단계)
   좌표: x = 서→동, z = 북→남, 단위 m. 맵 1800 × 1400 (처음 1200 × 1000 판에서 동쪽·남쪽으로 넓힘)
   큰 도로 골격(대로·간선·일반도로·하천·언덕길)은 손으로 정하고,
   블록 안의 골목길·필지·건물·아파트 동 배치는 시드에 따라 자동으로 만든다.
   MapGen.generate(seed) → 지도 데이터 (index.html 이 그린다) */
const MapGen = (() => {
  const W = 1800, H = 1400;

  // 도로 등급 — 차로 폭은 지금 게임 기준(대로 2.5m, 간선 2.2m …), sw = 한쪽 인도 폭
  const RT = {
    blvd:   { label: '대로', lanes: 8, w: 21.2, sw: 3.2, rank: 5 },
    art:    { label: '간선도로', lanes: 6, w: 14.4, sw: 3.2, rank: 4 },
    road:   { label: '일반도로', lanes: 4, w: 9.6, sw: 2.6, rank: 3 },
    alley2: { label: '골목길 (2차로)', lanes: 2, w: 6.0, sw: 0.5, rank: 2 },
    alley1: { label: '골목길 (1차로)', lanes: 1, w: 3.6, sw: 0.4, rank: 1 },
    xway:   { label: '도시고속도로 (고가)', lanes: 4, w: 15, sw: 0, rank: 6 },
    frame:  { label: '', lanes: 0, w: 0, sw: 0, rank: 0 },
  };
  const OFF = t => (t === 'frame' ? 0 : RT[t].w / 2 + RT[t].sw);   // 도로 중심선 ~ 필지 경계

  // ---------- 기본 도형 함수 ----------
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
  const mul = (a, k) => [a[0] * k, a[1] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const crs = (a, b) => a[0] * b[1] - a[1] * b[0];
  const len = a => Math.hypot(a[0], a[1]);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const nrm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const perp = a => [-a[1], a[0]];          // 면적이 +인 다각형에서는 안쪽을 향하는 법선
  const rot = (a, t) => [a[0] * Math.cos(t) - a[1] * Math.sin(t), a[0] * Math.sin(t) + a[1] * Math.cos(t)];

  function area(P) { let s = 0; for (let i = 0, n = P.length; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; }
  function centroid(P) {
    let cx = 0, cz = 0, A = 0;
    for (let i = 0, n = P.length; i < n; i++) { const a = P[i], b = P[(i + 1) % n], f = a[0] * b[1] - b[0] * a[1]; cx += (a[0] + b[0]) * f; cz += (a[1] + b[1]) * f; A += f; }
    if (Math.abs(A) < 1e-6) { const s = P.reduce((m, p) => add(m, p), [0, 0]); return mul(s, 1 / P.length); }
    return [cx / (3 * A), cz / (3 * A)];
  }
  function inside(p, P) {
    let c = false;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const a = P[i], b = P[j];
      if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }
  function segPt(p, a, b) { const d = sub(b, a), L2 = dot(d, d); let t = L2 ? dot(sub(p, a), d) / L2 : 0; t = Math.max(0, Math.min(1, t)); return dist(p, add(a, mul(d, t))); }
  function segX(a, b, c, d) {
    const r = sub(b, a), s = sub(d, c), den = crs(r, s); if (Math.abs(den) < 1e-9) return null;
    const q = sub(c, a), t = crs(q, s) / den, u = crs(q, r) / den;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
  }
  function plLen(P) { let s = 0; for (let i = 1; i < P.length; i++) s += dist(P[i - 1], P[i]); return s; }
  function polyDist(p, P) { let m = 1e9; for (let i = 0; i < P.length; i++) m = Math.min(m, segPt(p, P[i], P[(i + 1) % P.length])); return m; }
  function segPolyDist(a, b, P) {
    if (inside(a, P) || inside(b, P)) return 0;
    let m = 1e9;
    for (let i = 0, n = P.length; i < n; i++) {
      const c = P[i], d = P[(i + 1) % n];
      if (segX(a, b, c, d)) return 0;
      m = Math.min(m, segPt(a, c, d), segPt(b, c, d), segPt(c, a, b));
    }
    return m;
  }
  // 볼록 다각형 겹침 (분리축)
  function overlap(A, B) {
    for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
      const ax = perp(nrm(sub(P[(i + 1) % P.length], P[i])));
      let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
      for (const p of A) { const v = dot(p, ax); a0 = Math.min(a0, v); a1 = Math.max(a1, v); }
      for (const p of B) { const v = dot(p, ax); b0 = Math.min(b0, v); b1 = Math.max(b1, v); }
      if (a1 < b0 + 0.5 || b1 < a0 + 0.5) return false;
    }
    return true;
  }
  // 최소 면적 외접 사각형 (긴 쪽 = u)
  function obb(P) {
    let best = null;
    for (let i = 0; i < P.length; i++) {
      const e = sub(P[(i + 1) % P.length], P[i]); if (len(e) < 0.5) continue;
      const u = nrm(e), v = perp(u);
      let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
      for (const p of P) { const a = dot(p, u), b = dot(p, v); u0 = Math.min(u0, a); u1 = Math.max(u1, a); v0 = Math.min(v0, b); v1 = Math.max(v1, b); }
      const A = (u1 - u0) * (v1 - v0);
      if (!best || A < best.A) best = { u, v, u0, u1, v0, v1, A };
    }
    if (best && best.v1 - best.v0 > best.u1 - best.u0) best = { u: best.v, v: mul(best.u, -1), u0: best.v0, u1: best.v1, v0: -best.u1, v1: -best.u0, A: best.A };
    return best;
  }
  function project(P, u, v) {
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const p of P) { const a = dot(p, u), b = dot(p, v); u0 = Math.min(u0, a); u1 = Math.max(u1, a); v0 = Math.min(v0, b); v1 = Math.max(v1, b); }
    return { u, v, u0, u1, v0, v1 };
  }
  const fromUV = (u, v, a, b) => add(mul(u, a), mul(v, b));
  const rectUV = (u, v, cu, cv, L, D) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => fromUV(u, v, cu + a * L / 2, cv + b * D / 2));

  // Catmull-Rom 곡선
  function cr(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    return [0, 1].map(k => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3));
  }
  function smooth(c, step = 6) {
    const P = [c[0], ...c, c[c.length - 1]], out = [];
    for (let i = 1; i < P.length - 2; i++) {
      const n = Math.max(1, Math.ceil(dist(P[i], P[i + 1]) / step));
      for (let k = 0; k < n; k++) out.push(cr(P[i - 1], P[i], P[i + 1], P[i + 2], k / n));
    }
    out.push(c[c.length - 1].slice());
    return out;
  }
  function offsetPl(P, d) {
    return P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)]; return add(p, mul(perp(nrm(sub(b, a))), d)); });
  }
  const ringPt = (cx, cz, rx, rz, wob, ph, a) => { const k = 1 + wob * Math.sin(3 * a + ph) + wob * 0.6 * Math.cos(5 * a + ph * 2); return [cx + rx * k * Math.cos(a), cz + rz * k * Math.sin(a)]; };
  function ring(cx, cz, rx, rz, wob, ph) {
    const N = Math.ceil(Math.PI * (rx + rz) / 6), out = [];
    for (let i = 0; i < N; i++) out.push(ringPt(cx, cz, rx, rz, wob, ph, i / N * Math.PI * 2));
    out.push(out[0].slice());
    return out;
  }
  function alongPl(P, s) {
    for (let i = 1; i < P.length; i++) {
      const L = dist(P[i - 1], P[i]);
      if (s <= L || i === P.length - 1) return { p: lerp(P[i - 1], P[i], Math.min(1, s / (L || 1))), d: nrm(sub(P[i], P[i - 1])) };
      s -= L;
    }
    return { p: P[0], d: [1, 0] };
  }
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // ---------- 지형: 하천 저지대 + 언덕 두 곳 ----------
  const STREAM_C = [[-30, 560], [250, 600], [500, 640], [750, 668], [1000, 705], [1230, 752], [1500, 795], [1830, 830]];
  // 하천 중심선: 제어점을 곧은 선으로 잇는다 (게임 셰이더의 높이 계산과 똑같은 선이 되도록)
  const STREAM = (() => {
    const out = [];
    for (let i = 0; i < STREAM_C.length - 1; i++) { const a = STREAM_C[i], b = STREAM_C[i + 1], n = Math.ceil(dist(a, b) / 5); for (let k = 0; k < n; k++) out.push(lerp(a, b, k / n)); }
    out.push(STREAM_C[STREAM_C.length - 1].slice());
    return out;
  })();
  const CH = { depth: 6, bot: 28, top: 38, water: 16 };   // 하천 바닥(둔치) 깊이·평평한 폭·둑 꼭대기·물 반폭 (중심선에서 m)
  function streamSD(p) {   // 하천 중심선까지 거리 (+ = 남쪽)
    let best = 1e9, sd = 0;
    for (let i = 0; i < STREAM.length - 1; i++) {
      const a = STREAM[i], b = STREAM[i + 1], d = sub(b, a), L2 = dot(d, d);
      const t = Math.max(0, Math.min(1, dot(sub(p, a), d) / L2)), q = add(a, mul(d, t)), dd = dist(p, q);
      if (dd < best) { best = dd; sd = dot(sub(p, q), perp(nrm(d))) >= 0 ? dd : -dd; }
    }
    return sd;
  }
  const HILL_A = { x: 905, z: 210 }, HILL_B = { x: 130, z: 955 }, HILL_C = { x: 1600, z: 165 }, HILL_D = { x: 420, z: 1370 };
  // 하천 중심선 z (x에 대한 꺾은선) — 높이 계산은 게임 셰이더에서도 똑같이 하므로 가볍게
  function streamZ(x) {
    const C = STREAM_C;
    for (let i = 1; i < C.length; i++) if (x < C[i][0] || i === C.length - 1) return C[i - 1][1] + (C[i][1] - C[i - 1][1]) * (x - C[i - 1][0]) / (C[i][0] - C[i - 1][0]);
  }
  function height(x, z) {
    const hA = 32 * Math.exp(-(((x - HILL_A.x) / 205) ** 2 + ((z - HILL_A.z) / 180) ** 2));
    const hB = 19 * Math.exp(-(((x - HILL_B.x) / 135) ** 2 + ((z - HILL_B.z) / 120) ** 2));
    const hW = 9 * Math.exp(-(((x - 60) / 260) ** 2 + ((z - 70) / 240) ** 2));
    const hC = 36 * Math.exp(-(((x - HILL_C.x) / 190) ** 2 + ((z - HILL_C.z) / 165) ** 2)), hD = 11 * Math.exp(-(((x - HILL_D.x) / 200) ** 2 + ((z - HILL_D.z) / 95) ** 2));
    const sd = z - streamZ(x);
    const lo = -9 * Math.exp(-((sd / 170) ** 2)) - 3 * Math.max(0, Math.min(1, (sd - 40) / 200));
    const t = Math.max(0, Math.min(1, (Math.abs(sd) - CH.bot) / (CH.top - CH.bot))), ch = -CH.depth * (1 - t * t * (3 - 2 * t));   // 둑 아래 둔치·물길
    return hA + hB + hW + hC + hD + lo + ch;
  }
  const GLSL = (() => {
    const C = STREAM_C, f = v => v.toFixed(1);
    let zs = 'float trZs(float x) {\n';
    for (let i = 1; i < C.length; i++) zs += (i < C.length - 1 ? `  if (x < ${f(C[i][0])}) ` : '  ') + `return ${f(C[i - 1][1])} + ${f(C[i][1] - C[i - 1][1])} * (x - ${f(C[i - 1][0])}) / ${f(C[i][0] - C[i - 1][0])};\n`;
    zs += '}\n';
    return zs + `float trG(vec2 p, vec2 c, vec2 s) { vec2 d = (p - c) / s; return exp(-dot(d, d)); }
float terrH(vec2 p) {
  float sd = p.y - trZs(p.x);
  return 32.0 * trG(p, vec2(${f(HILL_A.x)}, ${f(HILL_A.z)}), vec2(205.0, 180.0)) + 19.0 * trG(p, vec2(${f(HILL_B.x)}, ${f(HILL_B.z)}), vec2(135.0, 120.0))
    + 9.0 * trG(p, vec2(60.0, 70.0), vec2(260.0, 240.0))
    + 36.0 * trG(p, vec2(${f(HILL_C.x)}, ${f(HILL_C.z)}), vec2(190.0, 165.0)) + 11.0 * trG(p, vec2(${f(HILL_D.x)}, ${f(HILL_D.z)}), vec2(200.0, 95.0)) - 9.0 * exp(-(sd / 170.0) * (sd / 170.0)) - 3.0 * clamp((sd - 40.0) / 200.0, 0.0, 1.0)
    - ${CH.depth.toFixed(1)} * (1.0 - smoothstep(${CH.bot.toFixed(1)}, ${CH.top.toFixed(1)}, abs(sd)));
}
`;
  })();

  // ---------- 손으로 정한 도로 골격 [이름, 등급, 제어점] ----------
  const ROADS = [
    ['은하대로', 'blvd', [[-20, 330], [200, 345], [480, 360], [760, 385], [1000, 405], [1220, 420], [1487, 436], [1820, 446]]],
    ['중앙로', 'blvd', [[455, -20], [468, 180], [480, 360], [498, 560], [515, 650], [535, 800], [548, 880], [562, 1030], [575, 1190], [588, 1420]]],
    ['동부로', 'art', [[1110, -20], [1120, 200], [1132, 420], [1140, 690], [1150, 1020], [1160, 1198], [1166, 1420]]],
    ['버들로', 'art', [[-20, 110], [140, 150], [262, 238], [340, 349]]],
    ['언덕로', 'art', [[690, -20], [698, 200], [712, 385], [735, 612]]],
    ['남부순환로', 'art', [[245, 882], [540, 896], [800, 915], [1220, 950], [1505, 975], [1820, 992]]],
    ['서문로', 'road', [[225, -20], [235, 120], [215, 250], [232, 350], [248, 470], [245, 600], [250, 700], [252, 858], [255, 1020], [258, 1180], [262, 1420]]],
    ['옛골로', 'road', [[95, -20], [105, 150], [90, 330], [110, 470], [100, 532]]],
    ['시장로', 'road', [[-20, 462], [100, 475], [240, 470], [480, 465], [722, 482]]],
    ['별빛로', 'road', [[230, 226], [480, 215], [700, 212], [752, 215]]],
    ['북문로', 'road', [[345, -20], [350, 110], [348, 222]]],
    ['문화로', 'road', [[595, -20], [600, 215], [610, 372]]],
    ['광장로', 'road', [[360, 352], [365, 470], [370, 578]]],
    ['전시로', 'road', [[612, 374], [620, 480], [625, 606]]],
    ['비즈로', 'road', [[714, 500], [900, 520], [1136, 540], [1310, 556], [1490, 570], [1716, 578], [1820, 582]]],
    ['달빛로', 'road', [[900, 400], [908, 520], [912, 640], [900, 760], [885, 900], [880, 1020], [876, 1195], [873, 1420]]],
    ['달빛계단길', 'alley2', [[900, 338], [906, 368], [902, 402]]],
    ['달빛북길', 'road', [[902, 92], [906, 40], [910, -20]]],
    ['동문길', 'road', [[1048, 215], [1085, 212], [1124, 214]]],
    ['언덕서길', 'alley2', [[814, 113], [792, 50], [785, -20]]],
    ['언덕동길', 'alley2', [[1030, 277], [1078, 330], [1100, 412]]],
    ['언덕남길', 'alley2', [[772, 280], [740, 302], [705, 322]]],
    ['솔뫼로', 'road', [[-20, 770], [120, 778], [255, 795]]],
    ['솔뫼언덕길', 'alley2', [[255, 940], [190, 885], [110, 872], [40, 905], [-20, 935]]],
    ['솔뫼샛길', 'alley2', [[118, 778], [112, 825], [110, 872]]],
    ['호수1로', 'road', [[385, 676], [392, 880], [396, 1020], [400, 1185]]],
    ['호수3로', 'road', [[1006, 757], [1012, 940], [1016, 1020], [1020, 1196]]],
    // ---- 넓힌 땅 (동쪽 x 1200~1800, 남쪽 z 1000~1400) ----
    ['새빛대로', 'art', [[1475, -20], [1480, 150], [1484, 300], [1487, 436], [1490, 570], [1496, 700], [1502, 860], [1505, 975], [1510, 1203], [1514, 1420]]],
    ['대학로', 'art', [[1124, 296], [1300, 300], [1484, 300], [1650, 306], [1820, 312]]],
    ['누리로', 'road', [[1700, -20], [1705, 150], [1708, 306], [1712, 440], [1716, 578], [1720, 700], [1722, 790]]],
    ['새빛2로', 'road', [[1305, 300], [1308, 432], [1310, 556], [1312, 690], [1313, 735]]],
    ['새빛남로', 'road', [[1312, 790], [1316, 960], [1320, 1200], [1322, 1420]]],
    ['물빛로', 'art', [[-20, 1172], [262, 1180], [400, 1185], [575, 1190], [876, 1195], [1020, 1196], [1160, 1198], [1320, 1200], [1510, 1203], [1820, 1210]]],
    ['남산로', 'road', [[-20, 1298], [262, 1300], [588, 1306], [873, 1310], [1166, 1316]]],
    ['물빛2로', 'road', [[1660, 985], [1662, 1205], [1665, 1420]]],
    ['창고길', 'road', [[1512, 1312], [1662, 1314], [1820, 1318]]],
    ['호수남로', 'road', [[258, 1018], [400, 1022], [562, 1030], [720, 1034], [878, 1038]]],
    ['솔뫼남로', 'road', [[-20, 1060], [130, 1052], [258, 1048]]],
  ];
  // 구역 지정 (그 점을 품은 블록)
  const OVR = [
    { p: [540, 290], z: 'dept', name: '은하 백화점' },
    { p: [420, 415], z: 'landmark', name: '은하 스카이타워' },
    { p: [560, 540], z: 'mall', name: '더 몰 은하' },
    { p: [665, 430], z: 'hotel', name: '은하 컨벤션 호텔' },
    { p: [465, 945], z: 'school', name: '호수초등학교' },
    { p: [160, 70], z: 'school', name: '버들중학교' },
    { p: [320, 945], z: 'park', name: '호수공원' },
    { p: [1080, 965], z: 'villa' },
    { p: [165, 400], z: 'aptOld', name: '버들마을 1단지' },
    { p: [45, 400], z: 'aptOld', name: '옛골 맨션' },
    { p: [1300, 150], z: 'campus', name: '은하대학교' },
    { p: [1600, 150], z: 'park', name: '누리산 공원' },
    { p: [1400, 370], z: 'civic', name: '은하시청' },
    { p: [1600, 505], z: 'hospital', name: '새빛 대학병원' },
    { p: [720, 1080], z: 'stadium', name: '은하 종합운동장' },
    { p: [1590, 1360], z: 'depot', name: '은하운수 버스 차고지' },
    { p: [420, 1360], z: 'park', name: '남산 근린공원' },
  ];
  const DISTRICTS = [
    { name: '은하동', sub: '중심 상업지구', x: 480, z: 300 },
    { name: '버들동', sub: '구도심 주택가', x: 120, z: 230 },
    { name: '달빛동', sub: '언덕 주택가 (고지대)', x: 905, z: 150 },
    { name: '동은하동', sub: '업무·주상복합', x: 945, z: 470 },
    { name: '호수동', sub: '대단지 아파트 (저지대)', x: 770, z: 815 },
    { name: '솔뫼동', sub: '언덕 주택가', x: 110, z: 840 },
    { name: '누리동', sub: '대학가 (언덕)', x: 1420, z: 140 },
    { name: '새빛동', sub: '신도시 업무지구', x: 1480, z: 500 },
    { name: '물빛동', sub: '새 아파트·물류단지', x: 1480, z: 1080 },
    { name: '남산동', sub: '남쪽 주택가·운동장', x: 520, z: 1250 },
  ];
  const districtOf = p => { let b = DISTRICTS[0], m = 1e9; for (const d of DISTRICTS) { const k = dist(p, [d.x, d.z]); if (k < m) { m = k; b = d; } } return b; };

  // 구역별 필지 나누기 값: lot=필지 목표 면적, depth=앞뒤로 가를 깊이, a2/a1=2차로/1차로 골목을 낼 면적, jit=골목 각도 흔들림
  const ZP = {
    core:   { lot: 1700, depth: 48, a2: 13000, a1: 1e9, jit: 0.04, set: 2.5, maxD: 42 },
    office: { lot: 2300, depth: 55, a2: 15000, a1: 1e9, jit: 0.04, set: 3, maxD: 46 },
    mixed:  { lot: 380, depth: 26, a2: 6500, a1: 2600, jit: 0.12, set: 1, maxD: 24 },
    villa:  { lot: 230, depth: 20, a2: 8000, a1: 2100, jit: 0.22, set: 0.8, maxD: 17 },
    hill:   { lot: 200, depth: 18, a2: 7000, a1: 1900, jit: 0.32, set: 0.8, maxD: 15 },
    hotel:  { lot: 3000, depth: 999, a2: 1e9, a1: 1e9, jit: 0, set: 3, maxD: 60 },
    industry: { lot: 4200, depth: 70, a2: 26000, a1: 1e9, jit: 0.03, set: 6, maxD: 62 },
  };

  // ---------- 그래프: 도로 교차점을 찾아 쪼개고, 면(블록)을 뽑는다 ----------
  function buildGraph(roads, pruneLen = 40) {
    const segs = [];
    roads.forEach((r, ri) => { for (let i = 0; i < r.pts.length - 1; i++) segs.push([ri, i]); });
    const CS = 25, cells = new Map(), ck = (i, j) => (i + 50) * 4096 + (j + 50);
    segs.forEach((s, si) => {
      const P = roads[s[0]].pts, a = P[s[1]], b = P[s[1] + 1];
      for (let i = Math.floor(Math.min(a[0], b[0]) / CS); i <= Math.floor(Math.max(a[0], b[0]) / CS); i++)
        for (let j = Math.floor(Math.min(a[1], b[1]) / CS); j <= Math.floor(Math.max(a[1], b[1]) / CS); j++) {
          const k = ck(i, j); let L = cells.get(k); if (!L) cells.set(k, L = []); L.push(si);
        }
    });
    const cuts = roads.map(() => []), seen = new Set();
    for (const L of cells.values()) for (let x = 0; x < L.length; x++) for (let y = x + 1; y < L.length; y++) {
      const key = L[x] * 100000 + L[y]; if (seen.has(key)) continue; seen.add(key);
      const s1 = segs[L[x]], s2 = segs[L[y]];
      if (s1[0] === s2[0]) { const r = roads[s1[0]], n = r.pts.length - 1, d = Math.abs(s1[1] - s2[1]); if (d <= 1 || (r.closed && d === n - 1)) continue; }
      const P1 = roads[s1[0]].pts, P2 = roads[s2[0]].pts;
      const x2 = segX(P1[s1[1]], P1[s1[1] + 1], P2[s2[1]], P2[s2[1] + 1]); if (!x2) continue;
      const p = lerp(P1[s1[1]], P1[s1[1] + 1], x2[0]);
      cuts[s1[0]].push({ i: s1[1], t: x2[0], p }); cuts[s2[0]].push({ i: s2[1], t: x2[1], p });
    }
    const nodes = [], NG = new Map(), NC = 4;
    const nodeAt = p => {
      const i = Math.floor(p[0] / NC), j = Math.floor(p[1] / NC);
      for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const n of NG.get(ck(a, b)) || []) if (dist(nodes[n].p, p) < 2.2) return n;
      const id = nodes.length; nodes.push({ id, p: p.slice() });
      const k = ck(i, j); if (!NG.has(k)) NG.set(k, []); NG.get(k).push(id);
      return id;
    };
    const edges = [];
    roads.forEach((r, ri) => {
      const C = cuts[ri].sort((a, b) => a.i - b.i || a.t - b.t), seq = [];
      let ci = 0;
      for (let i = 0; i < r.pts.length; i++) {
        seq.push({ p: r.pts[i], node: i === 0 || i === r.pts.length - 1 ? nodeAt(r.pts[i]) : -1 });
        while (ci < C.length && C[ci].i === i) { seq.push({ p: C[ci].p, node: nodeAt(C[ci].p) }); ci++; }
      }
      let cur = null;
      for (const v of seq) {
        const p = v.node >= 0 ? nodes[v.node].p : v.p;
        if (cur && dist(cur.pts[cur.pts.length - 1], p) > 0.05) cur.pts.push(p.slice());
        if (v.node >= 0) {
          if (cur && cur.a !== v.node && cur.pts.length >= 2) edges.push({ a: cur.a, b: v.node, pts: cur.pts, ri, alive: true });
          cur = { a: v.node, pts: [p.slice()] };
        }
      }
    });
    // 바깥으로 삐져나간 꼬리, 짧은 막다른 꼬리(교차로를 지나친 연장분) 정리
    const outP = p => p[0] < -0.5 || p[0] > W + 0.5 || p[1] < -0.5 || p[1] > H + 0.5;
    for (const e of edges) if (e.pts.some(outP)) e.alive = false;
    const deg = new Array(nodes.length).fill(0);
    let ch = true;
    while (ch) {
      ch = false; deg.fill(0);
      for (const e of edges) if (e.alive) { deg[e.a]++; deg[e.b]++; }
      for (const e of edges) if (e.alive && (deg[e.a] === 1 || deg[e.b] === 1) && plLen(e.pts) < pruneLen) { e.alive = false; ch = true; }
    }
    for (const e of edges) e.len = plLen(e.pts);
    return { nodes, edges, deg };
  }

  function faces(G, roads) {
    const outs = G.nodes.map(() => []), half = [];
    G.edges.forEach((e, ei) => {
      if (!e.alive) return;
      const h1 = { ei, from: e.a, to: e.b, pts: e.pts }, h2 = { ei, from: e.b, to: e.a, pts: e.pts.slice().reverse() };
      h1.twin = h2; h2.twin = h1;
      for (const h of [h1, h2]) {
        const p0 = h.pts[0]; let q = h.pts[1];
        for (const pp of h.pts) if (dist(pp, p0) > 3) { q = pp; break; }
        h.ang = Math.atan2(q[1] - p0[1], q[0] - p0[0]);
        outs[h.from].push(h); half.push(h);
      }
    });
    outs.forEach(L => { L.sort((a, b) => a.ang - b.ang); L.forEach((h, i) => { h.idx = i; }); });
    const F = [];
    for (const h0 of half) {
      if (h0.done) continue;
      const cyc = []; let h = h0, g = 0;
      while (!h.done && g++ < 50000) { h.done = true; cyc.push(h); const L = outs[h.to]; h = L[(h.twin.idx - 1 + L.length) % L.length]; }
      if (h !== h0) continue;
      const Q = [];
      for (const hh of cyc) { const off = OFF(roads[G.edges[hh.ei].ri].t); for (let i = 0; i < hh.pts.length - 1; i++) Q.push({ p: hh.pts[i], f: off }); }
      F.push(Q);
    }
    // 바깥 면 = 넓이 절댓값이 가장 큰 것, 그와 반대 부호가 블록
    const A = F.map(Q => area(Q.map(q => q.p)));
    let oi = 0; A.forEach((a, i) => { if (Math.abs(a) > Math.abs(A[oi])) oi = i; });
    const sgn = Math.sign(A[oi]), res = [];
    F.forEach((Q, i) => {
      if (i === oi || Math.sign(A[i]) === sgn || Math.abs(A[i]) < 200) return;
      if (A[i] < 0) { const n = Q.length; Q = Q.map((_, k) => ({ p: Q[(n - k) % n].p, f: Q[(n - k - 1 + n) % n].f })); }
      res.push(cleanPoly(Q));
    });
    return res;
  }
  // 같은 점 반복·막다른 길 가시 제거
  function cleanPoly(Q) {
    let ch = true;
    while (ch && Q.length > 3) {
      ch = false;
      for (let i = 0; i < Q.length; i++) {
        const n = Q.length, a = Q[(i - 1 + n) % n], b = Q[i], c = Q[(i + 1) % n];
        if (dist(b.p, c.p) < 0.3) { b.f = c.f; Q.splice((i + 1) % n, 1); ch = true; break; }
        if (dist(a.p, c.p) < 0.5) { a.f = c.f; const i1 = (i + 1) % n; if (i1 > i) Q.splice(i, 2); else { Q.splice(i, 1); Q.splice(0, 1); } ch = true; break; }
      }
    }
    return Q;
  }

  // 가장자리마다 다른 폭으로 안쪽으로 밀기 (Q: [{p,f}], offs: 숫자 또는 가장자리별 배열)
  function insetPoly(Q, offs) {
    const n = Q.length, L = [];
    for (let k = 0; k < n; k++) {
      const a = Q[k].p, b = Q[(k + 1) % n].p, dir = nrm(sub(b, a)), nn = perp(dir), d = typeof offs === 'number' ? offs : offs[k];
      L.push({ o: add(a, mul(nn, d)), dir, nn, d });
    }
    let out = [];
    for (let k = 0; k < n; k++) {
      const A = L[(k - 1 + n) % n], B = L[k], den = crs(A.dir, B.dir), P = Q[k].p;
      let q;
      if (Math.abs(den) < 0.06) {
        const s = add(A.nn, B.nn);
        q = len(s) > 0.3 ? add(P, mul(nrm(s), (A.d + B.d) / 2)) : add(P, mul(B.nn, B.d));
      } else {
        const t = crs(sub(B.o, A.o), B.dir) / den; q = add(A.o, mul(A.dir, t));
        const lim = Math.max(Math.abs(A.d), Math.abs(B.d)) * 2.5 + 1.5, m = dist(q, P);
        if (m > lim) q = add(P, mul(nrm(sub(q, P)), lim));
      }
      out.push({ p: q, f: Q[k].f });
    }
    return untangle(out);
  }
  // 안으로 밀다 생긴 작은 꼬임(나비 모양) 풀기
  function untangle(Q) {
    for (let guard = 0; guard < 80; guard++) {
      const n = Q.length; if (n < 4) return Q;
      let hit = null;
      for (let i = 0; i < n && !hit; i++) for (let k = 2; k <= Math.floor(n / 2); k++) {
        const j = (i + k) % n; if ((j + 1) % n === i) continue;
        const x = segX(Q[i].p, Q[(i + 1) % n].p, Q[j].p, Q[(j + 1) % n].p);
        if (x) { hit = { i, k, j, q: lerp(Q[i].p, Q[(i + 1) % n].p, x[0]) }; break; }
      }
      if (!hit) return Q;
      const R = [];
      for (let m = 0; m < n; m++) R.push(Q[(hit.i + m) % n]);   // i 가 0번이 되게 돌림
      Q = [R[0], { p: hit.q, f: R[hit.k].f }, ...R.slice(hit.k + 1)];
    }
    return Q;
  }
  // 반평면으로 자르기 (dot(p-c,n) >= 0 쪽 남김), 잘린 면의 가장자리 표시 = fcut
  function clipHalf(Q, c, n, fcut) {
    const out = [];
    for (let i = 0, m = Q.length; i < m; i++) {
      const A = Q[i], B = Q[(i + 1) % m], da = dot(sub(A.p, c), n), db = dot(sub(B.p, c), n);
      if (da >= 0) {
        out.push({ p: A.p, f: A.f });
        if (db < 0) out.push({ p: lerp(A.p, B.p, da / (da - db)), f: fcut });
      } else if (db >= 0) out.push({ p: lerp(A.p, B.p, da / (da - db)), f: A.f });
    }
    return out;
  }
  function simplify(P, minAng = 0.16) {
    const Q = P.slice(); let ch = true;
    while (ch && Q.length > 3) {
      ch = false;
      for (let i = 0; i < Q.length; i++) {
        const n = Q.length, a = Q[(i - 1 + n) % n], b = Q[i], c = Q[(i + 1) % n];
        if (dist(a, b) < 1.0 || (Math.abs(crs(nrm(sub(b, a)), nrm(sub(c, b)))) < Math.sin(minAng) && dot(sub(b, a), sub(c, b)) > 0)) { Q.splice(i, 1); ch = true; break; }
      }
    }
    return Q;
  }
  function toQuad(P) {
    const Q = simplify(P);
    while (Q.length > 4) {
      let mi = 0, ma = 1e18;
      for (let i = 0; i < Q.length; i++) {
        const n = Q.length, a = Q[(i - 1 + n) % n], b = Q[i], c = Q[(i + 1) % n];
        const A = Math.abs(crs(sub(b, a), sub(c, a))) / 2;
        if (A < ma) { ma = A; mi = i; }
      }
      Q.splice(mi, 1);
    }
    return Q;
  }

  // ======================================================================
  function generate(seed = 7) {
    let Rf = mulberry((seed | 0) * 9973 + 17);
    const R = () => Rf();
    // 블록(위치)마다 난수를 다시 심는다 — 땅을 넓혀도 원래 블록의 필지·건물은 그대로 나오게
    const reseed = (p, k = 0) => { Rf = mulberry(((seed | 0) * 9973 + Math.round(p[0] * 10) * 73856093 ^ Math.round(p[1] * 10) * 19349663 ^ k * 83492791) | 0); };
    const rr = (a, b) => a + (b - a) * R(), ri = (a, b) => Math.floor(rr(a, b + 1)), chance = p => R() < p;
    const pickW = list => { let s = 0; for (const x of list) s += x[0]; let r = R() * s; for (const x of list) { r -= x[0]; if (r <= 0) return x[1]; } return list[list.length - 1][1]; };

    // ---- 1. 도로 골격 ----
    const roads = [];
    const addRoad = (name, t, pts, o = {}) => { const r = Object.assign({ id: roads.length, name, t, pts }, o); roads.push(r); return r; };
    // 언덕 순환로(R1)에 붙는 길: 끝점을 순환로 위로 옮기고, 순환로와 직각으로 만나도록 바깥쪽 10m 자리에 점을 하나 더 둔다
    const R1 = ring(900, 215, 150, 125, 0.045, 0.7), R1C = [900, 215];
    const snapR1 = c => {
      c = c.map(p => p.slice());
      for (const end of [0, 1]) {
        const i = end ? c.length - 1 : 0, p = c[i];
        let best = null, bd = 25;
        for (let k = 0; k < R1.length - 1; k++) { const a = R1[k], b = R1[k + 1], d = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), d) / dot(d, d))), q = add(a, mul(d, t)), dd = dist(p, q); if (dd < bd) { bd = dd; best = q; } }
        if (!best) continue;
        const out = dist(p, R1C) >= dist(best, R1C) ? 1 : -1, rad = mul(nrm(sub(best, R1C)), out);
        const q2 = add(best, mul(rad, 10));
        if (end) { c[i] = best; if (dist(c[i - 1], best) > 15) c.splice(i, 0, q2); }
        else { c[0] = best; if (dist(c[1], best) > 15) c.splice(1, 0, q2); }
      }
      return c;
    };
    for (const d of ROADS) addRoad(d[0], d[1], smooth(d[0].startsWith('달빛') || d[0].startsWith('언덕') || d[0] === '별빛로' || d[0] === '동문길' ? snapR1(d[2]) : d[2], 6));
    addRoad('은하천북로', 'road', offsetPl(STREAM, -50));
    addRoad('은하천남로', 'art', offsetPl(STREAM, 50));
    addRoad('달빛순환로', 'road', R1, { closed: true });
    addRoad('별빛길', 'alley2', ring(905, 210, 72, 56, 0.05, 2.1), { closed: true });
    [-0.7, 0.75, 2.25, 3.95].forEach((a, i) => {
      const p1 = ringPt(900, 215, 150, 125, 0.045, 0.7, a), p2 = ringPt(905, 210, 72, 56, 0.05, 2.1, a + 0.2);
      const m = add(lerp(p1, p2, 0.5), mul(perp(nrm(sub(p2, p1))), 10 * (i % 2 ? 1 : -1)));
      addRoad('언덕' + (i + 1) + '길', 'alley2', smooth([p1, m, p2], 6));
    });
    // 끝을 12m 늘려서 맞닿는 도로와 확실히 교차시킨다 (남는 꼬리는 그래프에서 잘라냄)
    for (const r of roads) if (!r.closed) {
      const p = r.pts, n = p.length;
      const s = add(p[0], mul(nrm(sub(p[0], p[1])), 12)), e = add(p[n - 1], mul(nrm(sub(p[n - 1], p[n - 2])), 12));
      p.unshift(s); p.push(e);
    }
    addRoad('', 'frame', [[0, 0], [W, 0], [W, H], [0, H], [0, 0]], { closed: true, virtual: true });

    const G = buildGraph(roads);
    const blocksRaw = faces(G, roads);
    const b1 = roads.find(r => r.name === '은하대로');
    const distB1 = p => { let m = 1e9; for (let i = 0; i < b1.pts.length - 1; i++) m = Math.min(m, segPt(p, b1.pts[i], b1.pts[i + 1])); return m; };

    function zoneOf(c) {
      const sd = streamSD(c);
      if (Math.abs(sd) < 47) return 'stream';
      if (((c[0] - 905) / 76) ** 2 + ((c[1] - 210) / 60) ** 2 < 1) return 'park';
      if (dist(c, [HILL_B.x, HILL_B.z]) < 72 && c[1] > 880) return 'park';
      if (c[0] > 1180 || c[1] > 1000) {   // 넓힌 땅
        if (sd < 0) return c[1] < 300 ? 'hill' : distB1(c) < 110 ? 'office' : 'mixed';
        if (c[0] > 1520) return 'industry';
        if (c[1] > 1185) return c[0] > 1180 || c[1] < 1240 ? 'mixed' : 'villa';
        return c[0] < 258 ? 'villa' : 'apt';
      }
      if (sd > 0 && c[0] > 252) return 'apt';
      const ec = ((c[0] - 480) / 250) ** 2 + ((c[1] - 335) / 185) ** 2;
      if (sd < 0 && ec < 1) return 'core';
      if (((c[0] - 900) / 205) ** 2 + ((c[1] - 215) / 180) ** 2 < 1) return 'hill';
      if (c[0] > 715 && sd < 0 && c[1] > 370) return distB1(c) < 110 ? 'office' : 'mixed';
      if (ec < 1.8 && sd < 0) return 'mixed';
      return 'villa';
    }

    // ---- 2. 블록 → 구역 ----
    const blocks = [];
    for (const F of blocksRaw) {
      const Q = insetPoly(F, F.map(q => q.f));
      const P = Q.map(q => q.p), A = area(P);
      if (A < 150) continue;
      const c = centroid(P);
      let zone = zoneOf(c), name = '', ovr = null;
      for (const o of OVR) if (inside(o.p, P)) { ovr = o; zone = o.z; name = o.name || ''; }
      blocks.push({ id: blocks.length, Q, P, area: A, c, zone, name, dist: districtOf(c).name });
    }

    const buildings = [], lots = [], yards = [], alleys = [], complexes = [], parks = [], plazas = [], fields = [], pieces = [], lawns = [], depots = [];
    const alleyNo = {};
    const addB = (poly, use, floors, o = {}) => { const b = Object.assign({ id: buildings.length, poly, use, floors, c: centroid(poly) }, o); buildings.push(b); return b; };

    // ---- 3. 필지 나누기 (골목길이 여기서 생긴다) ----
    // pc: 골목으로 둘러싸인 한 덩어리(보도 판) 기록. 골목으로 다시 갈라지면 두 조각이 새 덩어리가 된다
    function subdivide(Q, zp, blk, depth, pc) {
      if (pc === undefined) { pc = { Q, blk, alive: true }; pieces.push(pc); }
      const P = Q.map(q => q.p), A = area(P);
      if (A < 30) return;
      if (A < zp.lot * rr(0.6, 1.4) || depth > 16) { lots.push({ Q, zone: blk.zone, blk }); return; }
      const o = obb(P); if (!o) return;
      const Lu = o.u1 - o.u0, Wv = o.v1 - o.v0;
      let axis, lo, hi;
      if (Wv > zp.depth * 1.6) { axis = o.v; lo = o.v0; hi = o.v1; } else { axis = o.u; lo = o.u0; hi = o.u1; }
      const s = lo + (hi - lo) * (0.5 + (R() - 0.5) * 0.24);
      const cu = axis === o.u ? s : (o.u0 + o.u1) / 2, cv = axis === o.v ? s : (o.v0 + o.v1) / 2;
      const c = fromUV(o.u, o.v, cu, cv);
      const n = nrm(rot(axis, (R() - 0.5) * zp.jit));
      let g = null;
      if (A > zp.a2) g = 'alley2'; else if (A > zp.a1) g = 'alley1';
      if (g && pc) {
        // 자르는 선이 다각형 안을 지나는 구간 (가장 긴 것) = 골목 중심선
        const t = perp(n), X = [];
        for (let i = 0, m = Q.length; i < m; i++) {
          const a = Q[i], b = Q[(i + 1) % m], da = dot(sub(a.p, c), n), db = dot(sub(b.p, c), n);
          if ((da >= 0) !== (db >= 0)) { const p = lerp(a.p, b.p, da / (da - db)); X.push({ s: dot(sub(p, c), t), p, f: a.f }); }
        }
        X.sort((a, b) => a.s - b.s);
        let best = null;
        for (let i = 0; i + 1 < X.length; i += 2) if (!best || X[i + 1].s - X[i].s > best[1].s - best[0].s) best = [X[i], X[i + 1]];
        if (best && best[1].s - best[0].s > 20) {
          const hw = RT[g].w / 2 + RT[g].sw;
          const left = clipHalf(Q, add(c, mul(n, hw)), n, hw), right = clipHalf(Q, sub(c, mul(n, hw)), mul(n, -1), hw);
          // 선이 다각형을 여러 번 지나면(굽은 블록) 지나는 구간마다 골목 틈이 생긴다 → 구간마다 골목 기록
          const pre = blk.dist.replace('동', '');
          alleyNo[pre] = (alleyNo[pre] || 0) + 1;
          const ow = g === 'alley1' && chance(0.6) ? (chance(0.5) ? 1 : -1) : 0;
          for (let i = 0; i + 1 < X.length; i += 2) {
            if (X[i + 1].s - X[i].s < 3) continue;
            const pa = sub(X[i].p, mul(t, X[i].f + 0.3)), pb = add(X[i + 1].p, mul(t, X[i + 1].f + 0.3));
            alleys.push({ name: `${pre} ${alleyNo[pre]}길`, t: g, pts: [pa, pb], oneway: ow, zone: blk.zone });
          }
          pc.alive = false;
          if (left.length >= 3) subdivide(left, zp, blk, depth + 1);
          if (right.length >= 3) subdivide(right, zp, blk, depth + 1);
          return;
        }
      }
      const left = clipHalf(Q, c, n, 0), right = clipHalf(Q, c, mul(n, -1), 0);
      if (left.length < 3 || right.length < 3 || area(left.map(q => q.p)) < 15 || area(right.map(q => q.p)) < 15) { lots.push({ Q, zone: blk.zone, blk }); return; }
      subdivide(left, zp, blk, depth + 1, null); subdivide(right, zp, blk, depth + 1, null);
    }

    // 필지 → 건물 (가장 넓은 길 쪽을 정면으로, 깊이 제한, 사각형으로 단순화)
    function lotBuilding(lot, zp) {
      const Q = lot.Q, n = Q.length;
      let fi = -1, fs = 0, fmax = 0;
      for (let k = 0; k < n; k++) {
        const f = Q[k].f; if (f <= 0) continue;
        const L = dist(Q[k].p, Q[(k + 1) % n].p); if (L < 3) continue;
        fmax = Math.max(fmax, f);
        const sc = L * (1 + f / 6); if (sc > fs) { fs = sc; fi = k; }
      }
      let I = insetPoly(Q, zp.set);
      if (fi >= 0) {
        const a = Q[fi].p, b = Q[(fi + 1) % n].p, nIn = perp(nrm(sub(b, a)));
        const dmax = zp.maxD * rr(0.8, 1.15);
        I = clipHalf(I, add(a, mul(nIn, dmax)), mul(nIn, -1), 0);
      }
      if (I.length < 3) return null;
      const P = toQuad(I.map(q => q.p));
      if (P.length < 3 || area(P) < 35) return null;
      const o = obb(P); if (!o || o.v1 - o.v0 < 5.5) return null;
      // 이상한 모양 거르기: 오목하거나, 26°보다 뾰족한 모서리, 바닥이 외접 사각형의 55% 미만(쐐기·삼각형)
      for (let i = 0; i < P.length; i++) {
        const a = P[(i - 1 + P.length) % P.length], b = P[i], c = P[(i + 1) % P.length], v1 = sub(b, a), v2 = sub(c, b);
        if (crs(v1, v2) < -1e-6) return null;
        if (Math.acos(Math.max(-1, Math.min(1, -dot(v1, v2) / (len(v1) * len(v2) || 1)))) < 0.45) return null;
      }
      if (area(P) < 0.55 * (o.u1 - o.u0) * (o.v1 - o.v0)) return null;
      const front = fi >= 0 ? { a: Q[fi].p, b: Q[(fi + 1) % n].p } : null;
      return { P, fmax, front };
    }

    function useFor(zone, fmax, areaB) {
      const big = fmax >= 10, mid = fmax >= 7;
      switch (zone) {
        case 'core':
          if (big) return pickW([[55, ['오피스', ri(18, 42)]], [30, ['상업', ri(6, 14)]], [15, ['오피스텔', ri(15, 25)]]]);
          return pickW([[55, ['상업', ri(4, 10)]], [27, ['오피스텔', ri(10, 18)]], [18, ['오피스', ri(10, 20)]]]);
        case 'office':
          if (big) return pickW([[50, ['주상복합', ri(28, 49)]], [30, ['오피스', ri(15, 30)]], [20, ['오피스텔', ri(15, 25)]]]);
          return pickW([[45, ['오피스텔', ri(10, 20)]], [30, ['상가주택', ri(4, 5)]], [25, ['상업', ri(3, 7)]]]);
        case 'mixed':
          if (big) return pickW([[45, ['상업', ri(5, 10)]], [25, ['오피스텔', ri(10, 16)]], [30, ['근린상가', ri(3, 6)]]]);
          return pickW([[34, ['상가주택', ri(4, 5)]], [34, ['근린상가', ri(2, 5)]], [22, ['빌라', ri(4, 5)]], [10, ['오피스텔', ri(8, 12)]]]);
        case 'hill':
          if (mid) return pickW([[40, ['상가주택', ri(3, 4)]], [30, ['근린상가', ri(2, 3)]], [30, ['빌라', ri(3, 4)]]]);
          return pickW([[46, ['빌라', ri(3, 4)]], [36, ['단독주택', ri(1, 2)]], [15, ['연립주택', 3]], [3, ['교회', 3]]]);
        case 'industry':
          return pickW([[55, ['물류창고', ri(1, 3)]], [35, ['공장', ri(1, 3)]], [10, ['오피스', ri(3, 6)]]]);
        default:   // villa
          if (mid) return pickW([[45, ['상가주택', ri(4, 5)]], [35, ['근린상가', ri(2, 4)]], [20, ['빌라', ri(4, 5)]]]);
          return pickW([[62, ['빌라', ri(4, 5)]], [16, ['연립주택', ri(3, 4)]], [14, ['단독주택', 2]], [5, ['상가주택', 4]], [3, ['교회', ri(2, 4)]]]);
      }
    }

    // ---- 4. 아파트 단지 ----
    function sidesOf(F) {
      const FP = F.map(q => q.p), n = F.length, S = [];
      let cur = null;
      for (let k = 0; k < n; k++) {
        const a = FP[k], b = FP[(k + 1) % n], f = F[k].f, d = nrm(sub(b, a)), L = dist(a, b);
        if (cur && cur.f === f && dot(cur.d0, d) > 0.8) { cur.pts.push(b); cur.len += L; } else { cur = { f, d0: d, pts: [a, b], len: L }; S.push(cur); }
      }
      return S;
    }
    function makeComplex(blk, name, old, brand) {
      const F = insetPoly(blk.Q, 3), FP = F.map(q => q.p);
      if (FP.length < 3 || area(FP) < 5000) return false;
      const S = sidesOf(F).filter(s => s.f > 0 && s.len > 40).sort((a, b) => b.f - a.f || b.len - a.len);
      if (!S.length) return false;
      // 출입구: 단지 크기에 따라 2~4곳. 큰길 쪽 면부터 한 면에 하나씩, 긴 면은 두 개까지 (서로 70m 이상 떨어지게)
      const A0 = area(FP), nG = A0 < 15000 ? 2 : A0 < 32000 ? 3 : 4;
      const gateOf = (s, t) => { const g = alongPl(s.pts, s.len * t); return { x: g.p[0], z: g.p[1], d: g.d, in: perp(g.d), side: s }; };
      const gates = [], cnt = new Map();
      const far = (g, m) => gates.every(o => dist([o.x, o.z], [g.x, g.z]) >= m);
      const minD = g => Math.min(...gates.map(o => dist([o.x, o.z], [g.x, g.z])));
      for (const s of S) { if (gates.length >= nG) break; const g = gateOf(s, rr(0.42, 0.58)); if (far(g, 70)) { gates.push(g); cnt.set(s, 1); } }
      for (const m of [70, 50]) for (const s of S) {
        if (gates.length >= nG && gates.length >= 2) break;
        if (cnt.get(s) !== 1 || s.len < 100) continue;
        const g = [0.16, 0.84].map(t => gateOf(s, t)).filter(q => far(q, m)).sort((a, b) => minD(b) - minD(a))[0];
        if (g) { gates.push(g); cnt.set(s, 2); }
      }
      if (gates.length < 2) return false;
      const used = new Set();
      gates.forEach((g, i) => {
        const ox = -g.in[0], oz = -g.in[1];
        let nm = i === 0 ? '정문' : Math.abs(ox) > Math.abs(oz) ? (ox > 0 ? '동문' : '서문') : (oz > 0 ? '남문' : '북문');
        if (used.has(nm)) nm = nm[0] + '쪽문';
        if (used.has(nm)) nm = nm + '2';
        used.add(nm); g.kind = nm; g.main = i === 0; delete g.side;
      });
      const loop = insetPoly(F, 6).map(q => q.p);
      const reserved = [], cx = { name, fence: FP, gates, loop, towers: [], old, brand, area: area(FP), blk: blk.id };
      // 정문 옆 단지 상가, 가운데 광장
      const g0 = gates[0], pIn = (p, m) => inside(p, FP) && polyDist(p, FP) >= m;
      for (const sgn of [1, -1]) {
        const c0 = add(add([g0.x, g0.z], mul(g0.in, 15)), mul(g0.d, 26 * sgn));
        const r4 = rectUV(g0.d, g0.in, dot(c0, g0.d), dot(c0, g0.in), 30, 12);
        if (r4.every(p => pIn(p, 7))) { reserved.push(r4); cx.shop = addB(r4, '단지상가', 2, { name: name + ' 상가', cplx: name }).id; break; }
      }
      const cc = centroid(FP);
      if (!old && pIn(cc, 30)) { const r = 13; const pl = rectUV([1, 0], [0, 1], cc[0], cc[1], r * 2, r * 2); reserved.push(pl); cx.plaza = { x: cc[0], z: cc[1], r }; }
      // 동 배치: 남향 (판상형 줄 + 타워형 섞음)
      const o = obb(FP); let u = o.u, v = o.v;
      if (Math.abs(v[0]) > Math.abs(u[0])) { const t = u; u = v; v = t; }
      if (u[0] < 0) u = mul(u, -1);
      v = perp(u); if (v[1] < 0) v = mul(v, -1);
      const pr = project(FP, u, v);
      const slabL = old ? rr(44, 58) : rr(40, 52), slabD = old ? 11 : 14, rowG = old ? rr(28, 32) : rr(34, 39), colG = rr(12, 18);
      const mix = !old && chance(0.6);
      const ok = r4 => r4.every(p => pIn(p, 8)) && !reserved.some(x => overlap(x, r4)) && !cx.towers.some(t => overlap(buildings[t].poly, r4));
      // 줄마다 서쪽부터 2m씩 밀며 들어가는 자리에 채움 (판상형이 안 들어가면 짧은 동)
      let row = 0;
      for (let cv = pr.v0 + 16; cv <= pr.v1 - 10; cv += rowG, row++) {
        const isT = mix && row % 2 === 1;
        const L = isT ? 24 : slabL, D = isT ? 24 : slabD, gap = isT ? rr(14, 20) : colG;
        let cu = pr.u0 + 8 + (row % 2) * rr(4, 14);
        while (cu < pr.u1 - 8) {
          let placed = false;
          for (const k of isT ? [1] : [1, 0.7, 0.5]) {
            const Lk = L * k, r4 = rectUV(u, v, cu + Lk / 2, cv, Lk, D);
            if (ok(r4)) {
              const fl = old ? ri(12, 15) : isT ? ri(27, 39) : ri(18, 29);
              cx.towers.push(addB(r4, '아파트', fl, { cplx: name, row, cu }).id);
              cu += Lk + gap; placed = true; break;
            }
          }
          if (!placed) cu += 2;
        }
      }
      // 놀이터: 아파트 한 동 크기. 빈자리 중 단지 가운데에 가까운 곳, 없으면 가운데 동 하나를 놀이터로 바꾼다
      {
        const PW = 26, PD = 18, cands = [];
        for (let cv = pr.v0 + 14; cv <= pr.v1 - 14; cv += 5) for (let cu = pr.u0 + 14; cu <= pr.u1 - 14; cu += 5) {
          const r4 = rectUV(u, v, cu, cv, PW, PD);
          if (r4.every(p => pIn(p, 8)) && !reserved.some(x => overlap(x, r4)) && !cx.towers.some(t => overlap(buildings[t].poly, r4))) cands.push({ r4, d: dist(centroid(r4), cc) });
        }
        cands.sort((a, b) => a.d - b.d);
        if (cands.length) cx.playground = cands[0].r4;
        else if (cx.towers.length > 2) {
          const ti = cx.towers.slice().sort((a, b) => dist(buildings[a].c, cc) - dist(buildings[b].c, cc))[0], tb = buildings[ti];
          tb.dead = true; cx.towers = cx.towers.filter(t => t !== ti);
          cx.playground = rectUV(u, v, dot(tb.c, u), dot(tb.c, v), PW, PD);
        }
      }
      if (cx.towers.length < 2) { for (const t of cx.towers) buildings[t].dead = true; if (cx.shop !== undefined) buildings[cx.shop].dead = true; return false; }
      // 동 번호: 북→남, 서→동
      cx.towers.slice().sort((a, b) => buildings[a].row - buildings[b].row || buildings[a].cu - buildings[b].cu)
        .forEach((t, i) => { buildings[t].dong = (Math.floor(i / 9) + 1) * 100 + (i % 9) + 1; buildings[t].name = `${name} ${buildings[t].dong}동`; });
      complexes.push(cx);
      return true;
    }
    // 학교: 본관(길게) + 강당(별관) + 운동장. 본관이 안 들어가면 크기·자리를 바꿔 가며 찾는다
    function makeSchool(blk) {
      const F = insetPoly(blk.Q, 3), FP = F.map(q => q.p);
      const o = obb(FP), pr = project(FP, o.u, o.v), W2 = pr.u1 - pr.u0, D2 = pr.v1 - pr.v0;
      const pIn = (p, m) => inside(p, FP) && polyDist(p, FP) >= m;
      const cu = (pr.u0 + pr.u1) / 2;
      let main = null;
      for (const L of [80, 66, 54, 44, 36]) {
        for (const cv of [pr.v0 + 16, pr.v1 - 16, pr.v0 + 24, pr.v1 - 24, (pr.v0 + pr.v1) / 2]) {
          for (const du of [0, -12, 12, -24, 24]) {
            const r = rectUV(o.u, o.v, cu + du, cv, Math.min(L, W2 - 12), 15);
            if (r.every(p => pIn(p, 4))) { main = { r, cv, du }; break; }
          }
          if (main) break;
        }
        if (main) break;
      }
      if (!main) main = { r: rectUV(o.u, o.v, cu, (pr.v0 + pr.v1) / 2, Math.min(40, W2 * 0.5), Math.min(14, D2 * 0.3)), cv: (pr.v0 + pr.v1) / 2, du: 0 };
      addB(main.r, '학교', 4, { name: blk.name });
      // 운동장: 본관 반대쪽 넓은 곳
      const side = main.cv < (pr.v0 + pr.v1) / 2 ? 1 : -1, far = side > 0 ? pr.v1 : pr.v0, fv = (main.cv + side * 12 + far) / 2;
      const fl = Math.min(90, W2 - 30), fw = Math.min(60, Math.abs(far - main.cv) - 30);
      if (fw > 18) {
        const fd = rectUV(o.u, o.v, cu, fv, fl, fw);
        if (fd.every(p => pIn(p, 3))) fields.push({ poly: fd, name: blk.name + ' 운동장' });
      }
      // 강당: 본관 옆 빈자리
      for (const du of [1, -1]) {
        const r = rectUV(o.u, o.v, cu + main.du + du * (Math.min(80, W2 - 12) / 2 + 16), main.cv, 22, 18);
        if (r.every(p => pIn(p, 4)) && !overlap(r, main.r) && !fields.some(f => overlap(f.poly, r))) { addB(r, '학교', 2, { name: blk.name + ' 강당' }); break; }
      }
      complexes.push({ name: blk.name, fence: FP, gates: [], loop: null, towers: [], school: true, area: area(FP), blk: blk.id });
    }

    // 넓은 블록 가운데 사각 건물 (블록 긴 축 방향). 안 들어가면 줄여 가며 찾는다
    function centerRect(blk, L, D, du = 0, dv = 0, margin = 6) {
      const F = insetPoly(blk.Q, 3).map(q => q.p), o = obb(F), pr = project(F, o.u, o.v);
      const cu = (pr.u0 + pr.u1) / 2 + du, cv = (pr.v0 + pr.v1) / 2 + dv;
      for (let k = 1; k > 0.45; k -= 0.1) {
        const r = rectUV(o.u, o.v, cu, cv, L * k, D * Math.min(1, k + 0.2));
        if (r.every(p => inside(p, F) && polyDist(p, F) >= margin)) return r;
      }
      return null;
    }
    // 대학 캠퍼스: 가운데 잔디광장 + 본관·도서관 + 강의동 격자 + 대운동장
    function makeCampus(blk) {
      const F = insetPoly(blk.Q, 4).map(q => q.p), o = obb(F), pr = project(F, o.u, o.v);
      const pIn = (p, m) => inside(p, F) && polyDist(p, F) >= m, res = [];
      const ok = r => r.every(p => pIn(p, 6)) && !res.some(x => overlap(x, r));
      const cu = (pr.u0 + pr.u1) / 2, cv = (pr.v0 + pr.v1) / 2;
      const quad = rectUV(o.u, o.v, cu - 30, cv, 92, 62);
      if (ok(quad)) { res.push(quad); lawns.push({ poly: quad, name: blk.name + ' 잔디광장' }); }
      const fd = rectUV(o.u, o.v, pr.u1 - 62, cv, 96, 60);
      if (ok(fd)) { res.push(fd); fields.push({ poly: fd, name: blk.name + ' 대운동장' }); }
      const NM = ['본관', '중앙도서관', '공학관', '인문관', '자연과학관', '경영관', '학생회관', '예술관', '사범관', '법학관', '국제관', '정보관', '생명과학관', '대학원관', '사회과학관', '음악관', '디자인관', '체육관', '산학협력관', '박물관'];
      let k = 0;
      const place = (r, fl, nm) => { if (!ok(r)) return false; res.push(r); addB(r, '대학', fl, { name: blk.name + ' ' + (nm || NM[k % NM.length]) }); if (!nm) k++; return true; };
      place(rectUV(o.u, o.v, cu - 30, cv - 46, 64, 18), 7);
      place(rectUV(o.u, o.v, cu - 30, cv + 52, 36, 30), 5);
      let dorm = 0;
      for (let v = pr.v0 + 15; v <= pr.v1 - 15; v += 42) for (let u = pr.u0 + 28; u <= pr.u1 - 28; u += 62) {
        if (dorm < 2 && v > cv + 60 && u > cu + 20 && place(rectUV(o.u, o.v, u, v, 46, 16), 12, '생활관(기숙사) ' + 'AB'[dorm])) { dorm++; continue; }
        place(rectUV(o.u, o.v, u, v, 44, 17), ri(4, 8));
      }
    }

    // ---- 5. 블록별 처리 ----
    const aptBlocks = [];
    for (const blk of blocks) {
      const z = blk.zone;
      if (z === 'stream') continue;
      reseed(blk.c);
      if (z === 'campus') { makeCampus(blk); continue; }
      if (z === 'civic' || z === 'hospital') {
        plazas.push({ poly: insetPoly(blk.Q, 1).map(q => q.p), name: blk.name + ' 광장' });
        const civ = z === 'civic', main = centerRect(blk, civ ? 62 : 74, civ ? 22 : 26, 0, -10);
        if (main) addB(main, civ ? '시청' : '병원', civ ? 13 : 15, { name: blk.name, special: true });
        const sub = centerRect(blk, 32, 18, civ ? -14 : 18, 28);
        if (sub && (!main || !overlap(main, sub))) addB(sub, civ ? '시청' : '병원', 4, { name: civ ? '은하시의회' : blk.name + ' 응급의료센터', special: true });
        continue;
      }
      if (z === 'stadium') {
        plazas.push({ poly: insetPoly(blk.Q, 1).map(q => q.p), name: blk.name + ' 광장' });
        const F = insetPoly(blk.Q, 3).map(q => q.p), o = obb(F), pr = project(F, o.u, o.v), cu = (pr.u0 + pr.u1) / 2, cv = (pr.v0 + pr.v1) / 2;
        const rx = Math.min(80, (pr.u1 - pr.u0) / 2 - 36), rz = Math.min(62, (pr.v1 - pr.v0) / 2 - 32);
        if (rx > 30 && rz > 24) {
          const ov = []; for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2; ov.push(fromUV(o.u, o.v, cu - 20 + rx * Math.cos(a), cv + rz * Math.sin(a))); }
          if (area(ov) < 0) ov.reverse();
          addB(ov, '경기장', 7, { name: blk.name, special: true });
          const gym = rectUV(o.u, o.v, cu - 20 + rx + 40, cv, 40, 30);
          if (gym.every(p => inside(p, F) && polyDist(p, F) >= 5)) addB(gym, '경기장', 4, { name: '은하 실내체육관', special: true });
        }
        continue;
      }
      if (z === 'depot') {
        const F = insetPoly(blk.Q, 2).map(q => q.p), o = obb(F), pr = project(F, o.u, o.v), cv = (pr.v0 + pr.v1) / 2;
        const off = rectUV(o.u, o.v, pr.u0 + 20, cv, 26, 13);
        if (off.every(p => inside(p, F) && polyDist(p, F) >= 3)) addB(off, '차고지', 2, { name: blk.name + ' 사무소' });
        depots.push({ poly: F, name: blk.name, u: o.u, v: o.v, u0: pr.u0 + 40, u1: pr.u1 - 8, v0: pr.v0 + 7, v1: pr.v1 - 7 });
        continue;
      }
      if (z === 'park') { parks.push({ poly: blk.P, name: blk.name || (blk.c[1] > 700 ? '솔뫼공원' : '별빛언덕공원') }); continue; }
      if (z === 'apt' || z === 'aptOld') { aptBlocks.push(blk); continue; }
      if (z === 'school') { makeSchool(blk); continue; }
      if (z === 'dept' || z === 'mall') {
        const P = simplify(insetPoly(blk.Q, z === 'dept' ? 3 : 4).map(q => q.p), 0.12);
        addB(P, z === 'dept' ? '백화점' : '쇼핑몰', z === 'dept' ? 11 : 6, { name: blk.name, special: true });
        continue;
      }
      if (z === 'landmark') {
        plazas.push({ poly: insetPoly(blk.Q, 1).map(q => q.p), name: '스카이 광장' });
        const c = blk.c, oct = []; for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2; oct.push([c[0] + 26 * Math.cos(a), c[1] + 26 * Math.sin(a)]); }
        addB(oct, '랜드마크', 88, { name: blk.name + ' (88층)', special: true });
        continue;
      }
      if (z === 'hotel') { blk.hotel = true; subdivide(blk.Q, Object.assign({}, ZP.hotel, { lot: blk.area / 2.4 }), blk, 0); continue; }
      subdivide(blk.Q, ZP[z] || ZP.villa, blk, 0);
    }
    // 아파트: 레이크시티(대형 브랜드, 여러 단지를 묶음) + 개별 단지
    const lake = aptBlocks.filter(b => b.zone === 'apt' && b.c[0] > 545 && b.c[0] < 1010).sort((a, b) => (a.c[1] > 880) - (b.c[1] > 880) || a.c[0] - b.c[0]);
    let lakeNo = 0;
    for (const b of lake) {
      reseed(b.c, 1);
      if (makeComplex(b, `레이크시티 ${lakeNo + 1}단지`, false, '레이크시티')) lakeNo++;
      else subdivide(b.Q, ZP.mixed, Object.assign(b, { zone: 'mixed' }), 0);   // 단지가 안 들어가는 자투리 = 신도시 상가 블록
    }
    const NAMES = ['푸른숲 아파트', '한빛마을 2단지', '은하 리버뷰', '호수 파크힐', '새솔 아파트', '동부 리버파크', '물빛 센트럴', '새빛마을 3단지', '남산 그린빌', '은하 하이츠', '누리 스카이빌', '물빛 리버하임', '새빛 포레스트', '남산 아이파크빌', '운동장 앞 한마음', '솔뫼 햇살마을'];
    let ni = 0;
    for (const b of aptBlocks) {
      if (lake.includes(b)) continue;
      reseed(b.c, 1);
      const old = b.zone === 'aptOld';
      const nm = b.name || NAMES[ni++ % NAMES.length];
      if (!makeComplex(b, nm, old, null)) subdivide(b.Q, ZP.villa, Object.assign(b, { zone: 'villa' }), 0);
    }

    // ---- 6. 필지 → 건물 ----
    for (const lot of lots) {
      reseed(centroid(lot.Q.map(q => q.p)), 2);
      const zp = lot.blk.hotel ? ZP.hotel : ZP[lot.zone] || ZP.villa;
      const res = lotBuilding(lot, zp);
      const LP = lot.Q.map(q => q.p);
      if (!res) { yards.push({ poly: LP, kind: '공터' }); continue; }
      if (lot.blk.hotel) {
        const first = !lot.blk.hotelDone; lot.blk.hotelDone = true;
        addB(res.P, first ? '호텔' : '컨벤션', first ? 32 : 5, { name: first ? '은하 컨벤션 호텔' : '은하 컨벤션센터', special: true });
        continue;
      }
      if (res.fmax <= 0) {   // 길에 닿지 않는 안쪽 필지
        if ((lot.zone === 'villa' || lot.zone === 'hill') && chance(0.55)) addB(res.P, '단독주택', ri(1, 2), { zone: lot.zone, inner: true });
        else yards.push({ poly: LP, kind: chance(0.6) ? '주차장' : '쌈지공원' });
        continue;
      }
      if ((lot.zone === 'villa' || lot.zone === 'hill' || lot.zone === 'mixed') && chance(0.025)) { yards.push({ poly: LP, kind: chance(0.5) ? '주차장' : '쌈지공원' }); continue; }
      const [use, floors] = useFor(lot.zone, res.fmax, area(res.P));
      const b = addB(res.P, use, floors, { zone: lot.zone, fmax: res.fmax });
      if (use === '물류창고' || use === '공장') b.name = pickW([[1, '한빛'], [1, '대한'], [1, '은하'], [1, '새빛'], [1, '누리'], [1, '동방'], [1, '미래'], [1, '물빛']]) + (use === '공장' ? ' 공업사' : ' 물류센터');
      if (use === '주상복합' && area(res.P) > 1200) {   // 저층 상가(포디움) 위 타워
        const o = obb(res.P), pr = project(res.P, o.u, o.v);
        b.tower = rectUV(o.u, o.v, (pr.u0 + pr.u1) / 2, (pr.v0 + pr.v1) / 2, Math.min(34, (pr.u1 - pr.u0) * 0.6), Math.min(26, (pr.v1 - pr.v0) * 0.6));
        b.podium = 5;
      }
    }

    // ---- 7. 그려질 도로 목록 (그래프 간선 + 골목) & 건물-도로 겹침 제거 ----
    const ways = [];
    for (const e of G.edges) { if (!e.alive) continue; const r = roads[e.ri]; if (r.virtual) continue; ways.push({ name: r.name, t: r.t, pts: e.pts, oneway: 0, road: r.id }); }
    for (const a of alleys) ways.push(a);
    const WG = new Map(), WC = 30, wk = (i, j) => (i + 20) * 1000 + (j + 20);
    ways.forEach((w, wi) => {
      for (let s = 0; s < w.pts.length - 1; s++) {
        const a = w.pts[s], b = w.pts[s + 1];
        for (let i = Math.floor(Math.min(a[0], b[0]) / WC); i <= Math.floor(Math.max(a[0], b[0]) / WC); i++)
          for (let j = Math.floor(Math.min(a[1], b[1]) / WC); j <= Math.floor(Math.max(a[1], b[1]) / WC); j++) {
            const k = wk(i, j); if (!WG.has(k)) WG.set(k, []); WG.get(k).push([wi, s]);
          }
      }
    });
    let removed = 0;
    for (const b of buildings) {
      if (b.dead) continue;
      const P = b.poly;
      if (Math.abs(streamSD(b.c)) < 44) { b.dead = true; removed++; continue; }
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
      const seenS = new Set();
      outer:
      for (let i = Math.floor((x0 - 15) / WC); i <= Math.floor((x1 + 15) / WC); i++) for (let j = Math.floor((z0 - 15) / WC); j <= Math.floor((z1 + 15) / WC); j++) {
        for (const [wi, s] of WG.get(wk(i, j)) || []) {
          const key = wi * 1000 + s; if (seenS.has(key)) continue; seenS.add(key);
          const w = ways[wi], hw = RT[w.t].w / 2 + RT[w.t].sw * 0.4;
          if (segPolyDist(w.pts[s], w.pts[s + 1], P) < hw) { b.dead = true; removed++; break outer; }
        }
      }
    }
    // 주유소 4곳: 정한 자리 근처에서 큰길(일반도로 이상)에 면한 상가·주택 필지를 주유소로 바꾼다
    const GAS_AT = [[330, 455], [990, 400], [1600, 640], [700, 1200]], GASOK = ['근린상가', '상가주택', '상업', '빌라', '연립주택', '단독주택', '오피스텔'];
    for (const g of GAS_AT) {
      let best = null, bd = 160;
      for (const b of buildings) {
        if (b.dead || b.cplx || b.special || !(b.fmax >= 7) || !GASOK.includes(b.use)) continue;
        const A = area(b.poly); if (A < 220 || A > 1200) continue;
        const d = dist(b.c, g); if (d < bd) { bd = d; best = b; }
      }
      if (best) { best.use = '주유소'; best.floors = 1; }
    }
    const liveB = buildings.filter(b => !b.dead);
    // 단지 쪽 참조를 새 번호로
    const remap = new Map(); liveB.forEach((b, i) => { remap.set(b.id, i); b.id = i; });
    for (const cx of complexes) { cx.towers = cx.towers.filter(t => remap.has(t)).map(t => remap.get(t)); if (cx.shop !== undefined) cx.shop = remap.has(cx.shop) ? remap.get(cx.shop) : undefined; }

    // ---- 8. 고가도로·지하차도·역 ----
    // 고가도로: 하천 남쪽 둔치 위(중심선에서 남쪽 24m). 나들목 램프는 은하천남로(남쪽 50m)에서 갈라져 올라간다 (양방향 2차로)
    const atX = (x, sd) => {   // 하천 중심선 x 위치에서 옆으로 sd 만큼
      for (let i = 1; i < STREAM.length; i++) if (STREAM[i][0] >= x || i === STREAM.length - 1) {
        const a = STREAM[i - 1], b = STREAM[i], t = (x - a[0]) / ((b[0] - a[0]) || 1), p = lerp(a, b, t), n = perp(nrm(sub(b, a)));
        return add(p, mul(n, sd));
      }
    };
    const raw = []; for (let x = -12; x <= W + 12; x += 6) raw.push(atX(x, 24));
    const deck = [];   // 지도 안(x 0.5 ~ W-0.5)으로 잘라낸다
    for (let i = 0; i < raw.length; i++) {
      const p = raw[i], q = raw[i - 1], inn = v => v[0] >= 0.5 && v[0] <= W - 0.5;
      if (q && inn(p) !== inn(q)) { const xb = inn(p) ? (q[0] < 0.5 ? 0.5 : W - 0.5) : (p[0] < 0.5 ? 0.5 : W - 0.5); deck.push(lerp(q, p, (xb - q[0]) / (p[0] - q[0]))); }
      if (inn(p)) deck.push(p);
    }
    const xway = { name: '은하 고가도로 (도시고속도로)', t: 'xway', pts: deck };
    const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const rampOf = (xF, xM, name) => {
      const pts = [];
      for (let k = 0; k <= 25; k++) { const t = k / 25, x = xF + (xM - xF) * t; pts.push(atX(x, 50 - 26 * sstep(0.05, 0.9, t))); }
      return { name, pts, xF, xM, dir: 1 };
    };
    const ramps = [rampOf(330, 455, '은하IC 램프'), rampOf(690, 815, '호수IC 램프')];
    // 지하차도: road 의 가운데 차로가 cross 와 만나는 교차로 밑을 지난다 (게임에서 실제 길로 만든다)
    const underOf = (road, cross, name) => {
      const r = roads.find(q => q.name === road), c = roads.find(q => q.name === cross); let X = null;
      for (let i = 0; i < r.pts.length - 1 && !X; i++) for (let j = 0; j < c.pts.length - 1 && !X; j++) { const s = segX(r.pts[i], r.pts[i + 1], c.pts[j], c.pts[j + 1]); if (s) X = lerp(r.pts[i], r.pts[i + 1], s[0]); }
      return { name, road, cross, x: X[0], z: X[1], pts: r.pts.filter(p => dist(p, X) < 100), w: 9.5 };
    };
    const unders = [underOf('은하대로', '중앙로', '은하 지하차도'), underOf('남부순환로', '중앙로', '호수 지하차도')];
    const nearNode = (x, z) => { let b = null, m = 1e9; G.nodes.forEach((n, i) => { if (G.deg[i] < 3) return; const d = dist(n.p, [x, z]); if (d < m) { m = d; b = n; } }); return b ? b.p : [x, z]; };
    const stations = [['은하역', 480, 360, 2], ['레이크역', 546, 872, 3], ['언덕역', 712, 385, 7], ['동부역', 1132, 418, 9], ['버들역', 232, 348, 2], ['대학역', 1484, 300, 9], ['새빛역', 1490, 570, 9], ['물빛역', 1510, 1203, 7], ['남산역', 575, 1190, 3]].map(s => { const p = nearNode(s[1], s[2]); return { name: s[0], x: p[0], z: p[1], line: s[3] }; });

    // ---- 9. 보도 판(연석 위) — 골목으로 둘러싸인 덩어리 + 나누지 않은 블록. 도로 쪽으로 인도 폭만큼 넓힌다 ----
    const SWOF = {}; for (const t in RT) SWOF[OFF(t).toFixed(2)] = RT[t].sw;
    const outset = Q => insetPoly(Q, Q.map(q => (q.f > 0 ? -(SWOF[q.f.toFixed(2)] || 0) : 0)));
    const slabs = [];
    for (const pc of pieces) if (pc.alive) slabs.push({ Q: outset(pc.Q), base: pc.Q, kind: 'lot', zone: pc.blk.zone, blk: pc.blk.id });
    for (const blk of blocks) {
      if (pieces.some(pc => pc.blk === blk)) continue;
      const kind = blk.zone === 'stream' ? 'stream' : blk.zone === 'park' ? 'park' : blk.zone === 'school' ? 'school' : (blk.zone === 'apt' || blk.zone === 'aptOld') ? 'apt' : blk.zone === 'campus' ? 'campus' : blk.zone === 'depot' ? 'depot' : 'plaza';
      slabs.push({ Q: outset(blk.Q), base: blk.Q, kind, zone: blk.zone, blk: blk.id });
    }
    for (const sl of slabs) sl.poly = sl.Q.map(q => q.p);

    // ---- 10. 게임용 도로 그래프: 큰길 간선 + 골목을 합쳐 교차점마다 노드 ----
    const gr = ways.map(w => {
      const pts = w.pts.map(p => p.slice());
      if (w.road === undefined) {
        // 골목 끝을 진행 방향으로 쏴서 처음 만나는 다른 길 중심선 1m 너머까지 늘린다 (꼭 이어지게)
        const n = pts.length;
        for (const [i, j] of [[n - 1, n - 2], [0, 1]]) {
          const d = nrm(sub(pts[i], pts[j])), a = sub(pts[i], mul(d, 4)), b = add(pts[i], mul(d, 12));
          let best = null;
          for (const o of ways) { if (o === w) continue; for (let k = 0; k < o.pts.length - 1; k++) { const x = segX(a, b, o.pts[k], o.pts[k + 1]); if (x && (!best || x[0] < best)) best = x[0]; } }
          if (best !== null) { pts[i] = add(lerp(a, b, best), mul(d, 1)); continue; }
          // 큰길과 거의 나란히 끝나서 못 만난 경우: 가장 가까운 다른 길 중심선까지 짧은 연결로를 덧붙인다
          const atEdge = pts[i][0] < 3 || pts[i][0] > W - 3 || pts[i][1] < 3 || pts[i][1] > H - 3;
          if (atEdge) continue;   // 지도 끝에서 끝나는 골목은 그대로 (막다른 길)
          let nb = null, nd = 13;
          for (const o of ways) { if (o === w) continue; for (let k = 0; k < o.pts.length - 1; k++) { const s0 = o.pts[k], s1 = o.pts[k + 1], dd = sub(s1, s0), t = Math.max(0, Math.min(1, dot(sub(pts[i], s0), dd) / (dot(dd, dd) || 1))), q = add(s0, mul(dd, t)), dq = dist(pts[i], q); if (dq < nd) { nd = dq; nb = q; } } }
          if (nb) { const q = add(nb, mul(nrm(sub(nb, pts[i])), 1)); if (i === 0) pts.unshift(q); else pts.push(q); }
        }
        for (const p of pts) { p[0] = Math.max(0.1, Math.min(W - 0.1, p[0])); p[1] = Math.max(0.1, Math.min(H - 0.1, p[1])); }
      }
      return { name: w.name, t: w.t, pts, oneway: w.oneway || 0 };
    });
    const GN = buildGraph(gr, 3);
    const net = { nodes: GN.nodes.map(n => ({ id: n.id, x: n.p[0], z: n.p[1] })), edges: [] };
    for (const e of GN.edges) if (e.alive) { const r = gr[e.ri]; net.edges.push({ id: net.edges.length, a: e.a, b: e.b, pts: e.pts, t: r.t, name: r.name, oneway: r.oneway }); }

    // ---- 11. 통계 ----
    const stat = { roads: {}, uses: {}, buildings: liveB.length, complexes: complexes.filter(c => !c.school).length, gates: 0, oneway: 0, removed };
    for (const w of ways) stat.roads[w.t] = (stat.roads[w.t] || 0) + plLen(w.pts);
    for (const w of ways) if (w.oneway) stat.oneway++;
    for (const b of liveB) stat.uses[b.use] = (stat.uses[b.use] || 0) + 1;
    for (const c of complexes) stat.gates += c.gates.length;

    return {
      W, H, seed, RT, roads, nodes: G.nodes, ways, alleys, blocks, lots, yards, buildings: liveB, complexes, parks, plazas, fields, lawns, depots, slabs, net,
      stream: STREAM, xway, ramps, unders, stations, districts: DISTRICTS, stat, _faces: blocksRaw, _G: G,
    };
  }

  return { W, H, RT, CH, generate, height, streamSD, streamZ, GLSL, STREAM, geo: { area, centroid, inside, offsetPl, plLen, dist, segPt, alongPl, polyDist, insetPoly, obb, toQuad, simplify, perp, nrm, sub, add, mul, dot, crs, lerp, segX } };
})();
if (typeof module !== 'undefined') module.exports = MapGen;
