'use strict';
/* 라이더 24시 (새 월드맵) — 내비게이션: 도로 그래프 최단 경로(일방통행 지킴) + 회전 안내 */

const Nav = (function () {
  const NODES = World.nodes, EDGES = World.edges, NN = NODES.length;
  const closed = e => typeof Traffic !== 'undefined' && ((Traffic.closed && Traffic.closed.edges.has(e.id)) || !!(Traffic.works && Traffic.works.has(e.id)));   // 행사 통제 + 도로 공사
  // 간선 위 u0 → u1 구간 꺾은선 (u0 > u1 이면 거꾸로)
  function part(e, u0, u1) {
    const out = [], P = e.pts, C = e.cum;
    const A = World.ept(e, u0); out.push([A[0], A[1]]);
    if (u1 >= u0) { for (let i = 0; i < P.length; i++) if (C[i] > u0 + 0.3 && C[i] < u1 - 0.3) out.push(P[i]); }
    else { for (let i = P.length - 1; i >= 0; i--) if (C[i] < u0 - 0.3 && C[i] > u1 + 0.3) out.push(P[i]); }
    const B = World.ept(e, u1); out.push([B[0], B[1]]);
    return out;
  }
  // 점을 가장 가까운 도로에 붙인다 (prefEdge 가 있으면 그 도로로)
  function attach(x, z, prefEdge) {
    const ne = prefEdge ? World.nearestEdge(x, z, 60, e => e === prefEdge) || World.nearestEdge(x, z) : World.nearestEdge(x, z);
    const e = ne.e;
    return { e, u: ne.u, x: ne.x, z: ne.z, tx: ne.tx, tz: ne.tz, name: e.name || (e.t === 'C' ? '골목' : '') };
  }
  // 길에서 문까지 마지막 걷는 구간: 곧장 가면 다른 건물을 뚫는 경우(대학 캠퍼스 안쪽 건물 등) 2m 격자로 돌아가는 길을 찾는다
  const GEO = MapGen.geo, WALK = new Map();
  function walkPath(ax, az, door) {
    const key = Math.round(ax) + ',' + Math.round(az) + '>' + Math.round(door.x) + ',' + Math.round(door.z);
    if (WALK.has(key)) return WALK.get(key);
    const bx = door.x, bz = door.z, nx = door.nx || 0, nz = door.nz || 0;
    const own = World.solidsNear(bx - nx * 0.8, bz - nz * 0.8).find(S => GEO.inside([bx - nx * 0.8, bz - nz * 0.8], S.poly));
    const blocked = (x, z) => World.solidsNear(x, z).some(S => {
      if (x < S.x0 - 0.45 || x > S.x1 + 0.45 || z < S.z0 - 0.45 || z > S.z1 + 0.45) return false;
      if (S === own && Math.hypot(x - bx, z - bz) < 3) return false;   // 내 건물은 현관 앞만 통과
      return GEO.inside([x, z], S.poly) || GEO.polyDist([x, z], S.poly) < 0.4;   // 걷는 사람 반지름 0.25 + 여유
    });
    const clearLine = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0); for (let s = 0.8; s < L - 0.8; s += 0.8) if (blocked(x0 + (x1 - x0) * s / L, z0 + (z1 - z0) * s / L)) return false; return true; };
    let res = null;
    if (!clearLine(ax, az, bx, bz)) {
      const CS = 1, x0 = Math.min(ax, bx) - 50, z0 = Math.min(az, bz) - 50, W = Math.ceil((Math.abs(bx - ax) + 100) / CS), H = Math.ceil((Math.abs(bz - az) + 100) / CS);
      const cell = (x, z) => [clamp(Math.round((x - x0) / CS), 0, W - 1), clamp(Math.round((z - z0) / CS), 0, H - 1)];
      const [si, sj] = cell(ax, az), [gi, gj] = cell(bx, bz), N = W * H;
      const free = new Int8Array(N).fill(-1), g = new Float32Array(N).fill(1e9), from = new Int32Array(N).fill(-1), closedC = new Uint8Array(N);
      const inMap = (x, z) => x > 0.4 && x < World.SX - 0.4 && z > 0.4 && z < World.SZ - 0.4;   // 지도 밖으로는 못 나간다
      const isFree = k => { if (free[k] < 0) { const i = k % W, j = (k / W) | 0, x = x0 + i * CS, z = z0 + j * CS; free[k] = (k === si + sj * W || k === gi + gj * W || (inMap(x, z) && !blocked(x, z))) ? 1 : 0; } return free[k] === 1; };
      const open = [si + sj * W]; g[open[0]] = 0;
      const hh = k => Math.hypot((k % W) - gi, ((k / W) | 0) - gj);
      let found = false;
      for (let it = 0; it < 60000 && open.length; it++) {
        let bi = 0; for (let q = 1; q < open.length; q++) if (g[open[q]] + hh(open[q]) < g[open[bi]] + hh(open[bi])) bi = q;
        const k = open[bi]; open[bi] = open[open.length - 1]; open.pop();
        if (closedC[k]) continue; closedC[k] = 1;
        if (k === gi + gj * W) { found = true; break; }
        const i = k % W, j = (k / W) | 0;
        for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
          if (!di && !dj) continue; const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue;
          const n = ii + jj * W; if (closedC[n] || !isFree(n)) continue;
          const c = g[k] + (di && dj ? 1.414 : 1); if (c < g[n]) { g[n] = c; from[n] = k; open.push(n); }
        }
      }
      if (found) {
        const raw = []; for (let k = gi + gj * W; k >= 0; k = from[k]) raw.unshift([x0 + (k % W) * CS, z0 + ((k / W) | 0) * CS]);
        raw[0] = [ax, az]; raw[raw.length - 1] = [bx, bz];
        // 줄 당기기: 보이는 데까지 건너뛴다
        const out = [raw[0]]; let k = 0;
        while (k < raw.length - 1) { let j = raw.length - 1; while (j > k + 1 && !clearLine(raw[k][0], raw[k][1], raw[j][0], raw[j][1])) j--; out.push(raw[j]); k = j; }
        res = out.slice(1, -1);   // 사이 점만
      } else res = false;   // 걸어서 닿을 길이 없다 (사방이 막힌 필지)
    }
    WALK.set(key, res);
    return res;
  }
  // 이 문까지 길에서 걸어서 갈 수 있는지 (지도 밖을 보는 문·사방이 막힌 집은 주문지로 쓰지 않는다)
  const REACH = new Map();
  function reachable(door) {
    if (REACH.has(door)) return REACH.get(door);
    let ok = door.x > 0.5 && door.x < World.SX - 0.5 && door.z > 0.5 && door.z < World.SZ - 0.5;
    if (ok) { const a = attach(door.x, door.z, door.edge || null); if (Math.hypot(door.x - a.x, door.z - a.z) > 4) ok = walkPath(a.x, a.z, door) !== false; }
    REACH.set(door, ok);
    return ok;
  }
  const dist = new Float64Array(NN), prevN = new Int32Array(NN), prevE = new Int32Array(NN), done = new Uint8Array(NN);
  function route(fx, fz, door, heading) {
    const s = attach(fx, fz), t = attach(door.x, door.z, door.edge || null);
    let pts = [[fx, fz]];
    const marks = [];   // 노드(교차로) 자리: { i: pts 번호, name: 다음 길 이름 }
    if (s.e === t.e) {
      pts.push(...part(s.e, s.u, t.u));
    } else {
      dist.fill(1e12); prevN.fill(-1); prevE.fill(-1); done.fill(0);
      // 출발: 붙은 간선 양 끝 노드로 (일방통행·진행 방향 반대면 유턴 비용)
      for (const [n, c, dir] of [[s.e.a, s.u, -1], [s.e.b, s.e.len - s.u, 1]]) {
        if (s.e.oneway && s.e.oneway !== dir) continue;
        let cost = c;
        if (heading && (s.tx * dir * heading.hx + s.tz * dir * heading.hz) < -0.3) cost += 160;
        if (cost < dist[n]) { dist[n] = cost; prevN[n] = -2; }
      }
      const tgt = new Map();
      for (const [n, c, dir] of [[t.e.a, t.u, 1], [t.e.b, t.e.len - t.u, -1]]) if (!t.e.oneway || t.e.oneway === dir) tgt.set(n, c);
      if (!tgt.size) { tgt.set(t.e.a, t.u); tgt.set(t.e.b, t.e.len - t.u); }
      let best = -1, bestC = 1e12;
      for (let it = 0; it < NN; it++) {
        let u = -1, du = 1e12;
        for (let n = 0; n < NN; n++) if (!done[n] && dist[n] < du) { du = dist[n]; u = n; }
        if (u < 0 || du >= bestC) break;
        done[u] = 1;
        if (tgt.has(u) && du + tgt.get(u) < bestC) { bestC = du + tgt.get(u); best = u; }
        for (const o of NODES[u].out) {
          if (o.e.oneway && o.e.oneway !== o.dir) continue;
          if (closed(o.e)) continue;
          const v = o.dir > 0 ? o.e.b : o.e.a;
          if (!done[v] && du + o.e.len < dist[v]) { dist[v] = du + o.e.len; prevN[v] = u; prevE[v] = o.e.id; }
        }
      }
      if (best < 0) { pts.push([s.x, s.z], [t.x, t.z]); }
      else {
        const chain = [];
        for (let n = best; prevN[n] >= 0; n = prevN[n]) chain.unshift({ from: prevN[n], to: n, e: EDGES[prevE[n]] });
        const first = chain.length ? chain[0].from : best;
        // 첫 구간: 붙은 자리 → 첫 노드
        pts.push(...part(s.e, s.u, first === s.e.a ? 0 : s.e.len));
        for (const h of chain) {
          marks.push({ i: pts.length - 1, name: h.e.name || (h.e.t === 'C' ? '골목' : '') });
          const fwd = h.from === h.e.a;
          pts.push(...part(h.e, fwd ? 0 : h.e.len, fwd ? h.e.len : 0).slice(1));
        }
        marks.push({ i: pts.length - 1, name: t.name });
        pts.push(...part(t.e, best === t.e.a ? 0 : t.e.len, t.u).slice(1));
      }
    }
    // 길에서 문까지 15m 넘게 걸어야 하면, 건물을 뚫지 않게 돌아가는 길
    { const last = pts[pts.length - 1]; if (door.nx !== undefined && Math.hypot(door.x - last[0], door.z - last[1]) > 15) { const w = walkPath(last[0], last[1], door); if (w) pts.push(...w); } }
    pts.push([door.x, door.z]);
    // 너무 가까운 점 정리 (노드 표시 번호도 맞춘다)
    const clean = [pts[0]], map = [0];
    for (let k = 1; k < pts.length; k++) { const p = pts[k], q = clean[clean.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.8) clean.push(p); map[k] = clean.length - 1; }
    const mk = marks.map(m => ({ i: map[m.i], name: m.name }));
    let total = 0; for (let k = 1; k < clean.length; k++) total += Math.hypot(clean[k][0] - clean[k - 1][0], clean[k][1] - clean[k - 1][1]);
    return { pts: clean, marks: mk, dist: total, turn: nextTurn(clean, mk) };
  }
  // 경로 위 i 번째 점에서 앞뒤로 d 만큼 떨어진 점
  function along(pts, i, d, sgn) {
    let acc = 0, k = i;
    while (true) {
      const j = k + sgn; if (j < 0 || j >= pts.length) return pts[k];
      const l = Math.hypot(pts[j][0] - pts[k][0], pts[j][1] - pts[k][1]);
      if (acc + l >= d) { const t = (d - acc) / (l || 1); return [pts[k][0] + (pts[j][0] - pts[k][0]) * t, pts[k][1] + (pts[j][1] - pts[k][1]) * t]; }
      acc += l; k = j;
    }
  }
  // 다음 회전 지점 (교차로 노드에서 들어오는 방향과 나가는 방향을 비교)
  function nextTurn(pts, marks) {
    const cum = [0]; for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    for (let q = 0; q < marks.length; q++) {
      const m = marks[q], b = pts[m.i], a = along(pts, m.i, 8, -1), c = along(pts, m.i, 8, 1);
      const d1x = b[0] - a[0], d1z = b[1] - a[1], d2x = c[0] - b[0], d2z = c[1] - b[1], l1 = Math.hypot(d1x, d1z), l2 = Math.hypot(d2x, d2z);
      if (l1 < 1 || l2 < 1) continue;
      const cs = (d1x * d2x + d1z * d2z) / (l1 * l2), cr = d1x * d2z - d1z * d2x;
      if (cs < 0.8) return { dir: cs < -0.5 ? 'U' : cr > 0 ? 'R' : 'L', dist: cum[m.i], road: q === marks.length - 1 ? '' : m.name, arrive: false };
    }
    return { dir: 'S', dist: cum[cum.length - 1], road: '', arrive: true };
  }
  // 여러 곳을 순서대로 지나는 경로 (경유지 → … → 최종 목적지)
  function routeMulti(fx, fz, targets, heading) {
    const pts = [[fx, fz]], legs = [], marks = [];
    let cx = fx, cz = fz, total = 0;
    for (const t of targets) {
      const r = route(cx, cz, t, legs.length ? null : heading);
      const off = pts.length - 1;
      for (const m of r.marks) marks.push({ i: m.i + off, name: m.name });
      for (let k = 1; k < r.pts.length; k++) pts.push(r.pts[k]);
      total += r.dist; legs.push(r.dist);
      cx = t.x; cz = t.z;
    }
    let turn = nextTurn(pts.length > 1 ? pts : [pts[0], pts[0]], marks);
    // 첫 도로 구간이 지금 진행 방향과 반대면 먼저 유턴 안내
    if (heading && pts.length > 2) {
      for (let k = 1; k < pts.length - 1; k++) {
        const dx = pts[k + 1][0] - pts[k][0], dz = pts[k + 1][1] - pts[k][1], l = Math.hypot(dx, dz);
        if (l < 1) continue;
        if ((dx * heading.hx + dz * heading.hz) / l < -0.5) turn = { dir: 'U', dist: Math.hypot(pts[1][0] - fx, pts[1][1] - fz), road: '', arrive: false };
        break;
      }
    }
    return { pts, draw: rightLane(pts), dist: total, legs, turn };
  }
  // 화면용 경로선: 진행 방향 오른쪽 차로 쪽으로 옮겨 그린다 (우측통행)
  function rightLane(pts) {
    if (pts.length < 4) return pts;
    const out = [pts[0]], OFF = 2.4;
    for (let k = 1; k < pts.length - 1; k++) {
      const a = pts[k - 1], b = pts[k + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
      out.push([pts[k][0] - dz / l * OFF, pts[k][1] + dx / l * OFF]);
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  // 그 자리 도로 이름
  function nameAt(x, z) { const a = attach(x, z); return a.name || '골목'; }
  return { route, routeMulti, attach, nameAt, part, reachable };
})();
