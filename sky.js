/* 라이더 24시 — 하늘 (2026-11-24)
   하늘 돔(위·지평선 색 그라데이션) + 해·달·별 + 구름(날씨마다 양·색이 다름) + 가끔 지나가는 비둘기 떼.
   모두 카메라를 따라다니는 배경이라 안개(fog)를 받지 않고, 땅 높이 셰이더(Terrain)에서도 빠진다.
   game.js 가 매 프레임 Sky.update(dt, camera, 시각(시), 날씨, 지평선 색)을 부른다. */
(function () {
  const R = {};
  const DOME = 300;            // 카메라 far(340) 안쪽
  let root, dome, sunSp, sunGlow, moonSp, stars, cloudGrp, birdGrp;
  const clouds = [], birds = [];
  let flockT = 12;             // 다음 비둘기 떼까지 남은 초
  const tmpA = new THREE.Color(), tmpB = new THREE.Color();
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const rnd = (a, b) => a + Math.random() * (b - a);

  function canvasTex(sz, draw) {
    const c = document.createElement('canvas'); c.width = c.height = sz;
    draw(c.getContext('2d'), sz);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace || t.colorSpace; return t;
  }
  const spriteMat = (map, extra) => new THREE.SpriteMaterial(Object.assign({ map, transparent: true, depthWrite: false, fog: false }, extra || {}));

  /* ---------- 하늘 돔 ---------- */
  function buildDome() {
    const g = new THREE.SphereGeometry(DOME, 32, 16);
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(0x4a8fd8) }, hor: { value: new THREE.Color(0x8ec5ee) }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(0xffe2a8) }, glow: { value: 0.5 } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform vec3 top; uniform vec3 hor; uniform vec3 sunDir; uniform vec3 sunCol; uniform float glow; varying vec3 vDir;',
        'void main(){ vec3 d = normalize(vDir); float h = clamp(d.y, 0.0, 1.0);',
        ' vec3 c = mix(hor, top, pow(h, 0.55));',
        ' float s = max(dot(d, normalize(sunDir)), 0.0);',
        ' c += sunCol * (pow(s, 6.0) * 0.35 + pow(s, 40.0) * 0.5) * glow * (1.0 - h * 0.5);',
        ' gl_FragColor = vec4(c, 1.0);',
        ' #include <tonemapping_fragment>',
        ' #include <colorspace_fragment>',
        '}'
      ].join('\n')
    });
    dome = new THREE.Mesh(g, m); dome.renderOrder = -10; dome.frustumCulled = false;
    root.add(dome);
  }

  /* ---------- 해·달·별 ---------- */
  function buildBodies() {
    const sunTex = canvasTex(128, (g, s) => {
      const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(255,255,245,1)'); gr.addColorStop(0.22, 'rgba(255,250,225,1)'); gr.addColorStop(0.27, 'rgba(255,230,170,0.55)');
      gr.addColorStop(0.5, 'rgba(255,210,140,0.16)'); gr.addColorStop(1, 'rgba(255,200,120,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
    });
    sunSp = new THREE.Sprite(spriteMat(sunTex)); sunSp.scale.set(70, 70, 1); sunSp.renderOrder = -9; root.add(sunSp);
    const glowTex = canvasTex(64, (g, s) => {
      const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(255,220,160,0.5)'); gr.addColorStop(1, 'rgba(255,200,140,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
    });
    sunGlow = new THREE.Sprite(spriteMat(glowTex, { blending: THREE.AdditiveBlending })); sunGlow.scale.set(200, 200, 1); sunGlow.renderOrder = -9; root.add(sunGlow);
    // 초승달 (밝은 원에서 조금 비켜 난 원을 지운다) + 은은한 달무리
    const moonTex = canvasTex(128, (g, s) => {
      const gr = g.createRadialGradient(s / 2, s / 2, s * 0.12, s / 2, s / 2, s / 2);
      gr.addColorStop(0, 'rgba(200,215,255,0.35)'); gr.addColorStop(1, 'rgba(200,215,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, s, s);
      g.save(); g.beginPath(); g.arc(s / 2, s / 2, s * 0.17, 0, Math.PI * 2); g.clip();
      g.fillStyle = '#f4f1de'; g.fillRect(0, 0, s, s);
      g.fillStyle = 'rgba(190,185,160,0.55)'; for (const [x, y, r] of [[0.46, 0.44, 0.03], [0.55, 0.55, 0.022], [0.44, 0.58, 0.018]]) { g.beginPath(); g.arc(s * x, s * y, s * r, 0, 6.3); g.fill(); }
      g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(s * 0.6, s * 0.45, s * 0.16, 0, Math.PI * 2); g.fill();
      g.restore();
    });
    moonSp = new THREE.Sprite(spriteMat(moonTex)); moonSp.scale.set(64, 64, 1); moonSp.renderOrder = -9; root.add(moonSp);
    const N = 520, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const u = Math.random() * Math.PI * 2, y = rnd(0.08, 1), r = Math.sqrt(1 - y * y);
      pos[i * 3] = Math.cos(u) * r * (DOME - 15); pos[i * 3 + 1] = y * (DOME - 15); pos[i * 3 + 2] = Math.sin(u) * r * (DOME - 15);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    stars.renderOrder = -9; stars.frustumCulled = false; root.add(stars);
  }

  /* ---------- 구름: 블록을 몇 개 뭉친 도트풍 구름 (윗면 밝게·아랫면 어둡게 꼭짓점 색) ---------- */
  function cloudGeo(seed) {
    let s = seed * 9301 + 49297; const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    const parts = [], n = 4 + Math.floor(r() * 5), L = 26 + r() * 40;
    for (let i = 0; i < n; i++) {
      const w = L * (0.35 + r() * 0.4), h = 5 + r() * 7, d = L * (0.3 + r() * 0.35);
      const b = new THREE.BoxGeometry(w, h, d);
      b.translate((r() - 0.5) * L * 0.8, h / 2 + (i === 0 ? 0 : r() * 4), (r() - 0.5) * L * 0.45);
      parts.push(b);
    }
    // 합치기 (BufferGeometryUtils 없이)
    let nv = 0, ni = 0; for (const p of parts) { nv += p.attributes.position.count; ni += p.index.count; }
    const pos = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
    let ov = 0, oi = 0;
    for (const p of parts) {
      const pa = p.attributes.position, na = p.attributes.normal;
      for (let i = 0; i < pa.count; i++) {
        pos.set([pa.getX(i), pa.getY(i), pa.getZ(i)], (ov + i) * 3);
        const ny = na.getY(i), k = ny > 0.5 ? 1 : ny < -0.5 ? 0.72 : 0.88;
        col.set([k, k, k], (ov + i) * 3);
      }
      for (let i = 0; i < p.index.count; i++) idx[oi + i] = p.index.getX(i) + ov;
      ov += pa.count; oi += p.index.count; p.dispose();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    return g;
  }
  const CLOUD_N = 44, FIELD = 520;
  function buildClouds() {
    cloudGrp = new THREE.Group(); root.add(cloudGrp);
    const geos = []; for (let i = 0; i < 10; i++) geos.push(cloudGeo(i + 3));
    R.cloudMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    for (let i = 0; i < CLOUD_N; i++) {
      const m = new THREE.Mesh(geos[i % geos.length], R.cloudMat);
      m.renderOrder = -8; m.frustumCulled = false;
      const c = { m, fx: Math.random() * FIELD, fz: Math.random() * FIELD, h: rnd(70, 125), s: rnd(0.8, 1.5), rot: Math.random() * Math.PI * 2 };
      m.rotation.y = c.rot; m.scale.setScalar(c.s);
      clouds.push(c); cloudGrp.add(m);
    }
  }

  /* ---------- 비둘기 ---------- */
  function buildBirds() {
    birdGrp = new THREE.Group(); root.add(birdGrp);
    const body = new THREE.MeshLambertMaterial({ color: 0x8a93a3 }), dark = new THREE.MeshLambertMaterial({ color: 0x5d6574 }),
      neck = new THREE.MeshLambertMaterial({ color: 0x4f7a6e }), beak = new THREE.MeshLambertMaterial({ color: 0x3a3a3a });
    for (let i = 0; i < 9; i++) {
      const b = new THREE.Group();
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.26, 0.6), body); b.add(torso);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), dark); head.position.set(0, 0.1, 0.38); b.add(head);
      const nk = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.12), neck); nk.position.set(0, 0.05, 0.26); b.add(nk);
      const bk = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.1), beak); bk.position.set(0, 0.08, 0.52); b.add(bk);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 0.28), dark); tail.position.set(0, 0.02, -0.4); b.add(tail);
      const wings = [];
      for (const sd of [-1, 1]) {
        const pv = new THREE.Group(); pv.position.set(sd * 0.14, 0.08, 0.02);
        const w = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.04, 0.36), body); w.position.x = sd * 0.31; pv.add(w);
        const tip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.035, 0.3), dark); tip.position.x = sd * 0.72; pv.add(tip);
        b.add(pv); wings.push({ pv, sd });
      }
      b.scale.setScalar(1.6); b.visible = false;
      birdGrp.add(b);
      birds.push({ g: b, wings, on: false, x: 0, y: 0, z: 0, vx: 0, vz: 0, ph: Math.random() * 6, life: 0, glide: 0, bob: Math.random() * 6 });
    }
  }
  function spawnFlock(cam, ground) {
    const a = Math.random() * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
    const side = rnd(-18, 18), n = 3 + Math.floor(Math.random() * 5), sp = rnd(8, 11), y0 = ground + rnd(11, 22);
    let k = 0;
    for (const b of birds) {
      if (b.on || k >= n) continue;
      const back = k * rnd(1.6, 3), lat = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * rnd(1.2, 2.2);
      b.x = cam.x - dx * (75 + back) + px * (side + lat); b.z = cam.z - dz * (75 + back) + pz * (side + lat);
      b.y = y0 + rnd(-1.5, 1.5); b.vx = dx * sp; b.vz = dz * sp; b.life = 160 / sp; b.on = true; b.g.visible = true;
      b.g.rotation.set(0, Math.atan2(dx, dz), 0); b.glide = 0;
      k++;
    }
  }

  R.init = function (scene) {
    root = new THREE.Group(); root.name = 'sky';
    buildDome(); buildBodies(); buildClouds(); buildBirds();
    scene.add(root);
    if (typeof Terrain !== 'undefined' && Terrain.exempt) Terrain.exempt(root, scene);   // 땅 높이 셰이더에서 빼기 (Terrain 은 window 속성이 아니다)
  };

  // 날씨별 구름 (개수, 밝기, 높이 배율, 크기 배율)
  const CW = { clear: [14, 1, 1, 1], heat: [6, 1, 1.1, 0.9], rain: [44, 0.5, 0.75, 1.6], snow: [38, 0.82, 0.8, 1.5] };
  // 하늘 꼭대기 색
  const TOP = { clear: 0x3f86d6, heat: 0x5aa7ea, rain: 0x4b535e, snow: 0x9ea9b6 };
  const cNightTop = new THREE.Color(0x02040b), cDuskTop = new THREE.Color(0x34417a), cSunset = new THREE.Color(0xffa05a), cSunDay = new THREE.Color(0xfff0c8);
  const sunDir = new THREE.Vector3(), moonDir = new THREE.Vector3();

  /* cp 카메라 월드 위치, 시각 t(시), 날씨 w, 지평선 색 hor(THREE.Color), ground 주인공 발밑 높이 */
  R.update = function (dt, cp, t, w, hor, ground) {
    if (!root) return;
    root.position.set(0, 0, 0);
    dome.position.copy(cp); stars.position.copy(cp);
    const night = clamp((t - 17.6) / 2.2, 0, 1) + clamp((6.2 - t) / 1.2, 0, 1);
    const cloudy = w === 'rain' ? 1 : w === 'snow' ? 0.8 : 0;
    // 해: 6시 동쪽(+x)에서 떠서 남쪽(+z) 하늘을 지나 19시 서쪽으로
    const sa = (t - 6) / 13 * Math.PI;
    sunDir.set(Math.cos(sa), Math.sin(sa) * 0.9, 0.42).normalize();
    // 달: 17시에 떠서 다음 날 5시에 진다 (해 반대편 쪽으로 낮게)
    const ma = (((t - 17 + 24) % 24) / 12) * Math.PI;
    moonDir.set(Math.cos(ma), Math.sin(ma) * 0.75, -0.35).normalize();
    // 하늘 색
    const u = dome.material.uniforms;
    tmpA.setHex(TOP[w] || TOP.clear);
    if (cloudy) tmpA.lerp(cNightTop, night * 0.9);
    else if (night < 0.5) tmpA.lerp(cDuskTop, night * 1.6); else tmpA.copy(cDuskTop).lerp(cNightTop, (night - 0.5) * 2);
    u.top.value.copy(tmpA); u.hor.value.copy(hor);
    u.sunDir.value.copy(sunDir);
    const lowSun = clamp(1 - sunDir.y / 0.35, 0, 1);   // 해가 낮을수록 노을빛
    u.sunCol.value.copy(cSunDay).lerp(cSunset, lowSun);
    u.glow.value = sunDir.y > -0.05 ? (1 - cloudy * 0.85) * (0.5 + lowSun * 0.6) : 0;
    // 해
    const sunVis = sunDir.y > -0.08 ? (1 - cloudy * 0.92) : 0;
    sunSp.visible = sunGlow.visible = sunVis > 0.01;
    sunSp.position.copy(cp).addScaledVector(sunDir, DOME - 25); sunGlow.position.copy(sunSp.position);
    sunSp.material.opacity = sunVis; sunGlow.material.opacity = sunVis * (0.6 + lowSun * 0.5);
    sunSp.material.color.copy(cSunDay).lerp(cSunset, lowSun * 0.8);
    // 달·별
    const moonVis = moonDir.y > -0.05 ? clamp(night * 1.4 - 0.2, 0, 1) * (1 - cloudy * 0.85) : 0;
    moonSp.visible = moonVis > 0.01; moonSp.position.copy(cp).addScaledVector(moonDir, DOME - 30); moonSp.material.opacity = moonVis;
    stars.material.opacity = clamp(night * 1.3 - 0.35, 0, 1) * (1 - cloudy) * (w === 'heat' ? 0.7 : 1);
    stars.visible = stars.material.opacity > 0.01;
    stars.rotation.y = t * 0.02;
    // 구름: 바람 따라 흐르고, 카메라 둘레 FIELD 안에서 돌고 돈다
    const cw = CW[w] || CW.clear, wind = w === 'rain' ? 3.2 : 1.6;
    tmpB.copy(hor).lerp(new THREE.Color(0xffffff), 0.55 * (1 - night)).multiplyScalar(cw[1] * (1 - night * 0.75) + night * 0.12);
    if (lowSun > 0 && night < 0.6 && !cloudy) tmpB.lerp(cSunset, lowSun * 0.35 * (1 - night));
    R.cloudMat.color.copy(tmpB);
    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i];
      c.fx += wind * dt * (0.8 + (i % 5) * 0.08); c.fz += wind * 0.35 * dt;
      if (i >= cw[0]) { c.m.visible = false; continue; }
      c.m.visible = true;
      const x = ((c.fx - cp.x) % FIELD + FIELD * 1.5) % FIELD - FIELD / 2, z = ((c.fz - cp.z) % FIELD + FIELD * 1.5) % FIELD - FIELD / 2;
      const d = Math.hypot(x, z);
      if (d > 265) { c.m.visible = false; continue; }   // 카메라 far(340) 밖으로 나가지 않게
      c.m.position.set(cp.x + x, ground + c.h * cw[2] + d * 0.02 - Math.max(0, d - 180) * 0.25, cp.z + z);
      c.m.scale.setScalar(c.s * cw[3]);
    }
    // 비둘기: 낮에, 비·눈이 아닐 때 가끔 떼로 머리 위를 지나간다
    const day = t > 6.5 && t < 18.8 && !cloudy;
    flockT -= dt;
    if (flockT <= 0) { flockT = rnd(25, 60); if (day) spawnFlock(cp, ground); }
    for (const b of birds) {
      if (!b.on) continue;
      b.life -= dt; if (b.life <= 0) { b.on = false; b.g.visible = false; continue; }
      b.x += b.vx * dt; b.z += b.vz * dt;
      b.glide -= dt; if (b.glide < -1.6 && Math.random() < dt * 0.6) b.glide = rnd(0.6, 1.4);
      const gl = b.glide > 0;
      b.ph += dt * (gl ? 0 : 15);
      b.bob += dt * 2;
      b.g.position.set(b.x, b.y + Math.sin(b.bob) * 0.4, b.z);
      for (const w2 of b.wings) w2.pv.rotation.z = w2.sd * (gl ? -0.12 : Math.sin(b.ph) * 0.75);
      b.g.rotation.z = Math.sin(b.bob * 0.7) * 0.12;
    }
  };
  R.flock = function (cp, ground) { spawnFlock(cp, ground); };   // 시험용
  R.birds = birds; R.clouds = clouds;
  window.Sky = R;
})();
