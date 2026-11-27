// 우리집 · 집 매물 (2026-11-24)
//  · 집 문 앞에서 F → 내 집이면 안으로 들어간다 (3D 방, 걸어 다니며 가구 사용), 아니면 매물 정보(평면도·가격)를 보고 살 수 있다.
//  · 처음 집: 버들동 빌라 원룸 5평 (평면도대로: 현관·화장실·1단 서랍장·싱크대·냉장고·붙박이장·접이식 매트리스·공유기)
//  · 가구: 냉장고(음식 보관·꺼내 먹기) · 옷장(옷 보관·갈아입기) · 매트리스(잠깐 자기 / 다음날까지 자기) · 싱크대(물) · 욕실(샤워)
//  · 새로 산 집은 빈집 (욕실·주방만 붙박이). 가구 배치는 나중에 인테리어 메뉴로 붙인다 → S.house.homes[id].furn 에 목록을 넣으면 된다.
const Home = (() => {
  const H = {};
  /* ---------- 매물 ---------- */
  // area: 전용면적(㎡) · rooms: 닫힌 방 수 · baths: 욕실 수 · living: 거실 따로 · dress/study/terrace: 드레스룸·서재·테라스
  const DEF = {
    villa1: { cat: '빌라', name: '빌라 원룸', py: 5, area: 16.5, rooms: 0, baths: 1, price: 0, floor: 3, desc: '첫 자취방. 좁아도 있을 건 다 있다.' },
    villa2: { cat: '빌라', name: '빌라 투룸', py: 10, area: 33, rooms: 2, baths: 1, price: 3500000, floor: 3, desc: '방이 두 개 — 침실과 작업실을 나눌 수 있다. 언덕 위 조용한 동네.' },
    villa3: { cat: '빌라', name: '빌라 쓰리룸', py: 15, area: 49.5, rooms: 3, baths: 1, price: 6500000, floor: 2, desc: '오래된 연립이지만 방이 셋. 남산동 운동장 근처.' },
    off1: { cat: '오피스텔', name: '오피스텔 원룸', py: 7, area: 23, rooms: 0, baths: 1, price: 10000000, floor: 12, desc: '은하역 역세권. 보안 좋고 어디든 가깝다.' },
    off2: { cat: '오피스텔', name: '오피스텔 투룸', py: 12, area: 40, rooms: 2, baths: 1, price: 16000000, floor: 15, desc: '동은하동 업무지구 한가운데. 창밖이 빌딩숲.' },
    off3: { cat: '오피스텔', name: '오피스텔 쓰리룸', py: 18, area: 59, rooms: 3, baths: 2, price: 25000000, floor: 18, desc: '새빛동 신도시의 넓은 주거형 오피스텔.' },
    apt15: { cat: '아파트', name: '아파트 15평', py: 15, area: 39, rooms: 2, baths: 1, living: true, price: 36000000, floor: 7, desc: '버들마을 오래된 단지. 첫 아파트로 딱.' },
    apt26: { cat: '아파트', name: '아파트 26평', py: 26, area: 59, rooms: 3, baths: 1, living: true, price: 58000000, floor: 12, desc: '호수동 대단지. 거실 있는 진짜 아파트.' },
    apt32: { cat: '아파트', name: '아파트 32평', py: 32, area: 84, rooms: 3, baths: 2, living: true, price: 85000000, floor: 20, desc: '물빛동 새 아파트. 욕실 두 개.' },
    lux34: { cat: '고급 아파트', name: '고급 아파트 34평', py: 34, area: 88, rooms: 3, baths: 2, living: true, dress: true, price: 140000000, floor: 24, desc: '은하천 조망 리버뷰. 드레스룸 딸린 안방.' },
    lux44: { cat: '고급 아파트', name: '고급 아파트 44평', py: 44, area: 114, rooms: 4, baths: 2, living: true, dress: true, price: 210000000, floor: 35, desc: '호수 파크힐 초고층. 방 넷, 호수가 한눈에.' },
    ph: { cat: '펜트하우스', name: '펜트하우스', py: 72, area: 200, rooms: 4, baths: 3, living: true, dress: true, study: true, terrace: true, price: 500000000, floor: 88, desc: '은하 스카이타워 꼭대기. 도시에서 땅값이 가장 비싼 곳, 하늘 정원 테라스.' },
  };
  H.DEF = DEF;
  H.ORDER = ['villa1', 'villa2', 'villa3', 'off1', 'off2', 'off3', 'apt15', 'apt26', 'apt32', 'lux34', 'lux44', 'ph'];
  const won = n => fmtWon(n);
  const bigWon = n => n >= 100000000 ? (n / 100000000).toFixed(n % 100000000 ? 1 : 0) + '억 원' : n >= 10000 ? Math.round(n / 10000).toLocaleString('ko-KR') + '만 원' : won(n);
  function ensure() {
    const S = Game.S; if (!S) return null;
    if (!S.house) S.house = { cur: 'villa1', own: ['villa1'], homes: {} };
    if (!S.house.homes.villa1) S.house.homes.villa1 = { furn: 'starter', fridge: { gimbap: 2 }, closet: [] };
    for (const id of S.house.own) if (!S.house.homes[id]) S.house.homes[id] = { furn: 'empty', fridge: {}, closet: [] };
    return S.house;
  }
  H.ensure = ensure;
  const houseOf = id => World.houses.find(h => h.id === id);
  const placeName = h => { const B = h.B, nm = B.name.replace(/ \(.*\)/, ''); return h.id === 'ph' ? '은하 스카이타워' : nm; };
  H.title = id => { const h = houseOf(id), d = DEF[id]; return `${placeName(h)} ${d.floor}층 · ${d.name}`; };

  /* ---------- 바깥: 매물 표시 (문 위 팻말 + 지도 아이콘) ---------- */
  const marks = [];
  // 문 위 벽에 붙은 간판 (다른 시설 간판처럼 건물 정면에, 그보다 조금 낮게·작게) — 공중에 뜬 팻말이 멀리서 길 위에 떠 보이던 것 고침 (2026-11-24)
  H.initWorld = function (scene) {
    const CURB = CFG.CURB;
    for (const h of World.houses) {
      const B = h.B, d = B.door, w = Math.max(2.4, Math.min(4.4, (B.faceW || 6) - 1)), hh = w * 0.25;
      const c = document.createElement('canvas'); c.width = 512; c.height = 128;
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const sp = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshBasicMaterial({ map: tex }));
      const fx = d.fx !== undefined ? d.fx : d.x, fz = d.fz !== undefined ? d.fz : d.z;
      sp.position.set(fx + d.nx * 0.27, CURB + 2.75 + hh / 2, fz + d.nz * 0.27);
      sp.rotation.y = Math.atan2(d.nx, d.nz);
      if (B.base !== undefined) sp.position.y += B.base - Terrain.h(sp.position.x, sp.position.z);
      scene.add(sp); marks.push({ h, c, tex, sp });
    }
    H.refresh();
  };
  H.refresh = function () {
    const st = ensure();
    for (const m of marks) {
      const id = m.h.id, d = DEF[id], own = st && st.own.includes(id), cur = st && st.cur === id;
      const p = m.h.place;
      p.icon = cur ? '🏠' : own ? '🔑' : '🏷'; p.name = cur ? '우리집' : own ? '내 집 · ' + d.name : '매물 · ' + d.name;
      const g = m.c.getContext('2d');
      g.fillStyle = cur ? '#5a4a8a' : own ? '#2a7a6a' : '#a8761a'; g.fillRect(0, 0, 512, 128);
      g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 6; g.strokeRect(5, 5, 502, 118);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const t1 = cur ? '🏠 우리집' : own ? '🔑 내 집' : '🏷 매물 · ' + d.name, t2 = cur || own ? '' : bigWon(d.price);
      let fs = t2 ? 50 : 66; g.font = `bold ${fs}px "Malgun Gothic", sans-serif`;
      while (g.measureText(t1).width > 470 && fs > 26) { fs -= 4; g.font = `bold ${fs}px "Malgun Gothic", sans-serif`; }
      g.fillText(t1, 256, t2 ? 48 : 66);
      if (t2) { g.font = 'bold 34px "Malgun Gothic", sans-serif'; g.fillStyle = '#ffe9b0'; g.fillText(t2, 256, 98); }
      m.tex.needsUpdate = true;
    }
  };
  H.desc = p => {
    const d = DEF[p.hid], st = ensure(), own = st && st.own.includes(p.hid);
    return `<b>${p.icon} ${H.title(p.hid)}</b><br>${d.py}평 (전용 ${d.area}㎡) · ${d.rooms ? '방 ' + d.rooms : '원룸'} · 욕실 ${d.baths}${own ? '<br>내 집 — 문 앞에서 <kbd>F</kbd> 들어가기' : `<br>매매가 <b style="color:#ffd24a">${bigWon(d.price)}</b> — 문 앞에서 <kbd>F</kbd> 매물 보기`}`;
  };
  H.hint = p => { const st = ensure(); return st && st.own.includes(p.hid) ? (st.cur === p.hid ? '집에 들어가기' : '내 집에 들어가기') : `매물 보기 (${DEF[p.hid].name})`; };

  /* ---------- 평면도 ---------- */
  // 좌표: x 오른쪽, z 아래(뒤쪽) · 앞벽 z=0 (현관), 뒷벽 z=D (창)
  function starterPlan() {
    return {
      W: 4.2, D: 5.4, starter: true,
      rooms: [
        { name: '현관', kind: 'ent', x0: 0, z0: 0, x1: 1.0, z1: 1.15, open: true },
        { name: '화장실', kind: 'bath', x0: 1.79, z0: 0, x1: 4.2, z1: 1.6, door: { side: 'w', a: 0.62, b: 1.42 }, tub: true },
      ],
      front: { axis: 'v', c: 0, a: 0.18, b: 1.0 },
      windows: [{ axis: 'h', c: 5.4, a: 1.5, b: 3.6 }],
      labels: [], kitchen: null, terrace: null,
    };
  }
  function genPlan(d) {
    const nb = d.rooms + (d.study ? 1 : 0), Df0 = 0;
    let D = nb ? Math.max(Math.sqrt(d.area / 1.2), 6) : Math.sqrt(d.area / 1.25), W = d.area / D;
    if (!nb) { W = Math.max(W, 4.4); }
    const CW = 1.1, entW = 1.4;
    for (let tries = 0; tries < 30; tries++) {
      const Df = Math.min(Math.max(2.1, D * 0.33), 3.4), bathW = 1.9, b3 = d.baths >= 3 ? 1.55 : 0;
      const kx0 = entW + bathW + 0.05 + b3;
      const livW = !nb ? W : d.living ? Math.max(3.4, W * 0.36) : 0;
      const backFit = Math.floor((W - livW) / 2.6 + 1e-6);
      const back = Math.min(nb, backFit, W >= 9 ? 3 : 2), front = nb - back;
      const fw = front ? Math.min(3.3, (W - kx0 - 1.6) / front) : 0;
      if (nb && (back < 1 || (front && fw < 2.4))) { W += 0.5; continue; }
      W = Math.round(W * 10) / 10; D = Math.round(D * 10) / 10;
      const P = { W, D, rooms: [], windows: [], labels: [], kitchen: null, terrace: null };
      P.rooms.push({ name: '현관', kind: 'ent', x0: 0, z0: 0, x1: entW, z1: 1.4, open: true });
      P.front = { axis: 'h', c: 0, a: 0.25, b: 1.15 };
      const bd = Math.min(Df, 2.3);
      P.rooms.push({ name: '욕실', kind: 'bath', x0: entW, z0: 0, x1: entW + bathW, z1: bd, door: { side: 's', a: 0.25, b: 1.05 }, tub: d.rooms >= 2 });
      if (b3) P.rooms.push({ name: '파우더룸', kind: 'bath', x0: entW + bathW, z0: 0, x1: entW + bathW + b3, z1: Math.min(bd, 1.9), door: { side: 's', a: 0.3, b: 1.1 } });
      // 앞쪽 방 (오른쪽 끝부터)
      const names = ['안방', '작은방', '방 3', '방 4', '방 5'];
      let ni = 1;
      const fx1 = W, fx0 = W - front * fw;
      for (let i = 0; i < front; i++) {
        const x0 = fx0 + i * fw, isStudy = d.study && i === 0;
        P.rooms.push({ name: isStudy ? '서재' : names[Math.min(ni++, 4)], kind: 'bed', x0, z0: 0, x1: x0 + fw, z1: Df, door: { side: 's', a: 0.3, b: 1.2 } });
        if (i === front - 1) P.windows.push({ axis: 'v', c: W, a: 0.5, b: Df - 0.5 });
        else P.windows.push({ axis: 'h', c: 0, a: x0 + 0.6, b: x0 + fw - 0.6 });
      }
      // 주방: 욕실 오른쪽 앞벽을 따라
      const kEnd = front ? fx0 - 0.1 : W - 0.1;
      if (kEnd - kx0 >= 1.4) P.kitchen = { x0: kx0, z0: 0, x1: kEnd, z1: 0.62, along: 'h' };
      else P.kitchen = { x0: 0, z0: 1.6, x1: 0.62, z1: Math.min(Df + CW + 2, D - 0.3), along: 'v' };
      // 뒤쪽: 거실(왼쪽) + 방들(오른쪽, 마지막이 안방)
      const z0 = Df + CW, bw = (W - livW) / back;
      if (livW > 0 && nb) P.labels.push({ t: '거실', x: livW / 2, z: (z0 + D) / 2 });
      if (!nb) P.labels.push({ t: '방', x: W / 2, z: (Df + D) / 2 });
      for (let i = 0; i < back; i++) {
        const x0 = livW + i * bw, x1 = x0 + bw, master = i === back - 1;
        const r = { name: master ? '안방' : names[Math.min(ni++, 4)], kind: 'bed', x0, z0, x1, z1: D, door: { side: 'n', a: 0.3, b: 1.2 } };
        P.rooms.push(r);
        let wb = x1 - bw * 0.2;
        if (master && d.dress && D - z0 >= 4.6 && bw >= 3.0) { P.rooms.push({ name: '드레스룸', kind: 'dress', x0: x1 - 1.8, z0: D - 1.8, x1, z1: D, door: { side: 'w', a: 0.3, b: 1.1 } }); wb = Math.min(wb, x1 - 1.95); }
        if (master && d.baths >= 2) P.rooms.push({ name: '안방 욕실', kind: 'bath', x0: x1 - 1.7, z0, x1, z1: z0 + 2.0, door: { side: 'w', a: 0.55, b: 1.35 } });
        if (wb - (x0 + bw * 0.2) > 0.8) P.windows.push({ axis: 'h', c: D, a: x0 + bw * 0.2, b: wb });
      }
      // 앞쪽 이름표
      if (P.kitchen) P.labels.push({ t: '주방', x: (P.kitchen.x0 + P.kitchen.x1) / 2 + (P.kitchen.along === 'v' ? 1.0 : 0), z: P.kitchen.along === 'v' ? (P.kitchen.z0 + P.kitchen.z1) / 2 : 1.3 });
      // 거실 창 / 테라스
      if (nb) {
        if (d.terrace) { P.terrace = { x0: 0, z0: D, x1: Math.min(W, livW + 4), z1: D + 3.2 }; P.windows.push({ axis: 'h', c: D, a: 0.4, b: livW * 0.35 }, { axis: 'h', c: D, a: livW * 0.65, b: livW - 0.4 }); P.slide = { axis: 'h', c: D, a: livW * 0.38, b: livW * 0.62 }; P.labels.push({ t: '테라스', x: P.terrace.x1 / 2, z: D + 1.6 }); }
        else if (livW > 0) P.windows.push({ axis: 'h', c: D, a: livW * 0.15, b: livW * 0.85 });
      } else P.windows.push({ axis: 'h', c: D, a: W * 0.2, b: W * 0.8 });
      for (const r of P.rooms) if (!r.open) P.labels.push({ t: r.name, x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 });
      P.labels.push({ t: '현관', x: 0.7, z: 0.75 });
      return P;
    }
    return null;
  }
  const planCache = {};
  const planOf = id => planCache[id] || (planCache[id] = id === 'villa1' ? starterPlan() : genPlan(DEF[id]));
  H.planOf = planOf;

  /* ---------- 3D ---------- */
  let scene = null, cam = null, root = null, hum = null, curId = null, fade = 0;
  const pl = { x: 0, z: 0, yaw: 0, walkT: 0, moving: false };
  const view = { yaw: 0.5, pitch: 1.12, dist: 8 };
  H.pl = pl; H.view = view;   // 시험용
  let walls = [], cuts = [], solids = [], acts = [], glass = [], lamp = null, bounds = null;
  const WH = 2.4;
  const mats = {};
  const mat = (c, o) => { const k = c + (o ? JSON.stringify(o) : ''); return mats[k] || (mats[k] = new THREE.MeshLambertMaterial(Object.assign({ color: c }, o || {}))); };
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function canvasTex(w, h, draw, rep) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; } return t;
  }
  let TEX = null;
  function textures() {
    if (TEX) return TEX;
    TEX = {
      wood: canvasTex(256, 256, (g, w, h) => {
        g.fillStyle = '#d9c3a0'; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 8; i++) { const y = i * 32; g.fillStyle = ['#d4bc96', '#dcc8a6', '#cfb48c', '#e0caa8'][i % 4]; g.fillRect(0, y, w, 31); g.fillStyle = 'rgba(120,90,60,.35)'; g.fillRect(0, y + 31, w, 1); const o = (i * 97) % 256; g.fillRect(o, y, 1, 31); g.fillRect((o + 128) % 256, y, 1, 31);
          g.strokeStyle = 'rgba(150,115,80,.18)'; for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(0, y + 8 + k * 8); g.bezierCurveTo(80, y + 4 + k * 9, 170, y + 12 + k * 7, 256, y + 8 + k * 8); g.stroke(); } }
      }, true),
      light: canvasTex(256, 256, (g, w, h) => {   // 평면도처럼 밝은 마루 (처음 원룸)
        g.fillStyle = '#ede6d6'; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 8; i++) { const y = i * 32; g.fillStyle = ['#ebe3d2', '#f0eadc', '#e6dcc8', '#eee6d6'][i % 4]; g.fillRect(0, y, w, 31); g.fillStyle = 'rgba(150,130,100,.3)'; g.fillRect(0, y + 31, w, 1); const o = (i * 97) % 256; g.fillRect(o, y, 1, 31); g.fillRect((o + 128) % 256, y, 1, 31); }
      }, true),
      tile: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#b9c2c8'; g.fillRect(0, 0, w, h); g.fillStyle = '#c6cdd2'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) g.fillRect(i * 32, j * 32, 32, 32); g.strokeStyle = '#8e989f'; g.lineWidth = 2; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, 128); g.moveTo(0, i * 32); g.lineTo(128, i * 32); g.stroke(); } }, true),
      ent: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#3f5f8a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2e4a6e'; g.lineWidth = 2; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, 128); g.moveTo(0, i * 32); g.lineTo(128, i * 32); g.stroke(); } }, true),
      deck: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#8a6a4a'; g.fillRect(0, 0, w, h); g.fillStyle = '#6a4e34'; for (let i = 0; i < 8; i++) g.fillRect(i * 16 + 14, 0, 2, 128); }, true),
      quilt: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#f2f0ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#cfcac0'; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.beginPath(); g.arc(8 + i * 16 + (j % 2) * 8, 8 + j * 16, 1.8, 0, 7); g.fill(); } }, true),
    };
    return TEX;
  }
  function texMat(t, rx, rz) { const tt = t.clone(); tt.needsUpdate = true; tt.repeat.set(rx, rz); return new THREE.MeshLambertMaterial({ map: tt }); }
  // 상자: 바닥 사각형(x0,z0,x1,z1) + 높이(y0~y1)
  function box(x0, z0, x1, z1, y0, y1, m, solid) {
    const me = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.01, x1 - x0), Math.max(0.01, y1 - y0), Math.max(0.01, z1 - z0)), typeof m === 'object' ? m : mat(m));
    me.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); root.add(me);
    if (solid) solids.push([Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)]);
    return me;
  }
  function floorQuad(x0, z0, x1, z1, y, m) { const me = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), m); me.rotation.x = -Math.PI / 2; me.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); root.add(me); return me; }
  function label(t, x, z) {
    const tex = canvasTex(256, 96, (g, w, h) => { g.font = 'bold 44px "Malgun Gothic", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(70,60,50,.5)'; g.fillText(t, w / 2, h / 2); });
    const me = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.6), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    me.rotation.x = -Math.PI / 2; me.position.set(x, 0.02, z); root.add(me);
  }
  function act(id, label, x, z, r, run) { acts.push({ id, label, x, z, r: r || 0.9, run }); }

  // 벽: 같은 줄의 벽을 합치고, 문·창 자리를 비운다
  function buildWalls(P) {
    const segs = [], gaps = [];
    const ext = (axis, c, a, b) => segs.push({ axis, c, a, b, ext: true });
    ext('h', 0, 0, P.W); ext('h', P.D, 0, P.W); ext('v', 0, 0, P.D); ext('v', P.W, 0, P.D);
    const onExt = (axis, c) => (axis === 'h' && (Math.abs(c) < 1e-6 || Math.abs(c - P.D) < 1e-6)) || (axis === 'v' && (Math.abs(c) < 1e-6 || Math.abs(c - P.W) < 1e-6));
    for (const r of P.rooms) {
      if (r.open) continue;
      for (const [axis, c, a, b] of [['h', r.z0, r.x0, r.x1], ['h', r.z1, r.x0, r.x1], ['v', r.x0, r.z0, r.z1], ['v', r.x1, r.z0, r.z1]]) if (!onExt(axis, c)) segs.push({ axis, c, a, b });
      if (r.door) {
        const dd = r.door, s = dd.side;
        if (s === 'n') gaps.push({ axis: 'h', c: r.z0, a: r.x0 + dd.a, b: r.x0 + dd.b, type: 'door' });
        if (s === 's') gaps.push({ axis: 'h', c: r.z1, a: r.x0 + dd.a, b: r.x0 + dd.b, type: 'door' });
        if (s === 'w') gaps.push({ axis: 'v', c: r.x0, a: r.z0 + dd.a, b: r.z0 + dd.b, type: 'door' });
        if (s === 'e') gaps.push({ axis: 'v', c: r.x1, a: r.z0 + dd.a, b: r.z0 + dd.b, type: 'door' });
      }
    }
    gaps.push(Object.assign({ type: 'front' }, P.front));
    for (const w of P.windows) gaps.push(Object.assign({ type: 'window' }, w));
    if (P.slide) gaps.push(Object.assign({ type: 'slide' }, P.slide));
    // 같은 줄끼리 합치기
    const lines = new Map();
    for (const s of segs) { const k = s.axis + ':' + s.c.toFixed(2); const L = lines.get(k) || { axis: s.axis, c: s.c, iv: [], ext: false }; L.iv.push([Math.min(s.a, s.b), Math.max(s.a, s.b)]); L.ext = L.ext || !!s.ext; lines.set(k, L); }
    const capM = mat('#2a2c30'), wallM = [mat(P.starter ? '#f1efe9' : '#ece8df')], extM = [mat('#e2ded4')];
    for (const A of [wallM, extM]) { const m = A[0]; A.push(m, capM, m, m, m); A[1] = m; }   // 상자 면 순서 +x,-x,+y(윗면=단면 색),-y,+z,-z
    for (const L of lines.values()) {
      L.iv.sort((p, q) => p[0] - q[0]);
      const merged = []; for (const iv of L.iv) { const m = merged[merged.length - 1]; if (m && iv[0] <= m[1] + 0.01) m[1] = Math.max(m[1], iv[1]); else merged.push(iv.slice()); }
      const gs = gaps.filter(g => g.axis === L.axis && Math.abs(g.c - L.c) < 0.02).sort((p, q) => p.a - q.a);
      const T = L.ext ? 0.18 : 0.1;
      const piece = (a, b, y0, y1, kind) => {
        if (b - a < 0.02) return;
        const [x0, z0, x1, z1] = L.axis === 'h' ? [a, L.c - T / 2, b, L.c + T / 2] : [L.c - T / 2, a, L.c + T / 2, b];
        const m = box(x0, z0, x1, z1, y0, y1, L.ext ? extM : wallM);
        const w = { m, ext: L.ext, axis: L.axis, c: L.c, a, b, y0, y1, k: 1, kind: kind || 'full' };
        walls.push(w); cuts.push(w);
      };
      for (const iv of merged) {
        let a = iv[0];
        for (const g of gs) {
          if (g.b <= iv[0] || g.a >= iv[1]) continue;
          piece(a, Math.max(a, g.a), 0, WH);
          const ga = Math.max(g.a, iv[0]), gb = Math.min(g.b, iv[1]);
          if (g.type === 'window') { piece(ga, gb, 0, 0.9, 'sill'); piece(ga, gb, 2.1, WH, 'lintel'); addGlass(L, ga, gb, 0.9, 2.1); }
          else if (g.type === 'slide') { piece(ga, gb, 2.15, WH, 'lintel'); addFrame(L, ga, gb); }
          else { piece(ga, gb, 2.05, WH, 'lintel'); if (g.type === 'front') addFrontDoor(L, ga, gb); else addFrame(L, ga, gb); }
          a = Math.max(a, g.b);
        }
        piece(a, iv[1], 0, WH);
      }
    }
  }
  // 벽에 붙은 것(창·문틀·현관문)은 그 벽이 깎일 때 같이 숨긴다
  function attached(L, a, b, objs) { cuts.push({ objs, ext: L.ext, axis: L.axis, c: L.c, a, b, kind: 'hide', k: 1 }); }
  function addGlass(L, a, b, y0, y1) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(b - a, y1 - y0), new THREE.MeshBasicMaterial({ color: 0x9fd0f0, transparent: true, opacity: 0.75, side: THREE.DoubleSide }));
    if (L.axis === 'h') g.position.set((a + b) / 2, (y0 + y1) / 2, L.c); else { g.rotation.y = Math.PI / 2; g.position.set(L.c, (y0 + y1) / 2, (a + b) / 2); }
    root.add(g); glass.push(g);
    const fM = mat('#f8f8f6'), o = [g];
    if (L.axis === 'h') o.push(box((a + b) / 2 - 0.02, L.c - 0.03, (a + b) / 2 + 0.02, L.c + 0.03, y0, y1, fM));
    else o.push(box(L.c - 0.03, (a + b) / 2 - 0.02, L.c + 0.03, (a + b) / 2 + 0.02, y0, y1, fM));
    attached(L, a, b, o);
  }
  function addFrame(L, a, b) {
    const fM = mat('#a88a68'), t = 0.06;
    const o = L.axis === 'h' ? [box(a - 0.04, L.c - t, a, L.c + t, 0, 2.05, fM), box(b, L.c - t, b + 0.04, L.c + t, 0, 2.05, fM)]
      : [box(L.c - t, a - 0.04, L.c + t, a, 0, 2.05, fM), box(L.c - t, b, L.c + t, b + 0.04, 0, 2.05, fM)];
    attached(L, a, b, o);
  }
  let frontDoor = null;
  function addFrontDoor(L, a, b) {
    const m = mat('#4a4f58');
    frontDoor = L.axis === 'h' ? box(a, L.c - 0.04, b, L.c + 0.04, 0, 2.05, m) : box(L.c - 0.04, a, L.c + 0.04, b, 0, 2.05, m);
    const hx = L.axis === 'h' ? b - 0.12 : L.c + 0.07, hz = L.axis === 'h' ? L.c + 0.07 : a + 0.12;
    attached(L, a, b, [frontDoor, box(hx - 0.03, hz - 0.03, hx + 0.03, hz + 0.03, 0.95, 1.1, '#c8c8c8')]);
    solids.push(L.axis === 'h' ? [a, L.c - 0.1, b, L.c + 0.1] : [L.c - 0.1, a, L.c + 0.1, b]);
    const ix = L.axis === 'h' ? (a + b) / 2 : L.c + 0.5, iz = L.axis === 'h' ? L.c + 0.5 : (a + b) / 2;
    act('door', '🚪 밖으로 나가기', ix, iz, 0.95, () => H.exit());
    H.spawn = [L.axis === 'h' ? (a + b) / 2 : L.c + 0.75, L.axis === 'h' ? L.c + 0.75 : (a + b) / 2];
  }

  /* ---------- 가구·붙박이 ---------- */
  function bathFixtures(r) {
    const w = r.x1 - r.x0, d = r.z1 - r.z0, white = '#f6f6f4';
    // 변기 (앞벽 쪽), 세면대, 욕조 또는 샤워부스
    if (r.tub && w >= 2.0) {
      box(r.x0 + 0.2, r.z0 + 0.1, r.x0 + 0.62, r.z0 + 0.32, 0, 0.75, white, true);   // 물탱크
      box(r.x0 + 0.24, r.z0 + 0.32, r.x0 + 0.58, r.z0 + 0.78, 0, 0.42, white, true);   // 변기
      box(r.x0 + 0.26, r.z0 + 0.36, r.x0 + 0.56, r.z0 + 0.74, 0.42, 0.45, '#e8e8e4');
      box(r.x0 + 0.78, r.z0 + 0.05, r.x0 + 1.22, r.z0 + 0.5, 0.72, 0.88, white, true);   // 세면대
      box(r.x0 + 0.92, r.z0 + 0.12, r.x0 + 1.08, r.z0 + 0.38, 0.86, 0.885, '#9aa4ac');
      box(r.x0 + 0.95, r.z0 + 0.05, r.x0 + 1.05, r.z0 + 0.1, 1.2, 1.9, '#d8eef8');   // 거울
      const tx0 = r.x1 - Math.min(1.0, w * 0.42);
      box(tx0, r.z0 + 0.08, r.x1 - 0.06, r.z1 - 0.08, 0, 0.55, white, true);   // 욕조
      box(tx0 + 0.07, r.z0 + 0.15, r.x1 - 0.13, r.z1 - 0.15, 0.4, 0.56, '#bfe0ee');
      box(r.x1 - 0.2, r.z0 + 0.1, r.x1 - 0.12, r.z0 + 0.18, 0.55, 1.7, '#9aa4ac');   // 샤워기
      act('shower', '🚿 샤워하기', tx0 - 0.25, (r.z0 + r.z1) / 2, 0.9, shower);
    } else {
      box(r.x0 + 0.15, r.z0 + 0.08, r.x0 + 0.55, r.z0 + 0.28, 0, 0.75, white, true);
      box(r.x0 + 0.19, r.z0 + 0.28, r.x0 + 0.51, r.z0 + 0.7, 0, 0.42, white, true);
      box(r.x1 - 0.55, r.z0 + 0.05, r.x1 - 0.1, r.z0 + 0.48, 0.72, 0.88, white, true);
      box(r.x1 - 0.42, r.z0 + 0.12, r.x1 - 0.22, r.z0 + 0.36, 0.86, 0.885, '#9aa4ac');
      if (d >= 1.7) {   // 샤워부스 (안쪽 구석)
        const sx0 = r.x1 - 0.95, sz0 = r.z1 - 0.95;
        box(sx0, sz0, r.x1 - 0.05, r.z1 - 0.05, 0, 0.05, '#e8eef2');
        const gm = new THREE.MeshLambertMaterial({ color: 0xcfe8f4, transparent: true, opacity: 0.35 });
        box(sx0 - 0.02, sz0, sx0 + 0.02, r.z1 - 0.05, 0, 1.95, gm, true); box(sx0, sz0 - 0.02, r.x1 - 0.05, sz0 + 0.02, 0, 1.95, gm, true);
        box(r.x1 - 0.18, r.z1 - 0.2, r.x1 - 0.1, r.z1 - 0.12, 0.5, 1.8, '#9aa4ac');
        act('shower', '🚿 샤워하기', sx0 - 0.3, sz0 - 0.3, 0.8, shower);
      } else act('shower', '🧼 세수하기', r.x1 - 0.33, r.z0 + 0.8, 0.7, shower);
    }
  }
  function kitchenBuilt(k) {
    const top = '#d8d4cc', body = '#f2f0ec', dark = '#2a2c30';
    box(k.x0, k.z0, k.x1, k.z1, 0, 0.85, body, true); box(k.x0 - 0.01, k.z0 - 0.01, k.x1 + 0.01, k.z1 + 0.01, 0.85, 0.89, top);
    const L = k.along === 'h' ? k.x1 - k.x0 : k.z1 - k.z0, pos = t => k.along === 'h' ? [k.x0 + t, k.z0] : [k.x0, k.z0 + t];
    // 싱크 (가운데)·가스레인지 (한쪽)
    const s = pos(L * 0.55), c = pos(L * 0.15);
    if (k.along === 'h') { box(s[0] - 0.3, k.z0 + 0.08, s[0] + 0.3, k.z1 - 0.1, 0.86, 0.9, '#9aa4ac'); box(c[0] - 0.28, k.z0 + 0.08, c[0] + 0.28, k.z1 - 0.1, 0.89, 0.905, dark); box(k.x0, k.z0, k.x1, k.z0 + 0.35, 1.5, 2.2, '#e8e4dc'); }
    else { box(k.x0 + 0.08, s[1] - 0.3, k.x1 - 0.1, s[1] + 0.3, 0.86, 0.9, '#9aa4ac'); box(k.x0 + 0.08, c[1] - 0.28, k.x1 - 0.1, c[1] + 0.28, 0.89, 0.905, dark); box(k.x0, k.z0, k.x0 + 0.35, k.z1, 1.5, 2.2, '#e8e4dc'); }
    const [sx, sz] = k.along === 'h' ? [s[0], k.z1 + 0.45] : [k.x1 + 0.45, s[1]];
    act('sink', '🚰 물 한 잔 마시기', sx, sz, 0.85, water);
  }
  function starterFurniture() {
    // 신발장 (현관 옆 흰 장)
    box(1.38, 0.05, 1.74, 0.42, 0, 1.1, '#f4f4f2', true);
    box(1.4, 0.42, 1.72, 0.43, 0.3, 1.05, '#e0e0dc');
    box(1.5, 1.2, 1.56, 1.26, 1.2, 1.32, '#3a3a3a');   // 스위치
    // 1단 서랍장 (화장실 벽 아래)
    box(1.95, 1.66, 4.08, 1.92, 0, 0.5, '#f6f6f4', true);
    for (const x of [2.47, 3.0, 3.53]) box(x - 0.005, 1.92, x + 0.005, 1.925, 0.05, 0.45, '#c8c8c4');
    act('drawer', '🗄 서랍 열어 보기', 3.75, 2.3, 0.6, () => toast('🗄 양말, 충전기, 보조배터리, 영수증 뭉치… 별건 없다.'));
    // 서랍장 위 작은 TV (뉴스)
    box(2.55, 1.7, 3.45, 1.84, 0.5, 0.53, '#2a2a2e');
    box(2.96, 1.74, 3.04, 1.8, 0.53, 0.62, '#2a2a2e');
    box(2.4, 1.72, 3.6, 1.78, 0.62, 1.3, '#16181c', true);
    const scr = box(2.45, 1.78, 3.55, 1.785, 0.66, 1.26, '#1d4f8a'); scr.material = new THREE.MeshBasicMaterial({ color: 0x2a5a9a });
    act('tv', '📺 TV 뉴스 보기', 2.6, 2.4, 0.7, tvNews);
    // 부엌 (왼쪽 벽 싱크대)
    kitchenBuilt({ x0: 0.02, z0: 1.5, x1: 0.74, z1: 3.35, along: 'v' });
    // 냉장고
    box(0.04, 3.4, 0.7, 4.02, 0, 1.45, '#e4e6e8', true);
    box(0.7, 3.42, 0.71, 4.0, 1.0, 1.01, '#b8bcc0'); box(0.7, 3.9, 0.73, 3.94, 0.5, 1.35, '#9aa0a6');
    act('fridge', '🧊 냉장고 열기', 1.05, 3.7, 0.85, openFridge);
    // 붙박이장
    box(0.02, 4.08, 0.74, 5.38, 0, 2.3, '#b99c8e', true);
    box(0.74, 4.72, 0.75, 4.74, 0.1, 2.2, '#8a6e62');
    for (const z of [4.62, 4.84]) box(0.74, z - 0.02, 0.77, z + 0.02, 1.0, 1.3, '#d8d0c8');
    act('closet', '👔 옷장 열기', 1.05, 4.75, 0.9, openCloset);
    // 접이식 매트리스 + 베개·이불
    const q = texMat(textures().quilt, 3, 2);
    box(1.15, 3.85, 4.08, 5.33, 0, 0.18, q, true);
    box(3.55, 3.98, 3.98, 5.2, 0.18, 0.28, '#cfe0f0');
    box(1.4, 3.95, 2.3, 5.25, 0.18, 0.24, '#8ab0d8');
    act('bed', '🛏 매트리스에 눕기', 2.6, 3.55, 1.1, bedMenu);
    // 콘센트·공유기 (오른쪽 벽)
    box(4.09, 3.3, 4.11, 3.42, 0.28, 0.38, '#f4f4f2');
    box(3.86, 3.22, 4.08, 3.5, 0, 0.06, '#f4f4f2', true);
    for (const z of [3.26, 3.46]) box(4.02, z - 0.01, 4.04, z + 0.01, 0.06, 0.24, '#2a2a2a');
    const led = box(3.86, 3.3, 3.87, 3.42, 0.03, 0.045, '#4af08a'); led.material = new THREE.MeshBasicMaterial({ color: 0x4af08a });
    act('router', '📶 공유기 보기', 3.6, 3.36, 0.7, () => toast('📶 와이파이 신호가 빵빵하다. 콘센트에 공유기가 꽂혀 있다.'));
  }
  function emptyExtras(P) {
    // 빈집: 바닥에서라도 잘 수 있게
    const lv = P.labels.find(l => l.t === '거실' || l.t === '방') || { x: P.W / 2, z: (P.D * 0.7) };
    act('floor', '🧺 맨바닥에 눕기', lv.x, lv.z + 0.6, 1.1, floorMenu);
  }

  function buildHome(id) {
    textures();
    if (root) { scene.remove(root); root.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
    root = new THREE.Group(); scene.add(root);
    walls = []; cuts = []; solids = []; acts = []; glass = []; frontDoor = null;
    const P = planOf(id), st = ensure(), furn = st.homes[id] ? st.homes[id].furn : 'empty';
    bounds = [P.W, P.D];
    // 바깥 바닥 (어둡게)
    floorQuad(-30, -30, P.W + 30, P.D + 30, -0.06, mat('#161a20'));
    // 마루
    floorQuad(0, 0, P.W, P.D, 0, texMat(P.starter ? textures().light : textures().wood, P.W / 1.6, P.D / 1.6));
    for (const r of P.rooms) {
      if (r.kind === 'bath') floorQuad(r.x0, r.z0, r.x1, r.z1, 0.008, texMat(textures().tile, (r.x1 - r.x0) / 0.8, (r.z1 - r.z0) / 0.8));
      if (r.kind === 'ent') floorQuad(r.x0, r.z0, r.x1, r.z1, 0.008, texMat(textures().ent, (r.x1 - r.x0) / 0.7, (r.z1 - r.z0) / 0.7));
      if (r.kind === 'dress') floorQuad(r.x0, r.z0, r.x1, r.z1, 0.006, mat('#c8b49a'));
    }
    if (P.terrace) {
      const T = P.terrace; floorQuad(T.x0, T.z0, T.x1, T.z1, 0.0, texMat(textures().deck, (T.x1 - T.x0) / 1.2, (T.z1 - T.z0) / 1.2));
      const gm = new THREE.MeshLambertMaterial({ color: 0xbfe0f0, transparent: true, opacity: 0.35 });
      box(T.x0, T.z1 - 0.04, T.x1, T.z1 + 0.04, 0, 1.1, gm, true); box(T.x0 - 0.04, T.z0, T.x0 + 0.04, T.z1, 0, 1.1, gm, true); box(T.x1 - 0.04, T.z0 + 0.1, T.x1 + 0.04, T.z1, 0, 1.1, gm, true);
      for (let i = 0; i < 5; i++) { const x = T.x0 + 0.5 + i * (T.x1 - T.x0 - 1) / 4; box(x - 0.25, T.z1 - 0.5, x + 0.25, T.z1 - 0.1, 0, 0.4, '#8a6a4a'); const tr = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), mat('#3f7a3a')); tr.position.set(x, 0.65, T.z1 - 0.3); root.add(tr); }
      bounds = [P.W, T.z1];
    }
    buildWalls(P);
    for (const r of P.rooms) if (r.kind === 'bath') bathFixtures(r);
    if (P.kitchen) kitchenBuilt(P.kitchen);
    if (furn === 'starter') starterFurniture();
    else { for (const l of P.labels) label(l.t, l.x, l.z); emptyExtras(P); }
    // 조명
    lamp = new THREE.PointLight(0xfff1dc, 0, Math.max(P.W, P.D) * 1.6, 1.2); lamp.position.set(P.W / 2, 2.3, P.D / 2); root.add(lamp);

    if (typeof Terrain !== 'undefined' && Terrain.exempt) Terrain.exempt(scene, scene);
    curId = id;
    view.dist = Math.min(15, 6 + Math.sqrt(P.W * P.D) * 0.5);
  }
  function init() {
    if (scene) return;
    scene = new THREE.Scene(); scene.background = new THREE.Color(0x0e1218);
    cam = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
    H.hemi = new THREE.HemisphereLight(0xfff4e8, 0x5a5a62, 1.8); scene.add(H.hemi);
    H.sun = new THREE.DirectionalLight(0xffffff, 1.3); H.sun.position.set(3, 8, 6); scene.add(H.sun);
    hum = Human.build({ shirt: 0x2ac1bc, pants: 0x2a2f3a }); hum.noTerrain = true; scene.add(hum.root);
    H.scene = scene; H.cam = cam;
    buildUI();
  }

  /* ---------- 들어가기 · 나가기 ---------- */
  H.visit = function (p) {
    const st = ensure(); if (!st) return;
    if (st.own.includes(p.hid)) H.enter(p.hid); else listing(p);
  };
  H.enter = function (id) {
    init();
    const st = ensure(); st.cur = id; H.refresh();
    if (curId !== id) buildHome(id);
    Human.restyle(hum, Game.gearLook());
    const sp = H.spawn || [1, 1];
    pl.x = sp[0]; pl.z = sp[1]; pl.yaw = 0; view.yaw = 0.6;
    Game.G.mode = 'home'; Game.G.keys = {};
    document.body.classList.add('inhome'); el.hud.style.display = 'block'; el.top.innerHTML = `🏠 ${H.title(id)}`;
    UI.fade(); Fx.sfx('ok');
    if (!st.seen) { st.seen = true; toast(window.TOUCH ? '🏠 우리집이다. 가구 앞에서 ✋사용 · 화면을 끌어 둘러보기 · 두 손가락으로 확대/축소' : '🏠 우리집이다. 가구 앞에서 [E] 로 사용 · 마우스로 둘러보기 · 휠로 확대/축소'); }
    Game.save && Game.save();
  };
  H.exit = function (silent) {
    closeUI();
    el.hud.style.display = 'none'; document.body.classList.remove('inhome');
    if (Game.G.mode === 'home') Game.G.mode = 'play';
    if (!silent) { UI.fade(); Fx.sfx('step'); }
    Game.save && Game.save();
  };

  /* ---------- 매 프레임 ---------- */
  const v3 = new THREE.Vector3();
  H.update = function (dt) {
    if (!scene) return;
    const K = Game.G.keys, D = Game.D;
    let mx = 0, mz = 0;
    if (!uiOpen) {
      const f = (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0), s = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0);
      if (f || s) {
        const fx = -Math.sin(view.yaw), fz = -Math.cos(view.yaw), rx = -fz, rz = fx;
        mx = fx * f + rx * s; mz = fz * f + rz * s; const l = Math.hypot(mx, mz); mx /= l; mz /= l;
      }
    }
    const sp = K.ShiftLeft || K.ShiftRight ? 3.2 : 2.0;
    pl.moving = !!(mx || mz);
    if (pl.moving) { pl.x += mx * sp * dt; pl.z += mz * sp * dt; pl.yaw = Math.atan2(mx, mz); pl.walkT += dt * (sp > 2.5 ? 11 : 8); }
    collide();
    hum.root.position.set(pl.x, 0, pl.z); hum.root.rotation.y = pl.yaw;
    H._t = (H._t || 0) + dt;
    Human.animate(hum, { t: H._t, move: pl.moving ? (sp > 2.5 ? 2 : 1) : 0, ph: pl.walkT * 0.7, jump: false, guard: 0, fight: false, punch: -1, side: 1, pk: 0, stagger: 0, hitSide: 0, down: false, wave: false });
    // 카메라: 주인공 둘레를 돌며 내려다본다
    const ch = Math.cos(view.pitch) * view.dist;
    cam.position.set(pl.x + Math.sin(view.yaw) * ch, Math.sin(view.pitch) * view.dist + 0.6, pl.z + Math.cos(view.yaw) * ch);
    cam.lookAt(pl.x, 0.8, pl.z);
    const cv = document.getElementById('c3d'), sz = [cv.clientWidth || innerWidth, cv.clientHeight || innerHeight];
    if (Math.abs(cam.aspect - sz[0] / sz[1]) > 0.001) { cam.aspect = sz[0] / sz[1]; cam.updateProjectionMatrix(); }
    cutaway(dt);
    // 시간에 따른 빛·창
    const h = D.time / 60, night = Math.min(1, Math.max(0, (h - 17.8) / 2)) , dusk = h > 16.8 && h < 19.6;
    lamp.intensity = 3 + night * 14; H.hemi.intensity = 1.8 - night * 0.8; H.sun.intensity = 1.3 - night * 0.9;
    const gc = night > 0.6 ? 0x1a2440 : dusk ? 0xf0b080 : (D.weather === 'rain' || D.weather === 'snow' ? 0xa8b4c0 : 0x9fd0f0);
    for (const g of glass) g.material.color.setHex(gc);
    // 가까운 가구 안내
    const a = nearAct();
    const txt = uiOpen ? '' : a ? `<kbd>E</kbd> ${a.label}` : '<kbd>WASD</kbd> 걷기 · 마우스 둘러보기 · 휠 확대 · <kbd>Esc</kbd> 밖으로';
    if (el.hint._t !== txt) { el.hint.innerHTML = txt; el.hint._t = txt; el.hint.style.display = txt ? 'block' : 'none'; }
    el.clock.textContent = `${fmtTime(D.time)} · ❤️ ${Math.ceil(D.hp)} · 💰 ${fmtWon(Game.S.money)}`;
  };
  function nearAct() { let b = null, bd = 1e9; for (const a of acts) { const d = Math.hypot(a.x - pl.x, a.z - pl.z); if (d < a.r && d < bd) { bd = d; b = a; } } return b; }
  // 카메라와 주인공 사이를 가리는 벽은 낮게 깎아 보여 준다 (인형집처럼)
  function cutaway(dt) {
    const cx = cam.position.x, cz = cam.position.z, px = pl.x, pz = pl.z;
    const vx = cx - px, vz = cz - pz, vl = Math.hypot(vx, vz) || 1;
    for (const w of cuts) {
      let cut = false;
      const [ax, az, bx, bz] = w.axis === 'h' ? [w.a, w.c, w.b, w.c] : [w.c, w.a, w.c, w.b];
      if (w.ext) {   // 바깥벽: 카메라 쪽을 보는 벽은 깎는다
        const nx = w.axis === 'v' ? (w.c < bounds[0] / 2 ? -1 : 1) : 0, nz = w.axis === 'h' ? (w.c < bounds[1] / 2 ? -1 : 1) : 0;
        if ((nx * vx + nz * vz) / vl > 0.25) cut = true;
      }
      if (!cut) cut = segX(px, pz, cx, cz, ax, az, bx, bz) || segDist(px + vx / vl * 0.6, pz + vz / vl * 0.6, ax, az, bx, bz) < 0.45;
      w.k += ((cut ? 0 : 1) - w.k) * Math.min(1, dt * 10);
      if (w.kind === 'hide') { const on = w.k > 0.5; for (const o of w.objs) o.visible = on; continue; }
      if (w.kind === 'lintel') { w.m.visible = w.k > 0.5; continue; }
      const top = Math.min(w.y1, Math.max(w.y0 + 0.02, 0.25 + (WH - 0.25) * w.k));
      w.m.visible = top - w.y0 > 0.015;
      w.m.scale.y = Math.max(0.001, (top - w.y0) / (w.y1 - w.y0)); w.m.position.y = (w.y0 + top) / 2;
    }
  }
  function segX(ax, az, bx, bz, cx, cz, dx, dz) {
    const r = [bx - ax, bz - az], q = [dx - cx, dz - cz], den = r[0] * q[1] - r[1] * q[0]; if (Math.abs(den) < 1e-9) return false;
    const t = ((cx - ax) * q[1] - (cz - az) * q[0]) / den, u = ((cx - ax) * r[1] - (cz - az) * r[0]) / den; return t > 0 && t < 1 && u > 0 && u < 1;
  }
  function segDist(px, pz, ax, az, bx, bz) { const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L2)); return Math.hypot(px - ax - dx * t, pz - az - dz * t); }
  function collide() {
    const R = 0.22;
    for (const w of walls) {
      if (w.y0 > 0.5) continue;   // 문 위 인방은 통과
      const T = (w.ext ? 0.18 : 0.1) / 2 + R;
      const [ax, az, bx, bz] = w.axis === 'h' ? [w.a, w.c, w.b, w.c] : [w.c, w.a, w.c, w.b];
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((pl.x - ax) * dx + (pl.z - az) * dz) / L2));
      const qx = ax + dx * t, qz = az + dz * t, ex = pl.x - qx, ez = pl.z - qz, d = Math.hypot(ex, ez);
      if (d < T) { const k = d > 1e-6 ? (T - d) / d : 0; pl.x += ex * k; pl.z += ez * k; }
    }
    for (const s of solids) {
      if (!s) continue;
      const qx = Math.max(s[0], Math.min(s[2], pl.x)), qz = Math.max(s[1], Math.min(s[3], pl.z)), ex = pl.x - qx, ez = pl.z - qz, d = Math.hypot(ex, ez);
      if (d < R) {
        if (d > 1e-6) { pl.x = qx + ex / d * R; pl.z = qz + ez / d * R; }
        else { const o = [pl.x - s[0], s[2] - pl.x, pl.z - s[1], s[3] - pl.z], m = Math.min(...o), i = o.indexOf(m); if (i === 0) pl.x = s[0] - R; else if (i === 1) pl.x = s[2] + R; else if (i === 2) pl.z = s[1] - R; else pl.z = s[3] + R; }
      }
    }
    pl.x = Math.max(-0.5, Math.min(bounds[0] + 0.5, pl.x)); pl.z = Math.max(-0.5, Math.min(bounds[1] + 0.5, pl.z));
  }
  H.look = (dx, dy) => { if (uiOpen) return; view.yaw -= dx * 0.006; view.pitch = Math.max(0.55, Math.min(1.45, view.pitch + dy * 0.004)); };
  H.zoom = dy => { view.dist = Math.max(3, Math.min(16, view.dist * (dy > 0 ? 1.1 : 1 / 1.1))); };
  H.key = function (code) {
    if (uiOpen) { if (code === 'Escape' || code === 'Backspace') closeUI(); else if (code === 'Enter') { const b = el.panel.querySelector('.btn.pri:not(:disabled)'); if (b) b.click(); } return; }
    if (code === 'KeyE' || code === 'KeyF' || code === 'Space' || code === 'Enter') { const a = nearAct(); if (a) { Fx.sfx('step'); a.run(); } }
    else if (code === 'Escape') H.exit();
  };
  H.uiOpen = () => uiOpen;
  H.active = () => Game.G.mode === 'home';

  /* ---------- 화면 (힌트·메뉴) ---------- */
  let el = null, uiOpen = false, hAct = {};
  function buildUI() {
    if (el) return;
    const hud = document.createElement('div'); hud.id = 'homeHud';
    hud.innerHTML = `<div class="hm-top"><b id="hmTop"></b><span id="hmClock"></span></div><div class="hm-hint" id="hmHint"></div>`;
    const ov = document.createElement('div'); ov.id = 'homeUI'; ov.innerHTML = `<div class="panel" id="hmPanel"></div>`;
    document.body.appendChild(hud); document.body.appendChild(ov);
    el = { hud, top: hud.querySelector('#hmTop'), clock: hud.querySelector('#hmClock'), hint: hud.querySelector('#hmHint'), ov, panel: ov.querySelector('#hmPanel') };
    ov.addEventListener('click', e => { const b = e.target.closest('[data-h]'); if (b && !b.disabled) { const f = hAct[b.dataset.h]; if (f) { Fx.sfx('step'); f(); } } else if (e.target === ov) closeUI(); });
  }
  function openUI(html, acts2) { buildUI(); hAct = acts2 || {}; el.panel.innerHTML = html; el.ov.style.display = 'flex'; uiOpen = true; }
  function closeUI() { if (!el) return; el.ov.style.display = 'none'; uiOpen = false; if (H._onClose) { const f = H._onClose; H._onClose = null; f(); } }
  const toast = (t, c) => UI.toast(t, c || 'good');

  /* ---------- 냉장고 ---------- */
  const FRIDGE_CAP = 30;
  function openFridge() {
    const S = Game.S, st = ensure(), F = st.homes[curId].fridge, FO = Game.FOODS;
    const nF = Object.values(F).reduce((a, b) => a + b, 0);
    const a = {};
    let L = '', R = '';
    for (const f of FO) {
      const n = F[f.id] || 0; if (!n) continue;
      a['take:' + f.id] = () => { if (Game.bagCount() >= Game.bagCap() && (S.inv[f.id] || 0) % 5 === 0) { toast('🎒 가방이 가득 찼다', 'bad'); return; } F[f.id]--; S.inv[f.id] = (S.inv[f.id] || 0) + 1; openFridge(); };
      a['eat:' + f.id] = () => { const D = Game.D; if (D.hp >= 99.5 && !f.buff) { toast('배가 부르다 (체력 가득)'); return; } F[f.id]--; D.hp = Math.min(100, D.hp + f.hp); D.time += 0.5; if (f.buff) D.buffUntil = Math.max(D.buffUntil || 0, D.time) + f.buff; toast(`${f.icon} ${f.name} 냠냠 — ${f.note}`); Fx.sfx('ok'); openFridge(); };
      L += `<div class="row"><div class="nm">${f.icon} ${f.name} <b>×${n}</b></div><div class="ds">${f.note}</div><button class="btn sm" data-h="eat:${f.id}">먹기</button><button class="btn sm pri" data-h="take:${f.id}">가방에</button></div>`;
    }
    for (const f of FO) {
      const n = S.inv[f.id] || 0; if (!n) continue;
      a['put:' + f.id] = () => { if (nF >= FRIDGE_CAP) { toast('🧊 냉장고가 꽉 찼다', 'bad'); return; } S.inv[f.id]--; F[f.id] = (F[f.id] || 0) + 1; openFridge(); };
      R += `<div class="row"><div class="nm">${f.icon} ${f.name} <b>×${n}</b></div><button class="btn sm" data-h="put:${f.id}" ${nF >= FRIDGE_CAP ? 'disabled' : ''}>넣기</button></div>`;
    }
    a.close = closeUI;
    openUI(`<h1>🧊 냉장고</h1><div class="sub">편의점·카페에서 사 온 것을 넣어 두고, 나갈 때 가방에 챙긴다. 여기서 바로 먹어도 된다.</div>
      <div class="hcols"><div><h2>🧊 냉장고 <small>${nF} / ${FRIDGE_CAP}</small></h2>${L || '<p class="dim">텅 비었다…</p>'}</div>
      <div><h2>🎒 가방 <small>${Game.bagCount()} / ${Game.bagCap()}칸</small></h2>${R || '<p class="dim">가방에 먹을 게 없다</p>'}</div></div>
      <div class="foot"><button class="btn pri" data-h="close">닫기 (Esc)</button></div>`, a);
  }
  /* ---------- 옷장 ---------- */
  function openCloset() {
    const S = Game.S, st = ensure(), C = st.homes[curId].closet, GB = Game.GEAR_BY, eq = S.gear.eq;
    const a = { close: closeUI };
    const wearFromCloset = id => {
      const g = GB[id], slots = g.covers || [g.slot], off = new Set();
      for (const k of slots) if (eq[k]) off.add(eq[k]);
      C.splice(C.indexOf(id), 1);
      for (const c of off) { for (const k in eq) if (eq[k] === c) eq[k] = null; C.push(c); }
      for (const k of slots) eq[k] = id;
      afterDress(`${g.icon} ${g.name} 착용`);
    };
    const afterDress = msg => { Game.applyLook && Game.applyLook(); Human.restyle(hum, Game.gearLook()); Fx.sfx('ok'); toast(msg); openCloset(); };
    let W = '', L = '', R = '';
    const seen = new Set();
    for (const [slot, sname, sic] of GEAR_SLOTS) {
      const id = eq[slot]; if (!id || seen.has(id)) continue; seen.add(id); const g = GB[id];
      a['off:' + id] = () => { for (const k in eq) if (eq[k] === id) eq[k] = null; C.push(id); afterDress(`${g.icon} ${g.name} 벗어서 옷장에 걸었다`); };
      W += `<div class="row"><div class="nm">${sic} ${g.icon} ${g.name}</div><div class="ds">${g.def ? '보호 -' + Math.round(g.def * 100) + '%' : ''}</div><button class="btn sm" data-h="off:${id}">벗어서 걸기</button></div>`;
    }
    C.forEach((id, i) => {
      const g = GB[id]; if (!g) return;
      a['wear:' + i] = () => wearFromCloset(id);
      a['bag:' + i] = () => { if (Game.bagCount() >= Game.bagCap()) { toast('🎒 가방이 가득 찼다', 'bad'); return; } C.splice(C.indexOf(id), 1); S.gear.own.push(id); openCloset(); };
      L += `<div class="row"><div class="nm">${g.icon} ${g.name}</div><div class="ds">${g.def ? '보호 -' + Math.round(g.def * 100) + '%' : '보호 없음'}</div><button class="btn sm pri" data-h="wear:${i}">입기</button><button class="btn sm" data-h="bag:${i}">가방에</button></div>`;
    });
    S.gear.own.forEach((id, i) => {
      const g = GB[id]; if (!g) return;
      a['hang:' + i] = () => { const j = S.gear.own.indexOf(id); if (j >= 0) { S.gear.own.splice(j, 1); C.push(id); openCloset(); } };
      a['bwear:' + i] = () => { Game.equipGear(id); Human.restyle(hum, Game.gearLook()); openCloset(); };
      R += `<div class="row"><div class="nm">${g.icon} ${g.name}</div><button class="btn sm pri" data-h="bwear:${i}">입기</button><button class="btn sm" data-h="hang:${i}">옷장에</button></div>`;
    });
    openUI(`<h1>👔 옷장</h1><div class="sub">옷을 걸어 두면 가방 칸을 차지하지 않는다. 지금 보호력 ${Math.round(Game.gearDef() * 100)}%</div>
      <h2>👤 지금 입은 옷</h2>${W || '<p class="dim">러닝셔츠에 사각팬티…</p>'}
      <div class="hcols"><div><h2>👔 옷장 <small>${C.length}벌</small></h2>${L || '<p class="dim">텅 비었다</p>'}</div>
      <div><h2>🎒 가방 <small>${Game.bagCount()} / ${Game.bagCap()}칸</small></h2>${R || '<p class="dim">가방에 옷이 없다</p>'}</div></div>
      <div class="foot"><button class="btn pri" data-h="close">닫기 (Esc)</button></div>`, a);
  }
  /* ---------- 잠 ---------- */
  function sleepFx(text, then) {
    el.fade = el.fade || (() => { const d = document.createElement('div'); d.id = 'homeSleep'; document.body.appendChild(d); return d; })();
    el.fade.innerHTML = `<div>${text}</div>`; el.fade.classList.remove('on'); void el.fade.offsetWidth; el.fade.classList.add('on');
    setTimeout(then, 900);
  }
  function napBase(min, hp, where) {
    const D = Game.D;
    closeUI();
    sleepFx('💤 Zzz…', () => {
      D.time += min; D.hp = Math.min(100, D.hp + hp); D.heat = 0; D.hpWarn = 0;
      toast(`😴 ${where} ${min >= 60 ? min / 60 + '시간' : min + '분'} 잤다 — 체력 +${hp} (${fmtTime(D.time)})`);
      if (D.time >= CFG.DAY_END) toast('🌙 벌써 영업 끝날 시간이다…', 'bad');
    });
  }
  function sleepTillTomorrow() {
    closeUI();
    sleepFx('🌙 내일 봐요…', () => { H.exit(true); Game.act('endDay'); });
  }
  function bedMenu() {
    const G = Game.G, D = Game.D, n = G.active.length;
    openUI(`<h1>🛏 접이식 매트리스</h1><div class="sub">${fmtTime(D.time)} · 체력 ${Math.ceil(D.hp)} / 100</div>
      <div class="row"><div class="nm">😴 잠깐 자기</div><div class="ds">1시간 · 체력 +40 · 체온 정상</div><button class="btn sm pri" data-h="nap">자기</button></div>
      <div class="row"><div class="nm">🌙 다음날까지 자기</div><div class="ds">오늘 영업을 마감하고 정산 · 내일 아침 출근${n ? `<br><span style="color:#ff8a7a">진행 중인 배달 ${n}건은 실패 처리된다</span>` : ''}</div><button class="btn sm ${n ? 'warn' : ''}" data-h="night">잠들기</button></div>
      <div class="foot"><button class="btn" data-h="close">그만두기 (Esc)</button></div>`, { nap: () => napBase(60, 40, '매트리스에서'), night: sleepTillTomorrow, close: closeUI });
  }
  function floorMenu() {
    const G = Game.G, D = Game.D, n = G.active.length;
    openUI(`<h1>🧺 맨바닥</h1><div class="sub">아직 가구가 하나도 없다. 이불도 없이 딱딱한 바닥… (인테리어는 준비 중)</div>
      <div class="row"><div class="nm">😴 잠깐 눈 붙이기</div><div class="ds">1시간 · 체력 +20</div><button class="btn sm pri" data-h="nap">눕기</button></div>
      <div class="row"><div class="nm">🌙 다음날까지 자기</div><div class="ds">오늘 영업 마감${n ? `<br><span style="color:#ff8a7a">진행 중인 배달 ${n}건은 실패 처리된다</span>` : ''}</div><button class="btn sm ${n ? 'warn' : ''}" data-h="night">잠들기</button></div>
      <div class="foot"><button class="btn" data-h="close">그만두기 (Esc)</button></div>`, { nap: () => napBase(60, 20, '바닥에서'), night: sleepTillTomorrow, close: closeUI });
  }
  function tvNews() {
    const D = Game.D; D.time += 5;
    openUI(Market.newsHtml('우리집 TV') + '<div class="foot"><button class="btn" data-h="close">끄기 (Esc)</button></div>', { close: closeUI });
  }
  function water() { const D = Game.D; D.time += 1; D.hp = Math.min(100, D.hp + 3); D.heat = Math.max(0, (D.heat || 0) - 25); toast('🚰 시원한 물 한 잔 — 체력 +3 · 체온 -25'); Fx.sfx('ok'); }
  function shower() {
    sleepFx('🚿 쏴아아…', () => { const D = Game.D; D.time += 15; D.hp = Math.min(100, D.hp + 10); D.heat = 0; toast('🚿 개운하다! 15분 · 체력 +10 · 체온 정상'); });
  }

  /* ---------- 매물 보기 ---------- */
  const DIST = [
    { name: '은하동', sub: '중심 상업지구', x: 480, z: 300 }, { name: '버들동', sub: '구도심 주택가', x: 120, z: 230 }, { name: '달빛동', sub: '언덕 주택가', x: 905, z: 150 },
    { name: '동은하동', sub: '업무·주상복합', x: 945, z: 470 }, { name: '호수동', sub: '대단지 아파트', x: 770, z: 815 }, { name: '솔뫼동', sub: '언덕 주택가', x: 110, z: 840 },
    { name: '누리동', sub: '대학가', x: 1420, z: 140 }, { name: '새빛동', sub: '신도시 업무지구', x: 1480, z: 500 }, { name: '물빛동', sub: '새 아파트·물류단지', x: 1480, z: 1080 }, { name: '남산동', sub: '남쪽 주택가', x: 520, z: 1250 },
  ];
  function drawPlan(cv, P, d) {
    const g = cv.getContext('2d'), Wc = cv.width, Hc = cv.height;
    const TZ = P.terrace ? P.terrace.z1 : P.D, s = Math.min((Wc - 30) / P.W, (Hc - 30) / TZ), ox = (Wc - P.W * s) / 2, oz = (Hc - TZ * s) / 2;
    g.fillStyle = '#10161e'; g.fillRect(0, 0, Wc, Hc);
    const R = (x0, z0, x1, z1, c) => { g.fillStyle = c; g.fillRect(ox + x0 * s, oz + z0 * s, (x1 - x0) * s, (z1 - z0) * s); };
    if (P.terrace) R(P.terrace.x0, P.terrace.z0, P.terrace.x1, P.terrace.z1, '#6a5038');
    R(0, 0, P.W, P.D, '#e8dcc4');
    for (const r of P.rooms) R(r.x0, r.z0, r.x1, r.z1, r.kind === 'bath' ? '#a8b8c4' : r.kind === 'ent' ? '#4a6a94' : r.kind === 'dress' ? '#d4c0a4' : '#f2e8d4');
    if (P.kitchen) R(P.kitchen.x0, P.kitchen.z0, P.kitchen.x1, P.kitchen.z1, '#b8b4ac');
    g.strokeStyle = '#2a2c30'; g.lineWidth = 2;
    for (const r of P.rooms) if (!r.open) g.strokeRect(ox + r.x0 * s, oz + r.z0 * s, (r.x1 - r.x0) * s, (r.z1 - r.z0) * s);
    g.lineWidth = 4; g.strokeRect(ox, oz, P.W * s, P.D * s);
    g.strokeStyle = '#7ac8f0'; g.lineWidth = 4;
    for (const w of P.windows) { g.beginPath(); if (w.axis === 'h') { g.moveTo(ox + w.a * s, oz + w.c * s); g.lineTo(ox + w.b * s, oz + w.c * s); } else { g.moveTo(ox + w.c * s, oz + w.a * s); g.lineTo(ox + w.c * s, oz + w.b * s); } g.stroke(); }
    g.fillStyle = '#c0392b'; const f = P.front; if (f.axis === 'h') g.fillRect(ox + f.a * s, oz + f.c * s - 3, (f.b - f.a) * s, 6); else g.fillRect(ox + f.c * s - 3, oz + f.a * s, 6, (f.b - f.a) * s);
    g.fillStyle = '#2a2c30'; g.font = `bold ${Math.max(10, Math.min(14, s * 0.32))}px "Malgun Gothic", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const labs = P.starter ? [{ t: '화장실', x: 3.0, z: 0.8 }, { t: '원룸', x: 2.4, z: 3.0 }, { t: '현관', x: 0.5, z: 0.6 }] : P.labels;
    for (const l of labs) g.fillText(l.t, ox + l.x * s, oz + l.z * s);
    g.fillStyle = '#9aa6b2'; g.font = '11px "Malgun Gothic", sans-serif'; g.textAlign = 'right'; g.fillText(`${P.W.toFixed(1)}m × ${P.D.toFixed(1)}m`, Wc - 6, Hc - 8);
    void d;
  }
  function listing(p) {
    const id = p.hid, d = DEF[id], S = Game.S, st = ensure(), P = planOf(id), h = houseOf(id);
    const can = S.money >= d.price, dist = DIST.reduce((b, q) => { const k = Math.hypot(q.x - p.x, q.z - p.z); return k < b.k ? { k, q } : b; }, { k: 1e9, q: null }).q;
    const nextUp = H.ORDER.indexOf(id) > H.ORDER.indexOf(st.cur) ? '' : '<span style="color:#9aa6b2">(지금 집보다 작다)</span>';
    Game.G.mode = 'modal'; Game.G.keys = {};
    H._onClose = () => { if (Game.G.mode === 'modal') Game.G.mode = 'play'; };
    openUI(`<h1>🏷 매물 · ${d.name}</h1><div class="sub">${placeName(h)} ${d.floor}층${dist ? ' · ' + dist.name + ' (' + dist.sub + ')' : ''}</div>
      <div class="hcols"><div><canvas id="hmPlan" width="340" height="280" style="width:100%;border-radius:10px;border:1px solid #2e3a48"></canvas></div>
      <div><table class="kv"><tr><td>종류</td><td>${d.cat}</td></tr><tr><td>크기</td><td>${d.py}평 (전용 ${d.area}㎡)</td></tr><tr><td>구조</td><td>${d.rooms ? '방 ' + d.rooms : '원룸'} · 욕실 ${d.baths}${d.living ? ' · 거실' : ''}${d.dress ? ' · 드레스룸' : ''}${d.study ? ' · 서재' : ''}${d.terrace ? ' · 테라스' : ''}</td></tr>
        <tr><td>매매가</td><td style="color:#ffd24a;font-size:18px">${bigWon(d.price)}</td></tr><tr><td>상태</td><td>빈집 · 바로 입주 ${nextUp}</td></tr></table>
        <p style="margin-top:10px;color:#c6d0da;line-height:1.6">${d.desc}</p>
        <p style="color:#9aa6b2;font-size:12px">가구는 없다 (욕실·주방만 붙박이). 가구 배치는 인테리어 메뉴로 — 준비 중.<br>보유금 ${fmtWon(S.money)}${can ? '' : ` · <span style="color:#ff8a7a">${fmtWon(d.price - S.money)} 부족</span>`}</p></div></div>
      <div class="foot"><button class="btn" data-h="close">나중에 (Esc)</button><button class="btn pri" data-h="buy" ${can ? '' : 'disabled'}>🔑 계약하고 이사하기</button></div>`, {
      close: closeUI,
      buy: () => {
        if (Game.S.money < d.price) return;
        Game.S.money -= d.price; st.own.push(id); st.homes[id] = { furn: 'empty', fridge: {}, closet: [] }; st.cur = id;
        H.refresh(); Fx.sfx('coin'); Game.save && Game.save();
        openUI(`<h1>🎉 계약 완료!</h1><div class="sub">${H.title(id)}</div><p>열쇠를 받았다. 오늘부터 여기가 우리집이다.<br><span style="color:#9aa6b2">예전 집도 그대로 내 집이다 — 다시 들어가면 그 집이 우리집이 된다.</span></p>
          <div class="foot"><button class="btn" data-h="close">나중에</button><button class="btn pri" data-h="go">🏠 들어가 보기</button></div>`, { close: closeUI, go: () => { H._onClose = null; closeUI(); H.enter(id); } });
      },
    });
    drawPlan(el.panel.querySelector('#hmPlan'), P, d);
  }
  return H;
})();
