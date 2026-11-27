'use strict';
/* 라이더 24시 — 관절이 있는 사람 모델
   주인공·싸움 상대는 부위별 Mesh를 묶은 Group, 보행자는 부위별 InstancedMesh.
   둘 다 같은 뼈대(PARTS)와 같은 동작 함수(pose)를 쓴다. 몸 앞쪽 = +z */

const Human = (function () {
  const H = {};
  const SKIN = [1.0, 0.8, 0.66], HAIR = [0.1, 0.08, 0.07], SHOE = [0.13, 0.13, 0.15], EYE = [0.05, 0.05, 0.06];
  // parent: 부모 부위 번호(-1 = 몸 기준점, 발바닥), at: 부모 기준 관절 위치, tint: 부위 색 종류
  // boxes: 관절 기준 상자 [x0, y0, z0, x1, y1, z1, 고정색(없으면 부위 색)]
  const PARTS = [
    { id: 'hips', parent: -1, at: [0, 0.92, 0], tint: 'pants', boxes: [[-.17, -.1, -.11, .17, .1, .11]] },
    { id: 'torso', parent: 0, at: [0, 0.08, 0], tint: 'shirt', boxes: [[-.2, 0, -.12, .2, .4, .12], [-.24, .36, -.13, .24, .52, .13]] },
    { id: 'head', parent: 1, at: [0, 0.5, 0], tint: 'skin', boxes: [[-.05, 0, -.05, .05, .07, .05], [-.12, .06, -.12, .12, .3, .12],
      [-.13, .23, -.135, .13, .33, .11, HAIR], [-.13, .1, -.135, .13, .24, -.07, HAIR], [-.075, .17, .118, -.035, .2, .126, EYE], [.035, .17, .118, .075, .2, .126, EYE]] },
    { id: 'uaL', parent: 1, at: [-.28, .46, 0], tint: 'shirt', boxes: [[-.065, -.3, -.065, .065, .05, .065]] },
    { id: 'faL', parent: 3, at: [0, -.3, 0], tint: 'skin', boxes: [[-.05, -.25, -.05, .05, 0, .05], [-.058, -.34, -.06, .058, -.24, .06]] },
    { id: 'uaR', parent: 1, at: [.28, .46, 0], tint: 'shirt', boxes: [[-.065, -.3, -.065, .065, .05, .065]] },
    { id: 'faR', parent: 5, at: [0, -.3, 0], tint: 'skin', boxes: [[-.05, -.25, -.05, .05, 0, .05], [-.058, -.34, -.06, .058, -.24, .06]] },
    { id: 'thL', parent: 0, at: [-.1, -.06, 0], tint: 'pants', boxes: [[-.078, -.43, -.085, .078, .02, .085]] },
    { id: 'shL', parent: 7, at: [0, -.43, 0], tint: 'pants', boxes: [[-.066, -.38, -.07, .066, 0, .07], [-.072, -.45, -.085, .072, -.37, .17, SHOE]] },
    { id: 'thR', parent: 0, at: [.1, -.06, 0], tint: 'pants', boxes: [[-.078, -.43, -.085, .078, .02, .085]] },
    { id: 'shR', parent: 9, at: [0, -.43, 0], tint: 'pants', boxes: [[-.066, -.38, -.07, .066, 0, .07], [-.072, -.45, -.085, .072, -.37, .17, SHOE]] },
  ];
  H.PARTS = PARTS;
  H.rgb = hex => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];

  // 2026-11-27: 부위 상자를 둥근 상자로 (머리·몸통·팔다리가 둥글게). hi = 주인공·싸움 상대(매끈하게), 아니면 보행자(조금 가볍게)
  function rb(g, b, c, hi, pid) {
    const dx = b[3] - b[0], dy = b[4] - b[1], dz = b[5] - b[2], m = Math.min(dx, dy, dz);
    if (m < 0.03) { g.box(b[0], b[1], b[2], b[3], b[4], b[5], c, { bottom: true }); return; }
    const head = pid === 'head' && dx > 0.2, hair = c === HAIR;
    const limb = dx < 0.2 && dz < 0.2 && dy > dx;   // 팔다리: 위아래 끝을 덜 깎아야 관절에서 끊겨 보이지 않는다
    if (hi) g.rbox(b[0], b[1], b[2], b[3], b[4], b[5], c, { seg: 3, r: head ? 0.75 : hair ? 0.5 : 0.85, b: head ? 0.55 : hair ? 0.35 : limb ? 0.15 : 0.35, bottom: true });
    else g.rbox(b[0], b[1], b[2], b[3], b[4], b[5], c, { seg: 1, r: head ? 0.75 : 0.85, b: head ? 0.5 : 0, bottom: false });   // 보행자(수백 명): 팔각 기둥, 머리만 둥글게
  }
  // cols가 있으면 색을 굽고(주인공), 없으면 흰색으로 두고 인스턴스 색으로 칠한다(보행자)
  function partGeo(pt, cols) {
    const g = new World.GB();
    for (const b of pt.boxes) {
      let c = b[6];
      if (!c) c = cols ? cols[pt.tint] : pt.tint === 'skin' ? SKIN : [1, 1, 1];
      rb(g, b, c, !!cols, pt.id);
    }
    return g.build();
  }
  // 어깨는 Y를 가장 바깥에 둔다(YXZ): 팔을 뻗은 뒤 수평으로 돌릴 수 있어야 훅·몸통 회전 보정이 된다
  function link(root, nodes) { PARTS.forEach((pt, i) => (pt.parent < 0 ? root : nodes[pt.parent]).add(nodes[i])); nodes[3].rotation.order = nodes[5].rotation.order = 'YXZ'; }

  /* ---------- 동작 ----------
     s: { t: 시각, move: 0 서기 / 1 걷기 / 2 뛰기, ph: 걸음 위상, jump, fight: 싸움 자세, guard: 0~1,
          punch: -1 또는 진행도 0~1, pk: 기술(0 잽 1 스트레이트 2 훅 3 어퍼컷), side: 1 오른손 / -1 왼손, wave, stagger: 0~1, down }
     복싱 자세: 왼손·왼발이 앞(오소독스). 왼쪽 부위(L)는 x<0, 몸이 y축으로 +회전하면 왼어깨가 앞으로 나온다 */
  const lerp = (a, b, k) => a + (b - a) * k;
  const sm = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
  const eo = t => { t = Math.min(1, Math.max(0, t)); return 1 - (1 - t) * (1 - t) * (1 - t); };
  H.PUNCH = [0.30, 0.38, 0.44, 0.46];   // 기술별 동작 시간(초)
  H.HIT = 0.34;
  const HK = { z: -1.6, x: -0.25, f: -1.55, y0: -0.5, y1: 0.1, lean: 0 };   // 훅 팔 모양
  H.HK = HK;                          // 동작 진행도 중 주먹이 닿는 시점
  // 진행도 → 뻗음 정도: 살짝 당겼다가(-) 빠르게 뻗고(1) 잠깐 머문 뒤 천천히 되돌린다
  const reach = p => p < 0.12 ? -sm(p / 0.12) : p < H.HIT ? -1 + 2 * eo((p - 0.12) / (H.HIT - 0.12)) : p < 0.48 ? 1 : 1 - sm((p - 0.48) / 0.52);
  H.pose = function (o, s) {
    const tt = s.t || 0;
    o.lean = 0.02; o.twist = 0; o.headX = 0; o.headY = 0; o.bob = 0; o.hipYaw = 0; o.lunge = 0; o.uaLy = 0; o.uaRy = 0;
    o.uaLx = 0.04 + Math.sin(tt * 1.7) * 0.02; o.uaLz = -0.07; o.faL = -0.14;
    o.uaRx = 0.04 + Math.sin(tt * 1.7 + 1) * 0.02; o.uaRz = 0.07; o.faR = -0.14;
    o.thL = o.shL = o.thR = o.shR = 0;
    if (s.move) {
      const run = s.move >= 2, a = run ? 0.9 : 0.45, sn = Math.sin(s.ph), cs = Math.cos(s.ph), kk = run ? 1.3 : 0.55;
      o.thL = -a * sn; o.thR = a * sn;
      o.shL = 0.05 + kk * Math.max(0, cs); o.shR = 0.05 + kk * Math.max(0, -cs);
      o.uaLx = a * 0.85 * sn; o.uaRx = -a * 0.85 * sn;
      o.faL = o.faR = run ? -1.35 : -0.3;
      o.lean = run ? 0.22 : 0.05;
      o.bob = -(run ? 0.05 : 0.02) * Math.abs(sn);
    }
    if (s.fight) {
      // 복싱 스탠스: 몸을 비스듬히, 무릎을 굽히고 리듬 타며 통통 튄다
      const bn = Math.sin(tt * 9.5);
      if (!s.move) {
        o.hipYaw = 0.32; o.thL = -0.32; o.shL = 0.5 + bn * 0.08; o.thR = 0.22; o.shR = 0.42 + bn * 0.08;
        o.bob = -0.08 + bn * 0.022;
      } else o.hipYaw = 0.18;
      o.twist = 0.05 + Math.sin(tt * 4.7) * 0.05; o.headY = -o.hipYaw * 0.8;
      o.uaLx = -0.95; o.uaLz = 0.26; o.faL = -1.85; o.uaRx = -0.62; o.uaRz = -0.32; o.faR = -2.3; o.lean += 0.14; o.headX = 0.12;
    }
    if (s.guard > 0) {
      const g = s.guard;
      o.uaLx = lerp(o.uaLx, -0.95, g); o.uaLz = lerp(o.uaLz, 0.34, g); o.faL = lerp(o.faL, -2.2, g);
      o.uaRx = lerp(o.uaRx, -0.95, g); o.uaRz = lerp(o.uaRz, -0.34, g); o.faR = lerp(o.faR, -2.2, g);
      o.headX = lerp(o.headX, 0.18, g);
    }
    if (s.jump && !(s.punch >= 0)) {
      o.thL = -0.85; o.shL = 1.25; o.thR = -0.3; o.shR = 0.75;
      if (!(s.guard > 0)) { o.uaLx = -0.6; o.uaLz = -0.45; o.faL = -0.5; o.uaRx = -0.6; o.uaRz = 0.45; o.faR = -0.5; }
    }
    if (s.punch >= 0) {
      const p = s.punch, r = reach(p), e = Math.max(0, r), w = Math.max(0, -r);   // e: 뻗음, w: 준비 동작
      const pk = s.pk !== undefined ? s.pk : (s.side > 0 ? 1 : 0);
      // 팔 모양을 잡는 정도 (훅·어퍼는 준비 동작부터 팔을 만든다)
      const form = p < 0.16 ? sm(p / 0.16) : p < 0.5 ? 1 : 1 - sm((p - 0.5) / 0.5);
      if (pk === 0) {          // 잽: 앞손을 빠르게 곧게
        o.uaLx = lerp(o.uaLx, -1.85, e); o.uaLz = lerp(o.uaLz, 0.03, e); o.faL = lerp(o.faL, -0.06, e);
        o.twist += 0.32 * e - 0.08 * w; o.hipYaw += 0.1 * e; o.lean += 0.1 * e; o.lunge = 0.12 * e; o.headX += 0.06 * e;
        o.uaRx = lerp(o.uaRx, -0.75, e); o.faR = lerp(o.faR, -2.35, e);
      } else if (pk === 1) {   // 스트레이트: 뒷발로 땅을 밀며 허리를 크게 돌려 뒷손을 뻗는다
        o.uaRx = lerp(o.uaRx, -2.02, e); o.uaRz = lerp(o.uaRz, -0.04, e); o.faR = lerp(o.faR, -0.05, e);
        o.twist += -0.7 * e + 0.18 * w; o.hipYaw += -0.5 * e + 0.08 * w; o.lean += 0.22 * e; o.lunge = 0.24 * e; o.bob -= 0.04 * e;
        o.thR -= 0.25 * e; o.shR += 0.35 * e; o.thL -= 0.1 * e;
        o.uaLx = lerp(o.uaLx, -0.7, e); o.uaLz = lerp(o.uaLz, 0.4, e); o.faL = lerp(o.faL, -2.3, e);
      } else if (pk === 2) {   // 훅: 앞팔을 옆으로 들어 직각으로 접고, 허리를 돌려 가로로 후려친다
        o.uaLz = lerp(o.uaLz, HK.z, form); o.uaLx = lerp(o.uaLx, HK.x, form); o.faL = lerp(o.faL, HK.f, form);
        o.uaLy = lerp(HK.y0, HK.y1, sm((r + 1) / 2)) * form;
        o.twist += 0.55 * e - 0.3 * w; o.hipYaw += 0.3 * e - 0.15 * w; o.lean += HK.lean * e; o.lunge = 0.1 * e; o.bob -= 0.05 * form;
        o.shL += 0.2 * form; o.shR += 0.15 * form;
      } else {                 // 어퍼컷: 무릎을 굽혀 낮췄다가 튀어 오르며 뒷손을 아래에서 위로
        const dip = p < 0.16 ? sm(p / 0.16) : 1 - sm((p - 0.16) / 0.2);
        o.bob -= 0.13 * dip - 0.03 * e; o.shL += 0.55 * dip; o.shR += 0.55 * dip; o.thL -= 0.25 * dip; o.thR -= 0.25 * dip;
        o.uaRx = lerp(lerp(o.uaRx, -0.05, w), -1.3, e); o.uaRz = lerp(o.uaRz, -0.08, form); o.faR = lerp(lerp(o.faR, -1.6, w), -1.85, e);
        o.twist += -0.55 * e + 0.2 * w; o.hipYaw += -0.35 * e; o.lean += 0.18 * dip - 0.16 * e; o.headX -= 0.12 * e; o.lunge = 0.08 * e;
      }
      // 곧은 주먹은 몸이 돌아간 만큼 팔을 되돌려 정면의 상대를 향하게
      const Y = o.hipYaw + o.twist;
      if (pk === 0) o.uaLy -= Y * 0.9 * e; else if (pk === 1) o.uaRy -= Y * 0.9 * e; else if (pk === 3) o.uaRy -= Y * 0.6 * e;
      o.headY = -Y * 0.7;
    }
    if (s.wave) {
      o.uaRx = -2.7 + Math.sin(tt * 6) * 0.25; o.uaRz = 0.15; o.faR = -0.35;
      o.uaLx = -2.5 + Math.sin(tt * 6 + 1.5) * 0.25; o.uaLz = -0.15; o.faL = -0.35;
    }
    if (s.stagger > 0) {
      const k = s.stagger;
      o.lean -= 0.4 * k; o.headX -= 0.45 * k; o.lunge -= 0.12 * k; o.headY += (s.hitSide || 0) * 0.5 * k;
      o.uaLx = lerp(o.uaLx, 0.4, k); o.uaLz = lerp(o.uaLz, -0.7, k); o.uaRx = lerp(o.uaRx, 0.4, k); o.uaRz = lerp(o.uaRz, 0.7, k);
    }
    if (s.down) { o.hipYaw = 0; o.twist = 0; o.headY = 0; o.lunge = 0; o.uaLy = o.uaRy = 0; o.uaLx = -0.2; o.uaLz = -1.3; o.faL = -0.4; o.uaRx = -0.2; o.uaRz = 1.3; o.faR = -0.4; o.thL = -0.15; o.thR = 0.1; o.shL = 0.3; o.shR = 0.1; o.bob = 0; o.lean = 0; }
    return o;
  };
  H.apply = function (n, o) {
    n[0].position.y = 0.92 + o.bob; n[0].position.z = o.lunge; n[0].rotation.set(0, o.hipYaw, 0);
    n[1].rotation.set(o.lean, o.twist, 0);
    n[2].rotation.set(o.headX, o.headY - o.twist * 0.3, 0);
    n[3].rotation.set(o.uaLx, o.uaLy, o.uaLz); n[4].rotation.set(o.faL, 0, 0);
    n[5].rotation.set(o.uaRx, o.uaRy, o.uaRz); n[6].rotation.set(o.faR, 0, 0);
    n[7].rotation.set(o.thL, 0, 0); n[8].rotation.set(o.shL, 0, 0);
    n[9].rotation.set(o.thR, 0, 0); n[10].rotation.set(o.shR, 0, 0);
  };

  /* ---------- 주인공·싸움 상대: Group ---------- */
  // cols: { shirt, pants, skin } (16진수 색)
  H.build = function (cols) {
    const c = { shirt: H.rgb(cols.shirt), pants: H.rgb(cols.pants), skin: H.rgb(cols.skin || 0xffcca8) };
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const root = new THREE.Group(); root.rotation.order = 'YXZ';
    const nodes = PARTS.map(pt => { const m = new THREE.Mesh(partGeo(pt, c), mat); m.position.fromArray(pt.at); return m; });
    link(root, nodes);
    const h = { root, nodes, pose: {} };
    if (cols.helmet !== undefined) {
      const hm = new THREE.Mesh(World.rboxGeo(0.29, 0.22, 0.3, { seg: 4, r: 0.9, b: 0.8 }), new THREE.MeshLambertMaterial({ color: cols.helmet }));
      hm.position.set(0, 0.25, -0.005); nodes[2].add(hm);
      const vis = new THREE.Mesh(World.rboxGeo(0.25, 0.07, 0.02, { seg: 2, r: 0.9, b: 0.4 }), new THREE.MeshLambertMaterial({ color: 0x1a2430 }));
      vis.position.set(0, 0.19, 0.15); nodes[2].add(vis);
      h.helmet = hm; h.visor = vis;
    }
    return h;
  };

  /* ---------- 장비에 따른 겉모습 (주인공) ----------
     L = { shirt, sleeve: 'short'|'long'|'toshi', arm, stripe, pants, leg: 'short'|'long', shoe, boot, glove, helmet, hcol, glasses, pad } */
  function lookGeo(pt, L) {
    const g = new World.GB(), C = v => H.rgb(v);
    const sh = C(L.shirt != null ? L.shirt : 0x2ac1bc), pa = C(L.pants != null ? L.pants : 0x2a2f3a), shoe = L.shoe != null ? C(L.shoe) : SHOE;
    const armC = L.sleeve === 'long' ? sh : L.sleeve === 'toshi' ? C(L.arm != null ? L.arm : 0xf0f0f0) : SKIN;
    const B = (b, c) => rb(g, b, c, true, pt.id);
    if (pt.id === 'uaL' || pt.id === 'uaR') {   // 위팔: 반팔이면 아래쪽은 맨살(또는 토시)
      const b = pt.boxes[0];
      if (L.sleeve === 'long') B(b, sh); else { B([b[0], b[1], b[2], b[3], -0.13, b[5]], armC); B([b[0], -0.13, b[2], b[3], b[4], b[5]], sh); }
    } else if (pt.id === 'faL' || pt.id === 'faR') {
      B(pt.boxes[0], armC); B(pt.boxes[1], L.glove != null ? C(L.glove) : SKIN);
      if (L.pad != null) B([-0.06, -0.06, -0.075, 0.06, 0.02, -0.04], C(L.pad));   // 팔꿈치 보호대
    } else if (pt.id === 'thL' || pt.id === 'thR') {   // 허벅지: 반바지면 아랫부분 맨살
      const b = pt.boxes[0];
      if (L.leg === 'short') { B([b[0], b[1], b[2], b[3], -0.22, b[5]], SKIN); B([b[0], -0.22, b[2], b[3], b[4], b[5]], pa); } else B(b, pa);
    } else if (pt.id === 'shL' || pt.id === 'shR') {
      const b0 = pt.boxes[0];
      if (L.boot) { B([b0[0], b0[1], b0[2], b0[3], -0.22, b0[5]], shoe); B([b0[0], -0.22, b0[2], b0[3], b0[4], b0[5]], L.leg === 'short' ? SKIN : pa); }
      else B(b0, L.leg === 'short' ? SKIN : pa);
      B(pt.boxes[1], shoe);
      if (L.pad != null) B([-0.075, -0.12, 0.05, 0.075, 0.0, 0.095], C(L.pad));   // 무릎 보호대
    } else {
      for (const b of pt.boxes) B(b, b[6] || (pt.tint === 'shirt' ? sh : pt.tint === 'pants' ? pa : SKIN));
      if (pt.id === 'torso' && L.stripe != null) { const s = C(L.stripe); B([-0.208, 0.04, -0.125, -0.19, 0.5, 0.125], s); B([0.19, 0.04, -0.125, 0.208, 0.5, 0.125], s); }
    }
    return g.build();
  }
  // 헬멧 모양: cap(안전모) half(반모) half3(하프) open(오픈페이스) full(풀페이스) adv(어드벤처) system(시스템)
  function helmetGroup(L) {
    const G = new THREE.Group(); if (!L.helmet && !L.glasses) return G;
    const col = L.hcol != null ? L.hcol : 0x1a1a1e, M = new THREE.MeshLambertMaterial({ color: col }), V = new THREE.MeshLambertMaterial({ color: 0x141a22 });
    const bx = (w, h, d, x, y, z, m) => { const o = new THREE.Mesh(World.rboxGeo(w, h, d, Math.min(w, d) > 0.2 ? { seg: 4, r: 0.92, b: 0.75 } : { seg: 2, r: 0.8, b: 0.4 }), m || M); o.position.set(x, y, z); G.add(o); return o; };
    switch (L.helmet) {
      case 'cap': bx(0.27, 0.11, 0.28, 0, 0.32, -0.005); bx(0.29, 0.02, 0.09, 0, 0.27, 0.15); break;
      case 'half': bx(0.28, 0.1, 0.29, 0, 0.33, -0.01); break;
      case 'half3': bx(0.29, 0.15, 0.3, 0, 0.3, -0.01); bx(0.29, 0.1, 0.06, 0, 0.21, -0.13); break;
      case 'open': bx(0.3, 0.2, 0.31, 0, 0.27, -0.01); bx(0.06, 0.17, 0.12, -0.13, 0.16, 0.03); bx(0.06, 0.17, 0.12, 0.13, 0.16, 0.03); break;
      case 'full': case 'adv': case 'system':
        bx(0.31, 0.32, 0.32, 0, 0.2, -0.005); bx(0.25, 0.08, 0.02, 0, 0.21, 0.16, V);
        if (L.helmet === 'adv') bx(0.22, 0.02, 0.14, 0, 0.37, 0.15);
        if (L.helmet === 'system') bx(0.26, 0.04, 0.03, 0, 0.11, 0.16, new THREE.MeshLambertMaterial({ color: 0xb8bcc4 }));
        break;
    }
    if (L.glasses && !/full|adv|system/.test(L.helmet || '')) bx(0.21, 0.035, 0.02, 0, 0.185, 0.128, new THREE.MeshLambertMaterial({ color: 0x0a0a0c }));
    return G;
  }
  H.restyle = function (h, L) {
    PARTS.forEach((pt, i) => { const old = h.nodes[i].geometry; h.nodes[i].geometry = lookGeo(pt, L); old.dispose(); });
    if (h.helmet) h.helmet.visible = false; if (h.visor) h.visor.visible = false;
    if (h.gearG) h.nodes[2].remove(h.gearG);
    h.gearG = helmetGroup(L); h.nodes[2].add(h.gearG);
    if (h.noTerrain) h.gearG.traverse(o => { if (o.material) { o.material.defines = { NO_TERRAIN: '' }; o.material.needsUpdate = true; } });
  };
  H.animate = function (h, s) {
    H.pose(h.pose, s); H.apply(h.nodes, h.pose);
    h.root.rotation.x = s.down ? -Math.PI / 2 : 0;
  };

  /* ---------- 보행자: 부위별 InstancedMesh ---------- */
  H.crowd = function (scene, cap, scale) {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const meshes = PARTS.map(pt => {
      const m = new THREE.InstancedMesh(partGeo(pt, null), mat, cap);
      if (pt.tint !== 'skin') m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
      m.frustumCulled = false; m.count = 0; scene.add(m);
      return m;
    });
    const root = new THREE.Object3D(); root.rotation.order = 'YXZ'; root.scale.setScalar(scale);
    const nodes = PARTS.map(pt => { const o = new THREE.Object3D(); o.position.fromArray(pt.at); return o; });
    link(root, nodes);
    const pose = {}, col = new THREE.Color();
    // 책가방 (학생만): 몸통 뒤에 붙는 상자
    const bg = new World.GB(); bg.rbox(-.17, .06, -.27, .17, .44, -.12, [1, 1, 1], { seg: 1, r: .5, b: .4, bottom: true }); bg.rbox(-.12, .1, -.3, .12, .26, -.25, [.85, .85, .85], { seg: 1, r: .5, b: .4 });
    const bags = new THREE.InstancedMesh(bg.build(), mat, cap);
    bags.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); bags.frustumCulled = false; bags.count = 0; scene.add(bags);
    let n = 0, nb = 0;
    return {
      meshes, cap,
      begin() { n = 0; nb = 0; },
      // sc: 몸 크기(어린이는 작게), bag: 책가방 색
      put(x, y, z, yaw, st, shirt, pants, sc, bag) {
        if (n >= cap) return;
        root.scale.setScalar(sc || scale);
        root.position.set(x, y + (st.down ? 0.13 * scale : 0), z);
        root.rotation.set(st.down ? -Math.PI / 2 : 0, yaw, 0);
        H.pose(pose, st); H.apply(nodes, pose);
        root.updateMatrixWorld(true);
        for (let i = 0; i < nodes.length; i++) {
          const m = meshes[i];
          m.setMatrixAt(n, nodes[i].matrixWorld);
          if (m.instanceColor) { col.setHex(PARTS[i].tint === 'shirt' ? shirt : pants); const a = m.instanceColor.array; a[n * 3] = col.r; a[n * 3 + 1] = col.g; a[n * 3 + 2] = col.b; }
        }
        if (bag !== undefined && bag !== null) {
          bags.setMatrixAt(nb, nodes[1].matrixWorld);
          col.setHex(bag); const a = bags.instanceColor.array; a[nb * 3] = col.r; a[nb * 3 + 1] = col.g; a[nb * 3 + 2] = col.b; nb++;
        }
        n++;
      },
      end() {
        for (const m of meshes) { m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
        bags.count = nb; bags.instanceMatrix.needsUpdate = true; bags.instanceColor.needsUpdate = true;
      },
    };
  };
  return H;
})();
