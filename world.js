'use strict';
/* 라이더 24시 (새 월드맵) — 도시 만들기
   mapgen.js 가 만든 평면도(굽은 도로 그래프·블록·필지·건물·아파트 단지)를 3D 도시로 세운다.
   도로는 노드(교차로)와 간선(중심선 꺾은선)으로 이루어진 그래프. 차·내비·지도는 모두 이 그래프를 쓴다. */

const World = (function () {
  const { SW, CURB, STOPGAP, STOPGAP_MIN } = CFG;
  const M = MapGen.generate(CFG.MAP_SEED || 7);
  const GEO = MapGen.geo;
  const SX = M.W, SZ = M.H;

  /* ---------- 도로 등급 (게임용) ----------
     lanes = 중앙선에서 각 차로 중심까지(진행 방향 오른쪽), rider = 오토바이가 주로 다니는 줄
     t = 예전 코드와 맞춘 분류: A 대로, B 간선·일반도로(신호 있음), C 골목 */
  const RTY = {
    blvd:   { hw: 10.6, lanes: [1.5, 4.0, 6.5, 9.0], speed: 15.5, rider: 2.75, rank: 5, t: 'A', sw: 3.2 },
    art:    { hw: 7.2, lanes: [1.36, 3.57, 5.79], speed: 13, rider: 2.47, rank: 4, t: 'B', sw: 3.2 },
    road:   { hw: 4.8, lanes: [1.2, 3.6], speed: 11, rider: 2.4, rank: 3, t: 'B', sw: 2.6 },
    alley2: { hw: 3.0, lanes: [1.5], speed: 7.5, rider: 1.5, rank: 2, t: 'C', sw: 0.5 },
    alley1: { hw: 1.8, lanes: [0.9], speed: 6, rider: 0.9, rank: 1, t: 'C', sw: 0.4 },
    xway:   { hw: 7.6, lanes: [1.9, 5.7], speed: 20, rider: 3.8, rank: 4, t: 'A', sw: 0 },     // 도시고속도로 (왕복 4차로)
    ramp:   { hw: 3.8, lanes: [1.9], speed: 12, rider: 1.9, rank: 3, t: 'B', sw: 0 },          // 나들목 램프 (왕복 2차로)
    under:  { hw: 5.0, lanes: [1.5, 4.0], speed: 16, rider: 4.0, rank: 5, t: 'A', sw: 0 },     // 지하차도 (큰길 가운데 차로가 교차로 밑으로)
  };
  // 제한속도 (km/h) — 안전속도 5030: 도시부 큰길 50, 골목 30, 어린이보호구역 30, 도시고속도로 80
  const LIMIT = { blvd: 50, art: 50, road: 50, alley2: 30, alley1: 30, xway: 80, ramp: 50, under: 60, path: 20 };

  /* ---------- 지오메트리 빌더 ---------- */
  const TL = 6;
  class GB {
    constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.t = []; this.idx = []; this.vc = 0; this.lev = null; }
    quad(v0, v1, v2, v3, nx, ny, nz, uw, uh, col) {
      const hd = (a, b) => Math.hypot(b[0] - a[0], b[2] - a[2]);
      const na = Math.min(200, Math.ceil(Math.max(hd(v0, v1), hd(v3, v2)) / TL - 0.01)), nb = Math.min(200, Math.ceil(Math.max(hd(v0, v3), hd(v1, v2)) / TL - 0.01));
      if (na > 1 || nb > 1) {
        const A = Math.max(1, na), B = Math.max(1, nb), b0 = this.vc;
        for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) {
          const a = i / A, b = j / B;
          for (let k = 0; k < 3; k++) this.p.push((v0[k] * (1 - a) + v1[k] * a) * (1 - b) + (v3[k] * (1 - a) + v2[k] * a) * b);
          this.n.push(nx, ny, nz); this.c.push(col[0], col[1], col[2]); this.u.push(a * uw, b * uh); this.t.push(this.lev === null ? 0 : 1, this.lev || 0);
        }
        for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const q = b0 + j * (A + 1) + i; this.idx.push(q, q + 1, q + A + 2, q, q + A + 2, q + A + 1); }
        this.vc += (A + 1) * (B + 1);
        return;
      }
      this.p.push(v0[0], v0[1], v0[2], v1[0], v1[1], v1[2], v2[0], v2[1], v2[2], v3[0], v3[1], v3[2]);
      for (let k = 0; k < 4; k++) { this.n.push(nx, ny, nz); this.c.push(col[0], col[1], col[2]); this.t.push(this.lev === null ? 0 : 1, this.lev || 0); }
      this.u.push(0, 0, uw, 0, uw, uh, 0, uh);
      const b = this.vc; this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3); this.vc += 4;
    }
    // 위를 보는 삼각형 (땅을 따라가야 하면 6m 넘는 변을 반으로 계속 나눈다)
    tri(a, b, c, y, col) {
      if (this.lev === null) {
        const lab = Math.hypot(a[0] - b[0], a[1] - b[1]), lbc = Math.hypot(b[0] - c[0], b[1] - c[1]), lca = Math.hypot(c[0] - a[0], c[1] - a[1]);
        const m = Math.max(lab, lbc, lca);
        if (m > TL) {
          if (m === lab) { const d = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; this.tri(a, d, c, y, col); this.tri(d, b, c, y, col); }
          else if (m === lbc) { const d = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2]; this.tri(a, b, d, y, col); this.tri(a, d, c, y, col); }
          else { const d = [(c[0] + a[0]) / 2, (c[1] + a[1]) / 2]; this.tri(a, b, d, y, col); this.tri(d, b, c, y, col); }
          return;
        }
      }
      // 평면 좌표에서 넓이가 +인 순서(a,b,c)를 위에서 볼 때 앞면이 되도록 a,c,b 로 넣는다
      for (const v of [a, c, b]) { this.p.push(v[0], y, v[1]); this.n.push(0, 1, 0); this.c.push(col[0], col[1], col[2]); this.u.push(v[0] / 4, v[1] / 4); this.t.push(this.lev === null ? 0 : 1, this.lev || 0); }
      this.idx.push(this.vc, this.vc + 1, this.vc + 2); this.vc += 3;
    }
    poly(P, y, col) { for (const [i, j, k] of earcut(P)) this.tri(P[i], P[j], P[k], y, col); }
    // 다각형 기둥: 옆면(바깥 법선) + 윗면
    prism(P, y0, y1, col, o) {
      o = o || {};
      const s = o.s || 1, n = P.length;
      for (let i = 0; i < n; i++) {
        const a = P[i], b = P[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.01) continue;
        const nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L;
        this.quad([b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]], nx, 0, nz, L / s, (y1 - y0) / s, col);
      }
      if (o.top !== false) this.poly(P, y1, o.topCol || col);
    }
    box(x0, y0, z0, x1, y1, z1, col, o) {
      o = o || {};
      const s = o.s || 1, tc = o.topCol || col;
      const dx = (x1 - x0) / s, dy = (y1 - y0) / s, dz = (z1 - z0) / s;
      if (o.sides !== false) {
        this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1, dx, dy, col);
        this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, -1, dx, dy, col);
        this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 1, 0, 0, dz, dy, col);
        this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], -1, 0, 0, dz, dy, col);
      }
      if (o.top !== false) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0, 1, 0, dx, dz, tc);
      if (o.bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0, -1, 0, dx, dz, col);
    }
    /* ----- 매끈한 모양 (2026-11-27 모델링 개선: 차·오토바이·사람) ----- */
    // 꼭짓점 하나 (법선·색 지정)
    vtx(x, y, z, nx, ny, nz, col) {
      this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(col[0], col[1], col[2]); this.u.push(0, 0); this.t.push(this.lev === null ? 0 : 1, this.lev || 0);
      return this.vc++;
    }
    // 삼각형 (a,b,c 꼭짓점 번호) — 바깥쪽 (hx,hy,hz) 에서 볼 때 앞면이 되게 감는다
    face(a, b, c, hx, hy, hz) {
      const P = this.p, ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
      const ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az, vx = P[c * 3] - ax, vy = P[c * 3 + 1] - ay, vz = P[c * 3 + 2] - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * hx + ny * hy + nz * hz < 0) this.idx.push(a, c, b); else this.idx.push(a, b, c);
    }
    // 둥근 상자: 위에서 본 단면은 모서리가 둥근 사각형, 위·아래 모서리는 비스듬히 깎는다 (법선이 이어져 둥글게 보인다)
    //   o.r: 모서리 둥글기 (짧은 쪽 반폭에 대한 비율, 1 = 원기둥), o.b: 위아래 깎기 비율, o.seg: 모서리 하나 조각 수, o.bottom: 밑면, o.top === false: 윗면 없음
    rbox(x0, y0, z0, x1, y1, z1, col, o) {
      o = o || {};
      if (x0 > x1) [x0, x1] = [x1, x0];
      if (z0 > z1) [z0, z1] = [z1, z0];
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2, hy = (y1 - y0) / 2;
      const seg = o.seg || 2, r = Math.min(hx, hz) * (o.r != null ? o.r : 0.55), b = Math.min(Math.min(hx, hz), hy) * (o.b != null ? o.b : 0.5);
      const tc = o.topCol || col;
      const ring = (inset, y, ny, cc) => {   // 둘레 꼭짓점
        const ids = [], rr = Math.max(0, r - inset), ex = Math.max(0, hx - inset - rr), ez = Math.max(0, hz - inset - rr), k = Math.sqrt(1 - ny * ny);
        for (let q = 0; q < 4; q++) {
          const sx = q === 0 || q === 3 ? 1 : -1, sz = q < 2 ? 1 : -1;
          for (let j = 0; j <= seg; j++) {
            const a = (q + j / seg) * Math.PI / 2, nx = Math.cos(a), nz = Math.sin(a);
            ids.push(this.vtx(cx + sx * ex + nx * rr, y, cz + sz * ez + nz * rr, nx * k, ny, nz * k, cc));
          }
        }
        return ids;
      };
      const band = (A, B) => { const n = A.length, P = this.p; for (let i = 0; i < n; i++) { const j = (i + 1) % n, mx = P[A[i] * 3] + P[A[j] * 3] - 2 * cx, mz = P[A[i] * 3 + 2] + P[A[j] * 3 + 2] - 2 * cz; this.face(A[i], A[j], B[j], mx, 0, mz); this.face(A[i], B[j], B[i], mx, 0, mz); } };
      const cap = (A, y, ny, cc) => { const m = this.vtx(cx, y, cz, 0, ny, 0, cc); for (let i = 0; i < A.length; i++) this.face(m, A[i], A[(i + 1) % A.length], 0, ny, 0); };
      if (b > 0.002) {
        const D = ring(b, y0, -0.7, col), L = ring(0, y0 + b, 0, col), U = ring(0, y1 - b, 0, col), T = ring(b, y1, 0.7, col);
        band(D, L); band(L, U); band(U, T);
        if (o.top !== false) cap(ring(b, y1, 1, tc), y1, 1, tc);
        if (o.bottom) cap(ring(b, y0, -1, col), y0, -1, col);
      } else {
        const L = ring(0, y0, 0, col), U = ring(0, y1, 0, col); band(L, U);
        if (o.top !== false) cap(ring(0, y1, 1, tc), y1, 1, tc);
        if (o.bottom) cap(ring(0, y0, -1, col), y0, -1, col);
      }
    }
    // 바퀴 (x축이 굴대): 둥근 타이어 + 바깥 옆면 + 휠(림)·허브
    //   side: +1 바깥이 +x, -1 바깥이 -x, 0 양쪽 다
    wheel(cx, cy, cz, r, w, seg, tire, rim, side, lite) {   // lite: 차가 수백 대라 어깨·휠 안쪽 단을 뺀 가벼운 바퀴
      const hw = w / 2, rr = r * 0.64, ch = Math.min(r * 0.14, hw * 0.6), dk = [rim[0] * 0.55, rim[1] * 0.55, rim[2] * 0.55];
      const ring = (x, rad, nx, nr, cc) => { const ids = []; for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); ids.push(this.vtx(x, cy + c * rad, cz + s * rad, nx, c * nr, s * nr, cc)); } return ids; };
      const band = (A, B, hx, out) => { const P = this.p; for (let i = 0; i < seg; i++) { const j = (i + 1) % seg, my = (P[A[i] * 3 + 1] + P[A[j] * 3 + 1]) / 2 - cy, mz = (P[A[i] * 3 + 2] + P[A[j] * 3 + 2]) / 2 - cz; this.face(A[i], A[j], B[j], hx, my * out, mz * out); this.face(A[i], B[j], B[i], hx, my * out, mz * out); } };
      const disc = (A, x, nx, cc) => { const m = this.vtx(x, cy, cz, nx, 0, 0, cc); for (let i = 0; i < seg; i++) this.face(m, A[i], A[(i + 1) % seg], nx, 0, 0); };
      const L = ring(cx - hw + ch, r, -0.3, 0.95, tire), R = ring(cx + hw - ch, r, 0.3, 0.95, tire);
      band(L, R, 0, 1);
      for (const s of side ? [side] : [-1, 1]) {
        const x = cx + s * hw, E = s < 0 ? L : R;
        if (lite) {
          const sw = ring(x, rr, s * 0.8, 0.6, tire), rimO = ring(x, rr, s, 0, rim);
          band(E, sw, s * 0.5, 1); disc(rimO, x - s * hw * 0.15, s, rim);   // 타이어 옆면 + 접시 모양 휠
          continue;
        }
        const sh = ring(x, r - ch, s * 0.75, 0.66, tire), lip = ring(x, rr * 1.06, s, 0, tire);
        band(E, sh, s * 0.5, 1); band(sh, lip, s, 0);
        // 휠: 바깥 테두리에서 가운데로 들어간 접시 + 허브
        const rimO = ring(x, rr, s, 0, rim), rimI = ring(x - s * hw * 0.3, rr * 0.82, s * 0.8, -0.6, rim), hub = ring(x - s * hw * 0.3, rr * 0.3, s, 0, dk);
        band(lip, rimO, s, 0); band(rimO, rimI, s, 0); band(rimI, hub, s, 0); disc(hub, x - s * hw * 0.22, s, dk);
      }
    }
    // 옆모습(z,y) 윤곽을 x 방향으로 밀어낸 몸통 — 차체·차창
    //   prof: [[z, y], ...] 닫힌 볼록 다각형, hw: 반폭(숫자 또는 y → 반폭 함수: 위로 갈수록 좁아지는 차창용)
    //   o.cols: 변마다 색(없으면 col), o.cap: 옆면 색, o.bev: 옆 모서리 깎는 폭, o.soft: 이 각도(도)보다 덜 꺾이면 법선을 이어 둥글게
    extX(prof, hw, col, o) {
      o = o || {};
      const n = prof.length, HW = typeof hw === 'function' ? hw : () => hw, bev = o.bev || 0, soft = Math.cos((o.soft || 40) * Math.PI / 180);
      let gz = 0, gy = 0; for (const [z, y] of prof) { gz += z / n; gy += y / n; }
      const en = prof.map((A, i) => { const B = prof[(i + 1) % n]; let nz = B[1] - A[1], ny = -(B[0] - A[0]); const L = Math.hypot(nz, ny) || 1; nz /= L; ny /= L; if (nz * ((A[0] + B[0]) / 2 - gz) + ny * ((A[1] + B[1]) / 2 - gy) < 0) { nz = -nz; ny = -ny; } return [nz, ny]; });
      const vn = (i, e) => { const a = en[(i - 1 + n) % n], b = en[i % n]; if (a[0] * b[0] + a[1] * b[1] > soft) { const z = a[0] + b[0], y = a[1] + b[1], L = Math.hypot(z, y) || 1; return [z / L, y / L]; } return en[e]; };
      const inset = (i, d) => { const a = en[(i - 1 + n) % n], b = en[i], z = a[0] + b[0], y = a[1] + b[1], L = Math.hypot(z, y) || 1; return [prof[i][0] - z / L * d, prof[i][1] - y / L * d]; };
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, c = (o.cols && o.cols[i]) || col, A = prof[i], B = prof[j], na = vn(i, i), nb = vn(j, i), h = en[i];
        const xa = HW(A[1]) - bev, xb = HW(B[1]) - bev;
        const a0 = this.vtx(-xa, A[1], A[0], 0, na[1], na[0], c), a1 = this.vtx(xa, A[1], A[0], 0, na[1], na[0], c);
        const b0 = this.vtx(-xb, B[1], B[0], 0, nb[1], nb[0], c), b1 = this.vtx(xb, B[1], B[0], 0, nb[1], nb[0], c);
        this.face(a0, a1, b1, 0, h[1], h[0]); this.face(a0, b1, b0, 0, h[1], h[0]);
        if (bev > 0) {   // 옆 모서리 깎기: 바깥 윤곽(x = 반폭-bev) → 한 단계 안쪽 윤곽(x = 반폭)
          const IA = inset(i, bev), IB = inset(j, bev), cc = o.cap || col;
          for (const s of [-1, 1]) {
            const p = s < 0 ? a0 : a1, q = s < 0 ? b0 : b1, m = 0.7071;
            const pa = this.vtx(s * xa, A[1], A[0], s * m, na[1] * m, na[0] * m, c), qb = this.vtx(s * xb, B[1], B[0], s * m, nb[1] * m, nb[0] * m, c);
            const ia = this.vtx(s * HW(A[1]), IA[1], IA[0], s * m, na[1] * m, na[0] * m, o.capEdge ? cc : c), ib = this.vtx(s * HW(B[1]), IB[1], IB[0], s * m, nb[1] * m, nb[0] * m, o.capEdge ? cc : c);
            this.face(pa, qb, ib, s, h[1] * 0.7, h[0] * 0.7); this.face(pa, ib, ia, s, h[1] * 0.7, h[0] * 0.7);
          }
        }
      }
      if (o.caps === false) return;
      const cc = o.cap || col;
      for (const s of [-1, 1]) {
        const pts = prof.map((A, i) => (bev > 0 ? inset(i, bev) : A));
        const m = this.vtx(s * HW(gy), gy, gz, s, 0, 0, cc), ids = pts.map(([z, y]) => this.vtx(s * HW(y), y, z, s, 0, 0, cc));
        for (let i = 0; i < n; i++) this.face(m, ids[i], ids[(i + 1) % n], s, 0, 0);
      }
    }
    // 방향 있는 상자: 중심(cx,cz), 길이 방향 (ux,uz), 반길이 hl, 반폭 hw
    obox(cx, cz, ux, uz, hl, hw, y0, y1, col, o) { this.prism(orect(cx, cz, ux, uz, hl, hw), y0, y1, col, o); }
    flat(x0, z0, x1, z1, y, col) {
      if (x0 > x1) [x0, x1] = [x1, x0];
      if (z0 > z1) [z0, z1] = [z1, z0];
      this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], 0, 1, 0, 1, 1, col);
    }
    build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
      g.setAttribute('tLev', new THREE.Float32BufferAttribute(this.t, 2));
      g.setIndex(this.idx);
      return g;
    }
  }
  // 넓이가 +가 되도록 꼭짓점 순서를 맞춘 사각형
  function orect(cx, cz, ux, uz, hl, hw) {
    const vx = -uz, vz = ux;
    return ccw([[cx - ux * hl - vx * hw, cz - uz * hl - vz * hw], [cx + ux * hl - vx * hw, cz + uz * hl - vz * hw], [cx + ux * hl + vx * hw, cz + uz * hl + vz * hw], [cx - ux * hl + vx * hw, cz - uz * hl + vz * hw]]);
  }
  const ccw = P => (GEO.area(P) < 0 ? P.slice().reverse() : P);
  // 가운데가 원점인 둥근 상자 도형 (오토바이·헬멧 등 낱개 Mesh 용, 같은 크기는 하나를 같이 쓴다)
  const rboxCache = new Map();
  function rboxGeo(w, h, d, o) {
    const k = [w, h, d, JSON.stringify(o || {})].join(',');
    let g = rboxCache.get(k);
    if (!g) { const b = new GB(); b.rbox(-w / 2, -h / 2, -d / 2, w / 2, h / 2, d / 2, [1, 1, 1], Object.assign({ bottom: true }, o)); g = b.build(); rboxCache.set(k, g); }
    return g;
  }
  function earcut(P) {
    const idx = P.map((_, i) => i), tris = [];
    const inTri = (p, a, b, c) => {
      const d1 = (p[0] - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (p[1] - b[1]), d2 = (p[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (p[1] - c[1]), d3 = (p[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (p[1] - a[1]);
      return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
    };
    let guard = 0;
    while (idx.length > 3 && guard++ < 20000) {
      let ok = false;
      for (let i = 0; i < idx.length; i++) {
        const ia = idx[(i - 1 + idx.length) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length], a = P[ia], b = P[ib], c = P[ic];
        if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) <= 1e-9) continue;
        let hit = false;
        for (const j of idx) { if (j === ia || j === ib || j === ic) continue; if (inTri(P[j], a, b, c)) { hit = true; break; } }
        if (hit) continue;
        tris.push([ia, ib, ic]); idx.splice(i, 1); ok = true; break;
      }
      if (!ok) { tris.push([idx[idx.length - 1], idx[0], idx[1]]); idx.splice(0, 1); }
    }
    if (idx.length === 3) tris.push(idx.slice());
    return tris;
  }

  const W = {
    SX, SZ, GB, M, RTY, orect, earcut, rboxGeo,
    nodes: [], edges: [], buildings: [], gates: [], restaurants: [], customers: [], places: [], bumps: [], stations: [], parks: [],
    complexes: [], slabs: [], solids: [], megas: [], blocks: [],
    mats: {}, facadeMats: [], clip: null, lampMats: [], home: null,
  };

  /* ---------- 도로 그래프 ---------- */
  {
    // 가장 큰 연결 덩어리만 쓴다 (따로 떨어진 골목 조각 제외)
    const adj = new Map();
    for (const e of M.net.edges) { (adj.get(e.a) || adj.set(e.a, []).get(e.a)).push(e.b); (adj.get(e.b) || adj.set(e.b, []).get(e.b)).push(e.a); }
    let best = null;
    const seen = new Set();
    for (const s of adj.keys()) {
      if (seen.has(s)) continue;
      const comp = new Set([s]), q = [s]; seen.add(s);
      while (q.length) { const u = q.pop(); for (const v of adj.get(u)) if (!seen.has(v)) { seen.add(v); comp.add(v); q.push(v); } }
      if (!best || comp.size > best.size) best = comp;
    }
    const remap = new Map();
    for (const n of M.net.nodes) if (best.has(n.id)) { remap.set(n.id, W.nodes.length); W.nodes.push({ id: W.nodes.length, x: n.x, z: n.z, out: [] }); }
    for (const e0 of M.net.edges) {
      if (!remap.has(e0.a)) continue;
      const ty = RTY[e0.t], pts = e0.pts, cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const e = { id: W.edges.length, a: remap.get(e0.a), b: remap.get(e0.b), pts, cum, len: cum[cum.length - 1], kind: e0.t, t: ty.t, hw: ty.hw, rank: ty.rank, sw: ty.sw,
        lanes: e0.oneway ? [0] : ty.lanes, rider: e0.oneway ? 0 : ty.rider, speed: ty.speed, oneway: e0.oneway || 0, name: e0.name || '', i: W.edges.length };
      if (e.len < 0.5) continue;
      W.edges.push(e);
    }
    // 5m 안쪽으로 붙은 두 교차로(엇갈려 붙은 골목 입구 등)는 하나로 합친다
    // — 따로 두면 두 교차로를 도는 곡선이 겹쳐서, 차들이 서로 앞을 막고 꼬리를 문 채 멈춘다
    {
      const atEdge = n => n.x < 1.5 || n.x > SX - 1.5 || n.z < 1.5 || n.z > SZ - 1.5;
      for (const e of W.edges) {
        if (e.gone || e.len >= 5 || e.a === e.b) continue;
        const A = W.nodes[e.a], B = W.nodes[e.b];
        if (atEdge(A) || atEdge(B)) continue;
        const mx = (A.x + B.x) / 2, mz = (A.z + B.z) / 2;
        A.x = mx; A.z = mz; B.gone = true; e.gone = true;
        for (const f of W.edges) {
          if (f.gone) continue;
          if (f.a === B.id) f.a = A.id;
          if (f.b === B.id) f.b = A.id;
          if (f.a === A.id || f.b === A.id) { f.pts = f.pts.slice(); if (f.a === A.id) f.pts[0] = [mx, mz]; if (f.b === A.id) f.pts[f.pts.length - 1] = [mx, mz]; }
        }
      }
      // 번호를 다시 매긴다 (지운 노드·간선, 짧은 자기 고리 제외)
      const nmap = new Map();
      W.nodes = W.nodes.filter(n => !n.gone); W.nodes.forEach((n, i) => { nmap.set(n.id, i); n.id = i; });
      W.edges = W.edges.filter(e => !e.gone && !(e.a === e.b && e.len < 12));
      W.edges.forEach((e, i) => {
        e.id = e.i = i; e.a = nmap.get(e.a); e.b = nmap.get(e.b);
        e.cum = [0]; for (let k = 1; k < e.pts.length; k++) e.cum.push(e.cum[k - 1] + Math.hypot(e.pts[k][0] - e.pts[k - 1][0], e.pts[k][1] - e.pts[k - 1][1])); e.len = e.cum[e.cum.length - 1];
      });
    }
    /* ----- 높이가 있는 길: 하천을 건너는 다리, 도시고속도로 고가, 나들목 램프 ----- */
    const CH = MapGen.CH;
    const recum = e => { e.cum = [0]; for (let i = 1; i < e.pts.length; i++) e.cum.push(e.cum[i - 1] + Math.hypot(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][1] - e.pts[i - 1][1])); e.len = e.cum[e.cum.length - 1]; };
    const addNode = (x, z) => { const n = { id: W.nodes.length, x, z, out: [] }; W.nodes.push(n); return n.id; };
    const mkEdge = (a, b, pts, kind, name, extra) => {
      const ty = RTY[kind], e = Object.assign({ id: W.edges.length, a, b, pts, kind, t: ty.t, hw: ty.hw, rank: ty.rank, sw: ty.sw, lanes: ty.lanes, rider: ty.rider, speed: ty.speed, oneway: 0, name, i: W.edges.length }, extra || {});
      recum(e); W.edges.push(e); return e;
    };
    // 간선 e 를 u 자리에서 둘로 나눈다 → 새 노드 번호
    const splitAt = (e, u) => {
      const P = e.pts, C = e.cum; let i = 0; while (i < P.length - 2 && C[i + 1] < u) i++;
      const t = clamp((u - C[i]) / ((C[i + 1] - C[i]) || 1), 0, 1), p = [P[i][0] + (P[i + 1][0] - P[i][0]) * t, P[i][1] + (P[i + 1][1] - P[i][1]) * t];
      const nid = addNode(p[0], p[1]);
      const p2 = [p, ...P.slice(i + 1)]; e.pts = [...P.slice(0, i + 1), p]; const ob = e.b; e.b = nid; recum(e);
      mkEdge(nid, ob, p2, e.kind, e.name, { oneway: e.oneway, lanes: e.lanes, rider: e.rider });
      return nid;
    };
    const densify = (P, step) => { const out = [P[0]]; for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step); for (let k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); } return out; };
    // 다리: 하천 둑 사이를 지나는 땅 위 간선은 양쪽 둑 꼭대기 높이를 곧게 이어 강 위로 뜬다
    for (const e of W.edges.slice()) {
      if (!e.pts.some(p => Math.abs(MapGen.streamSD(p)) < CH.top)) continue;
      e.pts = densify(e.pts, 4); recum(e);
      // 다리 노면은 둑 꼭대기에서 조금 더 바깥(+6m)까지 깐다: 하천 둑 구간은 바닥 아스팔트를 1.2m 낮춰 두므로(CH.top+3 안),
      // 그보다 짧으면 다리 끝과 둑길 사이에 아스팔트가 꺼져 잔디 띠가 보이고 노면이 끊겨 보였다
      const P = e.pts, inC = P.map(p => Math.abs(MapGen.streamSD(p)) < CH.top + 6);
      const ia = Math.max(0, inC.indexOf(true) - 1), ib = Math.min(P.length - 1, inC.lastIndexOf(true) + 1);
      const ya = Terrain.h(P[ia][0], P[ia][1]), yb = Terrain.h(P[ib][0], P[ib][1]);
      e.ys = P.map((p, i) => (i >= ia && i <= ib ? ya + (yb - ya) * (e.cum[i] - e.cum[ia]) / ((e.cum[ib] - e.cum[ia]) || 1) : Terrain.h(p[0], p[1])));
      e.bridge = { u0: e.cum[ia], u1: e.cum[ib] };
    }
    // 고가도로: 하천 남쪽 둔치 위. 높이 = 은하천남로(남쪽 26m) 높이 + 7.5m
    {
      const D = M.xway.pts.map(p => p.slice());
      const ys = D.map((p, i) => {
        const a = D[Math.max(0, i - 1)], b = D[Math.min(D.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const sx = p[0] - (b[1] - a[1]) / l * 26, sz = p[1] + (b[0] - a[0]) / l * 26;   // 남쪽(오른쪽) 26m = 은하천남로
        return Terrain.h(sx, sz) + 7.5;
      });
      for (let pass = 0; pass < 3; pass++) for (let i = 1; i < ys.length - 1; i++) ys[i] = (ys[i - 1] + ys[i] * 2 + ys[i + 1]) / 4;
      // 램프가 붙는 자리에서 고가를 나눈다
      const cuts = M.ramps.map(r => { const m = r.pts[r.pts.length - 1]; let bi = 1, bd = 1e9; for (let i = 1; i < D.length - 1; i++) { const d = Math.hypot(D[i][0] - m[0], D[i][1] - m[1]); if (d < bd) { bd = d; bi = i; } } return { r, i: bi }; }).sort((a, b) => a.i - b.i);
      let prevN = addNode(D[0][0], D[0][1]), prevI = 0;
      for (const c of cuts) {
        const n = addNode(D[c.i][0], D[c.i][1]);
        mkEdge(prevN, n, D.slice(prevI, c.i + 1), 'xway', '은하 고가도로', { deck: true, ys: ys.slice(prevI, c.i + 1) });
        c.node = n; c.y = ys[c.i]; prevN = n; prevI = c.i;
      }
      const nEnd = addNode(D[D.length - 1][0], D[D.length - 1][1]);
      mkEdge(prevN, nEnd, D.slice(prevI), 'xway', '은하 고가도로', { deck: true, ys: ys.slice(prevI) });
      // 램프: 은하천남로에서 갈라져(처음 28m는 길 높이) 고가 높이까지 완만하게 오른다 (양방향 2차로)
      for (const c of cuts) {
        const r = c.r, foot = r.pts[0];
        let be = null, bu = 0, bd = 1e9;
        for (const e of W.edges) { if (e.name !== '은하천남로') continue; for (let i = 0; i < e.pts.length - 1; i++) { const a = e.pts[i], b = e.pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1, t = clamp(((foot[0] - a[0]) * dx + (foot[1] - a[1]) * dz) / L2, 0, 1), d = Math.hypot(foot[0] - a[0] - dx * t, foot[1] - a[1] - dz * t); if (d < bd) { bd = d; be = e; bu = e.cum[i] + t * Math.sqrt(L2); } } }
        const fn = splitAt(be, bu), F = W.nodes[fn];
        const P = densify([[F.x, F.z], ...r.pts.slice(1, -1), [D[c.i][0], D[c.i][1]]], 5);
        const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
        const L = cum[cum.length - 1], y0 = Terrain.h(P[0][0], P[0][1]);
        const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
        const rys = P.map((p, i) => cum[i] < 28 ? Terrain.h(p[0], p[1]) : (Terrain.h(P[0][0], P[0][1]) * 0 + y0 + (c.y - y0) * ss(28, L - 6, cum[i])));
        mkEdge(fn, c.node, P, 'ramp', r.name, { deck: true, ys: rys });
      }
    }
    /* ----- 지하차도: 큰길 가운데 차로가 교차로 앞에서 내려가 밑으로 지나간다. 바깥 차로는 땅 위에 남는다 ----- */
    W.unders = [];
    for (const U of M.unders) {
      const inc = new Map(); for (const e of W.edges) for (const n of [e.a, e.b]) (inc.get(n) || inc.set(n, []).get(n)).push(e);
      let X = null, bd = 15;
      for (const [n, L] of inc) { const N = W.nodes[n], d = Math.hypot(N.x - U.x, N.z - U.z); if (d < bd && L.filter(e => e.name === U.road).length >= 2 && L.some(e => e.name === U.cross)) { bd = d; X = n; } }
      if (X === null) continue;
      const ce = inc.get(X).find(e => e.name === U.cross), Lb = ce.hw + ce.sw + 5;   // 상자 구간 반길이 (교차로 + 여유)
      const sides = [];
      for (const e0 of inc.get(X).filter(e => e.name === U.road)) {
        // X 에서 바깥쪽으로 같은 이름 길을 따라가며 다음 교차로까지 거리를 잰다
        let cur = X, e = e0, acc = 0, jd = 1e9; const chain = [];
        for (let g = 0; g < 30; g++) {
          chain.push({ e, from: cur, acc });
          const nx = e.a === cur ? e.b : e.a; acc += e.len;
          const L = inc.get(nx) || [];
          if (L.length >= 3) { jd = acc; break; }
          const ne = L.find(q => q !== e && q.name === U.road); if (!ne || acc > 260) break;
          cur = nx; e = ne;
        }
        const Lr = clamp(Math.min(jd, acc) - Lb - 24, 40, 85), S = Lb + Lr;
        const c = chain.find(q => q.acc <= S && q.acc + q.e.len > S); if (!c) continue;
        const u = c.e.a === c.from ? S - c.acc : c.e.len - (S - c.acc);
        sides.push({ chain, S, c, u, Lr });
      }
      if (sides.length !== 2) continue;
      // 지하로 가는 차로 수(한 방향) = 차로의 절반, 지하차도 반폭 = 그 바깥 차로와의 경계
      const lanes0 = W.edges.find(e => e.name === U.road).lanes, kk = Math.max(1, Math.floor(lanes0.length / 2)), hwT = (lanes0[kk - 1] + lanes0[kk]) / 2 - 0.2;
      const ends = [], paths = [];
      for (const sd of sides) {
        const fromA = sd.c.e.a === sd.c.from, nid = splitAt(sd.c.e, sd.u), inner = fromA ? sd.c.e : W.edges[W.edges.length - 1];
        ends.push(nid); W.nodes[nid].fork = true;
        // X ~ 갈라지는 점 사이 지상 간선: 바깥 차로만
        const seg = [];
        for (const q of sd.chain) { if (q.acc >= sd.S) break; seg.push({ e: q === sd.c ? inner : q.e, from: q.from }); }
        for (const q of seg) { q.e.lanes = lanes0.slice(kk); q.e.rider = lanes0[kk]; q.e.over = U.name; }
        // X → 갈라지는 점 꺾은선
        const pts = [];
        for (const q of seg) { const P = q.e.a === q.from ? q.e.pts : q.e.pts.slice().reverse(); for (const p of (pts.length ? P.slice(1) : P)) pts.push(p); }
        paths.push(pts);
      }
      const P = densify([...paths[0].slice().reverse(), ...paths[1].slice(1)], 3);
      const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
      const L = cum[cum.length - 1], sx = sides[0].S, D = 6.2;
      const depth = s => { if (Math.abs(s - sx) <= Lb) return D; const t = s < sx ? s / (sx - Lb) : (L - s) / (L - sx - Lb); return D * (1 - Math.cos(Math.PI * clamp(t, 0, 1))) / 2; };
      const ys = P.map((p, i) => Terrain.h(p[0], p[1]) - depth(cum[i]));
      const e = mkEdge(ends[0], ends[1], P, 'under', U.name, { deck: true, under: true, ys, lanes: lanes0.slice(0, kk), rider: lanes0[kk - 1], hw: hwT });
      W.unders.push({ name: U.name, e, sx, Lb, D, hw: hwT, X });
    }
    // 셰이더: 지하차도가 터진(지붕 없는) 구간 = 땅·차선을 그리지 않을 곳
    {
      const f = v => v.toFixed(2);
      let src = 'bool trCut(vec2 p) {\n  vec2 d; float t;\n';
      for (const ud of W.unders) {
        const e = ud.e, w = ud.hw + 0.35;
        for (const [s0, s1] of [[0, ud.sx - ud.Lb], [ud.sx + ud.Lb, e.len]]) {
          const n = Math.max(1, Math.ceil((s1 - s0) / 10)), Q = []; for (let i = 0; i <= n; i++) Q.push(ept(e, s0 + (s1 - s0) * i / n));
          const xs = Q.map(q => q[0]), zs = Q.map(q => q[1]);
          src += `  if (p.x > ${f(Math.min(...xs) - w)} && p.x < ${f(Math.max(...xs) + w)} && p.y > ${f(Math.min(...zs) - w)} && p.y < ${f(Math.max(...zs) + w)}) {\n`;
          for (let i = 0; i < n; i++) {
            const a = Q[i], b = Q[i + 1], dx = b[0] - a[0], dz = b[1] - a[1];
            src += `    d = p - vec2(${f(a[0])}, ${f(a[1])}); t = dot(d, vec2(${f(dx)}, ${f(dz)})) / ${f(dx * dx + dz * dz)}; if (t >= 0.0 && t <= 1.0 && abs(d.x * ${f(-dz)} + d.y * ${f(dx)}) < ${f(w * Math.hypot(dx, dz))}) return true;\n`;
          }
          src += '  }\n';
        }
      }
      Terrain.setCut(src + '  return false;\n}');
    }
    for (const e of W.edges) {
      for (const [nid, dir] of [[e.a, 1], [e.b, -1]]) {
        const n = W.nodes[nid], P = e.pts, p0 = dir > 0 ? P[0] : P[P.length - 1];
        let q = dir > 0 ? P[1] : P[P.length - 2];
        const L = dir > 0 ? P : P.slice().reverse();
        for (const pp of L) if (Math.hypot(pp[0] - p0[0], pp[1] - p0[1]) > 4) { q = pp; break; }
        const dx = q[0] - p0[0], dz = q[1] - p0[1], l = Math.hypot(dx, dz) || 1;
        n.out.push({ e, dir, dx: dx / l, dz: dz / l });
      }
    }
    // 막다른 길(지도 끝 골목 등): 끝에서 돌아 나와야 하므로 일방통행이면 양방향으로 바꾼다
    // (일방통행으로 들어간 차가 끝에서 돌아 역주행하다 뒤따라 들어오는 차와 마주쳐 줄줄이 갇혔다)
    // e.dead = 그 길로 들어가면 막다른 끝에 닿는다 (차는 웬만하면 들어가지 않는다)
    for (const n of W.nodes) {
      const onEdge = (n.x < 1.5 || n.x > SX - 1.5 || n.z < 1.5 || n.z > SZ - 1.5) && n.out.length === 1 && n.out[0].e.rank >= 3;
      if (n.out.length !== 1 || onEdge) continue;
      let cur = n, e = n.out[0].e;
      for (let k = 0; k < 60; k++) {
        e.dead = n.id;
        if (e.oneway) { const ty = RTY[e.kind]; e.oneway = 0; e.lanes = ty.lanes; e.rider = ty.rider; }
        const nx = W.nodes[e.a === cur.id ? e.b : e.a]; if (nx.out.length !== 2) break;
        const o = nx.out.find(q => q.e !== e); if (!o || o.e.dead !== undefined) break;
        cur = nx; e = o.e;
      }
    }
    for (const n of W.nodes) {
      n.deg = n.out.length;
      n.edge = (n.x < 1.5 || n.x > SX - 1.5 || n.z < 1.5 || n.z > SZ - 1.5) && n.out.length === 1 && n.out[0].e.rank >= 3;   // 지도 끝 큰길 (터널로 이어짐). 골목은 벽으로 막힌 막다른 길
      const major = n.out.filter(o => o.e.rank >= 3);
      n.signal = n.deg >= 3 && major.length >= 3 && !n.out.some(o => o.e.deck) && !n.fork;
      n.par = n.id & 1;
      // 신호 위상: 가장 큰 길의 축과 나란하면 0, 아니면 1
      n.phase = new Map(); n.clr = new Map();
      const ax = n.out.slice().sort((a, b) => b.e.rank - a.e.rank)[0];
      for (const o of n.out) {
        n.phase.set(o.e.id, ax && Math.abs(o.dx * ax.dx + o.dz * ax.dz) > 0.7 ? 0 : 1);
        // 교차로 반경: 다른 길 폭 / 사이각 (길게 비스듬히 만나면 더 뒤에서 멈춘다)
        let c = 0;
        if (n.deg >= 3) for (const p of n.out) {
          if (p === o) continue;
          const sn = Math.abs(o.dx * p.dz - o.dz * p.dx);
          c = Math.max(c, Math.min(18, (p.e.hw + (p.e.t === 'C' ? 0.6 : p.e.sw)) / Math.max(0.45, sn)));
        }
        n.clr.set(o.e.id, Math.min(n.fork ? 10 : c, o.e.len * 0.45));   // 지하차도 갈림목은 차로를 옮겨 타는 구간 10m
      }
    }
  }
  const NODES = W.nodes, EDGES = W.edges;
  // 간선 위 한 점: u = a 에서부터 잰 거리 → [x, z, 접선x, 접선z]
  function ept(e, u) {
    const P = e.pts, C = e.cum;
    if (u <= 0) { const dx = P[1][0] - P[0][0], dz = P[1][1] - P[0][1], l = Math.hypot(dx, dz) || 1; return [P[0][0] + dx / l * u, P[0][1] + dz / l * u, dx / l, dz / l]; }
    if (u >= e.len) { const n = P.length, dx = P[n - 1][0] - P[n - 2][0], dz = P[n - 1][1] - P[n - 2][1], l = Math.hypot(dx, dz) || 1, k = u - e.len; return [P[n - 1][0] + dx / l * k, P[n - 1][1] + dz / l * k, dx / l, dz / l]; }
    let lo = 0, hi = C.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (C[m] <= u) lo = m; else hi = m; }
    const a = P[lo], b = P[hi], L = C[hi] - C[lo] || 1, t = (u - C[lo]) / L, dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    return [a[0] + dx * t, a[1] + dz * t, dx / l, dz / l];
  }
  W.ept = ept;
  W.clr = (nid, e) => NODES[nid].clr.get(e.id) || 0;
  W.endNode = (e, dir) => (dir > 0 ? e.b : e.a);
  W.startNode = (e, dir) => (dir > 0 ? e.a : e.b);
  W.signalAt = nid => NODES[nid].signal;
  W.stopGap = nid => (NODES[nid].signal ? STOPGAP : STOPGAP_MIN);

  // 간선 공간 격자 (점 → 가까운 도로)
  const EG = new Map(), EC = 20, ek = (i, j) => (i + 20) * 1000 + (j + 20);
  for (const e of EDGES) for (let s = 0; s < e.pts.length - 1; s++) {
    const a = e.pts[s], b = e.pts[s + 1], m = e.hw + 2;
    for (let i = Math.floor((Math.min(a[0], b[0]) - m) / EC); i <= Math.floor((Math.max(a[0], b[0]) + m) / EC); i++)
      for (let j = Math.floor((Math.min(a[1], b[1]) - m) / EC); j <= Math.floor((Math.max(a[1], b[1]) + m) / EC); j++) {
        const k = ek(i, j); if (!EG.has(k)) EG.set(k, []); EG.get(k).push([e, s]);
      }
  }
  // 가장 가까운 간선 (maxD 안). lat: 간선 진행(a→b) 방향 기준 오른쪽 +
  W.nearestEdge = function (x, z, maxD, filter) {
    let best = null, bd = maxD === undefined ? 1e9 : maxD;
    const scan = list => {
      for (const [e, s] of list) {
        if (e.path && !(filter && filter.path)) continue;   // 둔치 경사로는 높이 계산(filter.path)에서만
        if (filter ? !filter(e) : e.deck) continue;   // 기본은 땅 위 길만 (고가·램프 제외)
        const a = e.pts[s], b = e.pts[s + 1], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
        const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / L2, 0, 1), px = a[0] + dx * t, pz = a[1] + dz * t, d = Math.hypot(x - px, z - pz);
        if (d < bd) { const l = Math.sqrt(L2); bd = d; best = { e, u: e.cum[s] + t * l, d, lat: ((x - px) * -dz + (z - pz) * dx) / l, x: px, z: pz, tx: dx / l, tz: dz / l }; }
      }
    };
    const R = maxD === undefined ? 3 : Math.ceil(maxD / EC) + 1;
    const ci = Math.floor(x / EC), cj = Math.floor(z / EC);
    for (let r = 0; r <= R; r++) {
      for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue;
        const L = EG.get(ek(i, j)); if (L) scan(L);
      }
      if (best && bd < r * EC) break;
    }
    if (!best && maxD === undefined) for (const e of EDGES) for (let s = 0; s < e.pts.length - 1; s++) scan([[e, s]]);
    return best;
  };
  // 점이 어느 차도 위든 올라가 있는지 (margin 만큼 넉넉히)
  W.onRoad = function (x, z, margin, withDeck) {
    const m = margin || 0;
    for (const [e, s] of EG.get(ek(Math.floor(x / EC), Math.floor(z / EC))) || []) {
      if (e.deck && !withDeck) continue;
      const a = e.pts[s], b = e.pts[s + 1], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
      const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / L2, 0, 1);
      if (Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < e.hw + m) return e;
    }
    return null;
  };
  // 점이 올라가 있는 차도. cross = 교차로 안
  W.roadAt = function (x, z, upE) {
    const fl = e => e === upE || (e.deck && upE.deck && !e.path && !upE.path); fl.path = true;
    const n = upE ? W.nearestEdge(x, z, 30, fl) : W.nearestEdge(x, z, 12);
    if (!n || n.d > n.e.hw) return null;
    if (n.e.path) return { e: n.e, u: n.u, lat: n.lat, cross: false, node: null, tx: n.tx, tz: n.tz };   // 둔치 경사로 (교차로 없음)
    const e = n.e, ca = W.clr(e.a, e), cb = W.clr(e.b, e);
    const cross = (NODES[e.a].deg >= 3 && n.u < ca) || (NODES[e.b].deg >= 3 && n.u > e.len - cb);
    return { e, u: n.u, lat: n.lat, cross, node: n.u < e.len / 2 ? e.a : e.b, tx: n.tx, tz: n.tz };
  };
  W.nearNode = function (x, z, minDeg) {
    let b = null, bd = 1e9;
    for (const n of NODES) { if (minDeg && n.deg < minDeg) continue; const d = Math.hypot(n.x - x, n.z - z); if (d < bd) { bd = d; b = n; } }
    return b;
  };

  /* ---------- 신호등 ---------- */
  W.lightState = function (nid, e, tsec) {
    const n = NODES[nid], tau = (tsec + n.par * 18) % 36, ph = n.phase.get(e.id) || 0;
    const t = ph === 0 ? tau : (tau + 18) % 36;
    return t < 13 ? 'G' : t < 16 ? 'Y' : 'R';
  };
  W.updateLights = function (tsec) {
    if (W.waterTex) { W.waterTex.offset.x = -tsec * 0.045; W.waterTex.offset.y = Math.sin(tsec * 0.4) * 0.01; }
    const col = { G: 0x35e06a, Y: 0xffc23a, R: 0xff3b30 };
    for (let ph = 0; ph < 2; ph++) for (let par = 0; par < 2; par++) {
      const tau = (tsec + par * 18) % 36, t = ph === 0 ? tau : (tau + 18) % 36;
      W.lampMats[ph * 2 + par].color.setHex(col[t < 13 ? 'G' : t < 16 ? 'Y' : 'R']);
    }
  };

  /* ---------- 보도 판·건물 충돌 격자 ---------- */
  const SG = new Map(), SC = 16, sk = (i, j) => (i + 20) * 1000 + (j + 20);
  const bbox = P => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); } return { x0, x1, z0, z1 }; };
  function gridAdd(G, o, P, pad) {
    const b = bbox(P);
    for (let i = Math.floor((b.x0 - pad) / SC); i <= Math.floor((b.x1 + pad) / SC); i++) for (let j = Math.floor((b.z0 - pad) / SC); j <= Math.floor((b.z1 + pad) / SC); j++) {
      const k = sk(i, j); if (!G.has(k)) G.set(k, []); G.get(k).push(o);
    }
  }
  const SOL = new Map();
  function addSolid(P, o) { const s = Object.assign({ poly: ccw(P) }, o || {}); Object.assign(s, bbox(s.poly)); W.solids.push(s); gridAdd(SOL, s, s.poly, 1); return s; }
  W.addSolid = addSolid;
  W.solidsNear = (x, z) => SOL.get(sk(Math.floor(x / SC), Math.floor(z / SC))) || [];
  W.onSlab = function (x, z) {
    for (const s of SG.get(sk(Math.floor(x / SC), Math.floor(z / SC))) || []) if (x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1 && GEO.inside([x, z], s.poly)) return true;
    return false;
  };
  W.slabAt = function (x, z) {
    for (const s of SG.get(sk(Math.floor(x / SC), Math.floor(z / SC))) || []) if (x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1 && GEO.inside([x, z], s.poly)) return s;
    return null;
  };
  // 발밑 노면: 'road' 차도 · 'pave' 보도블록 · 'grass' 잔디(공원·둔치·단지 잔디, 보도판 안쪽 2.6m) · 'dirt' 흙(학교 운동장) · 'ground' 그 밖의 맨땅
  const GRASSY = { park: 'grass', stream: 'grass', apt: 'grass', school: 'dirt' };
  W.groundAt = function (x, z) {
    const s = W.slabAt(x, z);
    if (s) {
      const g = GRASSY[s.kind];
      if (g && GEO.polyDist([x, z], s.poly) > (s.kind === 'school' ? 0.4 : 2.6)) return g;
      return 'pave';
    }
    return W.onRoad(x, z) ? 'road' : 'ground';
  };
  // 원(r)과 건물·울타리 충돌. pos 를 밀어내고 충돌 법선을 돌려준다
  W.collide = function (pos, r, foot) {
    let hit = null;
    if (pos.up) {
      if (pos.x < 1.2) pos.x = 1.2; if (pos.x > SX - 1.2) pos.x = SX - 1.2; if (pos.z < 1.2) pos.z = 1.2; if (pos.z > SZ - 1.2) pos.z = SZ - 1.2;
      return pos.railHit ? { nx: 0, nz: 0, rail: true } : null;
    }
    const wh = W.waterPush(pos, r); if (wh) hit = wh;
    const seen = new Set();
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const L = SOL.get(sk(Math.floor((pos.x + di * r) / SC), Math.floor((pos.z + dj * r) / SC))); if (!L) continue;
      for (const S of L) {
        if (seen.has(S)) continue; seen.add(S);
        if (foot && S.bikeOnly) continue;
        if (pos.x < S.x0 - r || pos.x > S.x1 + r || pos.z < S.z0 - r || pos.z > S.z1 + r) continue;
        const P = S.poly, n = P.length, ins = GEO.inside([pos.x, pos.z], P);
        let bd = 1e9, bx = 0, bz = 0;
        for (let i = 0; i < n; i++) {
          const a = P[i], b = P[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
          const t = clamp(((pos.x - a[0]) * dx + (pos.z - a[1]) * dz) / L2, 0, 1), px = a[0] + dx * t, pz = a[1] + dz * t, d = Math.hypot(pos.x - px, pos.z - pz);
          if (d < bd) { bd = d; bx = px; bz = pz; }
        }
        if (!ins && bd >= r) continue;
        let nx = pos.x - bx, nz = pos.z - bz, l = Math.hypot(nx, nz);
        if (l < 1e-6) { const c = GEO.centroid(P); nx = pos.x - c[0]; nz = pos.z - c[1]; l = Math.hypot(nx, nz) || 1; }
        nx /= l; nz /= l;
        if (ins) { nx = -nx; nz = -nz; }
        pos.x = bx + nx * r; pos.z = bz + nz * r;
        hit = { nx, nz, gate: !!S.bikeOnly };
      }
    }
    if (pos.x < 1.2) { pos.x = 1.2; hit = { nx: 1, nz: 0 }; }
    if (pos.x > SX - 1.2) { pos.x = SX - 1.2; hit = { nx: -1, nz: 0 }; }
    if (pos.z < 1.2) { pos.z = 1.2; hit = { nx: 0, nz: 1 }; }
    if (pos.z > SZ - 1.2) { pos.z = SZ - 1.2; hit = { nx: 0, nz: -1 }; }
    return hit;
  };
  // 두 점 사이를 건물이 가리는지
  W.los = function (ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 4);
    for (let i = 1; i < n; i++) {
      const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n;
      for (const S of W.solidsNear(x, z)) if (S.h && x > S.x0 && x < S.x1 && z > S.z0 && z < S.z1 && GEO.inside([x, z], S.poly)) return false;
    }
    return true;
  };
  // 이름이 같은 길에서 조건(중간점)에 맞는 간선을 이어 한 줄로 (행사 통제 구간)
  W.roadRun = function (name, keep) {
    const E = EDGES.filter(e => { if (e.name !== name) return false; const m = ept(e, e.len / 2); return keep(m[0], m[1]); });
    if (!E.length) return null;
    const cnt = new Map(); for (const e of E) for (const n of [e.a, e.b]) cnt.set(n, (cnt.get(n) || 0) + 1);
    let start = E[0].a; for (const [n, k] of cnt) if (k === 1) { start = n; break; }
    const used = new Set(), path = [], order = [];
    let cur = start;
    for (let g = 0; g < E.length; g++) {
      const e = E.find(q => !used.has(q) && (q.a === cur || q.b === cur)); if (!e) break;
      used.add(e); order.push(e);
      const P = e.a === cur ? e.pts : e.pts.slice().reverse();
      for (const p of (path.length ? P.slice(1) : P)) path.push(p);
      cur = e.a === cur ? e.b : e.a;
    }
    const nodes = new Set(); for (const e of order) { nodes.add(e.a); nodes.add(e.b); }
    return { edges: new Set(order.map(e => e.id)), nodes: [...nodes].map(i => NODES[i]), ends: new Set([start, cur]), path, hw: Math.max(...order.map(e => e.hw)) };
  };
  // 높이 있는 간선의 노면 높이 (절대값)
  W.edgeY = function (e, u) {
    const C = e.cum, Y = e.ys; if (u <= 0) return Y[0]; if (u >= e.len) return Y[Y.length - 1];
    let lo = 0, hi = C.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (C[m] <= u) lo = m; else hi = m; }
    return Y[lo] + (Y[hi] - Y[lo]) * (u - C[lo]) / ((C[hi] - C[lo]) || 1);
  };
  W.surfY = P => (P.up ? P.ySurf : Terrain.h(P.x, P.z));
  // 주인공이 다리·고가·램프 위에 있는지 (높이가 이어지는 길만 탄다) + 난간 밖으로 못 나가게
  // 점이 간선의 앞 끝(-1)·뒤 끝(+1) 너머에 있는지 (끝 마디 방향 기준), 아니면 0
  function edgePast(e, x, z) {
    const p = e.pts, n = p.length, a = p[0], b = p[1], c = p[n - 2], d = p[n - 1];
    if ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1]) < 0) return -1;
    if ((x - d[0]) * (d[0] - c[0]) + (z - d[1]) * (d[1] - c[1]) > 0) return 1;
    return 0;
  }
  W.elevate = function (P, r) {
    const yPrev = P.ySurf !== undefined ? P.ySurf : Terrain.h(P.x, P.z);
    let best = null;
    for (const [e, s] of EG.get(ek(Math.floor(P.x / EC), Math.floor(P.z / EC))) || []) {
      if (!e.ys) continue;
      const a = e.pts[s], b = e.pts[s + 1], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
      const tr = ((P.x - a[0]) * dx + (P.z - a[1]) * dz) / L2;
      if (e.path && ((s === 0 && tr < 0) || (s === e.pts.length - 2 && tr > 1))) continue;   // 경사로 끝을 지나면 땅으로 (끝에서 붙잡지 않게)
      // 다리·램프 끝을 지났고 그 끝이 땅과 거의 같은 높이면 땅으로 내려간다
      // (끝 높이가 땅과 0.3m 넘게 어긋나면 난간처럼 붙잡혀 교차로로 못 나가던 문제, 2026-11-24 — 간선 전체의 끝 기준으로 봐야 옆 마디에 다시 안 붙잡힌다)
      const pe = edgePast(e, P.x, P.z);
      if (pe && Math.abs(e.ys[pe < 0 ? 0 : e.ys.length - 1] - Terrain.h(P.x, P.z)) < 1.3) continue;
      const t = clamp(tr, 0, 1), px = a[0] + dx * t, pz = a[1] + dz * t, d = Math.hypot(P.x - px, P.z - pz);
      const walk = e.deck ? 0.3 : 2.2, own = P.upE === e;
      // 여유 0.8m 는 이미 타고 있는 길에서만 (내려서지 않게). 새로 올라타는 길은 노면 폭 안에서만 (BUG-0007, 2026-11-27: 지상 차로 옆 램프로 끌려 올라갔다)
      if (e.under ? d > e.hw + (own ? 0.8 : 0) : d > e.hw + walk + (own ? 0.8 : 0)) continue;   // 지하차도는 입구로 들어온 경우만 (옆 차로에서 끌려 들어가지 않게)
      const y = W.edgeY(e, e.cum[s] + t * Math.sqrt(L2)), dy = Math.abs(y - yPrev);
      if (dy > (own ? 1.3 : 0.5)) continue;   // 옆에서 새로 올라탈 땐 턱이 거의 없을 때만 (램프 입구·이어진 다리는 높이가 이어져 있다)
      if (!best || d < best.d) best = { e, d, y, px, pz, walk };
    }
    const th = Terrain.h(P.x, P.z);
    P.railHit = false;
    if (best && (Math.abs(best.y - th) > 0.3 || best.e.path)) {   // 둔치 경사로는 땅에 붙어 있어도 경사로 노면으로
      P.up = true; P.upE = best.e; P.ySurf = best.y; P.lvl = best.e.under ? -1 : best.e.deck ? 1 : 0;
      const lim = best.e.hw + best.walk - (r || 0.3);
      if (best.d > lim) { const k = lim / best.d; P.x = best.px + (P.x - best.px) * k; P.z = best.pz + (P.z - best.pz) * k; P.railHit = true; }
    } else { P.up = false; P.upE = null; P.ySurf = th; P.lvl = 0; }
  };
  // 높이 따라 기울기 (오르막 +)
  W.slopeAt = function (P, hx, hz) {
    if (!P.up || !P.upE) return Terrain.slope(P.x, P.z, hx, hz);
    const fl = e => e === P.upE; fl.path = true;
    const ne = W.nearestEdge(P.x, P.z, 20, fl); if (!ne) return 0;
    const sg = Math.sign(hx * ne.tx + hz * ne.tz) || 1;
    return (W.edgeY(P.upE, ne.u + sg * 1.5) - W.edgeY(P.upE, ne.u - sg * 1.5)) / 3;
  };
  // 물: 다리 위가 아니면 들어갈 수 없다
  W.waterPush = function (pos, r) {
    if (pos.up) return null;
    const zs = MapGen.streamZ(pos.x); if (Math.abs(pos.z - zs) > MapGen.CH.water + 12) return null;
    const sd = MapGen.streamSD([pos.x, pos.z]), lim = MapGen.CH.water + (r || 0.3);
    if (Math.abs(sd) >= lim) return null;
    const g1 = MapGen.streamSD([pos.x + 0.5, pos.z]) - MapGen.streamSD([pos.x - 0.5, pos.z]), g2 = MapGen.streamSD([pos.x, pos.z + 0.5]) - MapGen.streamSD([pos.x, pos.z - 0.5]);
    const gl = Math.hypot(g1, g2) || 1, sg = sd >= 0 ? 1 : -1, k = lim - Math.abs(sd);
    pos.x += g1 / gl * sg * k; pos.z += g2 / gl * sg * k;
    return { nx: g1 / gl * sg, nz: g2 / gl * sg, water: true };
  };
  // 도보 시점: 카메라~주인공 사이(높이 CUT 위)만 잘라 낸다 (네 벽 + 바닥 평면이 모두 겹치는 곳만)
  W.clipPlanes = [];
  W.setClipBox = function (cx, cz, px, pz) {
    const P = W.clipPlanes; if (P.length < 5) return;
    let dx = px - cx, dz = pz - cz; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const nx = -dz, nz = dx, w = 3.2, nc = nx * cx + nz * cz, dc = dx * cx + dz * cz, dp = dx * px + dz * pz;
    P[1].normal.set(nx, 0, nz); P[1].constant = -(nc + w);
    P[2].normal.set(-nx, 0, -nz); P[2].constant = nc - w;
    P[3].normal.set(-dx, 0, -dz); P[3].constant = dc - 1;
    P[4].normal.set(dx, 0, dz); P[4].constant = -dp + 1.4;
  };
  W.inBump = (b, x, z) => { const dx = x - b.cx, dz = z - b.cz; return Math.abs(dx * b.ux + dz * b.uz) < b.hl && Math.abs(-dx * b.uz + dz * b.ux) < b.hw; };

  /* ---------- 텍스처 ---------- */
  function facadeTex(style, rng) {
    const S = 256, C = 64;
    const c = document.createElement('canvas'); c.width = c.height = S;
    const e = document.createElement('canvas'); e.width = e.height = S;
    const g = c.getContext('2d'), ge = e.getContext('2d');
    ge.fillStyle = '#000'; ge.fillRect(0, 0, S, S);
    g.fillStyle = style.wall; g.fillRect(0, 0, S, S);
    if (style.rib) { g.fillStyle = 'rgba(0,0,0,.10)'; for (let x = 0; x < S; x += 8) g.fillRect(x, 0, 3, S); }
    if (style.brick) {
      g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 1;
      for (let y = 0; y < S; y += 8) { g.beginPath(); g.moveTo(0, y + .5); g.lineTo(S, y + .5); g.stroke(); }
      for (let y = 0; y < S; y += 8) for (let x = (y / 8 % 2) * 8; x < S; x += 16) { g.beginPath(); g.moveTo(x + .5, y); g.lineTo(x + .5, y + 8); g.stroke(); }
    }
    for (let r = 0; r < 4; r++) for (let q = 0; q < 4; q++) {
      const x = q * C, y = r * C, [wx, wy, ww, wh] = style.win;
      g.fillStyle = style.frame; g.fillRect(x + wx - 2, y + wy - 2, ww + 4, wh + 4);
      g.fillStyle = style.glass; g.fillRect(x + wx, y + wy, ww, wh);
      g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x + wx, y + wy, ww, wh * 0.35);
      if (style.balcony) { g.fillStyle = style.frame; g.fillRect(x + 2, y + wy + wh + 2, C - 4, 5); }
      if (style.band) { g.fillStyle = style.band; g.fillRect(x, y + C - 6, C, 6); }
      if (rng() < style.lit) { ge.fillStyle = rng() < 0.3 ? '#cfe4ff' : '#ffd98a'; ge.fillRect(x + wx, y + wy, ww, wh); }
    }
    const tx = cv => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
    return { map: tx(c), emissiveMap: tx(e) };
  }
  const STYLES = {
    shop:   { wall: '#cdbfa6', frame: '#5a4a3a', glass: '#4a6478', win: [8, 14, 48, 34], lit: 0.75, band: '#8a7358' },
    villa:  { wall: '#9a5a44', frame: '#e8e0d0', glass: '#3a4a58', win: [18, 16, 28, 28], lit: 0.5, brick: true },
    apt:    { wall: '#d8d8d2', frame: '#8a8f96', glass: '#506a80', win: [6, 12, 52, 30], lit: 0.55, balcony: true },
    office: { wall: '#3a5068', frame: '#27384a', glass: '#6f9ab8', win: [4, 6, 56, 50], lit: 0.35 },
    house:  { wall: '#e6dcc4', frame: '#6a5a48', glass: '#4a5a68', win: [20, 18, 24, 24], lit: 0.6 },
    ware:   { wall: '#b4bac0', frame: '#8a929a', glass: '#5a6a78', win: [6, 6, 52, 8], lit: 0.25, rib: true },
    brick:  { wall: '#8e4c3a', frame: '#e6dccb', glass: '#3e5266', win: [10, 12, 44, 36], lit: 0.5, brick: true },
  };
  const ROOF = { shop: [.45, .42, .40], villa: [.36, .30, .28], apt: [.55, .56, .58], office: [.30, .34, .40], house: [.50, .28, .22], ware: [.42, .5, .58], brick: [.4, .32, .3] };
  // 평면도 용도 → 게임 건물 종류
  const USE2TYPE = {
    '오피스': 'office', '상업': 'shop', '근린상가': 'shop', '상가주택': 'shop', '단지상가': 'shop', '주유소': 'shop',
    '오피스텔': 'apt', '주상복합': 'apt', '아파트': 'apt', '빌라': 'villa', '연립주택': 'villa', '단독주택': 'house',
    '백화점': 'shop', '쇼핑몰': 'shop', '랜드마크': 'office', '호텔': 'office', '컨벤션': 'office', '학교': 'office', '교회': 'house',
    '대학': 'office', '시청': 'office', '병원': 'office', '경기장': 'office', '차고지': 'office', '물류창고': 'office', '공장': 'office',
  };
  // 겉모습만 다른 용도 (게임 속 종류는 위 표)
  const USE2STYLE = { '대학': 'brick', '물류창고': 'ware', '공장': 'ware', '차고지': 'ware', '경기장': 'ware' };

  function signMesh(text, bg, fg, w, h) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, 512, 128);
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 6; g.strokeRect(5, 5, 502, 118);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    let fs = 72; g.font = `bold ${fs}px "Malgun Gothic", sans-serif`;
    while (g.measureText(text).width > 470 && fs > 30) { fs -= 4; g.font = `bold ${fs}px "Malgun Gothic", sans-serif`; }
    g.fillText(text, 256, 68);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }));
  }
  W.signMesh = signMesh;
  function attachSign(scene, B, text, bg, fg) {
    const d = B.door, w = Math.min(8, (B.faceW || 8) - 1), s = signMesh(text, bg, fg, w, w * 0.25);
    s.position.set(d.fx + d.nx * 0.25, CURB + 4.4, d.fz + d.nz * 0.25);
    s.rotation.y = Math.atan2(d.nx, d.nz);
    if (B.base !== undefined) s.position.y += B.base - Terrain.h(s.position.x, s.position.z);
    scene.add(s);
    B.sign = s;
  }

  /* ---------- 생성 ---------- */
  W.build = function (scene) {
    const rng = mulberry32(20261119);
    const R = (a, b) => a + rng() * (b - a);
    const RI = (a, b) => Math.floor(R(a, b + 1));
    const pick = arr => arr[Math.floor(rng() * arr.length)];
    W.clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1000);
    W.clipPlanes = [W.clip, new THREE.Plane(new THREE.Vector3(1, 0, 0), 0), new THREE.Plane(new THREE.Vector3(1, 0, 0), 0), new THREE.Plane(new THREE.Vector3(1, 0, 0), 0), new THREE.Plane(new THREE.Vector3(1, 0, 0), 0)];

    const slab = new GB(), flat = new GB(), lines = new GB(), doorGB = { glass: new GB(), wood: new GB() };
    const fac = { shop: new GB(), villa: new GB(), apt: new GB(), office: new GB(), house: new GB(), ware: new GB(), brick: new GB() };
    const setLev = v => { flat.lev = v; for (const t in fac) fac[t].lev = v; };
    const STONE = [.56, .54, .5], LEDGE = [.44, .43, .41];
    // 비탈 위 건물: 바닥면에서 가장 높은 땅에 맞춰 수평으로, 낮은 쪽은 돌 토대로
    const levelUp = P => {
      const b = bbox(P), sp = Terrain.span(b.x0, b.z0, b.x1, b.z1);
      setLev(sp.base);
      if (sp.drop > 0.08) {
        const big = GEO.insetPoly(P.map(p => ({ p, f: 0 })), -0.08).map(q => q.p);
        flat.prism(big, CURB - sp.drop - 0.8, CURB + 0.02, STONE, { top: false });
        const ledge = GEO.insetPoly(P.map(p => ({ p, f: 0 })), -0.14).map(q => q.p);
        flat.prism(ledge, CURB - 0.22, CURB + 0.04, LEDGE);
      }
      return sp.base;
    };
    const trees = [];

    // 바닥(아스팔트)
    W.mats.ground = new THREE.MeshLambertMaterial({ color: 0x3b3e44 }); W.mats.ground.defines = { TR_CUT: '' };
    const gg = new THREE.PlaneGeometry(SX + 500, SZ + 500, Math.ceil((SX + 500) / 6), Math.ceil((SZ + 500) / 6));
    gg.rotateX(-Math.PI / 2); gg.translate(SX / 2, 0, SZ / 2);
    // 하천 둑·둔치 구간은 바닥(아스팔트)을 1m 낮춰서, 가파른 둑에서 잔디 위로 삐져나오지 않게
    { const pa = gg.attributes.position; for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), z = pa.getZ(i); if (Math.abs(z - MapGen.streamZ(x)) < 48 && Math.abs(MapGen.streamSD([x, z])) < MapGen.CH.top + 3) pa.setY(i, -1.2); } gg.computeVertexNormals(); }
    const ground = new THREE.Mesh(gg, W.mats.ground);
    scene.add(ground);

    /* ----- 보도 판 (연석 높이) ----- */
    const SLABCOL = { park: [.30, .52, .28], stream: [.34, .55, .30], apt: [.38, .58, .34], school: [.66, .58, .44], plaza: [.70, .66, .58], campus: [.55, .52, .47], depot: [.33, .34, .36] };
    // 보도 판 모서리가 교차로 차도 안으로 삐져나오면 모서리를 안쪽으로 당긴다
    const pullBack = P => P.map((p, i) => {
      if (!W.onRoad(p[0], p[1], -0.25)) return p;
      const a = P[(i - 1 + P.length) % P.length], b = P[(i + 1) % P.length];
      const d1 = GEO.nrm(GEO.sub(a, p)), d2 = GEO.nrm(GEO.sub(b, p));
      let bx = d1[0] + d2[0], bz = d1[1] + d2[1]; const l = Math.hypot(bx, bz);
      if (l < 0.2) { bx = -d1[1]; bz = d1[0]; } const L = Math.hypot(bx, bz) || 1; bx /= L; bz /= L;
      // 안쪽으로만 당긴다 (오목한 모서리에서 이등분선이 바깥을 향하면 반대로) — 바깥으로 밀면 차도로 뾰족하게 튀어나온다
      if (!GEO.inside([p[0] + bx * 0.3, p[1] + bz * 0.3], P)) { bx = -bx; bz = -bz; }
      for (let k = 0.5; k <= 8; k += 0.5) { const q = [p[0] + bx * k, p[1] + bz * k]; if (!GEO.inside(q, P)) break; if (!W.onRoad(q[0], q[1], -0.25)) return q; }
      return p;
    });
    // ① 길이 보도판을 가로지르면 보도판을 길 양쪽 가장자리에서 잘라 낸다.
    //    (게임용 도로망은 골목 끝을 다음 길까지 늘려 잇는데, 보도판은 그 전에 만들어져서 늘린 구간이 보도판에 묻혀 있었다)
    const clipQ = (Q, c, n, fCut) => {   // n 쪽(내적 ≥ 0)만 남긴다. 새로 생긴 자른 변은 f = fCut
      const out = [], m = Q.length, sd = p => (p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1];
      for (let i = 0; i < m; i++) {
        const a = Q[i], b = Q[(i + 1) % m], da = sd(a.p), db = sd(b.p);
        if (da >= 0) out.push({ p: a.p, f: a.f });
        if ((da >= 0) !== (db >= 0)) { const t = da / (da - db), p = [a.p[0] + (b.p[0] - a.p[0]) * t, a.p[1] + (b.p[1] - a.p[1]) * t]; out.push({ p, f: da >= 0 ? fCut : a.f }); }
      }
      return out;
    };
    let SLABS = M.slabs.map(s => ({ Q: s.Q, kind: s.kind, zone: s.zone, poly: s.poly }));
    W.slabCuts = [];
    for (const e of EDGES) {
      if (e.ys || e.deck || e.under) continue;
      for (let pass = 0; pass < 4; pass++) {
        let hit = null;
        for (const s of SLABS) {
          const bb = bbox(s.poly), eb = e._bb || (e._bb = bbox(e.pts)); if (eb.x1 < bb.x0 - 2 || eb.x0 > bb.x1 + 2 || eb.z1 < bb.z0 - 2 || eb.z0 > bb.z1 + 2) continue;
          let a = -1, b = -1;
          for (let u = 0; u <= e.len; u += 1) { const A = ept(e, u); if (GEO.inside([A[0], A[1]], s.poly)) { if (a < 0) a = u; b = u; } }
          if (a < 0 || b - a < 2.5) continue;
          // 끝이 보도판 안(막다른 길)이면 건너뛴다 — 길 전체를 가로지르는 경우만 자른다
          const inA = GEO.inside([NODES[e.a].x, NODES[e.a].z], s.poly), inB = GEO.inside([NODES[e.b].x, NODES[e.b].z], s.poly);
          if ((inA && NODES[e.a].deg === 1) || (inB && NODES[e.b].deg === 1)) continue;
          hit = { s, a, b }; break;
        }
        if (!hit) break;
        const A = ept(e, hit.a), B = ept(e, hit.b), dx = B[0] - A[0], dz = B[1] - A[1], l = Math.hypot(dx, dz) || 1, n = [-dz / l, dx / l], w = e.hw, f = e.hw + (e.sw || 0);
        const left = clipQ(hit.s.Q, [A[0] + n[0] * w, A[1] + n[1] * w], n, f), right = clipQ(hit.s.Q, [A[0] - n[0] * w, A[1] - n[1] * w], [-n[0], -n[1]], f);
        SLABS.splice(SLABS.indexOf(hit.s), 1);
        for (const q of [left, right]) if (q.length >= 3 && Math.abs(GEO.area(q.map(o => o.p))) > 6) SLABS.push({ Q: q, kind: hit.s.kind, zone: hit.s.zone, poly: q.map(o => o.p) });
        W.slabCuts.push(e.name + '@' + Math.round(A[0]) + ',' + Math.round(A[1]));
      }
    }
    // ② 교차로를 도는 차(좌·우회전)의 차체가 지나는 자리 — 보도판 모서리가 여기 걸리면 둥글게 깎는다
    const TURN = new Map(), TC = 4, tk = (i, j) => i * 100000 + j;
    for (const N of NODES) {
      if (N.deg < 3) continue;
      for (const oi of N.out) {
        const e1 = oi.e, d1 = -oi.dir; if (e1.deck || e1.under || (e1.oneway && e1.oneway !== d1)) continue;
        for (const oo of N.out) {
          if (oo === oi) continue; const e2 = oo.e; if (e2.deck || e2.under || (e2.oneway && e2.oneway !== oo.dir)) continue;
          const hx = -oi.dx, hz = -oi.dz, cr = hx * oo.dz - hz * oo.dx, dt = hx * oo.dx + hz * oo.dz; if (dt > 0.7) continue;
          const turnL = cr <= 0, hl = 1.6;
          const off1 = e1.oneway ? 0 : e1.lanes[turnL ? 0 : e1.lanes.length - 1], off2 = e2.oneway ? 0 : e2.lanes[turnL ? 0 : e2.lanes.length - 1];
          const s1 = Math.min(e1.len, W.clr(N.id, e1) + W.stopGap(N.id) + hl), u1 = d1 > 0 ? e1.len - s1 : s1, A = ept(e1, u1), ax = A[2] * d1, az = A[3] * d1;
          const p0 = [A[0] - az * off1, A[1] + ax * off1];
          const s2 = Math.min(e2.len, W.clr(N.id, e2) + 1 + hl), u2 = oo.dir > 0 ? s2 : e2.len - s2, B = ept(e2, u2), bx = B[2] * oo.dir, bz = B[3] * oo.dir;
          const p2 = [B[0] - bz * off2, B[1] + bx * off2];
          const den = ax * bz - az * bx; let p1 = [(p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2];
          if (Math.abs(den) > 0.15) { const t = ((p2[0] - p0[0]) * bz - (p2[1] - p0[1]) * bx) / den; if (t > 0 && t < 40) p1 = [p0[0] + ax * t, p0[1] + az * t]; }
          for (let t = 0; t <= 1.0001; t += 0.05) {
            const q = (1 - t) * (1 - t), r = 2 * (1 - t) * t, s = t * t, x = q * p0[0] + r * p1[0] + s * p2[0], z = q * p0[1] + r * p1[1] + s * p2[1];
            const k = tk(Math.floor(x / TC), Math.floor(z / TC)); (TURN.get(k) || TURN.set(k, []).get(k)).push([x, z]);
          }
        }
      }
    }
    const CAR_R = 1.25;   // 차 반폭 + 여유
    const onTurn = (x, z) => { const i = Math.floor(x / TC), j = Math.floor(z / TC); for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const p of TURN.get(tk(i + di, j + dj)) || []) if (Math.hypot(p[0] - x, p[1] - z) < CAR_R) return true; return false; };
    const roundTurns = P => {
      // 모서리 근처 변을 잘게 나눠, 도는 차 자리에 걸린 점을 안쪽으로 민다 → 둥글게 깎인 모서리
      const D = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = onTurn(a[0], a[1]) || onTurn(b[0], b[1]) ? Math.max(1, Math.ceil(L / 1.2)) : 1; for (let k = 0; k < n; k++) { if (!k) { D.push(a); continue; } const q = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]; q.gen = true; D.push(q); } }
      return D.map((p, i) => {
        if (!onTurn(p[0], p[1])) return p;
        const a = D[(i - 1 + D.length) % D.length], b = D[(i + 1) % D.length];
        let nx = -(b[1] - a[1]), nz = b[0] - a[0]; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;   // 반시계 다각형의 안쪽 법선
        // 안쪽인지는 그 자리에서 직접 확인 (큰 오목 다각형은 무게중심 방향이 틀려서 바깥 차도로 뾰족하게 밀던 버그)
        if (!GEO.inside([p[0] + nx * 0.3, p[1] + nz * 0.3], D)) { nx = -nx; nz = -nz; }
        for (let k = 0.4; k <= 7; k += 0.4) { const q = [p[0] + nx * k, p[1] + nz * k]; if (!GEO.inside(q, D)) break; if (!onTurn(q[0], q[1])) return q; }
        return p;
      });
    };
    W.turnRounded = 0;
    // 다각형이 스스로 꼬였는지 (꼬이면 깎기 전 모양을 쓴다 — 꼬인 다각형은 안쪽 띠 계산이 끝나지 않는다)
    const segX2 = (a, b, c, d) => { const r = [b[0] - a[0], b[1] - a[1]], q = [d[0] - c[0], d[1] - c[1]], den = r[0] * q[1] - r[1] * q[0]; if (Math.abs(den) < 1e-9) return false; const t = ((c[0] - a[0]) * q[1] - (c[1] - a[1]) * q[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den; return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6; };
    const simple = P => { const n = P.length; for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; if (segX2(P[i], P[(i + 1) % n], P[j], P[(j + 1) % n])) return false; } return true; };
    // 보도판 변을 2m 간격으로 나눈다 (곧은 변이 굽은 길 차로를 가로질러 덮는 것도 당겨 낼 수 있게)
    // 일직선 위의 점은 뺀다 (점이 많으면 보도판 삼각형 나누기가 아주 느려진다)
    const unsplit = P => { const Q = P.filter(p => !p.gen); return Q.length >= 3 ? Q : P; };
    const densify2 = P => { const D = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2)); for (let k = 0; k < n; k++) { if (!k) { D.push(a); continue; } const q = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]; q.gen = true; D.push(q); } } return D; };
    // 생성기가 만든 보도판에 가끔 있는 가시(차도 쪽으로 뾰족하게 튀어나온 꼭짓점)를 떼어 낸다
    const despike = P0 => {
      let P = P0.slice();
      for (let pass = 0; pass < 8 && P.length >= 3; pass++) {
        let cut = false;
        for (let i = 0; i < P.length && P.length >= 3; i++) {
          const p = P[i], a = P[(i - 1 + P.length) % P.length], b = P[(i + 1) % P.length];
          const v1 = [a[0] - p[0], a[1] - p[1]], v2 = [b[0] - p[0], b[1] - p[1]], l1 = Math.hypot(v1[0], v1[1]), l2 = Math.hypot(v2[0], v2[1]);
          if (l2 < 0.6 && P.length > 3 && !(p.cham && b.cham)) { P.splice(i, 1); i--; cut = true; continue; }   // 0.6m 안쪽으로 붙은 점은 하나로 (짧은 변이 바늘 끝을 가려 각도로 못 찾던 것) — 모따기로 생긴 면은 빼고 (BUG-0006)
          if (l1 < 1e-6) continue;
          const cos = (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2);
          if (cos < 0.7) continue;   // 45°보다 무디면 그대로
          // 볼록한(바깥으로 튀어나온) 꼭짓점만 — 오목한 홈을 메우면 길 틈이 보도로 막힌다
          const bx = v1[0] / l1 + v2[0] / l2, bz = v1[1] / l1 + v2[1] / l2, bl = Math.hypot(bx, bz) || 1;
          if (!GEO.inside([p[0] + bx / bl * 0.05, p[1] + bz / bl * 0.05], P)) continue;
          const area = 0.5 * l1 * l2 * Math.sqrt(Math.max(0, 1 - cos * cos)), nearRoad = W.onRoad(p[0], p[1], 0.6);
          // ① 20°보다 뾰족한 바늘(되접힌 가시)은 작으면 차도와 상관없이 떼고 ② 45°보다 뾰족한데 끝이 차도에 닿으면 뗀다 (2026-11-24: 예전엔 35°+차도 안쪽 0.3m 기준이라 모서리 깎기가 남긴 되접힌 가시를 놓쳤다)
          const thin = 2 * area / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1) < 1.5;   // 떼어 낼 삼각형 높이가 1.5m 안 (가늘고 긴 꼬리)
          if ((cos > 0.94 || nearRoad) && (area < 30 || (cos > 0.94 && thin)) && P.length > 3) { P.splice(i, 1); i--; cut = true; W.despiked = (W.despiked || 0) + 1; continue; }
          // ③ 큰 뾰족 모서리가 차도에 닿으면 끝을 잘라(모따기) 무디게
          if (nearRoad) {
            // 잘린 두 점이 차도를 벗어날 때까지 뒤로 (길고 가는 쐐기는 끝만 잘라선 여전히 차도에 걸린다)
            const off = q => !W.onRoad(q[0], q[1], 0);
            // 잘린 면이 0.8m 는 되게 (BUG-0006, 2026-11-27: 20° 바늘을 1.5m 에서 자르면 면이 0.49m 라 다음 바퀴의 '0.6m 안쪽 점 합치기'에 다시 뾰족해졌다)
            const minK = 0.4 / Math.max(0.05, Math.sin(Math.acos(Math.min(1, cos)) / 2));
            let k = Math.min(Math.max(1.5, minK), l1 * 0.4, l2 * 0.4);
            for (; k < Math.min(l1, l2) * 0.85; k += 0.5) if (off([p[0] + v1[0] / l1 * k, p[1] + v1[1] / l1 * k]) && off([p[0] + v2[0] / l2 * k, p[1] + v2[1] / l2 * k])) break;
            k = Math.min(k, Math.min(l1, l2) * 0.85);
            const c1 = [p[0] + v1[0] / l1 * k, p[1] + v1[1] / l1 * k], c2 = [p[0] + v2[0] / l2 * k, p[1] + v2[1] / l2 * k]; c1.cham = c2.cham = true;
            P.splice(i, 1, c1, c2);
            cut = true; W.despiked = (W.despiked || 0) + 1;
          }
        }
        if (!cut) break;
      }
      return P;
    };
    // 가는 꼬리 끊기 (2026-11-24): 꼭짓점이 멀리 떨어진 다른 변과 1m 안으로 붙어 있으면(목) 거기서 두 고리로 나눠,
    // 평균 폭이 0.8m도 안 되는 쪽(차도를 따라 길게 뻗은 꼬리)을 버린다. 꼬리는 그려지지도 않으면서 '보도 위'로 잡혀 길 한가운데서 연석에 걸렸다.
    W.necksCut = 0;
    const perim = L => { let per = 0; for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length]; per += Math.hypot(b[0] - a[0], b[1] - a[1]); } return per; };   // 둘레 12m 안의 작은 홈·잔물결은 그대로 (모서리 깎은 자리를 되돌리지 않게)
    const meanW = L => { let per = 0; for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length]; per += Math.hypot(b[0] - a[0], b[1] - a[1]); } return 2 * Math.abs(GEO.area(L)) / (per || 1); };
    const cutNeck = P0 => {
      let P = P0;
      for (let pass = 0; pass < 6; pass++) {
        const n = P.length; let done = false;
        for (let i = 0; i < n && !done; i++) for (let j = 0; j < n && !done; j++) {
          const dj = (j - i + n) % n; if (dj <= 1 || dj >= n - 1) continue;   // 이웃한 변은 빼고
          const p = P[i], a = P[j], b = P[(j + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
          const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2, 0, 1), X = [a[0] + dx * t, a[1] + dz * t];
          if (Math.hypot(p[0] - X[0], p[1] - X[1]) > 1.0) continue;
          const A = [], B = [X];
          for (let k = i; ; k = (k + 1) % n) { A.push(P[k]); if (k === j) break; }
          A.push(X);
          for (let k = (j + 1) % n; ; k = (k + 1) % n) { B.push(P[k]); if (k === i) break; }
          if (A.length < 3 || B.length < 3) continue;
          const aA = Math.abs(GEO.area(A)), aB = Math.abs(GEO.area(B));
          const [keep, drop] = aA >= aB ? [A, B] : [B, A];
          if (meanW(drop) > 0.8 || perim(drop) < 12 || Math.abs(GEO.area(keep)) < 4 || !simple(keep)) continue;
          P = keep; done = true; W.necksCut++;
        }
        if (!done) break;
      }
      return P;
    };
    // 두 덩이가 차도 위의 가는 목(폭 0.6m 안)으로만 이어진 보도판은 목에서 둘로 나눈다 → 각 덩이에 남은 목 반쪽은 cutNeck 이 꼬리로 떼어 낸다
    W.necksSplit = 0;
    const loopsAt = (P, i, j) => {
      const n = P.length, p = P[i], a = P[j], b = P[(j + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
      const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2, 0, 1), X = [a[0] + dx * t, a[1] + dz * t];
      const A = [], B = [X];
      for (let k = i; ; k = (k + 1) % n) { A.push(P[k]); if (k === j) break; }
      A.push(X);
      for (let k = (j + 1) % n; ; k = (k + 1) % n) { B.push(P[k]); if (k === i) break; }
      return { A, B, d: Math.hypot(p[0] - X[0], p[1] - X[1]) };
    };
    const findNeck = P => {
      const n = P.length;
      for (let i = 0; i < n; i++) {
        if (!W.onRoad(P[i][0], P[i][1], 0)) continue;
        for (let j = 0; j < n; j++) {
          const dj = (j - i + n) % n; if (dj <= 1 || dj >= n - 1) continue;
          const L = loopsAt(P, i, j); if (L.d > 0.6 || L.A.length < 3 || L.B.length < 3) continue;
          if (Math.abs(GEO.area(L.A)) < 20 || Math.abs(GEO.area(L.B)) < 20 || meanW(L.A) < 0.8 || meanW(L.B) < 0.8) continue;
          if (!simple(L.A) || !simple(L.B)) continue;
          return [L.A, L.B];
        }
      }
      return null;
    };
    const splitNecks = P0 => {
      const out = [], st = [cutNeck(P0)];
      for (let g = 0; st.length && g < 12; g++) { const P = st.pop(), sp = findNeck(P); if (!sp) { out.push(P); continue; } W.necksSplit++; st.push(cutNeck(ccw(sp[0])), cutNeck(ccw(sp[1]))); }
      return out.concat(st);
    };
    for (const s0 of SLABS) {
      s0.poly = despike(s0.poly);
      let P0 = unsplit(ccw(pullBack(densify2(ccw(s0.poly))))); if (!simple(P0)) P0 = ccw(pullBack(ccw(s0.poly)));
      let P = unsplit(ccw(roundTurns(P0))); if (P.length !== P0.length || P.some((p, i) => p !== P0[i])) { if (simple(P)) W.turnRounded++; else P = P0; }
      { const P2 = despike(P); if ((P2.length !== P.length || P2.some((p, i) => p !== P[i])) && P2.length >= 3 && (simple(P2) || !simple(P))) P = P2; }
      // 마지막으로 한 번 더: 가시를 떼거나 모서리를 깎으며 생긴 곧은 변이 굽은 차도 위를 가로지르면 안쪽으로 당긴다 (2026-11-24)
      { const P3 = unsplit(ccw(pullBack(densify2(P)))); if (P3.length >= 3 && P3.length !== P.length && simple(P3)) P = P3; }
      const parts = splitNecks(P).filter(q => q.length >= 3 && Math.abs(GEO.area(q)) >= 4);
      if (!parts.length) continue;
      for (const P of parts) {
      const S = Object.assign({ poly: P, kind: s0.kind, zone: s0.zone, Q: s0.Q }, bbox(P));
      W.slabs.push(S); gridAdd(SG, S, P, 0);
      slab.prism(P, 0, CURB, [1, 1, 1]);
      if (SLABCOL[s0.kind]) flat.poly(GEO.insetPoly(P.map(p => ({ p, f: 0 })), s0.kind === 'apt' || s0.kind === 'stream' || s0.kind === 'park' ? 2.6 : 0.4).map(q => q.p), CURB + 0.012, SLABCOL[s0.kind]);
      // 가로수: 큰길 쪽 보도
      const Q = s0.Q;
      if (P === parts[0] && (s0.kind === 'lot' || s0.kind === 'plaza' || s0.kind === 'apt' || s0.kind === 'school' || s0.kind === 'campus')) for (let i = 0; i < Q.length; i++) {   // 나뉜 덩이가 여럿이어도 가로수는 한 번만
        if (Q[i].f < 7) continue;
        const a = Q[i].p, b = Q[(i + 1) % Q.length].p, L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 14) continue;
        const nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
        for (let s = 7; s < L - 7; s += R(11, 16)) trees.push([a[0] + (b[0] - a[0]) * s / L + nx * 0.9, a[1] + (b[1] - a[1]) * s / L + nz * 0.9]);
      }
      if (s0.kind === 'park') { const b = bbox(P); for (let k = 0; k < Math.abs(GEO.area(P)) / 110; k++) { const p = [R(b.x0, b.x1), R(b.z0, b.z1)]; if (GEO.inside(p, P) && GEO.polyDist(p, P) > 4) trees.push(p); } }
      }
    }
    // 하천 물길: 둔치 바닥보다 살짝 위, 흐르는 무늬 (다리 밑으로도 이어진다)
    {
      const S = M.stream, water = new GB(), WW = MapGen.CH.water;
      for (let i = 0; i < S.length - 1; i++) {
        const a = S[i], b = S[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l * WW, nz = dx / l * WW;
        water.poly(ccw([[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]]), CURB + 0.06, [1, 1, 1]);
      }
      const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
      g.fillStyle = '#3d7fb0'; g.fillRect(0, 0, 128, 128);
      for (let k = 0; k < 70; k++) { const x = Math.random() * 128, y = Math.random() * 128, w = 8 + Math.random() * 22; g.strokeStyle = `rgba(${200 + Math.random() * 55 | 0},235,255,${0.15 + Math.random() * 0.3})`; g.lineWidth = 1 + Math.random() * 1.5; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y - 2, x + w, y); g.stroke(); }
      const tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.repeat.set(0.35, 0.35);
      W.waterTex = tex;
      scene.add(new THREE.Mesh(water.build(), new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, side: THREE.DoubleSide })));
      for (const p of M.parks) W.parks.push({ name: p.name, x: GEO.centroid(p.poly)[0], z: GEO.centroid(p.poly)[1], poly: p.poly });
      W.parks.push({ name: '은하천 둔치', x: 640, z: 640, poly: null });
    }
    // 피크닉 자리: 은하천 둔치(물길·고가 밑 피함)와 공원 잔디
    W.picnicSpots = [];
    for (const S of W.slabs) {
      if (S.kind !== 'park' && S.kind !== 'stream') continue;
      const A = Math.abs(GEO.area(S.poly)), n = Math.max(1, Math.round(A / (S.kind === 'stream' ? 1800 : 1500)));
      for (let k = 0, tries = 0; k < n && tries < n * 40; tries++) {
        const p = [R(S.x0, S.x1), R(S.z0, S.z1)];
        if (!GEO.inside(p, S.poly) || GEO.polyDist(p, S.poly) < 5) continue;
        if (S.kind === 'stream') { const sd = MapGen.streamSD(p); if (!(sd < -(MapGen.CH.water + 2.5) && sd > -(MapGen.CH.bot - 1.5))) continue; }
        if (W.onRoad(p[0], p[1], 4) || W.picnicSpots.some(q => Math.hypot(q.x - p[0], q.z - p[1]) < 14)) continue;
        const pk = W.parks.find(q => q.poly && GEO.inside(p, q.poly));
        W.picnicSpots.push({ x: p[0], z: p[1], name: S.kind === 'stream' ? '은하천 둔치' : (pk ? pk.name : '공원'), park: S.kind !== 'stream' });
        k++;
      }
    }
    // 학교 운동장, 랜드마크 광장
    for (const f of M.fields) flat.poly(ccw(f.poly), CURB + 0.02, [.72, .55, .38]);
    for (const f of M.lawns) {
      flat.poly(ccw(f.poly), CURB + 0.02, [.36, .58, .32]);
      const c = GEO.centroid(f.poly); for (let k = 0; k < 10; k++) { const p = [c[0] + R(-38, 38), c[1] + R(-24, 24)]; if (GEO.inside(p, f.poly) && GEO.polyDist(p, f.poly) > 3) trees.push(p); }
    }
    // 버스 차고지: 줄 맞춰 선 시내버스
    W.depots = [];
    for (const dp of M.depots || []) {
      const u = dp.u, v = dp.v, BC = [[.16, .35, .69], [.23, .6, .29], [.82, .19, .19], [.88, .69, .13]];
      let k = 0;
      for (let cu = dp.u0 + 2; cu < dp.u1 - 2; cu += 4.2) for (let cv = dp.v0 + 7; cv < dp.v1 - 6; cv += 15) {
        const x = u[0] * cu + v[0] * cv, z = u[1] * cu + v[1] * cv; if (!GEO.inside([x, z], dp.poly)) continue;
        const col = BC[k++ % 4];
        flat.obox(x, z, v[0], v[1], 5.2, 1.25, CURB + 0.35, CURB + 3.0, col, { topCol: [.85, .86, .88] });
        flat.obox(x, z, v[0], v[1], 4.9, 1.27, CURB + 1.35, CURB + 2.35, [.12, .15, .2]);
        addSolid(orect(x, z, v[0], v[1], 5.2, 1.25));
      }
      W.depots.push({ name: dp.name, x: GEO.centroid(dp.poly)[0], z: GEO.centroid(dp.poly)[1] });
    }

    /* ----- 건물 ----- */
    let bid = 0;
    const doorFor = (P, type, lux) => {
      // 길 쪽을 보는 가장 좋은 변 (빌라·주택은 골목 쪽, 나머지는 큰길 쪽)
      let best = null;
      for (let i = 0; i < P.length; i++) {
        const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 3) continue;
        const nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
        let sc;
        if (lux) sc = nz + L * 0.01;   // 단지 안 동: 남쪽 현관
        else {
          const ne = W.nearestEdge(mx + nx * 3, mz + nz * 3, 14); if (!ne || ne.d > ne.e.hw + 6) continue;
          const pref = (type === 'villa' || type === 'house') ? (ne.e.t === 'C' ? 3 : 1) : ne.e.rank;
          sc = pref * 10 + Math.min(L, 30) * 0.2 - ne.d * 0.3;
        }
        if (!best || sc > best.sc) best = { sc, fx: mx, fz: mz, nx, nz, L };
      }
      if (!best) { const a = P[0], b = P[1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; best = { fx: (a[0] + b[0]) / 2, fz: (a[1] + b[1]) / 2, nx: (b[1] - a[1]) / L, nz: -(b[0] - a[0]) / L, L }; }
      const off = lux ? 1.5 : 1.9;
      return { fx: best.fx, fz: best.fz, nx: best.nx, nz: best.nz, x: best.fx + best.nx * off, z: best.fz + best.nz * off, w: best.L };
    };
    // 🚪 건물 입구: 문 그림(GPT 텍스처 art/tex/door_*.png — 문틀·문짝·손잡이) 한 장 + 차양 + 앞 계단
    //   문 앞 보도 높이에 수평으로 세우고 돌 받침(바깥 0.14m)보다 앞(0.17m)에 둔다 — 예전엔 받침 띠가 문 아래를 가렸다
    //   문이 3천 개가 넘어서 입체 부품은 차양·계단 둘만 (문 하나에 삼각형 22개)
    //   hw = 문(틀 포함) 폭의 절반, H = 문 높이, style = 'glass'(상가·사무실) | 'wood'(주택·빌라)
    const putDoor = (d, hw, H, style) => {
      const lev = Terrain.h(d.fx + d.nx * 0.8, d.fz + d.nz * 0.8), sv = flat.lev; flat.lev = lev;
      const ux = -d.nz, uz = d.nx, nx = d.nx, nz = d.nz, glass = style === 'glass';
      const at = (u, n) => [d.fx + ux * u + nx * n, d.fz + uz * u + nz * n];
      const box = (u, n, hl, hn, y0, y1, col, o) => { const [x, z] = at(u, n); flat.obox(x, z, ux, uz, hl, hn, y0, y1, col, o); };
      const y0 = CURB + 0.14, top = y0 + H;
      box(0, 0.67, hw + 0.3, 0.5, CURB - 1.2, y0, [.6, .58, .55], { topCol: [.7, .68, .64] });   // 앞 계단 (아래는 땅속까지 — 비탈에서도 안 뜬다)
      box(0, 0.67, hw + 0.25, 0.55, top + 0.12, top + 0.24, glass ? [.26, .28, .31] : [.5, .3, .22], { topCol: glass ? [.36, .38, .41] : [.58, .36, .26] });   // 차양
      // 문 그림: 밖에서 볼 때 왼쪽이 그림 왼쪽
      const g = doorGB[style]; g.lev = lev;
      const [lx, lz] = at(hw, 0.17), [rx, rz] = at(-hw, 0.17);
      g.quad([lx, y0, lz], [rx, y0, rz], [rx, top, rz], [lx, top, lz], nx, 0, nz, 1, 1, [1, 1, 1]);
      flat.lev = sv;
    };
    const NAMES = {
      villa: ['행복', '무지개', '한솔', '은하', '장미', '대성', '우정', '샛별', '청솔', '그린', '버들', '달빛'],
      office: ['삼정', '대흥', '코리아', '중앙', '태평', '서광', '은하', '한빛', '아이티', '레이크'],
    };
    const cxByName = new Map();
    for (const c of M.complexes) cxByName.set(c.name, c);
    const mkBuilding = (b0) => {
      const P = ccw(b0.poly.map(p => p.slice()));
      const type = USE2TYPE[b0.use] || 'shop', floors = b0.floors, h = Math.max(3, floors * 3);
      const lux = b0.use === '아파트' && !!b0.cplx;
      const tint = type === 'office' ? [R(.8, 1), R(.85, 1), 1] : [R(.82, 1), R(.82, 1), R(.8, .98)];
      const base = levelUp(P);
      if (b0.tower && b0.podium) {
        const PH = b0.podium * 3, T4 = ccw(b0.tower.map(p => p.slice()));
        fac.shop.prism(P, CURB, CURB + PH, [1, .97, .92], { s: 12, top: false });
        flat.poly(P, CURB + PH, [.42, .44, .46]);
        fac.apt.prism(T4, CURB + PH, CURB + h, tint, { s: 12, top: false });
        flat.poly(T4, CURB + h, ROOF.office);
      } else {
        const sty = USE2STYLE[b0.use] || type;
        fac[sty].prism(P, CURB, CURB + h, sty === 'ware' ? [1, 1, 1] : tint, { s: 12, top: false });
        flat.poly(P, CURB + h, ROOF[sty]);
        if (type !== 'house' && GEO.area(P) > 60) { const c = GEO.centroid(P); flat.box(c[0] - 1.2, CURB + h, c[1] - 1.2, c[0] + 1.2, CURB + h + 1.6, c[1] + 1.2, [.5, .5, .5]); }
      }
      setLev(null);
      const door = doorFor(P, type, lux);
      const home = type === 'house' || type === 'villa';   // 문 그림 비율(2:3)에 맞춘 크기
      const dhw = home ? 0.72 : b0.special ? 1.1 : Math.max(0.8, Math.min(0.95, door.w * 0.2));   // 간판(4.4m 높이)에 안 닿게
      putDoor(door, dhw, home ? 2.4 : Math.min(2.9, dhw * 3), home ? 'wood' : 'glass');
      const B = Object.assign({ id: bid++, type, use: b0.use, base, poly: P, h, floors, door, faceW: door.w, special: null, rest: null, name: b0.name || '', maxT: 'C' }, bbox(P));
      const ne = W.nearestEdge(door.x, door.z, 40); B.edge = ne ? ne.e : null; B.maxT = ne ? ne.e.t : 'C'; door.edge = B.edge;
      if (lux) { B.lux = true; B.cplxName = b0.cplx; }
      if (!B.name) {
        if (type === 'villa') B.name = pick(NAMES.villa) + (b0.use === '연립주택' ? '연립' : '빌라');
        else if (type === 'office') B.name = pick(NAMES.office) + (floors >= 12 ? '타워' : '빌딩');
        else if (type === 'house') B.name = b0.use === '교회' ? '교회' : '단독주택';
        else if (type === 'apt') B.name = pick(NAMES.villa) + (b0.use === '주상복합' ? ' 주상복합' : ' 오피스텔');
        else B.name = '상가';
      }
      W.buildings.push(B);
      addSolid(P, { h: h + CURB, B, base });
      return B;
    };
    const specials = [];
    for (const b0 of M.buildings) {
      if (b0.use === '주유소') { specials.push(b0); continue; }
      const B = mkBuilding(b0);
      if (b0.use === '백화점' || b0.use === '쇼핑몰') { B.megaKind = b0.use === '쇼핑몰' ? 'mall' : 'dept'; W.megas.push(B); }
      if (b0.use === '학교' || b0.use === '교회' || b0.use === '랜드마크' || b0.use === '호텔' || b0.use === '컨벤션' || b0.use === '시청' || b0.use === '병원' || b0.use === '경기장') B.special = 'landmark';
      if (b0.use === '병원' && b0.floors >= 10) W.places.push({ kind: 'hospital', x: B.door.x, z: B.door.z, r: 6, name: B.name, icon: '🏥', b: B });
    }
    // 주유소: 지붕(캐노피)만
    for (const b0 of specials) {
      const P = ccw(b0.poly), c = GEO.centroid(P), o = GEO.obb(P);
      const ux = o.u[0], uz = o.u[1], hl = Math.min(8, (o.u1 - o.u0) / 2 - 1), hw = Math.min(6, (o.v1 - o.v0) / 2 - 1);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const px = c[0] + ux * sx * (hl - .6) - uz * sz * (hw - .6), pz = c[1] + uz * sx * (hl - .6) + ux * sz * (hw - .6); flat.box(px - .2, CURB, pz - .2, px + .2, CURB + 5, pz + .2, [.85, .85, .85]); }
      flat.obox(c[0], c[1], ux, uz, hl, hw, CURB + 5, CURB + 5.7, [.92, .25, .2], { topCol: [.9, .9, .9] });
      for (const sx of [-1, 1]) { const px = c[0] + ux * sx * 2.2, pz = c[1] + uz * sx * 2.2; flat.box(px - .4, CURB, pz - .3, px + .4, CURB + 1.5, pz + .3, [.95, .8, .2]); addSolid([[px - .4, pz - .3], [px + .4, pz - .3], [px + .4, pz + .3], [px - .4, pz + .3]]); }
      for (let q = 0; q < 4; q++) { const s = signMesh('⛽ 주유소', '#c0392b', '#fff', 6, 1.5); s.position.set(c[0], CURB + 6.6, c[1]); s.rotation.y = q * Math.PI / 2; scene.add(s); }
      W.places.push({ kind: 'gas', x: c[0], z: c[1], r: 8, name: '주유소', icon: '⛽' });
    }

    /* ----- 아파트 단지: 울타리 + 출입구 2~4곳(차단기·경비실) + 단지 안 길 + 놀이터. 오토바이는 못 들어간다 ----- */
    const FENCE = [.2, .27, .24], RAIL = [.55, .6, .58], PATH = [.66, .62, .55];
    for (const c0 of M.complexes) {
      const F = ccw(c0.fence), C = { name: c0.name, fence: F, gates: [], loop: c0.loop ? ccw(c0.loop) : null, school: !!c0.school, playground: c0.playground ? ccw(c0.playground) : null };
      W.complexes.push(C);
      if (C.school) {
        const sgc = GEO.centroid(F), s = signMesh('🏫 ' + c0.name, '#2c5f56', '#fff', 5, 1.25); s.position.set(sgc[0], CURB + 2.2, sgc[1]); s.rotation.y = 0; scene.add(s);
        C.gates = [];
        continue;
      }
      // 울타리: 출입구 자리(폭 5.2m)는 비우고 둘레를 따라
      const gates = c0.gates.map(g => ({ x: g.x, z: g.z, dx: g.d[0], dz: g.d[1], nx: -g.in[0], nz: -g.in[1], kind: g.kind, main: g.main }));
      const HALF = 2.6;
      for (let i = 0; i < F.length; i++) {
        const a = F[i], b = F[(i + 1) % F.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.05) continue;
        const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
        let cuts = [];
        for (const g of gates) {
          const t = (g.x - a[0]) * ux + (g.z - a[1]) * uz, l = Math.abs(-(g.x - a[0]) * uz + (g.z - a[1]) * ux);
          if (l < 1.0 && t > -HALF && t < L + HALF) cuts.push([t - HALF, t + HALF]);
        }
        cuts.sort((p, q) => p[0] - q[0]);
        let s = 0;
        const run = (s0, s1) => {
          if (s1 - s0 < 0.2) return;
          const m = (s0 + s1) / 2, cx = a[0] + ux * m, cz = a[1] + uz * m;
          // 학교 울타리는 허리 높이(0.9m) — 1.5m 벽이면 길에서 시야를 너무 가린다
          flat.obox(cx, cz, ux, uz, (s1 - s0) / 2, 0.12, CURB, CURB + (C.school ? 0.9 : 1.5), FENCE, { topCol: RAIL });
          addSolid(orect(cx, cz, ux, uz, (s1 - s0) / 2, 0.14));
        };
        for (const [c1, c2] of cuts) { run(s, Math.max(s, Math.min(L, c1))); s = Math.max(s, c2); }
        run(s, L);
      }
      // 단지 안 길 (둘레 순환 보행로) + 출입구에서 이어지는 길
      if (C.loop) for (let i = 0; i < C.loop.length; i++) {
        const a = C.loop[i], b = C.loop[(i + 1) % C.loop.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.2) continue;
        flat.obox((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (b[0] - a[0]) / L, (b[1] - a[1]) / L, L / 2 + 1.5, 1.6, CURB + 0.014, CURB + 0.02, PATH, { top: true });
      }
      for (const g of gates) flat.obox(g.x - g.nx * 3.5, g.z - g.nz * 3.5, -g.nx, -g.nz, 3.6, 1.6, CURB + 0.014, CURB + 0.02, PATH);
      // 놀이터: 모래 바닥 + 미끄럼틀·그네·정글짐
      if (C.playground) {
        const P = C.playground, c = GEO.centroid(P), o = GEO.obb(P), ux = o.u[0], uz = o.u[1];
        flat.poly(P, CURB + 0.03, [.86, .74, .5]);
        flat.prism(P, CURB, CURB + 0.35, [.5, .62, .4], { top: false });
        const at = (a, b) => [c[0] + ux * a - uz * b, c[1] + uz * a + ux * b];
        let p = at(-7, -3); flat.obox(p[0], p[1], ux, uz, 2.2, 0.6, CURB, CURB + 2.2, [.95, .45, .2]);           // 미끄럼틀
        p = at(-4.6, -3); flat.obox(p[0], p[1], ux, uz, 1.6, 0.5, CURB, CURB + 0.9, [.95, .8, .2]);
        for (const q of [-1.6, 1.6]) { p = at(4 + q, 3); flat.obox(p[0], p[1], ux, uz, 0.12, 0.12, CURB, CURB + 2.6, [.3, .4, .8]); }   // 그네 기둥
        p = at(4, 3); flat.obox(p[0], p[1], ux, uz, 1.8, 0.1, CURB + 2.5, CURB + 2.7, [.3, .4, .8]);
        p = at(1, -2); flat.obox(p[0], p[1], ux, uz, 1.5, 1.5, CURB + 1.4, CURB + 1.6, [.25, .7, .45]);          // 정글짐
        for (const [a2, b2] of [[-1.4, -1.4], [1.4, -1.4], [1.4, 1.4], [-1.4, 1.4]]) { p = at(1 + a2, -2 + b2); flat.box(p[0] - .08, CURB, p[1] - .08, p[0] + .08, CURB + 1.6, p[1] + .08, [.25, .7, .45]); }
        const s = signMesh('🛝 ' + c0.name + ' 놀이터', '#a0561a', '#fff', 3.6, 0.9); s.position.set(c[0], CURB + 3.2, c[1]); scene.add(s);
      }
      for (const g of gates) {
        const gx = g.x, gz = g.z, ux = g.dx, uz = g.dz, nx = g.nx, nz = g.nz;
        for (const sg of [-1, 1]) { const px = gx + ux * HALF * sg, pz = gz + uz * HALF * sg; flat.box(px - .3, CURB, pz - .3, px + .3, CURB + 2.6, pz + .3, [.75, .72, .62]); }
        for (let q = 0; q < 6; q++) {
          const a0 = -HALF + (2 * HALF) * q / 6, a1 = -HALF + (2 * HALF) * (q + 1) / 6, m = (a0 + a1) / 2;
          flat.obox(gx + ux * m, gz + uz * m, ux, uz, (a1 - a0) / 2, 0.08, CURB + .85, CURB + 1.0, q % 2 ? [.95, .95, .95] : [.85, .12, .12]);
        }
        addSolid(orect(gx, gz, ux, uz, HALF, 0.25), { bikeOnly: true });
        if (g.main) {   // 경비실
          const bx = gx + ux * (HALF + 2.4) - nx * 1.8, bz = gz + uz * (HALF + 2.4) - nz * 1.8;
          flat.obox(bx, bz, ux, uz, 1, 1, CURB, CURB + 2.5, [.86, .82, .7], { topCol: [.35, .3, .28] });
          addSolid(orect(bx, bz, ux, uz, 1, 1));
        }
        const rot = Math.atan2(nx, nz);
        const sg1 = signMesh('🏢 ' + C.name + ' ' + g.kind, '#24332c', '#e8d9a8', 5.2, 1.3); sg1.position.set(gx + nx * .35, CURB + 3.3, gz + nz * .35); sg1.rotation.y = rot; scene.add(sg1);
        const sg2 = signMesh('🚫🛵 오토바이 출입금지', '#b02020', '#fff', 2.6, 0.65); sg2.position.set(gx + ux * (HALF + .9) + nx * .35, CURB + 2.0, gz + uz * (HALF + .9) + nz * .35); sg2.rotation.y = rot; scene.add(sg2);
        const G = { x: gx + nx * 1.8, z: gz + nz * 1.8, nx, nz, fx: gx, fz: gz, name: C.name + ' ' + g.kind, cluster: C, main: g.main };
        const gne = W.nearestEdge(G.x + nx * 3, G.z + nz * 3, 30); G.edge = gne ? gne.e : null;
        C.gates.push(G); W.gates.push(G);
      }
      C.gate = C.gates[0];
    }
    // 아파트 동 ↔ 단지 (가장 가까운 출입구로 배달)
    for (const B of W.buildings) if (B.lux) {
      const C = W.complexes.find(c => c.name === B.cplxName); if (!C || !C.gates.length) { B.lux = false; continue; }
      B.cluster = C;
      B.gate = C.gates.slice().sort((a, b) => Math.hypot(a.fx - B.door.x, a.fz - B.door.z) - Math.hypot(b.fx - B.door.x, b.fz - B.door.z))[0];
      const dong = (B.name.match(/(\d+)동/) || [])[1];
      B.name = dong ? `${C.name} ${dong}동` : B.name;
    }

    /* ----- 시설: 목표 지점에서 가장 가까운 조건 맞는 건물 ----- */
    const FAC = [
      { kind: 'home', x: 150, z: 250, type: ['villa'] },
      { kind: 'garage', x: 300, z: 430, type: ['shop'] }, { kind: 'garage', x: 840, z: 520, type: ['shop'] },
      { kind: 'garage', x: 1400, z: 640, type: ['shop'] }, { kind: 'garage', x: 330, z: 1240, type: ['shop'] },
      { kind: 'cvs', x: 1250, z: 380 }, { kind: 'cvs', x: 1620, z: 680 }, { kind: 'cvs', x: 1380, z: 1240 }, { kind: 'cvs', x: 760, z: 1260 }, { kind: 'cvs', x: 130, z: 1200 }, { kind: 'cvs', x: 1760, z: 220, type: ['shop', 'villa'] },
      { kind: 'police', x: 1380, z: 520, name: '새빛지구대', type: ['office', 'shop'] }, { kind: 'police', x: 720, z: 1260, name: '남산지구대', type: ['office', 'shop'] },
      { kind: 'cvs', x: 110, z: 250 }, { kind: 'cvs', x: 330, z: 130 }, { kind: 'cvs', x: 560, z: 430 }, { kind: 'cvs', x: 240, z: 720 },
      { kind: 'cvs', x: 900, z: 570 }, { kind: 'cvs', x: 960, z: 160 }, { kind: 'cvs', x: 1080, z: 820 }, { kind: 'cvs', x: 150, z: 880 },
      // 편의점 더 (2026-11-20, 14 → 24곳): 비어 있던 곳 위주
      { kind: 'cvs', x: 420, z: 320 }, { kind: 'cvs', x: 780, z: 330 }, { kind: 'cvs', x: 520, z: 990 }, { kind: 'cvs', x: 400, z: 1120 },
      { kind: 'cvs', x: 1000, z: 1080 }, { kind: 'cvs', x: 1260, z: 1000 }, { kind: 'cvs', x: 1560, z: 960 }, { kind: 'cvs', x: 1700, z: 1330 },
      { kind: 'cvs', x: 1460, z: 170 }, { kind: 'cvs', x: 1240, z: 620 },
      // 옷가게 2곳 + 고급 바이크 장비 매장 1곳 (2026-11-20)
      { kind: 'cloth', x: 545, z: 300, name: '은하 패션' }, { kind: 'cloth', x: 1430, z: 560, name: '스타일 마켓 새빛점' }, { kind: 'gear', x: 1080, z: 470, name: '모토 프로샵' },
      { kind: 'police', x: 620, z: 170, name: '은하지구대', type: ['office', 'shop'] }, { kind: 'police', x: 1000, z: 470, name: '동은하지구대', type: ['office', 'shop'] },
      { kind: 'hospital', x: 800, z: 450, name: '은하 중앙병원', type: ['office'] },
    ];
    for (const f of FAC) {
      let best = null, bd = 1e9;
      for (const B of W.buildings) {
        if (B.special || B.lux || B.megaKind) continue;
        if (!(f.type || ['shop']).includes(B.type)) continue;
        if (f.kind === 'home' && B.maxT !== 'C') continue;
        const d = Math.hypot(B.door.x - f.x, B.door.z - f.z); if (d < bd) { bd = d; best = B; }
      }
      if (!best) continue;
      const B = best; B.special = f.kind; const door = B.door;
      if (f.kind === 'garage') { B.name = '오토바이 센터'; attachSign(scene, B, '🔧 오토바이 센터', '#1f4e79', '#fff'); W.places.push({ kind: 'garage', x: door.x, z: door.z, r: 6.5, name: '오토바이 센터', icon: '🔧', b: B }); }
      else if (f.kind === 'cvs') { B.name = '편의점'; attachSign(scene, B, '🏪 편의점 24', '#2e7d4f', '#fff'); W.places.push({ kind: 'cvs', x: door.x, z: door.z, r: 6, name: '편의점', icon: '🏪', b: B }); }
      else if (f.kind === 'hospital') { B.name = f.name; attachSign(scene, B, '🏥 ' + B.name, '#c62828', '#fff'); W.places.push({ kind: 'hospital', x: door.x, z: door.z, r: 6, name: B.name, icon: '🏥', b: B }); }
      else if (f.kind === 'police') { B.name = f.name; attachSign(scene, B, '🚓 ' + B.name, '#1a3fa0', '#fff'); W.places.push({ kind: 'police', x: door.x, z: door.z, r: 0, name: B.name, icon: '🚓', b: B }); }
      else if (f.kind === 'cloth' || f.kind === 'gear') { B.name = f.name; const ic = f.kind === 'gear' ? '🏍' : '👕'; attachSign(scene, B, ic + ' ' + f.name, f.kind === 'gear' ? '#1a1a1e' : '#7a3a8a', '#fff'); W.places.push({ kind: f.kind, x: door.x, z: door.z, r: 4.5, name: f.name, icon: ic, b: B }); }
      else if (f.kind === 'home') { B.name = '우리집'; W.home = B; }
    }
    /* ----- 집 매물 (2026-11-24): 처음 집(버들동 빌라 원룸) + 동네 성격에 맞는 매물 11곳. 가격·평수는 home.js Home.DEF ----- */
    W.houses = [{ id: 'villa1', B: W.home }];
    {
      const pickB = (x, z, ok, tallest) => {
        let best = null, bd = 1e9;
        for (const B of W.buildings) {
          if (!B.door || B.house || (B.special && B.special !== 'landmark') || B.megaKind || !ok(B)) continue;
          const d = Math.hypot(B.door.x - x, B.door.z - z) - (tallest ? B.floors * 3 : 0);
          if (d < bd) { bd = d; best = B; }
        }
        return best;
      };
      const inC = name => B => B.lux && (B.cplxName || B.name).startsWith(name);
      const HS = [
        ['villa2', 94, 841, B => B.use === '빌라'],                   // 솔뫼동 언덕 주택가
        ['villa3', 514, 1275, B => B.use === '연립주택'],             // 남산동 주택가
        ['off1', 481, 188, B => B.use === '오피스텔'],                // 은하동 역세권
        ['off2', 935, 415, B => B.use === '오피스텔'],                // 동은하동 업무·주상복합
        ['off3', 1478, 548, B => B.use === '오피스텔'],               // 새빛동 신도시 업무지구
        ['apt15', 176, 418, inC('버들마을'), true],                   // 버들동 오래된 단지
        ['apt26', 699, 815, inC('레이크시티 1단지'), true],          // 호수동 대단지
        ['apt32', 1397, 1105, inC('물빛 센트럴'), true],             // 물빛동 새 아파트
        ['lux34', 1066, 865, inC('은하 리버뷰'), true],              // 강 조망
        ['lux44', 1219, 892, inC('호수 파크힐'), true],              // 호수 조망 초고층
        ['ph', 438, 432, B => B.use === '랜드마크', true],           // 은하동 한복판 88층 스카이타워 꼭대기
      ];
      for (const [id, x, z, ok, tall] of HS) { const B = pickB(x, z, ok, tall); if (B) { B.house = id; W.houses.push({ id, B }); } }
      W.home.house = 'villa1';
      for (const h of W.houses) { const d = h.B.door; h.place = { kind: 'house', hid: h.id, x: d.x, z: d.z, r: 2.8, name: '매물', icon: '🏷', b: h.B }; W.places.push(h.place); }
    }
    // 특수 건물 간판
    const ICON = { '교회': '⛪ ', '학교': '🏫 ', '호텔': '🏨 ', '컨벤션': '🏛 ', '랜드마크': '🗼 ', '시청': '🏛 ', '병원': '🏥 ', '경기장': '🏟 ' };
    for (const B of W.buildings) if (B.special === 'landmark' || B.megaKind) attachSign(scene, B, (B.megaKind === 'mall' ? '🛒 ' : B.megaKind ? '🛍 ' : ICON[B.use] || '🏙 ') + B.name.replace(/ \(.*\)/, ''), B.megaKind ? '#7a2a1a' : B.use === '학교' ? '#2c5f56' : '#1c2a3a', '#fff');

    for (const B of W.buildings) if (B.use === '대학') attachSign(scene, B, '🎓 ' + B.name.replace('은하대학교 ', '은하대 '), '#6a1f2a', '#fff');
    for (const B of W.buildings) if (B.use === '물류창고' || B.use === '공장' || B.use === '차고지') attachSign(scene, B, (B.use === '차고지' ? '🚌 ' : B.use === '공장' ? '🏭 ' : '📦 ') + B.name, '#34495e', '#fff');

    /* ----- 백화점·쇼핑몰: 1층 둘레에 식당가 ----- */
    for (const B of W.megas) {
      B.units = [];
      const P = B.poly, slots = [];
      for (let i = 0; i < P.length; i++) {
        const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 16) continue;
        const nx = (b[1] - a[1]) / L, nz = -(b[0] - a[0]) / L, ne = W.nearestEdge((a[0] + b[0]) / 2 + nx * 6, (a[1] + b[1]) / 2 + nz * 6, 20); if (!ne) continue;
        const n = Math.max(1, Math.floor((L - 8) / 14));
        for (let q = 0; q < n; q++) { const t = (4 + (q + 0.5) * (L - 8) / n) / L; slots.push({ fx: a[0] + (b[0] - a[0]) * t, fz: a[1] + (b[1] - a[1]) * t, nx, nz }); }
      }
      const want = Math.min(slots.length, 6);
      for (let q = 0; q < want; q++) {
        const s = slots[Math.floor((q + 0.5) * slots.length / want)];
        const d = { fx: s.fx, fz: s.fz, nx: s.nx, nz: s.nz, x: s.fx + s.nx * 1.9, z: s.fz + s.nz * 1.9 };
        const une = W.nearestEdge(d.x, d.z, 30); d.edge = une ? une.e : B.edge;
        putDoor(d, 0.97, 2.9, 'glass');
        const U = { id: bid++, type: 'shop', unit: true, mega: B, base: B.base, h: 4, floors: 1, door: d, faceW: 8, special: null, rest: null, name: '상가', maxT: B.maxT, x0: d.fx - 4, x1: d.fx + 4, z0: d.fz - 4, z1: d.fz + 4 };
        W.buildings.push(U); B.units.push(U);
      }
    }

    /* ----- 음식점: 상가 중 서로 떨어진 곳 (식당가 먼저) ----- */
    const DISTS = M.districts;
    const branchName = s => { let b = DISTS[0], bd = 1e9; for (const d of DISTS) { const dd = Math.hypot(d.x - s.door.x, d.z - s.door.z); if (dd < bd) { bd = dd; b = d; } } return b.name.replace(/동$/, '') + '점'; };
    let mi = 0;
    for (const B of W.megas) for (const U of B.units) {
      let data = null;
      for (let k = 0; k < RESTAURANTS.length; k++) { const d = RESTAURANTS[(mi + k) % RESTAURANTS.length]; if (B.units.some(o => o.rest === d)) continue; data = d; mi = (mi + k + 1) % RESTAURANTS.length; break; }
      if (!data) continue;
      U.rest = data; U.name = `${data.name} (${B.name.replace(/ \(.*\)/, '')})`;
      attachSign(scene, U, data.icon + ' ' + U.name, data.color, '#fff');
      W.restaurants.push(U);
    }
    const shops = W.buildings.filter(b => b.type === 'shop' && !b.special && !b.unit && !b.megaKind && b.use !== '단지상가');
    for (let i = shops.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [shops[i], shops[j]] = [shops[j], shops[i]]; }
    for (let round = 0; round < 2; round++) for (const data of RESTAURANTS) {
      let minD = round ? 90 : 170, found = null;
      while (!found && minD > 20) {
        found = shops.find(s => !s.rest && s.door.x > 30 && s.door.x < SX - 30 && s.door.z > 30 && s.door.z < SZ - 30 &&
          W.restaurants.every(o => Math.hypot(o.door.x - s.door.x, o.door.z - s.door.z) > (o.rest === data ? 240 : minD)));
        minD -= 15;
      }
      if (!found) continue;
      found.rest = data; found.name = round ? `${data.name} ${branchName(found)}` : data.name;
      attachSign(scene, found, data.icon + ' ' + found.name, data.color, '#fff');
      W.restaurants.push(found);
    }
    let bc = 0;
    for (let z = 45; z < SZ; z += 70) for (let x = 35; x < SX; x += 70) {
      if (Math.min(...W.restaurants.map(o => Math.hypot(o.door.x - x, o.door.z - z))) < 110) continue;
      let s = null, sd = 100;
      for (const c of shops) { if (c.rest) continue; const d = Math.hypot(c.door.x - x, c.door.z - z); if (d < sd) { sd = d; s = c; } }
      if (!s) continue;
      let data = null;
      for (let k = 0; k < RESTAURANTS.length; k++) {
        const d = RESTAURANTS[(bc + k) % RESTAURANTS.length], nm = d.name + ' ' + branchName(s);
        if (W.restaurants.every(o => o.name !== nm && (o.rest !== d || Math.hypot(o.door.x - s.door.x, o.door.z - s.door.z) > 220))) { data = d; bc = (bc + k + 1) % RESTAURANTS.length; break; }
      }
      if (!data) continue;
      s.rest = data; s.name = `${data.name} ${branchName(s)}`;
      attachSign(scene, s, data.icon + ' ' + s.name, data.color, '#fff');
      W.restaurants.push(s);
    }
    W.customers = W.buildings.filter(b => !b.special && !b.rest && !b.unit && !b.megaKind && b.type !== 'shop');

    /* ----- 어린이보호구역: 학교 울타리에서 36m 안쪽을 지나는 차도 구간 (제한 30km/h) ----- */
    W.schools = []; W.xwalks = []; W.cams = [];
    for (const C of W.complexes) if (C.school) {
      const F = C.fence; let gate = null, gs = 1e9;
      // 정문: 울타리 둘레에서 가장 큰 길과 가까운 곳
      for (let i = 0; i < F.length; i++) {
        const a = F[i], b = F[(i + 1) % F.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let s = 0; s < L; s += 2) {
          const x = a[0] + (b[0] - a[0]) * s / L, z = a[1] + (b[1] - a[1]) * s / L, ne = W.nearestEdge(x, z, 26);
          if (!ne || ne.e.oneway) continue;
          const mid = !ne.e.over && ne.u > W.clr(ne.e.a, ne.e) + 18 && ne.u < ne.e.len - W.clr(ne.e.b, ne.e) - 18;   // 교차로에서 떨어진 곳 (정문 앞 횡단보도 자리)
          const sc = ne.d - ne.e.rank * 4 + (mid ? 0 : 30); if (sc < gs) { gs = sc; gate = { x, z, e: ne.e, u: ne.u, d: ne.d }; }
        }
      }
      if (!gate) continue;
      const c = GEO.centroid(F), ge = gate.e;
      if (!ge.over && !ge.oneway && gate.u > W.clr(ge.a, ge) + 14 && gate.u < ge.len - W.clr(ge.b, ge) - 14) ge.xwGap = [gate.u - 4.3, gate.u + 4.3];   // 정문 앞 횡단보도 자리 (차선을 끊는다)
      const S = { name: C.name, kind: /초등/.test(C.name) ? 'elem' : 'mid', fence: F, gate, cx: c[0], cz: c[1] };
      W.schools.push(S); C.zone = S;
    }
    // 학교 울타리에서 ZR m 안을 지나는 차도는 모두 보호구역. 교차로 가까이에서 끝나면 교차로까지 늘려서
    // 학교를 둘러싼 길이 끊기지 않고 이어지게 한다 (구역 시작 표시는 바깥 길에서 들어오는 곳에만)
    const ZR = 78;
    const zoneOf = (x, z) => W.schools.find(S => GEO.polyDist([x, z], S.fence) < ZR) || null;
    W.zoneOf = zoneOf;
    for (const e of EDGES) {
      if (e.deck || e.kind === 'xway' || e.kind === 'ramp' || !W.schools.some(S => e.pts.some(p => Math.hypot(p[0] - S.cx, p[1] - S.cz) < 420))) continue;
      const iv = []; let st = null, zs = null;
      for (let u = 0; u <= e.len + 0.01; u += 2) {
        const A = ept(e, Math.min(u, e.len)), S = zoneOf(A[0], A[1]);
        if (S && st === null) { st = u; zs = S; }
        if ((!S || u + 2 > e.len + 0.01) && st !== null) { iv.push([st, S ? e.len : u, zs]); st = null; }
      }
      const la = W.clr(e.a, e) + 24, lb = e.len - W.clr(e.b, e) - 24, out = [];
      for (let [a, b, S] of iv) {
        if (a < la) a = 0;
        if (b > lb) b = e.len;
        if (a > 0 && b < e.len && b - a < 30) continue;          // 길 가운데 짧은 조각은 버림
        if ((a === 0) !== (b === e.len) && b - a < 26) continue;  // 교차로에 붙은 짧은 꼬리도
        const last = out[out.length - 1]; if (last && a - last[1] < 30) last[1] = b; else out.push([a, b, S]);
      }
      if (out.length) e.zone = out;
    }
    // 교차로 nid 에서 이 길의 보호구역이 이어지는지, 그 교차로에 보호구역 아닌 길이 붙어 있는지
    const zTouch = (e, nid) => !!e.zone && e.zone.some(z => (nid === e.a ? z[0] <= 0.01 : z[1] >= e.len - 0.01));
    const zoneOpenAt = nid => NODES[nid].out.some(o => !o.e.deck && o.e.kind !== 'xway' && !zTouch(o.e, nid));
    // 제한속도 (km/h)
    W.LIMIT = LIMIT;
    W.limitAt = (e, u) => (e.zone && e.zone.some(z => u > z[0] - 1 && u < z[1] + 1) ? 30 : LIMIT[e.kind] || 50);
    W.zoneAt = (e, u) => (e.zone ? (e.zone.find(z => u > z[0] - 1 && u < z[1] + 1) || [])[2] || null : null);
    // 유턴 허용 교차로: 큰길(왕복 4차로 이상)에서 신호 교차로로 들어가는 쪽 일부
    for (const N of NODES) {
      if (!N.signal) continue;
      for (const o of N.out) { const e = o.e; if (e.rank >= 4 && !e.oneway && !e.over && !e.zone && e.lanes.length >= 2 && e.len > 45 && (N.id * 7 + e.id) % 3 === 0) (N.uturn = N.uturn || new Set()).add(e.id); }
    }

    /* ----- 노면 글자·화살표 아틀라스 (흰 글자, 꼭짓점 색으로 칠한다) ----- */
    const ATL = (() => {
      const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const g = c.getContext('2d');
      const cells = {};
      g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineCap = 'butt'; g.lineJoin = 'miter';
      const cell = (name, x, y, w, h, draw) => { g.save(); g.translate(x, y); draw(w, h); g.restore(); cells[name] = [x / 1024, 1 - (y + h) / 1024, (x + w) / 1024, 1 - y / 1024]; };
      // 삼각 머리: 끝점(tx,ty), 밑변 가운데(bx,by), 반폭 s
      const tri = (tx, ty, bx, by, s) => { const dx = tx - bx, dy = ty - by, l = Math.hypot(dx, dy) || 1, nx = -dy / l * s, ny = dx / l * s; g.beginPath(); g.moveTo(tx, ty); g.lineTo(bx + nx, by + ny); g.lineTo(bx - nx, by - ny); g.closePath(); g.fill(); };
      // 화살표 (128 x 256, 위 = 앞). 굵기 22px ≈ 0.2m
      const arrow = (kind) => (w, h) => {
        g.lineWidth = 22;
        const line = pts => { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) { const p = pts[i]; if (p.length === 4) g.quadraticCurveTo(p[0], p[1], p[2], p[3]); else g.lineTo(p[0], p[1]); } g.stroke(); };
        if (kind === 'U' || kind === 'LU') {
          line([[80, h - 4], [80, 74], [80, 44, 52, 44], [24, 44, 24, 74], [24, 104]]); tri(24, 152, 24, 100, 22);
          if (kind === 'LU') { line([[80, 222], [80, 192, 52, 192]]); tri(4, 192, 46, 192, 22); }
          return;
        }
        const sx = 64, top = kind.includes('S') ? 66 : 150;
        line([[sx, h - 4], [sx, top]]);
        if (kind.includes('S')) tri(sx, 6, sx, 70, 38);
        const by = kind.includes('S') ? 186 : 120;   // 꺾는 높이
        if (kind.includes('L')) { line([[sx, by + 34], [sx, by, sx - 24, by]]); tri(4, by, 44, by, 26); }
        if (kind.includes('R')) { line([[sx, by + 34], [sx, by, sx + 24, by]]); tri(124, by, 84, by, 26); }
      };
      ['S', 'L', 'R', 'SL', 'SR', 'LU', 'U'].forEach((k, i) => cell(k, i * 128, 0, 128, 256, arrow(k)));
      // 숫자 (128 x 256, 세로로 늘인 글꼴)
      const num = t => (w, h) => { g.save(); g.scale(1, 2.3); g.font = 'bold 92px "Malgun Gothic", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, w / 2, h / 2 / 2.3 + 4); g.restore(); };
      ['30', '50', '60', '80'].forEach((t, i) => cell('n' + t, i * 128, 256, 128, 256, num(t)));
      // 글자 두 줄 (256 x 256): 아래(가까운 쪽) 먼저 읽는다
      const two = (near, far) => (w, h) => {
        g.textAlign = 'center'; g.textBaseline = 'middle';
        for (const [t, y] of [[far, h * 0.27], [near, h * 0.75]]) { g.save(); g.translate(w / 2, y); g.scale(1, 1.75); let fs = 84; g.font = `900 ${fs}px "Malgun Gothic", sans-serif`; while (g.measureText(t).width > w - 10) { fs -= 4; g.font = `900 ${fs}px "Malgun Gothic", sans-serif`; } g.fillText(t, 0, 2); g.restore(); }
      };
      cell('kids', 512, 256, 256, 256, two('어린이', '보호구역'));
      cell('slow', 768, 256, 256, 256, two('천천히', '서행'));
      cell('bus', 0, 512, 256, 256, two('정류장', '버스'));
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      return { tex, cells };
    })();
    const decal = new GB(), decalAbs = new GB(); decalAbs.lev = 0;
    const paint = new GB();   // 적색 포장·옐로카펫 (차선 아래)
    // 간선 e 위 u, 진행 dir 기준 오른쪽 lat 에 길이 L(앞뒤)·폭 Wd 글자
    const putDecal = (name, e, u, dir, lat, Wd, L, col) => {
      const uv = ATL.cells[name]; if (!uv) return;
      if (e.xwGap && u + L / 2 > e.xwGap[0] - 1 && u - L / 2 < e.xwGap[1] + 1) return;   // 횡단보도 위에는 안 쓴다
      const A = ept(e, u), fx = A[2] * dir, fz = A[3] * dir, rx = -fz, rz = fx, cx = A[0] + rx * lat, cz = A[1] + rz * lat;
      const gb = e.ys ? decalAbs : decal, y = e.ys ? W.edgeY(e, u) + 0.05 : 0.03;
      const P = [[cx - fx * L / 2 - rx * Wd / 2, cz - fz * L / 2 - rz * Wd / 2, uv[0], uv[1]], [cx - fx * L / 2 + rx * Wd / 2, cz - fz * L / 2 + rz * Wd / 2, uv[2], uv[1]],
        [cx + fx * L / 2 + rx * Wd / 2, cz + fz * L / 2 + rz * Wd / 2, uv[2], uv[3]], [cx + fx * L / 2 - rx * Wd / 2, cz + fz * L / 2 - rz * Wd / 2, uv[0], uv[3]]];
      for (const p of P) { gb.p.push(p[0], y, p[1]); gb.n.push(0, 1, 0); gb.c.push(col[0], col[1], col[2]); gb.u.push(p[2], p[3]); gb.t.push(gb.lev === null ? 0 : 1, gb.lev || 0); }
      const b = gb.vc; gb.idx.push(b, b + 1, b + 2, b, b + 2, b + 3); gb.vc += 4;
    };
    // 도로 표지판 (기둥 + 판). 판은 종류별 InstancedMesh 로 모아 그린다
    const abs = new GB(); abs.lev = 0;   // 절대 높이로 세우는 것 (다리·고가·지하차도)
    const SIGNS = {};
    const signPost = (kinds, x, z, fx, fz, base, absY) => {   // fx,fz = 판이 바라보는 쪽 (다가오는 차 쪽)
      const top = 2.4 + kinds.length * 0.85;
      if (absY !== undefined) abs.box(x - .05, absY, z - .05, x + .05, absY + top, z + .05, [.55, .56, .58]);
      else { flat.box(x - .05, base || 0, z - .05, x + .05, (base || 0) + top, z + .05, [.55, .56, .58]); if (!W.onRoad(x, z, 0.2)) addSolid(orect(x, z, 1, 0, 0.1, 0.1), { thin: 'pole' }); }
      const y0 = absY !== undefined ? absY - Terrain.h(x, z) : (base || 0);
      kinds.forEach((k, i) => (SIGNS[k] = SIGNS[k] || []).push([x + fx * 0.07, y0 + top - 0.42 - i * 0.85, z + fz * 0.07, Math.atan2(fx, fz)]));
    };
    // 지그재그 선 (어린이보호구역 서행 표시)
    const zigzag = (gb, e, off, amp, u0, u1, col) => {
      for (let u = u0, k = 0; u < u1 - 0.5; u += 2, k++) {
        const ub = Math.min(u1, u + 2); if (e.xwGap && ub > e.xwGap[0] && u < e.xwGap[1]) continue;
        const A = ept(e, u), B = ept(e, ub), oa = off + (k % 2 ? amp : -amp), ob = off + (k % 2 ? -amp : amp), w = 0.075;
        const pa = [A[0] - A[3] * oa, A[1] + A[2] * oa], pb = [B[0] - B[3] * ob, B[1] + B[2] * ob], dx = pb[0] - pa[0], dz = pb[1] - pa[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l * w, nz = dx / l * w;
        const Q = ccw([[pa[0] + nx, pa[1] + nz], [pb[0] + nx, pb[1] + nz], [pb[0] - nx, pb[1] - nz], [pa[0] - nx, pa[1] - nz]]);
        if (e.ys) linesAbs.poly(Q, W.edgeY(e, u + 1) + 0.03, col); else gb.poly(Q, 0.02, col);
      }
    };

    /* ----- 차선·정지선·횡단보도 ----- */
    const YEL = [.95, .78, .15], WHT = [.92, .92, .92];
    // 간선을 따라 [u0,u1] 구간, 옆으로 off(오른쪽 +) 위치에 폭 w 띠 (dash = [칠, 주기])
    const linesAbs = new GB(); linesAbs.lev = 0;   // 다리·고가 위 차선 (절대 높이)
    const stripe = (gb, e, off, w, u0, u1, col, dash) => {
      const step = dash ? dash[1] : 4;
      for (let u = u0; u < u1 - 0.05; u += step) {
        const ua = u, ub = Math.min(u1, u + (dash ? dash[0] : step));
        if (e.xwGap && ub > e.xwGap[0] && ua < e.xwGap[1]) continue;
        const A = ept(e, ua), B = ept(e, ub);
        const ra = [-A[3], A[2]], rb = [-B[3], B[2]];
        const P = [[A[0] - ra[0] * (off - w), A[1] - ra[1] * (off - w)], [B[0] - rb[0] * (off - w), B[1] - rb[1] * (off - w)], [B[0] - rb[0] * (off + w), B[1] - rb[1] * (off + w)], [A[0] - ra[0] * (off + w), A[1] - ra[1] * (off + w)]];
        if (e.ys) { const ya = W.edgeY(e, ua) + 0.03, yb = W.edgeY(e, ub) + 0.03; linesAbs.quad([P[0][0], ya, P[0][1]], [P[1][0], yb, P[1][1]], [P[2][0], yb, P[2][1]], [P[3][0], ya, P[3][1]], 0, 1, 0, 1, 1, col); }
        else gb.poly(ccw(P), 0.02, col);
      }
    };
    // 진행 방향 오른쪽 = (-tz, tx)·(-1) … 간선 a→b 기준 오른쪽 법선은 (-tz, tx)를 뒤집은 (tz, -tx)
    // 큰길에 골목(더 작은 길)만 옆에서 붙는 신호 없는 교차로는, 큰길 차선·중앙선을 끊지 않고 그대로 이어 그린다
    // (골목이 촘촘히 붙은 큰길은 짧은 토막으로 잘려서, 토막마다 교차로 여유만큼 비우면 차선이 거의 안 남는다)
    const thruAt = (nid, e) => {
      const N = NODES[nid]; if (N.signal || N.deg < 3) return false;
      const mine = N.out.find(o => o.e === e); if (!mine) return false;
      const other = N.out.find(o => o.e !== e && o.e.name === e.name && o.e.t === e.t && !o.e.ys === !e.ys && !o.e.oneway === !e.oneway
        && o.e.lanes.length === e.lanes.length && o.dx * mine.dx + o.dz * mine.dz < -0.8);
      return !!other && N.out.every(o => o === mine || o === other || o.e.rank < e.rank || o.e.under);   // 지하차도 입구는 가운데가 파여 차선이 저절로 잘린다
    };
    for (const e of EDGES) {
      const na = NODES[e.a], nb = NODES[e.b], tA = thruAt(e.a, e), tB = thruAt(e.b, e), ca = tA ? 0 : W.clr(e.a, e), cb = tB ? 0 : W.clr(e.b, e);
      const u0 = ca + (tA ? 0 : na.signal ? STOPGAP : na.deg >= 3 ? 0.6 : 0), u1 = e.len - cb - (tB ? 0 : nb.signal ? STOPGAP : nb.deg >= 3 ? 0.6 : 0);
      if (u1 - u0 > 1) {
        // 유턴 구역: 정지선 앞 18m 는 중앙선을 흰 점선(유턴구역선)으로
        const uA = na.uturn && na.uturn.has(e.id) ? Math.min(18, (u1 - u0) / 3) : 0, uB = nb.uturn && nb.uturn.has(e.id) ? Math.min(18, (u1 - u0) / 3) : 0;
        if (!e.oneway) {
          const yw = e.t === 'C' ? [0.05, 0.15] : [0.08, 0.22];
          stripe(lines, e, -(yw[0] + yw[1]) / 2, (yw[1] - yw[0]) / 2, u0 + uA, u1 - uB, YEL); stripe(lines, e, (yw[0] + yw[1]) / 2, (yw[1] - yw[0]) / 2, u0 + uA, u1 - uB, YEL);
          if (uA) stripe(lines, e, 0, 0.09, u0, u0 + uA, WHT, [2, 3.5]);
          if (uB) stripe(lines, e, 0, 0.09, u1 - uB, u1, WHT, [2, 3.5]);
        }
        const dw = e.t === 'C' ? 0.06 : 0.07, dash = e.t === 'C' ? [2.5, 6] : [3, 8];
        // 어린이보호구역 구간은 차선을 지그재그로, 가장자리는 황색 복선(주정차 금지)
        const zs = (e.zone || []).map(z => [Math.max(u0, z[0]), Math.min(u1, z[1])]).filter(z => z[1] - z[0] > 4);
        const runs = []; { let s = u0 + (tA ? 0 : 2); for (const [a, b] of zs) { if (a > s) runs.push([s, a]); s = Math.max(s, b); } if (u1 > s) runs.push([s, u1]); }
        for (let q = 0; q < e.lanes.length - 1; q++) {
          const o = (e.lanes[q] + e.lanes[q + 1]) / 2;
          for (const [a, b] of runs) { stripe(lines, e, o, dw, a, b, WHT, dash); stripe(lines, e, -o, dw, a, b, WHT, dash); }
          for (const [a, b] of zs) { zigzag(lines, e, o, 0.32, a, b, WHT); zigzag(lines, e, -o, 0.32, a, b, WHT); }
        }
        for (const [a, b] of zs) {
          for (const sg of [-1, 1]) {
            stripe(lines, e, sg * (e.hw - 0.3), 0.06, a, b, YEL); stripe(lines, e, sg * (e.hw - 0.52), 0.06, a, b, YEL);
            if (e.lanes.length < 2 && !e.oneway) zigzag(lines, e, sg * (e.hw - 1.05), 0.28, a, b, WHT);
          }
        }
        if (e.oneway) {   // 일방통행 화살표
          for (let u = u0 + 8; u < u1 - 6; u += 22) putDecal('S', e, u, e.oneway, 0, 0.9, 3.4, WHT);
        }
      }
      // 신호 교차로: 정지선(들어오는 쪽 차로) + 횡단보도
      for (const [nid, dir] of [[e.b, 1], [e.a, -1]]) {
        const N = NODES[nid]; if (!N.signal) continue;
        const c = W.clr(nid, e), us = dir > 0 ? e.len - c - STOPGAP + 0.2 : c + STOPGAP - 0.2;
        const A = ept(e, us), rx = -A[3] * dir, rz = A[2] * dir;   // 들어오는 차 기준 오른쪽
        const P0 = [A[0], A[1]], P1 = [A[0] + rx * e.hw, A[1] + rz * e.hw], tx = A[2] * dir * 0.2, tz = A[3] * dir * 0.2;
        // 다리 위(높이 있는 길)면 노면 높이에 그린다 — 땅 높이로 그리면 다리 밑 둔치에 칠해져 안 보인다
        const lpoly = (P, u, y) => (e.ys ? linesAbs.poly(P, W.edgeY(e, u) + y + 0.01, WHT) : lines.poly(P, y, WHT));
        lpoly(ccw([[P0[0] - tx, P0[1] - tz], [P1[0] - tx, P1[1] - tz], [P1[0] + tx, P1[1] + tz], [P0[0] + tx, P0[1] + tz]]), us, 0.02);
        const uc0 = dir > 0 ? e.len - c - 0.7 : c + 0.7, uc1 = dir > 0 ? e.len - c - 3.5 : c + 3.5, um = (uc0 + uc1) / 2, Bc = ept(e, um);
        for (let x = -e.hw + .6; x < e.hw - .6; x += 1.3) {
          const ox = Bc[3] * (x + 0.33), oz = -Bc[2] * (x + 0.33);
          lpoly(orect(Bc[0] + ox, Bc[1] + oz, Bc[2], Bc[3], 1.4, 0.33), um, 0.021);
        }
        // 보행자가 건너는 횡단보도 (양쪽 보도 끝 a·b). 이 길 방향 신호가 빨간불일 때 건넌다
        // 지하차도가 파인(지붕 없는) 자리를 가로지르는 횡단보도는 사람이 쓰지 않는다
        const overTrench = (ax, az, bx, bz) => W.unders.some(ud => {
          const ue = ud.e;
          for (const [s0, s1] of [[0, ud.sx - ud.Lb], [ud.sx + ud.Lb, ue.len]]) for (let s = s0; s <= s1; s += 2) {
            const Q = ept(ue, s);
            for (let k = 0; k <= 8; k++) { const x = ax + (bx - ax) * k / 8, z = az + (bz - az) * k / 8; if (Math.hypot(x - Q[0], z - Q[1]) < ud.hw + 0.8) return true; }
          }
          return false;
        });
        if (!e.ys) {
          const rx2 = -Bc[3], rz2 = Bc[2], h = e.hw + 0.55;
          if (!overTrench(Bc[0] + rx2 * h, Bc[1] + rz2 * h, Bc[0] - rx2 * h, Bc[1] - rz2 * h)) W.xwalks.push({ e, u: um, x: Bc[0], z: Bc[1], N: nid, sig: true, a: [Bc[0] + rx2 * h, Bc[1] + rz2 * h], b: [Bc[0] - rx2 * h, Bc[1] - rz2 * h], busy: 0 });
        }
      }
    }

    /* ----- 노면 표시·표지판: 회전 화살표, 유턴, 제한속도, 어린이보호구역, 일방통행 ----- */
    {
      const RED = [.66, .2, .17], YCARPET = [.98, .8, .1], FENCEY = [.96, .78, .12], FENCEG = [.2, .45, .3];
      const stopD = (N, e) => W.clr(N.id, e) + (N.signal ? STOPGAP : 0.6);
      // 진행 dir 기준 오른쪽으로 l0~l1 띠를 칠한다 (적색 포장)
      const paintBand = (e, ua, ub, dir, l0, l1, col) => {
        if (ua > ub) [ua, ub] = [ub, ua];
        for (let u = ua; u < ub - 0.05; u += 3) {
          const v = Math.min(ub, u + 3), A = ept(e, u), B = ept(e, v), ra = [-A[3] * dir, A[2] * dir], rb = [-B[3] * dir, B[2] * dir];
          paint.poly(ccw([[A[0] + ra[0] * l0, A[1] + ra[1] * l0], [B[0] + rb[0] * l0, B[1] + rb[1] * l0], [B[0] + rb[0] * l1, B[1] + rb[1] * l1], [A[0] + ra[0] * l1, A[1] + ra[1] * l1]]), 0.012, col);
        }
      };
      // dir 로 달리는 차가 노드 쪽에서 d 만큼 들어온 자리 u
      const uIn = (e, dir, d) => (dir > 0 ? d : e.len - d);
      const sidePt = (e, u, dir, off) => { const A = ept(e, u), hx = A[2] * dir, hz = A[3] * dir; return { x: A[0] - hz * off, z: A[1] + hx * off, hx, hz }; };
      const dirs = e => (e.oneway ? [e.oneway] : [1, -1]);
      const latOf = (e, q) => (e.oneway ? 0 : e.lanes[q]);

      // 1) 신호 교차로로 들어가는 차로마다 회전 화살표 (+ 유턴 표지)
      for (const N of NODES) {
        if (!N.signal) continue;
        for (const o of N.out) {
          const e = o.e, dir = -o.dir; if (e.oneway && e.oneway !== dir) continue;
          const hx = -o.dx, hz = -o.dz; let hasS = false, hasL = false, hasR = false;
          for (const q of N.out) {
            if (q.e === e || (q.e.oneway && q.e.oneway !== q.dir) || q.e.under) continue;
            const cr = hx * q.dz - hz * q.dx, dt = hx * q.dx + hz * q.dz;
            if (dt > 0.7) hasS = true; else if (cr > 0) hasR = true; else hasL = true;
          }
          const ut = N.uturn && N.uturn.has(e.id), n = e.oneway ? 1 : e.lanes.length, d0 = stopD(N, e);
          const kindOf = q => {
            if (n === 1) return hasS ? (hasL ? 'SL' : hasR ? 'SR' : 'S') : hasL ? 'L' : 'R';
            if (q === 0) return hasL ? (ut ? 'LU' : n === 2 && hasS ? 'SL' : 'L') : hasS ? 'S' : 'R';
            if (q === n - 1) return hasR ? (hasS ? 'SR' : 'R') : 'S';
            return hasS ? 'S' : hasL ? 'L' : 'R';
          };
          const far = e.len - stopD(NODES[o.dir > 0 ? e.b : e.a], e);
          for (const d of [d0 + 4, d0 + 34]) {
            if (d + 4 > far) break;
            for (let q = 0; q < n; q++) putDecal(kindOf(q), e, dir > 0 ? e.len - d : d, dir, latOf(e, q), 1.25, 4.6, WHT);
          }
          if (ut) { const p = sidePt(e, dir > 0 ? e.len - d0 + 1.5 : d0 - 1.5, dir, -0.35); signPost(['uturn'], p.x, p.z, -p.hx, -p.hz); }
        }
      }
      // 2) 제한속도: 큰길·고가·지하차도는 들어서는 곳마다 노면 숫자 + 표지판, 골목은 노면 '30'
      for (const e of EDGES) {
        if (e.t === 'C') {
          if (e.len < 45 || e.zone) continue;
          for (const dir of dirs(e)) putDecal('n30', e, uIn(e, dir, e.len / 2 - 3), dir, e.oneway ? 0 : e.lanes[0], 1.0, 3.0, WHT);
          continue;
        }
        if (e.len < 70) continue;
        for (const dir of dirs(e)) {
          const S0 = NODES[dir > 0 ? e.a : e.b], d = stopD(S0, e) + 9, u = uIn(e, dir, d), lim = W.limitAt(e, u);
          if (W.zoneAt(e, u)) continue;   // 보호구역은 아래에서 따로
          for (let q = 0; q < (e.oneway ? 1 : e.lanes.length); q++) putDecal('n' + lim, e, u, dir, latOf(e, q), 1.5, 3.6, WHT);
          const off = e.ys ? e.hw - 0.2 : e.hw + Math.min(1.2, (e.sw || 1) * 0.45), p = sidePt(e, uIn(e, dir, d - 4), dir, off);
          if (e.ys) signPost(['lim' + lim], p.x, p.z, -p.hx, -p.hz, 0, W.edgeY(e, uIn(e, dir, d - 4)));
          else signPost(['lim' + lim], p.x, p.z, -p.hx, -p.hz, CURB);
        }
      }
      // 3) 어린이보호구역: 시작부 적색 포장 + '어린이 보호구역' 글자 + 노면 30, 표지판·단속카메라, 보행자 방호 울타리
      for (const e of EDGES) {
        if (!e.zone) continue;
        for (const [a, b, S] of e.zone) {
          for (const dir of dirs(e)) {
            // 구역 시작: 길 가운데서 시작하면 그 자리, 교차로에서 시작하면 횡단보도 너머 (보호구역 길끼리 이어지는 교차로는 표시 없음)
            let entry = dir > 0 ? a : b;
            const atN = dir > 0 ? (a <= 0.01 ? e.a : -1) : (b >= e.len - 0.01 ? e.b : -1);
            if (atN >= 0) { if (!zoneOpenAt(atN)) continue; entry = dir > 0 ? W.clr(e.a, e) + 4.5 : e.len - W.clr(e.b, e) - 4.5; }
            const inw = u => entry + dir * u;   // 구역 안쪽으로 u 만큼
            const half0 = e.oneway ? -e.hw + 0.2 : 0.2, half1 = e.hw - 0.2, mid = (half0 + half1) / 2, span = half1 - half0;
            if (Math.abs(b - a) < 30) continue;
            paintBand(e, inw(0), inw(Math.min(26, b - a)), dir, half0, half1, RED);
            putDecal('kids', e, inw(9), dir, mid, Math.min(span - 0.5, 4.2), 5.2, WHT);
            for (let q = 0; q < (e.oneway ? 1 : e.lanes.length); q++) putDecal('n30', e, inw(18), dir, latOf(e, q), 1.4, 3.4, WHT);
            const p = sidePt(e, inw(-1), dir, e.hw + Math.min(1.2, (e.sw || 1) * 0.45));
            signPost(['school', 'lim30'], p.x, p.z, -p.hx, -p.hz, CURB);
            // 단속카메라 (구역 들어서고 14m)
            if (e.t !== 'C' && Math.abs(b - a) > 40) {
              const cp = sidePt(e, inw(14), dir, e.hw + 0.8), A = ept(e, inw(14));
              flat.box(cp.x - .09, CURB, cp.z - .09, cp.x + .09, CURB + 6.0, cp.z + .09, [.55, .56, .58]);
              const ax = -cp.hz, az = cp.hx, L = e.hw * 0.55;   // 길 쪽으로 뻗은 팔
              flat.obox(cp.x - ax * L / 2, cp.z - az * L / 2, ax, az, L / 2 + 0.1, 0.07, CURB + 5.8, CURB + 5.95, [.55, .56, .58]);
              flat.obox(cp.x - ax * L, cp.z - az * L, cp.hx, cp.hz, 0.35, 0.2, CURB + 5.25, CURB + 5.75, [.92, .92, .9], { topCol: [.2, .2, .22] });
              W.cams.push({ e, u: inw(14), dir, x: A[0], z: A[1], S });
            }
          }
          // 보도 쪽 방호 울타리 (노랑 기둥 + 초록 난간). 교차로·횡단보도 자리는 비운다
          if (e.t !== 'C') for (const sg of [-1, 1]) {
            let run = null;
            // 기둥(2.5m 간격)과 기둥 사이를 짧은 직선 난간으로 잇는다 — 굽은 길에서도 곡선을 따라간다 (BUG-0005: 구간 전체를 가운데 접선 방향 직선 하나로 만들어 끝이 차로를 침범했다)
            const flush = () => {
              if (run && run[1] - run[0] > 2) {
                const post = u => { const B = ept(e, u); return [B[0] - B[3] * sg * (e.hw + 0.35), B[1] + B[2] * sg * (e.hw + 0.35)]; };
                let prev = null;
                for (let u = run[0]; u <= run[1] + 0.01; u += 2.5) {
                  const [bx, bz] = post(u);
                  flat.box(bx - .05, CURB, bz - .05, bx + .05, CURB + 1.0, bz + .05, FENCEY);
                  if (prev) {
                    const dx = bx - prev[0], dz = bz - prev[1], l = Math.hypot(dx, dz) || 1, mx = (bx + prev[0]) / 2, mz = (bz + prev[1]) / 2;
                    flat.obox(mx, mz, dx / l, dz / l, l / 2, 0.04, CURB + 0.75, CURB + 0.95, FENCEG);
                    addSolid(orect(mx, mz, dx / l, dz / l, l / 2, 0.08), { thin: 'rail' });
                  }
                  prev = [bx, bz];
                }
              }
              run = null;
            };
            for (let u = a + 3; u <= b - 3; u += 2.5) {
              const A = ept(e, u), x = A[0] - A[3] * sg * (e.hw + 0.35), z = A[1] + A[2] * sg * (e.hw + 0.35);
              const ok = W.onSlab(x, z) && !W.onRoad(x, z, 0.3) && Math.hypot(x - S.gate.x, z - S.gate.z) > 7;
              if (ok) { if (!run) run = [u, u]; else run[1] = u; } else flush();
            }
            flush();
          }
        }
      }
      // 4) 학교 정문 앞 고원식 횡단보도 (적색 포장 + 옐로카펫 + 과속방지턱 역할)
      for (const S of W.schools) {
        const e = S.gate.e, u = S.gate.u;
        if (!e.xwGap) continue;
        const A = ept(e, u), hw = e.hw;
        paintBand(e, u - 7, u + 7, 1, -hw + 0.1, hw - 0.1, RED);
        for (let x = -hw + .6; x < hw - .6; x += 1.3) { const ox = A[3] * (x + 0.33), oz = -A[2] * (x + 0.33); lines.poly(orect(A[0] + ox, A[1] + oz, A[2], A[3], 1.6, 0.33), 0.021, WHT); }
        for (const sg of [-1, 1]) {   // 정지선
          const B = ept(e, u - sg * 4.2); lines.poly(orect(B[0], B[1], -B[3], B[2], hw - 0.2, 0.18), 0.021, WHT);
          const C2 = sidePt(e, u, 1, sg * (hw + 1.6)); paint.poly(orect(C2.x, C2.z, A[2], A[3], 1.6, 1.1), CURB + 0.016, YCARPET);   // 옐로카펫
        }
        const bm = { kind: 'bump', cx: A[0], cz: A[1], ux: A[2], uz: A[3], hl: 1.8, hw, school: true };
        bm.x0 = A[0] - hw - 2; bm.x1 = A[0] + hw + 2; bm.z0 = A[1] - hw - 2; bm.z1 = A[1] + hw + 2; W.bumps.push(bm);
        const pa = sidePt(e, u, 1, -(hw + 1.4)), pb = sidePt(e, u, 1, hw + 1.4);
        W.xwalks.push({ e, u, x: A[0], z: A[1], S, a: [pa.x, pa.z], b: [pb.x, pb.z], busy: 0 });
        S.xw = W.xwalks[W.xwalks.length - 1];
      }
      // 5) 일방통행: 들어가는 쪽 '일방통행', 나오는 쪽(거꾸로 들어오는 차 쪽) '진입금지'
      for (const e of EDGES) {
        if (!e.oneway || e.len < 14) continue;
        const dir = e.oneway, uS = uIn(e, dir, W.clr(dir > 0 ? e.a : e.b, e) + 2.5), uE = uIn(e, -dir, W.clr(dir > 0 ? e.b : e.a, e) + 2.5);
        const p = sidePt(e, uS, dir, e.hw + 0.35); signPost(['oneway'], p.x, p.z, -p.hx, -p.hz, CURB);
        const q = sidePt(e, uE, -dir, e.hw + 0.35); signPost(['noentry'], q.x, q.z, -q.hx, -q.hz, CURB);
      }
      // 6) 시내버스: 노선 4개를 큰길 따라 순환으로 잇고, 300m 안팎마다 정류장 (쉘터·표지·노면 '버스 정류장')
      W.busRoutes = []; W.busStops = [];
      {
        const okE = e => (!e.ys || e.bridge) && !e.under && e.t !== 'C' && e.kind !== 'xway' && e.kind !== 'ramp';   // 다리는 건넌다
        const can = o => okE(o.e) && !(o.e.oneway && o.e.oneway !== o.dir);
        const head = (e, dir, end) => { const A = ept(e, (dir > 0) === end ? e.len : 0); return [A[2] * dir, A[3] * dir]; };
        const turnCost = (p, o) => { const h0 = head(p.e, p.dir, true), h1 = head(o.e, o.dir, false), dt = h0[0] * h1[0] + h0[1] * h1[1], cr = h0[0] * h1[1] - h0[1] * h1[0]; return dt > 0.7 ? 0 : cr > 0 ? 18 : 45; };
        const key = (e, dir) => e.id * 2 + (dir > 0 ? 1 : 0);
        // 방향 있는 간선 단위 최단 경로 (유턴 금지, 좌회전은 비싸게)
        const leg = (n0, n1, prev) => {
          const dist = new Map(), back = new Map(), pq = [];
          const push = (o, d, from) => { const k = key(o.e, o.dir); if (d >= (dist.has(k) ? dist.get(k) : 1e18)) return; dist.set(k, d); back.set(k, from); pq.push([d, o.e, o.dir]); };
          for (const o of NODES[n0].out) if (can(o) && !(prev && o.e === prev.e)) push(o, o.e.len + (prev ? turnCost(prev, o) : 0), null);
          while (pq.length) {
            let bi = 0; for (let i = 1; i < pq.length; i++) if (pq[i][0] < pq[bi][0]) bi = i;
            const [d, e, dir] = pq[bi]; pq[bi] = pq[pq.length - 1]; pq.pop();
            if (d > dist.get(key(e, dir))) continue;
            const nn = dir > 0 ? e.b : e.a;
            if (nn === n1) { const out = []; let cur = { e, dir }; while (cur) { out.push(cur); cur = back.get(key(cur.e, cur.dir)); } return out.reverse(); }
            for (const o of NODES[nn].out) if (o.e !== e && can(o)) push(o, d + o.e.len + turnCost({ e, dir }, o), { e, dir });
          }
          return null;
        };
        const ROUTES = [
          { no: '101', kind: '간선', col: '#2a5ab0', hex: 0x2a5ab0, via: [[1510, 1203], [1487, 436], [1000, 405], [480, 360], [546, 872], [575, 1190], [1160, 1198]] },
          { no: '6211', kind: '지선', col: '#3a9a4a', hex: 0x3a9a4a, via: [[232, 348], [240, 470], [250, 700], [245, 882], [546, 872], [498, 560], [480, 360]] },
          { no: '01', kind: '순환', col: '#d9a400', hex: 0xe0b020, via: [[1132, 418], [1124, 296], [1484, 300], [1490, 570], [1136, 540], [908, 520], [900, 405]] },
          { no: '9401', kind: '광역', col: '#d03030', hex: 0xd03030, via: [[575, 1190], [262, 1180], [252, 858], [800, 915], [1150, 1020], [1160, 1198]] },
        ];
        for (const R0 of ROUTES) {
          const ns = R0.via.map(p => W.nearNode(p[0], p[1], 3).id), path = [];
          let ok = true;
          for (let i = 0; i < ns.length && ok; i++) {
            if (ns[i] === ns[(i + 1) % ns.length]) continue;
            const L = leg(ns[i], ns[(i + 1) % ns.length], path[path.length - 1]);
            if (!L) ok = false; else path.push(...L);
          }
          if (!ok || path.length < 4) { console.warn('버스 노선 실패', R0.no); continue; }
          // 처음과 끝이 바로 되돌아가지 않는지 (순환 이음매)
          const route = Object.assign({ id: W.busRoutes.length, path, stops: [], len: path.reduce((a, q) => a + q.e.len, 0) }, R0);
          path.forEach((q, i) => { q.i = i; });
          W.busRoutes.push(route);
        }
        // 정류장 자리: 노선을 따라가며 300m 안팎마다, 교차로에서 떨어진 길 가운데 (같은 길·방향의 가까운 정류장은 같이 쓴다)
        const stopName = (x, z, e) => {
          for (const s0 of M.stations) if (Math.hypot(s0.x - x, s0.z - z) < 130) return s0.name;
          let best = null, bd = 140;
          for (const C of W.complexes) { const c = GEO.centroid(C.fence), d = GEO.polyDist([x, z], C.fence); if (d < bd) { bd = d; best = C.name; } }
          if (best) return best;
          for (const B of W.buildings) if (B.special === 'landmark' && B.use !== '교회' && Math.hypot(B.door.x - x, B.door.z - z) < 120) return B.name.replace(/ \(.*\)/, '');
          let dn = M.districts[0], dd = 1e9; for (const d of M.districts) { const k = Math.hypot(d.x - x, d.z - z); if (k < dd) { dd = k; dn = d; } }
          return dn.name + ' ' + e.name;
        };
        // 이름: 같은 이름이 이미 있으면 길 건너편(60m 안)은 같은 이름, 그 밖은 기준점에서 본 방향을 붙인다
        const named = [];
        const COMPASS = (dx, dz) => (Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? '동쪽' : '서쪽') : (dz > 0 ? '남쪽' : '북쪽'));
        const nameFor = (x, z, e) => {
          let base = stopName(x, z, e), ref = null;
          for (const s0 of M.stations) if (s0.name === base) ref = [s0.x, s0.z];
          if (!ref) { const C = W.complexes.find(c => c.name === base); if (C) ref = GEO.centroid(C.fence); }
          const same = named.filter(o => o.base === base);
          if (!same.length) { named.push({ base, x, z, nm: base }); return base; }
          const twin = same.find(o => Math.hypot(o.x - x, o.z - z) < 60); if (twin) { named.push({ base, x, z, nm: twin.nm }); return twin.nm; }
          let nm = ref ? base + ' ' + COMPASS(x - ref[0], z - ref[1]) : base + ' ' + (same.length + 1);
          if (named.some(o => o.nm === nm && Math.hypot(o.x - x, o.z - z) > 60)) nm = base + ' ' + (same.length + 1);
          named.push({ base, x, z, nm }); return nm;
        };
        const mkStop = (e, dir, d) => {
          const u = dir > 0 ? d : e.len - d;
          if (e.xwGap && u > e.xwGap[0] - 16 && u < e.xwGap[1] + 16) return null;
          const off = e.hw + Math.min(e.sw || 2, 3.2) * 0.62, p = sidePt(e, u, dir, off);
          if (!W.onSlab(p.x, p.z) || W.onRoad(p.x, p.z, 0.3) || W.solidsNear(p.x, p.z).some(S0 => p.x > S0.x0 - 2 && p.x < S0.x1 + 2 && p.z > S0.z0 - 2 && p.z < S0.z1 + 2 && GEO.polyDist([p.x, p.z], S0.poly) < 1.2)) return null;
          const lane = e.lanes[e.lanes.length - 1], bp = sidePt(e, u, dir, lane);
          const st = { id: W.busStops.length, e, dir, u, d, x: p.x, z: p.z, hx: p.hx, hz: p.hz, bx: bp.x, bz: bp.z, name: nameFor(p.x, p.z, e), routes: [], wait: [] };
          W.busStops.push(st); return st;
        };
        // 노선마다 따라가며 260m 안팎마다. 같은 길·방향에 이미 정류장이 있으면 (다른 노선 것이라도) 같이 쓴다
        for (const R0 of W.busRoutes) {
          let since = 180;
          for (const q of R0.path) {
            const e = q.e, dir = q.dir, ca = W.clr(dir > 0 ? e.a : e.b, e), cb = W.clr(dir > 0 ? e.b : e.a, e);
            const d0 = ca + 16, d1 = e.len - cb - 22;
            let st = null;
            const ex = W.busStops.find(o => o.e === e && o.dir === dir);
            if (ex && since + ex.d >= 150) st = ex;
            else if (!e.oneway && !e.ys && d1 - d0 >= 8) {
              let d = Math.max(d0, Math.min(d1, 245 - since));
              if (since + d >= 185) for (const dd of [0, 12, -12, 24, -24, 40]) { const d2 = d + dd; if (d2 < d0 || d2 > d1) continue; st = mkStop(e, dir, d2); if (st) break; }
            }
            if (!st) { since += e.len; continue; }
            if (!st.routes.includes(R0)) st.routes.push(R0);
            if (!R0.stops.some(o => o.st === st)) R0.stops.push({ st, i: q.i });
            since = e.len - st.d;
          }
        }
        // 정류장 모양: 유리 쉘터(지붕·뒷벽·의자) + 노선 안내 기둥 + 노면 '버스 정류장'·황색 점선
        for (const st of W.busStops) {
          const e = st.e, ux = st.hx, uz = st.hz, nx = -uz, nz = ux;   // n = 길 바깥쪽(오른쪽)
          const cx = st.x + nx * 0.35, cz = st.z + nz * 0.35;
          flat.obox(cx + nx * 0.55, cz + nz * 0.55, ux, uz, 2.1, 0.05, CURB, CURB + 2.3, [.55, .7, .78]);   // 뒷벽(유리)
          for (const sg of [-1, 1]) flat.box(cx + ux * 2.05 * sg + nx * 0.55 - .06, CURB, cz + uz * 2.05 * sg + nz * 0.55 - .06, cx + ux * 2.05 * sg + nx * 0.55 + .06, CURB + 2.45, cz + uz * 2.05 * sg + nz * 0.55 + .06, [.3, .32, .35]);
          flat.obox(cx, cz, ux, uz, 2.25, 0.85, CURB + 2.45, CURB + 2.6, [.32, .34, .38], { topCol: [.42, .5, .55] });   // 지붕
          flat.obox(cx + nx * 0.25, cz + nz * 0.25, ux, uz, 1.3, 0.2, CURB + 0.42, CURB + 0.5, [.62, .45, .3]);   // 의자
          addSolid(orect(cx + nx * 0.55, cz + nz * 0.55, ux, uz, 2.1, 0.12));
          const px = st.x - ux * 3.0 - nx * 0.45, pz = st.z - uz * 3.0 - nz * 0.45;   // 안내 기둥 (쉘터 앞쪽)
          flat.box(px - .06, CURB, pz - .06, px + .06, CURB + 2.9, pz + .06, [.25, .3, .4]);
          const sg1 = signMesh('🚏 ' + st.name, '#1f3a6a', '#fff', 2.2, 0.55); sg1.position.set(px, CURB + 3.15, pz); sg1.rotation.y = Math.atan2(nx, nz); scene.add(sg1);
          const lab = st.routes.map(r => r.no).join(' · '), sg2 = signMesh(lab, st.routes[0].col, '#fff', 1.6, 0.4); sg2.position.set(px - nx * 0.02, CURB + 2.65, pz - nz * 0.02); sg2.rotation.y = Math.atan2(nx, nz); scene.add(sg2);
          const sg3 = signMesh('🚏 ' + st.name + '  ' + lab, '#1f3a6a', '#fff', 3.4, 0.5); sg3.position.set(cx - nx * 0.2, CURB + 2.95, cz - nz * 0.2); sg3.rotation.y = Math.atan2(-nx, -nz); scene.add(sg3);
          // 노면: 바깥 차로에 황색 점선 상자 + 글자
          const ln = e.lanes[e.lanes.length - 1], lw = e.lanes.length > 1 ? (e.lanes[1] - e.lanes[0]) : 3, u0 = st.u - 14, u1 = st.u + 14;
          const lat = ln * st.dir;
          for (const o of [lat - lw * 0.42, lat + lw * 0.42]) stripe(lines, e, o, 0.07, Math.min(u0, u1), Math.max(u0, u1), YEL, [1.5, 3]);
          putDecal('bus', e, st.u - st.dir * 4, st.dir, ln, Math.min(2.6, lw * 0.85), 3.8, YEL);
          st.wait = [];
        }
      }
      // 판 그리기: 종류별 그림 → InstancedMesh (뒷면은 회색 판)
      const drawSign = (k, g) => {
        const C = 128; g.clearRect(0, 0, C, C);
        const ring = (fill, stroke, lw) => { g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fillStyle = stroke; g.fill(); g.beginPath(); g.arc(64, 64, 60 - lw, 0, 7); g.fillStyle = fill; g.fill(); };
        g.textAlign = 'center'; g.textBaseline = 'middle';
        if (k.startsWith('lim')) { ring('#fff', '#d42020', 13); g.fillStyle = '#111'; g.font = 'bold 50px "Malgun Gothic", sans-serif'; g.fillText(k.slice(3), 64, 68); }
        else if (k === 'noentry') { ring('#d42020', '#fff', 4); g.fillStyle = '#fff'; g.fillRect(22, 54, 84, 20); }
        else if (k === 'uturn') { ring('#1f4fa8', '#fff', 4); g.strokeStyle = '#fff'; g.lineWidth = 11; g.beginPath(); g.moveTo(80, 100); g.lineTo(80, 56); g.arc(62, 56, 18, 0, Math.PI, true); g.lineTo(44, 76); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(30, 74); g.lineTo(58, 74); g.lineTo(44, 98); g.fill(); }
        else if (k === 'oneway') { g.fillStyle = '#1f4fa8'; g.fillRect(0, 0, C, C); g.strokeStyle = '#fff'; g.lineWidth = 4; g.strokeRect(4, 4, 120, 120); g.fillStyle = '#fff'; g.fillRect(56, 34, 16, 50); g.beginPath(); g.moveTo(64, 10); g.lineTo(90, 40); g.lineTo(38, 40); g.fill(); g.font = 'bold 22px "Malgun Gothic", sans-serif'; g.fillText('일방통행', 64, 104); }
        else if (k === 'school') { g.fillStyle = '#ffd400'; g.fillRect(0, 0, C, C); g.strokeStyle = '#222'; g.lineWidth = 5; g.strokeRect(4, 4, 120, 120); g.fillStyle = '#222'; g.font = '44px sans-serif'; g.fillText('🚸', 64, 48); g.font = 'bold 21px "Malgun Gothic", sans-serif'; g.fillText('어린이보호구역', 64, 100); }
      };
      const backMat = new THREE.MeshLambertMaterial({ color: 0x8a8d92 }), dmy = new THREE.Object3D();
      for (const k in SIGNS) {
        const sc = document.createElement('canvas'); sc.width = sc.height = 128; drawSign(k, sc.getContext('2d'));
        const t2 = new THREE.CanvasTexture(sc); t2.colorSpace = THREE.SRGBColorSpace; t2.anisotropy = 4;
        const round = k.startsWith('lim') || k === 'noentry' || k === 'uturn';
        const geo = round ? new THREE.CircleGeometry(0.4, 24) : k === 'school' ? new THREE.PlaneGeometry(0.85, 0.85) : new THREE.PlaneGeometry(0.7, 0.7);
        const bgeo = geo.clone(); bgeo.rotateY(Math.PI); bgeo.translate(0, 0, -0.015);
        const L = SIGNS[k];
        const fm = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: t2, transparent: true, alphaTest: 0.5 }), L.length), bm = new THREE.InstancedMesh(bgeo, backMat, L.length);
        L.forEach((s, i) => { dmy.position.set(s[0], s[1], s[2]); dmy.rotation.set(0, s[3], 0); dmy.updateMatrix(); fm.setMatrixAt(i, dmy.matrix); bm.setMatrixAt(i, dmy.matrix); });
        fm.frustumCulled = bm.frustumCulled = false; scene.add(fm, bm);
      }
      W.signCount = Object.fromEntries(Object.entries(SIGNS).map(([k, v]) => [k, v.length]));
      const dmat = new THREE.MeshLambertMaterial({ map: ATL.tex, vertexColors: true, transparent: true, alphaTest: 0.35, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide });
      dmat.defines = { TR_CUT: '' };
      scene.add(new THREE.Mesh(decal.build(), dmat));
      const dmatA = dmat.clone(); dmatA.defines = {}; scene.add(new THREE.Mesh(decalAbs.build(), dmatA));
      W.mats.paint = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, side: THREE.DoubleSide });
      W.mats.paint.defines = { TR_CUT: '' };
      scene.add(new THREE.Mesh(paint.build(), W.mats.paint));
    }

    /* ----- 과속방지턱(골목)·포트홀 ----- */
    for (const e of EDGES) {
      if (e.t !== 'C' || e.len < 34 || rng() > 0.42) continue;
      const u = R(12, e.len - 12), A = ept(e, u);
      const bm = { kind: 'bump', cx: A[0], cz: A[1], ux: A[2], uz: A[3], hl: 0.5, hw: e.hw };
      bm.x0 = A[0] - e.hw; bm.x1 = A[0] + e.hw; bm.z0 = A[1] - e.hw; bm.z1 = A[1] + e.hw;
      W.bumps.push(bm);
      for (let q = 0; q < 6; q++) {
        const l0 = -e.hw + 2 * e.hw * q / 6, l1 = -e.hw + 2 * e.hw * (q + 1) / 6, m = (l0 + l1) / 2;
        flat.obox(A[0] + A[3] * m, A[1] - A[2] * m, A[2], A[3], 0.5, (l1 - l0) / 2, 0, 0.07, q % 2 ? [.12, .12, .12] : [.95, .75, .1]);
      }
    }
    for (let n = 0; n < 70; n++) {
      const e = pick(EDGES); if (e.len < 30 || e.ys) continue;
      const u = R(10, e.len - 10), A = ept(e, u), o = R(-e.hw + 1, e.hw - 1), cx = A[0] + A[3] * o, cz = A[1] - A[2] * o;
      const ph = { kind: 'pothole', cx, cz, ux: A[2], uz: A[3], hl: 0.55, hw: 0.7, x0: cx - .8, x1: cx + .8, z0: cz - .8, z1: cz + .8 };
      W.bumps.push(ph);
      lines.poly(orect(cx, cz, A[2], A[3], 0.67, 0.82), 0.022, [.5, .5, .48]);
      lines.poly(orect(cx, cz, A[2], A[3], 0.55, 0.7), 0.026, [.08, .08, .09]);
    }

    /* ----- 지도 끝: 방음벽 + 길이 나가는 곳은 터널 입구 ----- */
    {
      const DARK = [.02, .02, .03], WALLC = [.42, .42, .44];
      const sides = [[0, 0, 1, 0, SX, -1], [0, SZ, 1, 0, SX, 1], [0, 0, 0, 1, SZ, -1], [SX, 0, 0, 1, SZ, 1]];   // 시작점, 방향, 길이, 바깥쪽
      for (const [sx, sz, ux, uz, L, out] of sides) {
        const gaps = [];
        for (const n of NODES) {
          if (!n.edge || n.deg !== 1 || n.out[0].e.deck) continue;
          const t = (n.x - sx) * ux + (n.z - sz) * uz, l = Math.abs(-(n.x - sx) * uz + (n.z - sz) * ux);
          if (l > 2) continue;
          const e = n.out[0].e; gaps.push([t - e.hw - 0.3, t + e.hw + 0.3, n, e]);
        }
        gaps.sort((a, b) => a[0] - b[0]);
        const nx = uz ? out : 0, nz = ux ? out : 0;
        let s = 0;
        const wall = (s0, s1) => { if (s1 - s0 < 0.3) return; const m = (s0 + s1) / 2; flat.obox(sx + ux * m + nx * 0.6, sz + uz * m + nz * 0.6, ux, uz, (s1 - s0) / 2, 0.6, 0, 8, WALLC); };
        for (const [g0, g1, n, e] of gaps) {
          wall(s, g0); s = Math.max(s, g1);
          const m = (g0 + g1) / 2, hw = (g1 - g0) / 2, cx = sx + ux * m + nx * 13, cz = sz + uz * m + nz * 13;
          flat.obox(cx - ux * (hw + 0.3), cz - uz * (hw + 0.3), nx, nz, 13, 0.3, 0, 8, DARK);
          flat.obox(cx + ux * (hw + 0.3), cz + uz * (hw + 0.3), nx, nz, 13, 0.3, 0, 8, DARK);
          flat.obox(cx, cz, nx, nz, 13, hw, 5, 8, DARK, { });
          flat.obox(sx + ux * m + nx * 26.2, sz + uz * m + nz * 26.2, ux, uz, hw, 0.25, 0, 5, DARK);
        }
        wall(s, L);
      }
    }

    /* ----- 신호등 ----- */
    const lampGeo = new THREE.BoxGeometry(1.5, 0.55, 0.3);
    const lamps = [], counts = [0, 0, 0, 0], dummy = new THREE.Object3D();
    const nLamp = NODES.reduce((s, n) => s + (n.signal ? n.deg : 0), 0) + 4;
    for (let g = 0; g < 4; g++) {
      W.lampMats[g] = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
      const lg = lampGeo.clone(); lg.setAttribute('tLev', new THREE.InstancedBufferAttribute(new Float32Array(nLamp * 2), 2));   // 다리 위 신호등은 절대 높이
      lamps[g] = new THREE.InstancedMesh(lg, W.lampMats[g], nLamp);
      lamps[g].frustumCulled = false; scene.add(lamps[g]);
    }
    const POLE = [.2, .2, .22];
    for (const N of NODES) {
      if (!N.signal) continue;
      for (const o of N.out) {
        const e = o.e, dir = -o.dir;   // 이 교차로로 들어오는 방향
        if (e.oneway && e.oneway !== dir) continue;
        const c = W.clr(N.id, e), us = dir > 0 ? e.len - c - STOPGAP : c + STOPGAP;
        const A = ept(e, us), hx = A[2] * dir, hz = A[3] * dir, rx = -hz, rz = hx;
        const px = A[0] + rx * (e.hw + 0.7), pz = A[1] + rz * (e.hw + 0.7), lx = A[0] + rx * e.hw * 0.5, lz = A[1] + rz * e.hw * 0.5;
        // 다리 위로 들어오는 차로면 기둥을 다리 노면(절대 높이)에 세운다 — 땅에 세우면 다리 밑 둔치에서 솟아 다리를 뚫는다
        const yb = e.ys ? W.edgeY(e, us) : null, gb = e.ys ? abs : flat, y0 = yb === null ? 0 : yb;
        gb.box(px - .12, y0, pz - .12, px + .12, y0 + 6.2, pz + .12, POLE);
        if (yb === null && !W.onRoad(px, pz, 0.2)) addSolid(orect(px, pz, 1, 0, 0.16, 0.16), { thin: 'pole' });   // 신호등 기둥에 부딪힌다
        gb.obox((px + lx) / 2, (pz + lz) / 2, rx, rz, Math.hypot(px - lx, pz - lz) / 2, 0.08, y0 + 6.0, y0 + 6.2, POLE);
        const g = (N.phase.get(e.id) || 0) * 2 + N.par;
        dummy.position.set(lx, 5.7 + y0, lz); dummy.rotation.y = Math.atan2(hx, hz); dummy.updateMatrix();
        if (yb !== null) lamps[g].geometry.attributes.tLev.array[counts[g] * 2] = 1;
        lamps[g].setMatrixAt(counts[g]++, dummy.matrix);
      }
    }
    for (let g = 0; g < 4; g++) { lamps[g].count = counts[g]; lamps[g].instanceMatrix.needsUpdate = true; }

    /* ----- 지하철역 출입구 ----- */
    const LINE_COL = { 2: ['#2fa84f', [.18, .66, .31]], 3: ['#ef7c1c', [.94, .49, .11]], 7: ['#6b7a12', [.42, .48, .07]], 9: ['#bda36b', [.74, .64, .42]] };
    M.stations.forEach((s) => {
      const N = W.nearNode(s.x, s.z, 3), line = s.line || 2, lc = LINE_COL[line];
      // 교차로에서 뻗은 큰길을 각도 순으로: 이웃한 두 길 사이 모퉁이마다 출구 하나 (길 오른쪽 보도)
      const outs = N.out.filter(o => !o.e.ys && o.e.t !== 'C' && (o.e.sw || 0) >= 2).map(o => { const A = ept(o.e, o.dir > 0 ? Math.min(12, o.e.len) : Math.max(0, o.e.len - 12)), B = ept(o.e, o.dir > 0 ? 0 : o.e.len); return { o, ang: Math.atan2(A[1] - B[1], A[0] - B[0]) }; }).sort((a, b) => a.ang - b.ang);
      const want = Math.max(2, Math.min(4, outs.length)), exits = [];
      for (let k = 0; k < outs.length && exits.length < want; k++) {
        const o = outs[k].o, e = o.e, dir = o.dir, cl = W.clr(N.id, e), sw = e.sw || 2.6;
        for (const d of [cl + 12, cl + 20, cl + 30, cl + 42, cl + 9, cl + 55]) {
          if (d > e.len - 20) continue;
          const u = dir > 0 ? d : e.len - d, A = ept(e, u), hx = A[2] * dir, hz = A[3] * dir, off = e.hw + sw - 1.05;
          const x = A[0] - hz * off, z = A[1] + hx * off;
          const pts = [[x + hx * 2.6, z + hz * 2.6], [x - hx * 2.6, z - hz * 2.6], [x - hz * 0.9, z + hx * 0.9], [x + hz * 0.9, z - hx * 0.9]];
          if (!pts.every(p => W.onSlab(p[0], p[1]) && !W.onRoad(p[0], p[1], 0.4))) continue;
          if (W.solidsNear(x, z).some(S0 => GEO.polyDist([x, z], S0.poly) < 3.2 || GEO.inside([x, z], S0.poly))) continue;
          if ((W.busStops || []).some(b => Math.hypot(b.x - x, b.z - z) < 9) || W.gates.some(g => Math.hypot(g.fx - x, g.fz - z) < 8)) continue;
          if (Object.values(SIGNS).some(L => L.some(p => Math.hypot(p[0] - x, p[2] - z) < 3.4))) continue;   // 표지판 기둥과 겹치지 않게
          exits.push({ x, z, hx, hz, no: exits.length + 1 });
          break;
        }
      }
      for (const X of exits) {
        // 계단 입구: 낮은 벽 둘, 막힌 뒤쪽(교차로 반대), 유리 지붕, 노선색 띠, 출구 번호판
        const { x, z, hx, hz } = X, rx = -hz, rz = hx, L = 2.4, Wd = 0.85, D = [.28, .3, .33];
        flat.obox(x, z, hx, hz, L, Wd - 0.08, CURB, CURB + 0.03, [.12, .12, .14]);
        for (let q = 0; q < 8; q++) { const t = -L + 0.6 + q * 0.55, sx = x + hx * t, sz = z + hz * t; flat.obox(sx, sz, hx, hz, 0.05, Wd - 0.12, CURB + 0.03, CURB + 0.05, [.5, .5, .52]); }
        for (const sg of [-1, 1]) flat.obox(x + rx * Wd * sg, z + rz * Wd * sg, hx, hz, L, 0.07, CURB, CURB + 1.05, D, { topCol: lc[1] });
        flat.obox(x - hx * L, z - hz * L, rx, rz, Wd, 0.07, CURB, CURB + 2.6, D);   // 교차로 쪽은 막고, 입구는 바깥쪽(보도를 따라 걸어오는 쪽)
        for (const sg of [-1, 1]) for (const t of [-L + 0.15, L - 0.15]) { const px = x + hx * t + rx * Wd * sg, pz = z + hz * t + rz * Wd * sg; flat.box(px - .05, CURB + 1.0, pz - .05, px + .05, CURB + 2.5, pz + .05, D); }
        flat.obox(x, z, hx, hz, L + 0.15, Wd + 0.15, CURB + 2.5, CURB + 2.62, [.3, .38, .44], { topCol: [.55, .68, .78] });
        flat.obox(x + hx * (L + 0.1), z + hz * (L + 0.1), rx, rz, Wd + 0.15, 0.04, CURB + 2.3, CURB + 2.62, lc[1]);
        addSolid(orect(x, z, hx, hz, L, Wd + 0.1));
        const sg = signMesh('🚇 ' + s.name + ' ' + X.no + '번 출구', lc[0], '#fff', 2.0, 0.5);
        sg.position.set(x + hx * (L + 0.16), CURB + 2.95, z + hz * (L + 0.16)); sg.rotation.y = Math.atan2(hx, hz); scene.add(sg);
        const sb = signMesh('🚇 ' + s.name + ' ' + X.no, lc[0], '#fff', 2.0, 0.5);
        sb.position.set(x + rx * (Wd + 0.2), CURB + 2.95, z + rz * (Wd + 0.2)); sb.rotation.y = Math.atan2(rx, rz); scene.add(sb);
      }
      W.stations.push({ name: s.name, x: N.x, z: N.z, line, col: lc[0], exits: exits.map(X => ({ x: X.x, z: X.z, no: X.no })) });
    });
    for (const pk of W.parks) {
      if (!pk.poly) continue;
      const sg = signMesh('🌳 ' + pk.name, '#2f5a36', '#fff', 5, 1.25); sg.position.set(pk.x, CURB + 2.2, pk.z); scene.add(sg);
    }

    /* ----- 다리·도시고속도로·램프 (절대 높이로 세운다) ----- */
    {
      const ASPH = [.25, .26, .28], WALKC = [.6, .58, .55], SIDE = [.6, .61, .63], RAILC = [.82, .83, .8], PIER = [.52, .52, .54], UNDER = [.42, .42, .44];
      // 간선을 따라 [u0,u1] 구간, 옆으로 l0~l1 띠 (높이 = 노면 + dy)
      // 다리·고가·램프의 차도 면은 땅 차도와 같은 재질(같은 색 객체)로 그린다 — 따로 칠하면 이음매에서 색이 달라 보이고, 날씨(눈·비)로 땅 색이 바뀔 때 더 티가 난다
      const deck = new GB(); deck.lev = 0;
      const band = (e, u0, u1, l0, l1, dy, col, gb) => {
        for (let u = u0; u < u1 - 0.01; u += 3) {
          const ub = Math.min(u1, u + 3), A = ept(e, u), B = ept(e, ub), ya = W.edgeY(e, u) + dy, yb = W.edgeY(e, ub) + dy;
          const ra = [-A[3], A[2]], rb = [-B[3], B[2]];
          const q0 = [A[0] + ra[0] * l0, ya, A[1] + ra[1] * l0], q1 = [B[0] + rb[0] * l0, yb, B[1] + rb[1] * l0], q2 = [B[0] + rb[0] * l1, yb, B[1] + rb[1] * l1], q3 = [A[0] + ra[0] * l1, ya, A[1] + ra[1] * l1];
          if (gb) gb.quad(q3, q2, q1, q0, 0, 1, 0, 1, 1, col);   // 위에서 보아 앞면이 되게 (뒤집히면 아래에서 비친 듯 어둡게 보인다)
          else if (dy >= 0) abs.quad(q3, q2, q1, q0, 0, 1, 0, 1, 1, col);   // 보도·방호벽 윗면도 위를 보게
          else abs.quad(q0, q1, q2, q3, 0, 1, 0, 1, 1, col);                 // 밑면(거더)은 아래를 보게
        }
      };
      const wall = (e, u0, u1, l, dy0, dy1, col) => {
        for (let u = u0; u < u1 - 0.01; u += 3) {
          const ub = Math.min(u1, u + 3), A = ept(e, u), B = ept(e, ub), ya = W.edgeY(e, u), yb = W.edgeY(e, ub);
          const ra = [-A[3], A[2]], rb = [-B[3], B[2]], sg = Math.sign(l) || 1;
          abs.quad([A[0] + ra[0] * l, ya + dy0, A[1] + ra[1] * l], [B[0] + rb[0] * l, yb + dy0, B[1] + rb[1] * l], [B[0] + rb[0] * l, yb + dy1, B[1] + rb[1] * l], [A[0] + ra[0] * l, ya + dy1, A[1] + ra[1] * l], ra[0] * sg, 0, ra[1] * sg, 1, 1, col);
        }
      };
      const pier = (x, z, ux, uz, hl, hw, yTop) => {
        const g0 = Terrain.h(x, z) - 0.5; if (yTop - g0 < 1) return;
        abs.obox(x, z, ux, uz, hl, hw, g0, yTop, PIER, { top: false });
        addSolid(orect(x, z, ux, uz, hl, hw));
      };
      const lifted = (e, u) => W.edgeY(e, u) - Terrain.h(...ept(e, u).slice(0, 2));
      // 땅 위 길과 만나는 끝(교차로)에서는 보도·벽·난간·거더를 교차로 밖에서부터 세운다 — 노면만 교차로까지 깐다.
      // (안 그러면 다리 보도판·벽이 교차로를 지나는 다른 길 차로 위로 튀어나와, 그 길 차들이 바닥에 꺼진 것처럼 보였다)
      const gnd = nid => NODES[nid].out.some(o => !o.e.ys);
      for (const e of EDGES) {
        if (!e.ys || e.under) continue;
        let ta = gnd(e.a) ? W.clr(e.a, e) + 0.5 : 0, tb = gnd(e.b) ? e.len - W.clr(e.b, e) - 0.5 : e.len;
        const ra0 = gnd(e.a) ? W.clr(e.a, e) : 0;   // 노면은 교차로 가장자리부터
        // 양옆 벽 자리가 다른 땅 길 차로 위면 거기까지는 벽을 세우지 않는다 (램프가 은하천남로에서 비스듬히 갈라지는 곳 등)
        const sideOnRoad = u => { const A = ept(e, u), w = (e.bridge ? e.hw + 2.2 : e.hw + 0.5) + 0.3; for (const sg of [-1, 1]) { const x = A[0] - A[3] * w * sg, z = A[1] + A[2] * w * sg; if (Terrain.h(x, z) > W.edgeY(e, u) - 2.5 && W.onRoad(x, z, -0.3)) return true; } return false; };
        if (gnd(e.a)) while (ta < tb && sideOnRoad(ta)) ta += 1;
        if (gnd(e.b)) while (tb > ta && sideOnRoad(tb)) tb -= 1;
        if (e.bridge) {
          // 다리: 차도 + 양쪽 보도(2.2m) + 난간, 아래는 거더, 물 밖 둔치에 교각
          const r0 = e.bridge.u0, r1 = e.bridge.u1, W2 = e.hw + 2.2;
          band(e, r0, r1, -e.hw, e.hw, 0, ASPH, deck);   // 노면: 둑 너머까지
          const u0 = Math.max(r0, ta), u1 = Math.min(r1, tb);   // 나머지: 교차로 밖에서부터
          for (const sg of [-1, 1]) {
            band(e, u0, u1, sg > 0 ? e.hw : -W2, sg > 0 ? W2 : -e.hw, 0.16, WALKC);
            wall(e, u0, u1, sg * e.hw, 0, 0.16, WALKC);
            wall(e, u0, u1, sg * W2, -1.5, 0.16, SIDE);
            wall(e, u0, u1, sg * (W2 - 0.08), 0.16, 1.2, RAILC);
          }
          band(e, u0, u1, -W2, W2, -1.5, UNDER);
          for (let u = u0 + 2; u < u1 - 2; u += 2) {
            const A = ept(e, u), sd = Math.abs(MapGen.streamSD([A[0], A[1]]));
            if (Math.abs(sd - (MapGen.CH.water + 3)) < 1.2 || Math.abs(sd - (MapGen.CH.bot + 1)) < 1.2) { pier(A[0], A[1], -A[3], A[2], W2 - 1, 0.9, W.edgeY(e, u) - 1.5); u += 6; }
          }
          // 다리 밑: 둔치 잔디를 이어 깔아 땅(아스팔트)이 안 보이게
          for (let u = u0; u < u1 - 0.01; u += 3) {
            const ub = Math.min(u1, u + 3), A = ept(e, u), B = ept(e, ub), ra = [-A[3], A[2]], rb = [-B[3], B[2]], L = W2 + 0.6;
            const sa = Math.abs(MapGen.streamSD([A[0], A[1]])); if (sa > MapGen.CH.top + 2) continue;
            // 다리 끝(노면이 땅 높이와 거의 같은 곳)에서는 잔디가 노면 위로 비쳐 초록 띠가 생긴다 → 노면이 충분히 뜬 곳만
            if (Math.min(lifted(e, u), lifted(e, ub)) < 0.6) continue;
            flat.poly(ccw([[A[0] - ra[0] * L, A[1] - ra[1] * L], [B[0] - rb[0] * L, B[1] - rb[1] * L], [B[0] + rb[0] * L, B[1] + rb[1] * L], [A[0] + ra[0] * L, A[1] + ra[1] * L]]), CURB + 0.004, [.34, .55, .30]);
          }
        } else {
          // 고가도로·램프: 노면 + 방호벽 + 아래 거더, 30m마다 교각 (물·땅 위 길은 피함)
          const hwx = e.hw + 0.5;
          band(e, ra0, e.len, -hwx, hwx, 0, ASPH, deck);   // 램프 아래쪽 끝은 땅 길 교차로 → 그 안은 땅 노면
          for (const sg of [-1, 1]) {
            wall(e, ta, tb, sg * hwx, -1.6, 0.0, SIDE);
            wall(e, ta, tb, sg * hwx, 0.0, 1.05, [.7, .7, .68]);
            band(e, ta, tb, sg > 0 ? hwx - 0.35 : -hwx, sg > 0 ? hwx : -hwx + 0.35, 1.05, [.78, .78, .76]);
          }
          band(e, ta, tb, -hwx, hwx, -1.6, UNDER);
          for (let u = 12; u < e.len - 4; u += 2) {
            if (lifted(e, u) < 3) continue;
            const A = ept(e, u);
            if (Math.abs(MapGen.streamSD([A[0], A[1]])) < MapGen.CH.water + 2.5 || W.onRoad(A[0], A[1], 2)) continue;
            pier(A[0], A[1], A[2], A[3], 1.0, Math.min(4.5, e.hw - 0.5), W.edgeY(e, u) - 1.6);
            u += 28;
          }
        }
      }
      { const dm = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }); dm.color = W.mats.ground.color; scene.add(new THREE.Mesh(deck.build(), dm)); }
      // 램프 입구 표지
      for (const e of EDGES) if (e.kind === 'ramp') {
        const A = ept(e, 6), sg = signMesh('⬆ 은하 고가도로 (도시고속도로)', '#1f5f2a', '#fff', 5, 1.1);
        sg.position.set(A[0] + A[3] * (e.hw + 1.2), 3.6, A[1] - A[2] * (e.hw + 1.2)); sg.rotation.y = Math.atan2(A[2], A[3]) + Math.PI; scene.add(sg);
      }
      // 둔치 계단: 둑 위 보도 ↔ 둔치 (난간 포함)
      const S = M.stream, CHs = MapGen.CH;
      const atX = (x, sd) => { for (let i = 1; i < S.length; i++) if (S[i][0] >= x || i === S.length - 1) { const a = S[i - 1], b = S[i], t = (x - a[0]) / ((b[0] - a[0]) || 1), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [a[0] + dx * t - dz / l * sd, a[1] + dz * t + dx / l * sd]; } };
      W.stairs = [];
      for (let x = 70; x < SX - 40; x += 115) for (const side of [-1, 1]) {
        const top = atX(x, side * (CHs.top + 1.2)), bot = atX(x, side * (CHs.bot - 0.5));
        if (W.onRoad(top[0], top[1], 1.5) || W.onRoad(bot[0], bot[1], 5, true) || W.onRoad((top[0] + bot[0]) / 2, (top[1] + bot[1]) / 2, 5, true)) continue;
        if (EDGES.some(e => e.bridge && e.pts.some(p => Math.hypot(p[0] - top[0], p[1] - top[1]) < 22))) continue;
        const yT = Terrain.h(top[0], top[1]) + CURB, yB = Terrain.h(bot[0], bot[1]) + CURB, N = 14;
        const dx = (bot[0] - top[0]) / N, dz = (bot[1] - top[1]) / N, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
        for (let i = 0; i < N; i++) {
          const cx = top[0] + dx * (i + 0.5), cz = top[1] + dz * (i + 0.5), yStep = yT + (yB - yT) * (i + 1) / N;
          abs.obox(cx, cz, ux, uz, L / 2, 1.4, Math.min(yStep, Terrain.h(cx, cz) + CURB) - 0.6, yStep, [.66, .64, .6]);
        }
        for (const sg of [-1, 1]) {
          const ox = -uz * 1.45 * sg, oz = ux * 1.45 * sg;
          abs.quad([top[0] + ox, yT + 0.9, top[1] + oz], [bot[0] + ox, yB + 0.9, bot[1] + oz], [bot[0] + ox, yB + 1.0, bot[1] + oz], [top[0] + ox, yT + 1.0, top[1] + oz], -uz * sg, 0, ux * sg, 1, 1, [.35, .35, .38]);
          for (const [p, y] of [[top, yT], [bot, yB]]) abs.box(p[0] + ox - .05, y, p[1] + oz - .05, p[0] + ox + .05, y + 1.0, p[1] + oz + .05, [.35, .35, .38]);
        }
        W.stairs.push({ top, bot });
        addSolid(orect((top[0] + bot[0]) / 2, (top[1] + bot[1]) / 2, ux, uz, L * N / 2, 1.5), { bikeOnly: true });   // 계단: 오토바이는 못 탄다 (걸어서는 오르내림)
      }
      // 둔치 경사로: 둑 위에서 둔치로 비스듬히 내려가는 완만한 길(약 46m) — 오토바이로 안전하게 오르내린다.
      // 차·내비는 쓰지 않는 길이라 EDGES 에는 넣지 않고, 높이 있는 길 격자에만 올린다 (다리처럼 노면 높이를 따라 달리고 벽 밖으로 못 나감)
      W.bankRamps = [];
      {
        const RAMP_L = 46, RW = 1.4, N = 23, CONCR = [.62, .6, .56];
        for (let x = 160; x < SX - 80; x += 240) for (const side of [-1, 1]) {
          const x0 = x + (side > 0 ? 0 : 120), R2 = [];
          for (let i = 0; i <= N; i++) { const t = i / N; R2.push(atX(x0 + RAMP_L * t, side * (CHs.top + 1.0 + ((CHs.bot - 1.5) - (CHs.top + 1.0)) * t))); }
          const top = R2[0], bot = R2[N];
          if (W.onRoad(top[0], top[1], 2) || R2.some(p => W.onRoad(p[0], p[1], 3))) continue;   // 땅 위 길만 피한다 (고가 밑은 지나가도 된다)
          if (EDGES.some(e => e.bridge && e.pts.some(p => Math.hypot(p[0] - top[0], p[1] - top[1]) < 30 || Math.hypot(p[0] - bot[0], p[1] - bot[1]) < 30))) continue;
          if (W.stairs.some(st => Math.hypot(st.top[0] - top[0], st.top[1] - top[1]) < 20 || Math.hypot(st.bot[0] - bot[0], st.bot[1] - bot[1]) < 20)) continue;
          const cum = [0]; for (let i = 1; i <= N; i++) cum.push(cum[i - 1] + Math.hypot(R2[i][0] - R2[i - 1][0], R2[i][1] - R2[i - 1][1]));
          const yT = Terrain.h(top[0], top[1]), yB = Terrain.h(bot[0], bot[1]);
          const ys = R2.map((p, i) => Math.max(Terrain.h(p[0], p[1]) + 0.08, yT + (yB - yT) * cum[i] / cum[N]));
          const e = { id: -1 - W.bankRamps.length, a: -1, b: -1, pts: R2, cum, len: cum[N], ys, hw: RW, deck: true, path: true, kind: 'path', t: 'C', lanes: [0], rider: 0, oneway: 0, name: '둔치 경사로', sw: 0, speed: 5, rank: 0 };
          for (let s = 0; s < R2.length - 1; s++) {
            const a = R2[s], b = R2[s + 1], m = RW + 2;
            for (let i = Math.floor((Math.min(a[0], b[0]) - m) / EC); i <= Math.floor((Math.max(a[0], b[0]) + m) / EC); i++)
              for (let j = Math.floor((Math.min(a[1], b[1]) - m) / EC); j <= Math.floor((Math.max(a[1], b[1]) + m) / EC); j++) { const k = ek(i, j); if (!EG.has(k)) EG.set(k, []); EG.get(k).push([e, s]); }
          }
          band(e, 0, e.len, -RW, RW, 0, CONCR);
          for (const sg of [-1, 1]) { wall(e, 0, e.len, sg * RW, -1.4, 0.0, SIDE); wall(e, 0, e.len, sg * (RW - 0.05), 0.0, 0.9, RAILC); }
          W.bankRamps.push({ top, bot, e });
        }
      }
      // 둑 위 난간: 듬성듬성(10m 난간, 8m 틈) — 아무 데서나 둑으로 굴러 내려가지 않게. 길·다리·계단·경사로 입구는 비운다
      {
        const RL = [.78, .79, .76];
        for (const side of [-1, 1]) for (let x = 12; x < SX - 12; x += 18) {
          const a = atX(x, side * (CHs.top + 0.6)), b = atX(x + 10, side * (CHs.top + 0.6)), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          if ([a, m, b].some(p => W.onRoad(p[0], p[1], 2.5, true))) continue;
          if (EDGES.some(e => e.bridge && e.pts.some(p => Math.hypot(p[0] - m[0], p[1] - m[1]) < 26))) continue;
          if (W.stairs.some(st => Math.hypot(st.top[0] - m[0], st.top[1] - m[1]) < 9) || W.bankRamps.some(r => Math.hypot(r.top[0] - m[0], r.top[1] - m[1]) < 10)) continue;
          const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1) continue;
          const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
          flat.obox(m[0], m[1], ux, uz, L / 2, 0.05, CURB + 0.82, CURB + 0.95, RL);
          flat.obox(m[0], m[1], ux, uz, L / 2, 0.03, CURB + 0.4, CURB + 0.48, RL);
          for (let t = 0; t <= L + 0.01; t += 2.5) { const px = a[0] + ux * t, pz = a[1] + uz * t; flat.box(px - .05, 0, pz - .05, px + .05, CURB + 1.0, pz + .05, RL); }
          addSolid(orect(m[0], m[1], ux, uz, L / 2, 0.1), { thin: 'rail' });
        }
      }
      // 지하차도: 터진 구간(옹벽 + 땅 위 난간벽) → 상자 구간(벽·천장·조명) → 다시 터진 구간
      const glow = new GB(); glow.lev = 0;
      const CONC = [.66, .66, .64], TILE = [.78, .78, .74], CEIL = [.36, .37, .4], STRIPE = [.95, .78, .15];
      // 간선 옆 l 위치, 높이 fy(u, x, z) 두 줄 사이 세로 면 (법선 nsg: +1 = 오른쪽)
      const vwall = (e, u0, u1, l, fy0, fy1, col, nsg) => {
        for (let u = u0; u < u1 - 0.01; u += 3) {
          const ub = Math.min(u1, u + 3), A = ept(e, u), B = ept(e, ub), ra = [-A[3], A[2]], rb = [-B[3], B[2]];
          const ax = A[0] + ra[0] * l, az = A[1] + ra[1] * l, bx = B[0] + rb[0] * l, bz = B[1] + rb[1] * l;
          abs.quad([ax, fy0(u, ax, az), az], [bx, fy0(ub, bx, bz), bz], [bx, fy1(ub, bx, bz), bz], [ax, fy1(u, ax, az), az], ra[0] * nsg, 0, ra[1] * nsg, 1, 1, col);
        }
      };
      const hband = (e, u0, u1, l0, l1, fy, col, ny) => {
        for (let u = u0; u < u1 - 0.01; u += 3) {
          const ub = Math.min(u1, u + 3), A = ept(e, u), B = ept(e, ub), ra = [-A[3], A[2]], rb = [-B[3], B[2]];
          const v = (P, r, l, uu) => { const x = P[0] + r[0] * l, z = P[1] + r[1] * l; return [x, fy(uu, x, z), z]; };
          abs.quad(v(A, ra, l0, u), v(B, rb, l0, ub), v(B, rb, l1, ub), v(A, ra, l1, u), 0, ny, 0, 1, 1, col);
        }
      };
      W.underInfo = [];
      for (const ud of W.unders) {
        const e = ud.e, hw = ud.hw, wo = hw + 0.35, b0 = ud.sx - ud.Lb, b1 = ud.sx + ud.Lb;
        const floorY = u => W.edgeY(e, u), ceilY = u => W.edgeY(e, u) + ud.D - 0.9, gY = (u, x, z) => Terrain.h(x, z), topY = (u, x, z) => Terrain.h(x, z) + 1.0;
        band(e, 0, e.len, -hw - 0.05, hw + 0.05, 0, ASPH);
        for (const sg of [-1, 1]) {
          // 터진 구간: 안쪽 옹벽(바닥 ~ 땅 위 1m), 바깥 면, 윗면(노랑·검정 띠)
          for (const [u0, u1] of [[0, b0], [b1, e.len]]) {
            vwall(e, u0, u1, sg * hw, (u) => floorY(u), topY, CONC, -sg);
            vwall(e, u0, u1, sg * wo, (u, x, z) => Terrain.h(x, z) - 0.6, topY, CONC, sg);
            hband(e, u0, u1, sg > 0 ? hw : -wo, sg > 0 ? wo : -hw, topY, STRIPE, 1);
            vwall(e, u0, u1, sg * (hw - 0.02), (u) => floorY(u) + 0.02, (u) => floorY(u) + 0.9, [.85, .7, .2], -sg);   // 아래 띠
          }
          // 상자 구간: 타일 벽 + 천장
          vwall(e, b0, b1, sg * hw, (u) => floorY(u), (u) => ceilY(u), TILE, -sg);
          vwall(e, b0, b1, sg * (hw - 0.02), (u) => floorY(u) + 0.02, (u) => floorY(u) + 1.0, [.3, .32, .36], -sg);
        }
        hband(e, b0, b1, -wo, wo, (u) => ceilY(u), CEIL, -1);
        // 천장 조명 (두 줄)
        for (let u = b0 + 2; u < b1 - 2; u += 4) for (const l of [-hw * 0.45, hw * 0.45]) {
          const A = ept(e, u), x = A[0] - A[3] * l, z = A[1] + A[2] * l, y = ceilY(u);
          glow.obox(x, z, A[2], A[3], 1.0, 0.12, y - 0.1, y - 0.02, [1, .93, .7]);
        }
        // 양쪽 입구 머리벽: 천장 높이 ~ 땅 위 1m (땅 위에서 막는 벽이기도 하다)
        for (const [u, out] of [[b0, -1], [b1, 1]]) {
          const A = ept(e, u), cx = A[0] + A[2] * out * 0.4, cz = A[1] + A[3] * out * 0.4, g = Terrain.h(A[0], A[1]);
          abs.obox(cx, cz, A[2], A[3], 0.4, wo, ceilY(u) - 0.05, g + 1.0, CONC, { topCol: STRIPE });
          addSolid(orect(cx, cz, A[2], A[3], 0.4, wo));
          const sgn = signMesh(ud.name + ' · 높이제한 4.5m', '#2b2f36', '#ffd24a', Math.min(2 * hw - 0.6, 7), 0.9);
          const yS = ceilY(u) + 0.25 - Terrain.h(A[0], A[1]);
          sgn.position.set(A[0] + A[2] * out * 0.84, yS + 0.4, A[1] + A[3] * out * 0.84); sgn.rotation.y = Math.atan2(A[2] * out, A[3] * out); scene.add(sgn);
        }
        // 땅 위 난간벽 = 땅 위 차가 지하차도로 떨어지지 않게 (주인공 충돌용)
        for (const [u0, u1] of [[0, b0], [b1, e.len]]) for (let u = u0; u < u1 - 0.01; u += 4) {
          const ub = Math.min(u1, u + 4), A = ept(e, (u + ub) / 2);
          for (const sg of [-1, 1]) { const l = sg * (hw + 0.18); addSolid(orect(A[0] - A[3] * l, A[1] + A[2] * l, A[2], A[3], (ub - u) / 2 + 0.05, 0.2), { underWall: true }); }
        }
        // 들어가는 곳 안내 (갈림목 앞, 땅 위 가운데 차로 위)
        for (const [u, dir] of [[0, 1], [e.len, -1]]) {
          const A = ept(e, u), hx = A[2] * dir, hz = A[3] * dir;
          const s = signMesh('⬇ ' + ud.name + ' (직진)', '#1f5f2a', '#fff', 4.4, 1.0);
          s.position.set(A[0] - hx * 6, 5.4, A[1] - hz * 6); s.rotation.y = Math.atan2(-hx, -hz); scene.add(s);
          // 기둥 두 개 (가운데 차로 양쪽 밖)
          for (const l of [-(hw + 0.6), hw + 0.6]) { const x = A[0] - hx * 6 - hz * l, z = A[1] - hz * 6 + hx * l; flat.box(x - .1, 0, z - .1, x + .1, 5.9, z + .1, [.35, .36, .38]); }
          flat.obox(A[0] - hx * 6, A[1] - hz * 6, -hz, hx, hw + 0.7, 0.08, 5.8, 5.95, [.35, .36, .38]);
        }
        W.underInfo.push(ud);
      }
      W.mats.glow = new THREE.MeshBasicMaterial({ vertexColors: true });
      scene.add(new THREE.Mesh(glow.build(), W.mats.glow));
    }

    /* ----- 메시 만들기 ----- */
    W.mats.abs = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    scene.add(new THREE.Mesh(abs.build(), W.mats.abs));
    scene.add(new THREE.Mesh(linesAbs.build(), new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide })));
    W.mats.slab = new THREE.MeshLambertMaterial({ color: 0x9b9b96, side: THREE.DoubleSide });
    scene.add(new THREE.Mesh(slab.build(), W.mats.slab));
    W.mats.flat = new THREE.MeshLambertMaterial({ vertexColors: true, clippingPlanes: W.clipPlanes, clipIntersection: true, side: THREE.DoubleSide });
    scene.add(new THREE.Mesh(flat.build(), W.mats.flat));
    W.mats.lines = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide }); W.mats.lines.defines = { TR_CUT: '' };
    scene.add(new THREE.Mesh(lines.build(), W.mats.lines));
    for (const t in fac) {
      const tex = facadeTex(STYLES[t], rng);
      const m = new THREE.MeshLambertMaterial({ map: tex.map, vertexColors: true, emissive: 0xffffff, emissiveMap: tex.emissiveMap, emissiveIntensity: 0, clippingPlanes: W.clipPlanes, clipIntersection: true, side: THREE.DoubleSide });
      W.facadeMats.push(m);
      scene.add(new THREE.Mesh(fac[t].build(), m));
    }
    // 🚪 문 그림 (읽기 전엔 회색 판, 다 읽으면 그림)
    for (const k in doorGB) {
      const m = new THREE.MeshLambertMaterial({ color: k === 'glass' ? 0x4a5866 : 0x6a4a32, clippingPlanes: W.clipPlanes, clipIntersection: true, side: THREE.DoubleSide });
      new THREE.TextureLoader().load('art/tex/door_' + k + '.' + (window.ART_EXT || 'png'), t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; m.map = t; m.color.set(0xffffff); m.needsUpdate = true; });
      W.mats['door_' + k] = m;
      scene.add(new THREE.Mesh(doorGB[k].build(), m));
    }
    // 옥상 덮개 (도보 시점에서 잘린 높이에 덮는 판)
    {
      const CUT = CURB + 4.2, g = new GB();
      for (const b of W.buildings) {
        if (b.unit || !b.poly || CURB + b.h <= CUT + 0.2) continue;
        const col = ROOF[b.type] || [.4, .4, .42];
        g.lev = b.base || 0;
        g.poly(b.poly, 0, [col[0] * .62, col[1] * .62, col[2] * .62]);
        const inn = GEO.insetPoly(b.poly.map(p => ({ p, f: 0 })), 0.45).map(q => q.p);
        if (inn.length >= 3 && GEO.area(inn) > 1) g.poly(ccw(inn), 0.03, col);
      }
      W.caps = new THREE.Mesh(g.build(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
      W.caps.position.y = CUT - 0.04; W.caps.visible = false; scene.add(W.caps);
    }
    // 가로수
    const trunkG = new THREE.CylinderGeometry(.13, .18, 2.4, 5), crownG = new THREE.IcosahedronGeometry(1.5, 0);
    W.mats.crown = new THREE.MeshLambertMaterial({ color: 0x3f7a3a, clippingPlanes: [W.clip] });
    // 보도판을 자르고 모서리를 깎으면서 차도 위로 나온 나무는 뺀다. 줄기에는 부딪힌다 (오토바이·사람)
    for (let i = trees.length - 1; i >= 0; i--) { const t = trees[i]; if (W.onRoad(t[0], t[1], 0.6) || !W.onSlab(t[0], t[1])) trees.splice(i, 1); }
    for (const t of trees) addSolid(orect(t[0], t[1], 1, 0, 0.22, 0.22), { thin: 'tree' });
    const trunks = new THREE.InstancedMesh(trunkG, new THREE.MeshLambertMaterial({ color: 0x5a4030 }), trees.length);
    const crowns = new THREE.InstancedMesh(crownG, W.mats.crown, trees.length);
    trees.forEach((t, k) => {
      const s = 0.8 + rng() * 0.5;
      dummy.rotation.set(0, rng() * 6, 0);
      dummy.position.set(t[0], CURB + 1.2, t[1]); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); trunks.setMatrixAt(k, dummy.matrix);
      dummy.position.set(t[0], CURB + 3.2, t[1]); dummy.scale.set(s, s * 1.1, s); dummy.updateMatrix(); crowns.setMatrixAt(k, dummy.matrix);
    });
    scene.add(trunks); scene.add(crowns);
  };

  return W;
})();
