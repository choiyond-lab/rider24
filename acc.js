// 🚨 교통사고 처리 화면 (2026-11-26) — 시설(음식점·편의점)과 같은 '장면 + 인물 + 대화창' 방식
//  · 사고자와 마주치면(game.js openAcc) 열린다. 배경 = 사고 현장 그림 (사고 규모: 경미·중간·대형 · 보행자 사고는 따로)
//  · 사고자 = 기본 부품을 그때그때 조합 (남/여 · 얼굴 4 · 머리 4(색 랜덤) · 옷 4(색 랜덤) · 피부색) → 매번 다른 사람
//    부품은 아래 PARTS 표에 이름으로 모여 있다 — 나중에 그림 파일로 바꾸려면 AccUI.ART[부품 id] = 'art/….png' (얼굴·머리·옷 층 순서대로 겹쳐 그림)
//  · 사고자 주변으로 감정 이모티콘이 뿜어져 나온다 (멀어질수록 흐려짐)
//  · 위쪽 과실 비율 게이지 — 마우스를 올리면 사고 상황·상세
//  · 처리 방법 = 대화창 선택지: 🛡 보험 처리(보험료 증가) · 🤝 합의(합의금, 보유금 부족하면 비활성+툴팁) · 🗣 설전 · 👊 맞짱(시비 운전자)
const AccUI = (() => {
  const A = {};
  A.ART = {};   // 부품 id → 이미지 주소 (있으면 그림으로, 없으면 아래 코드로 그린다)
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const won = n => fmtWon(n);

  /* ================= 사람 부품 ================= */
  const SKIN = ['#f7d7bb', '#f1c9a6', '#e6b68f', '#d6a17a', '#c38a62'];
  const HAIRC = ['#17110f', '#17110f', '#241812', '#2e1f16', '#3d2a1d', '#5a3a24', '#7a5534', '#9c8a78', '#c6a66e', '#8a2e2a', '#5a5d66'];
  const CLOTHC = ['#e8e8ec', '#2b2f36', '#3a5a8a', '#8a2e3a', '#2f6a4a', '#c9a24a', '#6a4a8a', '#d86a4a', '#4a8aa8', '#7a7a80', '#f0b8c8', '#1f3f6a', '#a85a2a'];
  const PARTS = {
    face: {
      m: [
        { id: 'fm1', name: '둥근 얼굴', shape: 'round', w: 70, h: 78, eye: 'round', brow: 6, nose: 'small' },
        { id: 'fm2', name: '각진 얼굴', shape: 'square', w: 70, h: 82, eye: 'narrow', brow: 8, nose: 'wide', stubble: true },
        { id: 'fm3', name: '갸름한 얼굴', shape: 'long', w: 60, h: 86, eye: 'almond', brow: 5, nose: 'long' },
        { id: 'fm4', name: '넓은 얼굴', shape: 'wide', w: 78, h: 74, eye: 'dot', brow: 9, nose: 'wide', mole: true },
      ],
      f: [
        { id: 'ff1', name: '둥근 얼굴', shape: 'round', w: 66, h: 76, eye: 'round', brow: 4, nose: 'small', lash: true },
        { id: 'ff2', name: '계란형 얼굴', shape: 'oval', w: 62, h: 80, eye: 'almond', brow: 4, nose: 'small', lash: true },
        { id: 'ff3', name: '갸름한 얼굴', shape: 'long', w: 58, h: 84, eye: 'narrow', brow: 3.5, nose: 'long', lash: true },
        { id: 'ff4', name: '하트형 얼굴', shape: 'heart', w: 68, h: 78, eye: 'round', brow: 4, nose: 'small', lash: true, mole: true },
      ],
    },
    hair: {
      m: [{ id: 'hm1', name: '짧은 머리', style: 'short' }, { id: 'hm2', name: '가르마', style: 'part' }, { id: 'hm3', name: '반삭', style: 'buzz' }, { id: 'hm4', name: '파마', style: 'perm' }],
      f: [{ id: 'hf1', name: '긴 생머리', style: 'long' }, { id: 'hf2', name: '단발', style: 'bob' }, { id: 'hf3', name: '포니테일', style: 'pony' }, { id: 'hf4', name: '웨이브', style: 'wave' }],
    },
    outfit: {
      m: [{ id: 'om1', name: '티셔츠', kind: 'tshirt', job: '동네 주민' }, { id: 'om2', name: '후드', kind: 'hoodie', job: '대학생' }, { id: 'om3', name: '점퍼', kind: 'jumper', job: '자영업자' }, { id: 'om4', name: '정장', kind: 'suit', job: '회사원' }],
      f: [{ id: 'of1', name: '티셔츠', kind: 'tshirt', job: '동네 주민' }, { id: 'of2', name: '원피스', kind: 'dress', job: '직장인' }, { id: 'of3', name: '후드', kind: 'hoodie', job: '대학생' }, { id: 'of4', name: '가디건', kind: 'cardigan', job: '선생님' }],
    },
  };
  A.PARTS = PARTS;
  const SUR = ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임', '한', '오', '서', '신', '권', '황', '안', '송', '류', '홍'];
  const GIV = { m: ['민수', '준호', '성훈', '재현', '동욱', '지훈', '상철', '영호', '태식', '현우', '진석', '경민'], f: ['지은', '수진', '미영', '혜린', '서연', '은지', '민정', '하은', '유진', '소희', '정아', '보람'] };
  // 사고자 한 명 조합 (사고마다 한 번 — a.look 에 저장해 다시 열어도 같은 사람)
  function makeLook(a) {
    const thug = !!a.thug, sex = thug ? 'm' : Math.random() < 0.55 ? 'm' : 'f';
    const L = {
      sex, skin: pick(SKIN), face: pick(PARTS.face[sex]), hair: pick(PARTS.hair[sex]), hairC: pick(HAIRC),
      outfit: pick(PARTS.outfit[sex]), clothC: pick(CLOTHC), clothC2: pick(CLOTHC), age: Math.random(),
      glasses: !thug && Math.random() < 0.22, name: pick(SUR) + pick(GIV[sex]),
    };
    if (thug) {   // 시비 운전자: 반삭·점퍼/티셔츠, 짙은 색, 선글라스·흉터
      L.hair = pick([PARTS.hair.m[2], PARTS.hair.m[0]]); L.hairC = '#17110f'; L.outfit = pick([PARTS.outfit.m[2], PARTS.outfit.m[0]]);
      L.clothC = pick(['#1a1a1e', '#2a2a30', '#5a1a1a', '#f2f2f2']); L.shades = Math.random() < 0.6; L.scar = true; L.chain = Math.random() < 0.7;
    }
    if (L.age > 0.82) L.hairC = pick(['#6a6a70', '#9a9aa0', '#5a5d66']);   // 나이 지긋한 사람
    return L;
  }
  // 표정: 상대 입장에서 — 내 과실이 크면 화남, 작으면 미안함, 보행자는 아파함, 시비 운전자는 비웃음
  function moodOf(a) { return a.thug ? 'smug' : a.kind === 'ped' ? 'hurt' : a.u >= 7 ? 'angry' : a.u <= 3 ? 'sorry' : 'calm'; }
  const EMO = {
    angry: ['💢', '😡', '🔥', '💥', '🤬', '💢'], sorry: ['😥', '💦', '🙏', '😓', '💦'], calm: ['😐', '💭', '❓', '😮‍💨'],
    hurt: ['🤕', '💫', '😵', '💧', '⭐'], smug: ['💢', '😤', '👊', '🔥', '😏'],
  };
  const MOODTXT = { angry: '😡', sorry: '😥', calm: '😐', hurt: '🤕', smug: '😤' };

  /* ---------- 그리기 도우미 ---------- */
  const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(v * k))); return '#' + ((f(n >> 16) << 16) | (f((n >> 8) & 255) << 8) | f(n & 255)).toString(16).padStart(6, '0'); };
  const imgCache = {};
  const art = id => { const src = A.ART[id]; if (!src) return null; let im = imgCache[src]; if (!im) { im = imgCache[src] = new Image(); im.src = src; } return im.complete && im.naturalWidth ? im : null; };
  const OUT = 'rgba(30,20,16,.55)';

  /* ---------- 픽셀아트 부품 (art/acc — GPT 로 만든 그림, art/에셋가공.html 로 420×580 칸에 정렬) ---------- */
  //  파일: face_m1_n|a|s (보통·화남·미안) · hair_m1 (회색 → 머리색) · outfit_m1 (파란 천 → 옷색)
  const pimg = {};
  const pload = n => {
    let im = pimg[n];
    if (im && im.complete && !im.naturalWidth && performance.now() - im._t > 4000) im = null;   // 못 읽었으면 4초 뒤 다시
    if (!im) { im = pimg[n] = new Image(); im._t = performance.now(); im.src = 'art/acc/' + n + '.png'; }
    return im.complete && im.naturalWidth ? im : null;
  };
  const pstate = n => { pload(n); const im = pimg[n]; return im.complete ? (im.naturalWidth ? 'ok' : 'none') : 'wait'; };   // 있는지·읽는 중인지·없는지
  const faceFile = (L, mood) => L.face.id.replace(/^f([mf])(\d)$/, 'face_$1$2') + '_' + ({ angry: 'a', sorry: 's', hurt: 's' }[mood] || 'n');
  const hairFile = L => L.hair.id.replace(/^h([mf])(\d)$/, 'hair_$1$2'), outFile = L => L.outfit.id.replace(/^o([mf])(\d)$/, 'outfit_$1$2');
  function tintImg(im, col, mode) {
    const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
    const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height), p = d.data, n = parseInt(col.slice(1), 16), tr = n >> 16, tg = (n >> 8) & 255, tb = n & 255;
    for (let i = 0; i < p.length; i += 4) {
      if (!p[i + 3]) continue;
      const r = p[i], gg = p[i + 1], b = p[i + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b);
      if (mode === 'blue' && !(b > r + 25 && b > gg + 10 && mx - mn > 30)) continue;   // 옷: 파란 천만
      const Lm = (r * 0.3 + gg * 0.59 + b * 0.11) / 255, k = mode === 'blue' ? Lm / 0.45 : Lm / 0.5;
      p[i] = Math.min(255, tr * k); p[i + 1] = Math.min(255, tg * k); p[i + 2] = Math.min(255, tb * k);
    }
    g.putImageData(d, 0, 0); return c;
  }
  // 한 사람·한 표정을 한 장으로 합쳐 둔다 (매 프레임 다시 칠하지 않게)
  function artLoading(L, mood) {
    const ns = [faceFile(L, mood), outFile(L)].concat(L.sex === 'f' ? [hairFile(L) + '_back', hairFile(L) + '_front'] : [hairFile(L)]);
    return ns.some(n => pstate(n) === 'wait');
  }
  function artPerson(L, mood) {
    L._art = L._art || {};
    const key = faceFile(L, mood); if (L._art[key]) return L._art[key];
    const fi = pload(key), oi = pload(outFile(L)); if (!fi || !oi) return null;
    // 여자 머리: 뒷머리·앞머리 따로 (뒷머리 → 얼굴 → 옷 → 앞머리). 둘 다 없으면 한 장짜리 머리
    let hb = null, hf = null, hi = null;
    if (L.sex === 'f') {
      const sb = pstate(hairFile(L) + '_back'), sf = pstate(hairFile(L) + '_front');
      if (sb === 'wait' || sf === 'wait') return null;
      if (sb === 'ok' && sf === 'ok') { hb = pload(hairFile(L) + '_back'); hf = pload(hairFile(L) + '_front'); }
    }
    if (!hb) { hi = pload(hairFile(L)); if (!hi) return null; }
    // 옷 색: 픽셀을 못 읽으면 옷감 층(outfit_*_cloth.png)만 물들인다 — 몸통 그림 전체를 곱하면 목·손까지 옷 색이 됨 (2026-11-26 초록 목)
    let body = null;
    if (pixelOK) { try { body = tintImg(oi, L.clothC, 'blue'); } catch (e) { pixelOK = false; } }
    if (!body) {
      const cn = outFile(L) + '_cloth', cs = pstate(cn);
      if (cs === 'wait') return null;
      body = cs === 'ok' ? clothTint(oi, pload(cn), L.clothC) : oi;   // 옷감 층이 없으면 원래(파란) 옷 그대로
    }
    const c = document.createElement('canvas'); c.width = 420; c.height = 580; const g = c.getContext('2d');
    // 층·위치는 acccompose.js (조합 콘솔에서 맞춘 art/acc/layout.json): 몸통(목 포함) → (뒷머리) → 얼굴 → 앞머리/머리
    const hn = hairFile(L);
    AccCompose.draw(g, { body, face: fi, hairBack: hb && safeTint(hb, L.hairC, 'gray'), hairFront: hf && safeTint(hf, L.hairC, 'gray'), hair: hi && safeTint(hi, L.hairC, 'gray') },
      { face: key, body: outFile(L), hair: hn, hairBack: hn + '_back', hairFront: hn + '_front' });
    return (L._art[key] = c);
  }
  // 색 바꾸기: 픽셀을 읽어 바꾸는 게 기본이지만, 파일로 열었을 때(file://)처럼 브라우저가 픽셀 읽기를 막으면(SecurityError)
  //  합성 모드(multiply)로 칠한다 — 픽셀을 읽지 않으니 어디서나 된다 (2026-11-26: 사고 화면에 사람이 안 뜨던 것)
  let pixelOK = true;
  //  회색 그림(밝기 L) × 색 × 2 ≈ tintImg 의 색 × L/0.45~0.5 (곱하기만 하면 절반 밝기라 한 번 더 더한다)
  function mulCol(im, col) {
    const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, t = document.createElement('canvas'); t.width = w; t.height = h; const g = t.getContext('2d');
    g.drawImage(im, 0, 0); g.globalCompositeOperation = 'multiply'; g.fillStyle = col; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(im, 0, 0);
    const o = document.createElement('canvas'); o.width = w; o.height = h; const og = o.getContext('2d'); og.drawImage(t, 0, 0); og.globalCompositeOperation = 'lighter'; og.drawImage(t, 0, 0);
    return o;
  }
  function safeTint(im, col, mode) {
    if (pixelOK) { try { return tintImg(im, col, mode); } catch (e) { pixelOK = false; } }
    return mulCol(im, col);   // 머리카락(회색 그림 전체)
  }
  // 옷: 원래 몸통 위에 물들인 옷감 층을 덮는다 (살·흰 끈·셔츠는 그대로)
  function clothTint(im, ci, col) {
    const o = document.createElement('canvas'); o.width = im.naturalWidth; o.height = im.naturalHeight; const g = o.getContext('2d');
    g.drawImage(im, 0, 0); g.drawImage(mulCol(ci, col), 0, 0); return o;
  }
  A.preload = L => { for (const m of ['n', 'a', 's']) pload(L.face.id.replace(/^f([mf])(\d)$/, 'face_$1$2') + '_' + m); pload(hairFile(L)); pload(outFile(L)); pload(outFile(L) + '_cloth'); if (L.sex === 'f') { pload(hairFile(L) + '_back'); pload(hairFile(L) + '_front'); } };

  /* ---------- 사람 (420×580, 상반신) ---------- */
  function drawPerson(g, L, mood, t, talking) {
    const W = 420, H = 580, cx = 210, hy = 196, F = L.face;
    g.clearRect(0, 0, W, H);
    // 픽셀아트 부품이 다 있으면 그걸로 (없으면 아래 코드 그림)
    const pa = A.noArt ? null : artPerson(L, mood);
    if (pa) {
      const bob = Math.sin(t * (mood === 'angry' ? 3.2 : 1.8)) * (mood === 'angry' ? 4 : 3);
      g.save(); g.translate(0, bob); if (mood === 'hurt') { g.translate(cx, H); g.rotate(-0.04); g.translate(-cx, -H); }
      g.drawImage(pa, 0, 0);
      if (L.shades) { g.fillStyle = '#111316'; g.fillRect(cx - 62, 150, 52, 22); g.fillRect(cx + 10, 150, 52, 22); g.fillRect(cx - 12, 156, 24, 6); }
      g.restore(); return;
    }
    // 그림 부품을 아직 읽는 중이면 예전 코드 그림을 잠깐 보여 주지 말고 비워 둔 채 기다린다 (최대 2.5초)
    if (!A.noArt && artLoading(L, mood)) { L._w0 = L._w0 || performance.now(); if (performance.now() - L._w0 < 2500) return; }
    const layers = [L.outfit.id, L.face.id, L.hair.id].map(art);
    if (layers.every(Boolean)) { for (const im of layers) g.drawImage(im, 0, 0, W, H); return; }
    const bob = Math.sin(t * (mood === 'angry' ? 3.2 : 1.8)) * (mood === 'angry' ? 4 : 3) + (mood === 'hurt' ? Math.sin(t * 7) * 1.2 : 0);
    g.save(); g.translate(0, bob);
    if (mood === 'hurt') { g.translate(cx, H); g.rotate(-0.05); g.translate(-cx, -H); }
    g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = OUT; g.lineWidth = 4;
    const hc = L.hairC, st = L.hair.style;
    // ① 뒷머리
    g.fillStyle = hc;
    if (st === 'long') { rr(g, cx - F.w - 14, hy - 40, (F.w + 14) * 2, 230, 56); g.fill(); g.stroke(); }
    if (st === 'wave') { g.beginPath(); for (let i = 0; i <= 12; i++) { const a = Math.PI + i / 12 * Math.PI, r = F.w + 22 + Math.sin(i * 2.1) * 6; g.lineTo(cx + Math.cos(a) * r, hy + 10 - Math.sin(a) * -r * 0.9); } g.lineTo(cx + F.w + 26, hy + 170); for (let i = 0; i <= 8; i++) g.lineTo(cx + F.w + 26 - i * (F.w + 26) * 2 / 8, hy + 170 + Math.sin(i * 1.7) * 12); g.closePath(); g.fill(); g.stroke(); }
    if (st === 'pony') { g.beginPath(); g.ellipse(cx + F.w + 6, hy + 30, 22, 70, -0.25, 0, 7); g.fill(); g.stroke(); }
    if (st === 'bob') { rr(g, cx - F.w - 12, hy - 50, (F.w + 12) * 2, 150, 40); g.fill(); g.stroke(); }
    // ② 옷 (몸통)
    drawOutfit(g, L, cx, H, hy);
    // ③ 목·얼굴
    g.strokeStyle = OUT; g.lineWidth = 4; g.fillStyle = L.skin;
    g.fillRect(cx - 24, hy + F.h - 20, 48, 52); g.strokeRect(cx - 24, hy + F.h - 20, 48, 52);
    faceShape(g, F, cx, hy); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(cx - F.w + 2, hy + 12, 11, 17, 0, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.ellipse(cx + F.w - 2, hy + 12, 11, 17, 0, 0, 7); g.fill(); g.stroke();
    if (F.stubble) { g.fillStyle = 'rgba(60,50,45,.18)'; g.beginPath(); g.ellipse(cx, hy + F.h * 0.55, F.w * 0.78, F.h * 0.35, 0, 0, Math.PI); g.fill(); }
    // ④ 앞머리
    drawFrontHair(g, L, cx, hy);
    // ⑤ 눈썹·눈·코·입 (표정)
    drawFeatures(g, L, mood, cx, hy, t, talking);
    g.restore();
  }
  function faceShape(g, F, cx, hy) {
    const w = F.w, h = F.h;
    g.beginPath();
    if (F.shape === 'square') { g.moveTo(cx - w, hy - h * 0.6); g.quadraticCurveTo(cx - w, hy - h, cx, hy - h); g.quadraticCurveTo(cx + w, hy - h, cx + w, hy - h * 0.6); g.lineTo(cx + w * 0.96, hy + h * 0.45); g.quadraticCurveTo(cx + w * 0.8, hy + h * 0.92, cx, hy + h * 0.95); g.quadraticCurveTo(cx - w * 0.8, hy + h * 0.92, cx - w * 0.96, hy + h * 0.45); g.closePath(); }
    else if (F.shape === 'heart') { g.moveTo(cx - w, hy - h * 0.3); g.quadraticCurveTo(cx - w, hy - h, cx, hy - h); g.quadraticCurveTo(cx + w, hy - h, cx + w, hy - h * 0.3); g.quadraticCurveTo(cx + w * 0.9, hy + h * 0.5, cx, hy + h); g.quadraticCurveTo(cx - w * 0.9, hy + h * 0.5, cx - w, hy - h * 0.3); g.closePath(); }
    else g.ellipse(cx, hy, w, h, 0, 0, 7);
  }
  function drawFrontHair(g, L, cx, hy) {
    const F = L.face, w = F.w, h = F.h, st = L.hair.style;
    g.fillStyle = L.hairC; g.strokeStyle = OUT; g.lineWidth = 4;
    g.beginPath();
    if (st === 'buzz') { g.globalAlpha = 0.9; g.ellipse(cx, hy - h * 0.45, w * 0.98, h * 0.58, 0, Math.PI * 1.02, Math.PI * 1.98); g.closePath(); g.fill(); g.globalAlpha = 1; g.stroke(); return; }
    if (st === 'short') { g.moveTo(cx - w - 2, hy - 6); g.quadraticCurveTo(cx - w - 8, hy - h - 18, cx, hy - h - 14); g.quadraticCurveTo(cx + w + 8, hy - h - 18, cx + w + 2, hy - 6); for (let i = 0; i <= 6; i++) g.lineTo(cx + w - i * w * 2 / 6, hy - h * 0.55 + (i % 2 ? 10 : 0)); }
    else if (st === 'part') { g.moveTo(cx - w - 4, hy); g.quadraticCurveTo(cx - w - 6, hy - h - 20, cx - 10, hy - h - 16); g.quadraticCurveTo(cx + w + 10, hy - h - 12, cx + w + 4, hy - 4); g.quadraticCurveTo(cx + 20, hy - h * 0.5, cx - 10, hy - h * 0.7); g.quadraticCurveTo(cx - w * 0.6, hy - h * 0.4, cx - w - 4, hy); }
    else if (st === 'perm') { for (let i = 0; i <= 14; i++) { const a = Math.PI + i / 14 * Math.PI, r = w + 14 + (i % 2 ? 8 : 0); g.lineTo(cx + Math.cos(a) * r, hy - h * 0.25 + Math.sin(a) * (h * 0.9 + (i % 2 ? 8 : 0))); } for (let i = 0; i <= 7; i++) g.lineTo(cx + w - i * w * 2 / 7, hy - h * 0.5 + (i % 2 ? 12 : 0)); }
    else if (st === 'long' || st === 'wave') { g.moveTo(cx - w - 8, hy + 60); g.quadraticCurveTo(cx - w - 14, hy - h - 20, cx, hy - h - 12); g.quadraticCurveTo(cx + w + 14, hy - h - 20, cx + w + 8, hy + 60); g.lineTo(cx + w - 10, hy + 40); g.quadraticCurveTo(cx + w - 6, hy - h * 0.4, cx + 6, hy - h * 0.72); g.quadraticCurveTo(cx - w + 6, hy - h * 0.4, cx - w + 10, hy + 40); }
    else if (st === 'bob') { g.moveTo(cx - w - 10, hy + 46); g.quadraticCurveTo(cx - w - 14, hy - h - 18, cx, hy - h - 12); g.quadraticCurveTo(cx + w + 14, hy - h - 18, cx + w + 10, hy + 46); g.lineTo(cx + w - 8, hy + 36); g.lineTo(cx + w - 8, hy - h * 0.45); for (let i = 0; i <= 6; i++) g.lineTo(cx + w - 8 - i * (w - 8) * 2 / 6, hy - h * 0.45 + (i % 2 ? 6 : 0)); g.lineTo(cx - w + 8, hy + 36); }
    else if (st === 'pony') { g.moveTo(cx - w - 4, hy - 4); g.quadraticCurveTo(cx - w - 8, hy - h - 16, cx, hy - h - 12); g.quadraticCurveTo(cx + w + 8, hy - h - 16, cx + w + 4, hy - 4); g.quadraticCurveTo(cx + w * 0.4, hy - h * 0.7, cx - 4, hy - h * 0.68); g.quadraticCurveTo(cx - w * 0.6, hy - h * 0.62, cx - w - 4, hy - 4); }
    g.closePath(); g.fill(); g.stroke();
    if (st === 'pony') { g.fillStyle = L.clothC2; g.beginPath(); g.arc(cx + w * 0.62, hy - h * 0.86, 9, 0, 7); g.fill(); }
  }
  function drawFeatures(g, L, mood, cx, hy, t, talking) {
    const F = L.face, ey = hy + 4, ex = F.w * 0.42, browC = shade(L.hairC, 0.9);
    // 눈썹 (표정의 핵심)
    g.strokeStyle = browC; g.lineWidth = F.brow; g.lineCap = 'round';
    const by = ey - 24, inn = { angry: 10, sorry: -9, calm: 0, hurt: -7, smug: 0 }[mood];
    g.beginPath();
    if (mood === 'smug') { g.moveTo(cx - ex - 16, by); g.lineTo(cx - ex + 14, by + 4); g.moveTo(cx + ex - 14, by - 6); g.quadraticCurveTo(cx + ex, by - 14, cx + ex + 18, by - 6); }
    else { g.moveTo(cx - ex - 16, by - inn * 0.2); g.lineTo(cx - ex + 14, by + inn); g.moveTo(cx + ex + 16, by - inn * 0.2); g.lineTo(cx + ex - 14, by + inn); }
    g.stroke();
    // 눈
    const blink = (t % 3.7) < 0.12;
    g.fillStyle = '#231c1a'; g.strokeStyle = '#231c1a'; g.lineWidth = 4;
    const eyeAt = (x, side) => {
      if (L.shades) return;
      if (blink || (mood === 'hurt' && side > 0)) { g.beginPath(); g.moveTo(x - 9, ey); g.quadraticCurveTo(x, ey + (mood === 'hurt' ? -4 : 3), x + 9, ey); g.stroke(); return; }
      const ry = F.eye === 'narrow' ? 4.5 : F.eye === 'dot' ? 5.5 : F.eye === 'almond' ? 7 : 9, rx = F.eye === 'dot' ? 5.5 : 7.5;
      const sq = mood === 'angry' ? 0.6 : mood === 'smug' ? 0.7 : 1;
      g.beginPath(); g.ellipse(x, ey, rx, ry * sq, 0, 0, 7); g.fill();
      if (F.eye !== 'dot') { g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 2, ey - 3 * sq, 2.2, 0, 7); g.fill(); g.fillStyle = '#231c1a'; }
      if (F.lash) { g.lineWidth = 2.5; g.beginPath(); g.moveTo(x + side * 8, ey - ry * sq + 1); g.lineTo(x + side * 13, ey - ry * sq - 4); g.stroke(); g.lineWidth = 4; }
    };
    eyeAt(cx - ex, -1); eyeAt(cx + ex, 1);
    if (L.shades) { g.fillStyle = '#111316'; rr(g, cx - ex - 22, ey - 13, 42, 24, 8); g.fill(); rr(g, cx + ex - 20, ey - 13, 42, 24, 8); g.fill(); g.fillRect(cx - 2, ey - 6, 4, 4); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(cx - ex - 14, ey - 9, 10, 4); g.fillRect(cx + ex - 12, ey - 9, 10, 4); }
    if (L.glasses) { g.strokeStyle = '#2a2a2e'; g.lineWidth = 3.5; rr(g, cx - ex - 19, ey - 15, 38, 29, 9); g.stroke(); rr(g, cx + ex - 19, ey - 15, 38, 29, 9); g.stroke(); g.beginPath(); g.moveTo(cx - ex + 19, ey - 2); g.lineTo(cx + ex - 19, ey - 2); g.stroke(); }
    // 볼 (화나면 붉게)
    g.fillStyle = mood === 'angry' ? 'rgba(230,70,60,.35)' : 'rgba(240,120,110,.22)';
    g.beginPath(); g.ellipse(cx - ex - 8, ey + 26, 14, 8, 0, 0, 7); g.ellipse(cx + ex + 8, ey + 26, 14, 8, 0, 0, 7); g.fill();
    // 코
    g.strokeStyle = 'rgba(120,70,50,.6)'; g.lineWidth = 3; g.beginPath();
    if (F.nose === 'wide') { g.moveTo(cx - 9, ey + 26); g.quadraticCurveTo(cx, ey + 32, cx + 9, ey + 26); }
    else if (F.nose === 'long') { g.moveTo(cx - 2, ey + 6); g.lineTo(cx + 4, ey + 26); g.lineTo(cx - 4, ey + 28); }
    else { g.moveTo(cx - 2, ey + 16); g.quadraticCurveTo(cx + 6, ey + 26, cx - 4, ey + 29); }
    g.stroke();
    // 입
    const my = ey + 46, open = talking ? Math.abs(Math.sin(t * 15)) : 0;
    g.lineWidth = 4; g.strokeStyle = L.sex === 'f' ? '#b0484a' : '#7a3a32'; g.fillStyle = '#6a2226';
    g.beginPath();
    if (mood === 'angry') { g.ellipse(cx, my + 2, 15, 5 + open * 10, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(cx - 10, my - 3, 20, 3); }
    else if (mood === 'hurt') { g.moveTo(cx - 16, my + 2); g.lineTo(cx + 16, my - 2); g.stroke(); g.fillStyle = '#fff'; g.fillRect(cx - 11, my - 2, 22, 4); }
    else if (mood === 'smug') { g.moveTo(cx - 14, my); g.quadraticCurveTo(cx + 4, my + 6, cx + 18, my - 8); g.stroke(); }
    else if (open > 0.2) { g.ellipse(cx, my, 12, 3 + open * 8, 0, 0, 7); g.fill(); }
    else if (mood === 'sorry') { g.moveTo(cx - 12, my + 4); g.quadraticCurveTo(cx, my - 4, cx + 12, my + 4); g.stroke(); }
    else { g.moveTo(cx - 13, my); g.lineTo(cx + 13, my); g.stroke(); }
    // 덤: 점·흉터·땀·핏대·반창고
    if (F.mole) { g.fillStyle = '#4a3026'; g.beginPath(); g.arc(cx + ex + 14, ey + 36, 3, 0, 7); g.fill(); }
    if (L.scar) { g.strokeStyle = 'rgba(150,60,60,.7)'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx - ex - 18, ey + 14); g.lineTo(cx - ex + 2, ey + 34); g.moveTo(cx - ex - 14, ey + 20); g.lineTo(cx - ex - 6, ey + 18); g.stroke(); }
    if (mood === 'sorry') { const s = (t * 0.7) % 1; g.fillStyle = 'rgba(120,190,255,.85)'; g.beginPath(); const sx = cx + L.face.w - 6, sy = hy - 30 + s * 30; g.moveTo(sx, sy - 12); g.quadraticCurveTo(sx + 9, sy + 2, sx, sy + 6); g.quadraticCurveTo(sx - 9, sy + 2, sx, sy - 12); g.fill(); }
    if (mood === 'angry') { const k = 1 + Math.sin(t * 6) * 0.08; g.save(); g.translate(cx + L.face.w * 0.55, hy - L.face.h * 0.62); g.scale(k, k); g.strokeStyle = '#d02a2a'; g.lineWidth = 4; for (const [a, b] of [[[-10, -2], [-3, -3]], [[2, -10], [3, -3]], [[10, 2], [3, 3]], [[-2, 10], [-3, 3]]]) { g.beginPath(); g.moveTo(...a); g.quadraticCurveTo(0, 0, ...b); g.stroke(); } g.restore(); }
    if (mood === 'hurt') { g.save(); g.translate(cx - L.face.w * 0.35, hy - L.face.h * 0.55); g.rotate(-0.5); g.fillStyle = '#f2d6a8'; g.strokeStyle = OUT; g.lineWidth = 2; rr(g, -22, -8, 44, 16, 5); g.fill(); g.stroke(); g.strokeStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.moveTo(-6, -8); g.lineTo(-6, 8); g.moveTo(6, -8); g.lineTo(6, 8); g.stroke(); g.restore(); }
  }
  function drawOutfit(g, L, cx, H, hy) {
    const c = L.clothC, c2 = L.clothC2, top = hy + L.face.h + 22, k = L.outfit.kind;
    g.strokeStyle = OUT; g.lineWidth = 4;
    const torso = (col, w = 150, sh = 40) => { g.fillStyle = col; g.beginPath(); g.moveTo(cx - w, H + 10); g.lineTo(cx - w, top + sh + 30); g.quadraticCurveTo(cx - w, top + 6, cx - w + sh, top); g.lineTo(cx + w - sh, top); g.quadraticCurveTo(cx + w, top + 6, cx + w, top + sh + 30); g.lineTo(cx + w, H + 10); g.closePath(); g.fill(); g.stroke(); };
    if (k === 'hoodie') {
      g.fillStyle = shade(c, 0.82); g.beginPath(); g.ellipse(cx, top + 6, 96, 40, 0, Math.PI, 0); g.fill(); g.stroke();   // 뒤로 넘긴 모자
      torso(c);
      g.strokeStyle = shade(c, 0.6); g.beginPath(); g.moveTo(cx - 20, top + 10); g.lineTo(cx - 24, top + 90); g.moveTo(cx + 20, top + 10); g.lineTo(cx + 24, top + 90); g.stroke();
      g.fillStyle = '#eee'; g.beginPath(); g.arc(cx - 24, top + 92, 4, 0, 7); g.arc(cx + 24, top + 92, 4, 0, 7); g.fill();
      g.strokeStyle = shade(c, 0.65); g.beginPath(); g.moveTo(cx - 80, H - 60); g.lineTo(cx - 60, H - 130); g.lineTo(cx + 60, H - 130); g.lineTo(cx + 80, H - 60); g.stroke();
    } else if (k === 'jumper') {
      torso(c, 158, 44);
      g.strokeStyle = shade(c, 0.7); g.lineWidth = 3; for (let y = top + 50; y < H; y += 42) { g.beginPath(); g.moveTo(cx - 150, y); g.quadraticCurveTo(cx, y + 10, cx + 150, y); g.stroke(); }
      g.fillStyle = shade(c, 0.85); g.strokeStyle = OUT; g.lineWidth = 4; rr(g, cx - 40, top - 16, 80, 34, 10); g.fill(); g.stroke();   // 목 깃
      g.strokeStyle = '#c8c8cc'; g.lineWidth = 4; g.beginPath(); g.moveTo(cx, top + 18); g.lineTo(cx, H); g.stroke();
      if (L.chain) { g.strokeStyle = '#e8c04a'; g.lineWidth = 5; g.beginPath(); g.moveTo(cx - 30, top + 10); g.quadraticCurveTo(cx, top + 60, cx + 30, top + 10); g.stroke(); }
    } else if (k === 'suit') {
      torso(c, 152, 42);
      g.fillStyle = '#f4f4f6'; g.beginPath(); g.moveTo(cx - 34, top); g.lineTo(cx, top + 120); g.lineTo(cx + 34, top); g.closePath(); g.fill();
      g.fillStyle = c2; g.beginPath(); g.moveTo(cx - 9, top + 8); g.lineTo(cx + 9, top + 8); g.lineTo(cx + 13, top + 96); g.lineTo(cx, top + 112); g.lineTo(cx - 13, top + 96); g.closePath(); g.fill();
      g.strokeStyle = shade(c, 0.6); g.lineWidth = 4; g.beginPath(); g.moveTo(cx - 34, top); g.lineTo(cx - 64, top + 70); g.lineTo(cx, top + 150); g.lineTo(cx + 64, top + 70); g.lineTo(cx + 34, top); g.stroke();
    } else if (k === 'dress') {
      g.fillStyle = L.skin; g.beginPath(); g.ellipse(cx, top + 14, 120, 34, 0, Math.PI, 0); g.fill();   // 어깨 살짝
      g.fillStyle = c; g.beginPath(); g.moveTo(cx - 150, H + 10); g.lineTo(cx - 140, top + 50); g.quadraticCurveTo(cx - 120, top + 14, cx - 70, top + 14); g.quadraticCurveTo(cx, top + 70, cx + 70, top + 14); g.quadraticCurveTo(cx + 120, top + 14, cx + 140, top + 50); g.lineTo(cx + 150, H + 10); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = shade(c, 0.75); for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(cx - 90 + i * 30, top + 120 + (i % 2) * 40, 5, 0, 7); g.fill(); }
      g.fillStyle = c2; g.beginPath(); g.ellipse(cx, top + 60, 14, 9, 0, 0, 7); g.fill();
    } else if (k === 'cardigan') {
      torso('#f2f0ea');
      g.fillStyle = c; g.beginPath(); g.moveTo(cx - 150, H + 10); g.lineTo(cx - 150, top + 70); g.quadraticCurveTo(cx - 150, top + 6, cx - 100, top); g.lineTo(cx - 34, top); g.lineTo(cx - 10, top + 150); g.lineTo(cx - 10, H + 10); g.closePath(); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(cx + 150, H + 10); g.lineTo(cx + 150, top + 70); g.quadraticCurveTo(cx + 150, top + 6, cx + 100, top); g.lineTo(cx + 34, top); g.lineTo(cx + 10, top + 150); g.lineTo(cx + 10, H + 10); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = shade(c, 0.7); for (let y = top + 170; y < H; y += 40) { g.beginPath(); g.arc(cx - 20, y, 5, 0, 7); g.fill(); }
    } else {   // tshirt
      torso(c);
      g.strokeStyle = shade(c, 0.7); g.beginPath(); g.ellipse(cx, top + 4, 38, 16, 0, 0, Math.PI); g.stroke();
      g.fillStyle = c2; rr(g, cx - 34, top + 80, 68, 40, 8); g.fill();
    }
  }

  /* ================= 사고 현장 배경 (960×720) ================= */
  const sevOf = a => { const c = (a.cost || 0) / (a.car && a.car.color === 0x222226 ? 1.6 : 1); return c < 90000 ? 0 : c < 200000 ? 1 : 2; };
  const SEV = [{ id: 'minor', name: '경미한 사고', ic: '🩹', col: '#e8c04a' }, { id: 'mid', name: '중간 사고', ic: '💥', col: '#ff9a3a' }, { id: 'big', name: '대형 사고', ic: '🚨', col: '#ff4a3a' }];
  function seeded(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 10000) / 10000; }; }
  // 🎨 GPT 픽셀아트 사고 현장 (art/bg/bg_acc_*, 2026-11-26) — 차 사고 규모 3단계 × 낮/밤 + 보행자 사고 낮/밤
  //  그림이 아직 안 왔거나 없으면 아래 drawScene(코드 그림)으로, 그림이 오면 다시 그린다
  const bgImg = {};
  const isNight = () => { const h = Game.D.time / 60; return h >= 19.5 || h < 6; };
  //  차 종류별 (game.js 의 carName): 승용차 = car(흰 세단) · 택시 · SUV · 트럭 · 버스 · 수입 세단 — 그 그림이 없으면 승용차 그림
  const CAR_ART = { '택시': 'taxi', 'SUV': 'suv', '트럭': 'truck', '버스': 'bus', '수입 세단': 'lux' };
  const accBgNames = (a, sev) => {
    if (a.kind === 'ped') return ['bg_acc_ped' + (isNight() ? '_n' : '')];
    const s = sev + (isNight() ? 'n' : ''), t = CAR_ART[a.carName];
    return t ? ['bg_acc_' + t + '_' + s, 'bg_acc_car_' + s] : ['bg_acc_car_' + s];
  };
  function bgLoad(n) { let im = bgImg[n]; if (!im) { im = bgImg[n] = new Image(); im.src = 'art/bg/' + n + '.' + (window.ART_EXT || 'png'); } return im; }
  function drawSceneArt(g, a, im) {
    const W = 960, H = 720, D = Game.D, h = D.time / 60, rnd = seeded(Math.round(a.x * 31 + a.z * 17) + 7);
    g.imageSmoothingEnabled = false; g.drawImage(im, 0, 0, W, H); g.imageSmoothingEnabled = true;
    if (!isNight() && h >= 17) { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(255,120,60,.28)'); gr.addColorStop(1, 'rgba(80,40,90,.22)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); }   // 해 질 녘
    if (D.weather === 'rain') {
      g.fillStyle = 'rgba(20,30,50,.25)'; g.fillRect(0, 0, W, H);
      g.strokeStyle = 'rgba(190,210,240,.45)'; g.lineWidth = 2; g.beginPath();
      for (let i = 0; i < 140; i++) { const x = rnd() * W, y = rnd() * H; g.moveTo(x, y); g.lineTo(x - 6, y + 22); } g.stroke();
    }
    if (D.weather === 'snow') { g.fillStyle = 'rgba(255,255,255,.85)'; for (let i = 0; i < 160; i++) { g.beginPath(); g.arc(rnd() * W, rnd() * H, 1 + rnd() * 2.5, 0, 7); g.fill(); } }
  }
  function paintWait(g) { const gr = g.createLinearGradient(0, 0, 0, 720); gr.addColorStop(0, '#2a3442'); gr.addColorStop(1, '#141a22'); g.fillStyle = gr; g.fillRect(0, 0, 960, 720); }
  // 사고가 나서 상대가 걸어오는 동안 배경·인물 그림을 미리 읽어 둔다 (game.js 사고 처리 루프에서 부른다)
  A.prefetch = a => { if (!a || a._pf) return; a._pf = 1; if (!a.look) a.look = makeLook(a); A.preload(a.look); const sev = a.kind === 'ped' ? Math.min(2, sevOf(a)) : sevOf(a); accBgNames(a, sev).forEach(bgLoad); };
  function paintBg(a, sev) {
    const g = el.bg.getContext('2d'), list = accBgNames(a, sev).map(bgLoad);
    // 앞에서부터: 다 읽은 그림이면 그걸로 · 아직 읽는 중이면 다 읽은 뒤 다시 · 없는 그림(읽기 실패)이면 다음 후보
    for (let i = 0; i < list.length; i++) {
      const im = list[i];
      if (im.complete && im.naturalWidth) { drawSceneArt(g, a, im); return; }
      if (!im.complete) {
        const retry = () => { if (cur && cur.a === a) paintBg(a, sev); };
        im.addEventListener('load', retry, { once: true }); im.addEventListener('error', retry, { once: true });
        // 잠깐(2.5초)은 빈 배경으로 기다린다 — 다른 그림(승용차·예전 코드 그림)이 먼저 번쩍 보이지 않게
        cur.bgT0 = cur.bgT0 || performance.now();
        if (performance.now() - cur.bgT0 < 2500) { paintWait(g); if (!cur.bgTO) cur.bgTO = setTimeout(retry, 2600); return; }
        const fb = list.slice(i + 1).find(x => x.complete && x.naturalWidth);   // 너무 오래 걸리면 다음 후보(승용차)로
        if (fb) { drawSceneArt(g, a, fb); return; }
        break;
      }
    }
    drawScene(g, a, sev);   // 그림이 하나도 없으면(또는 읽는 중) 예전 코드 그림
    { // 픽셀아트 인물과 어울리게 배경도 도트 느낌으로 (1/3 로 줄였다가 그대로 키움)
      const bg = el.bg, sm = document.createElement('canvas'); sm.width = 320; sm.height = 240;
      const sg = sm.getContext('2d'); sg.imageSmoothingQuality = 'high'; sg.drawImage(bg, 0, 0, 320, 240);
      g.imageSmoothingEnabled = false; g.drawImage(sm, 0, 0, 960, 720); g.imageSmoothingEnabled = true;
    }
  }
  setTimeout(() => { for (const n of ['bg_acc_car_0', 'bg_acc_car_1', 'bg_acc_car_2', 'bg_acc_car_0n', 'bg_acc_car_1n', 'bg_acc_car_2n', 'bg_acc_ped', 'bg_acc_ped_n']) bgLoad(n); }, 4000);   // 첫 사고 때 바로 뜨게
  function drawScene(g, a, sev) {
    const W = 960, H = 720, D = Game.D, h = D.time / 60, rnd = seeded(Math.round(a.x * 31 + a.z * 17) + 7);
    const night = h >= 19.5 || h < 6, dusk = !night && h >= 17;
    // 하늘
    const sky = g.createLinearGradient(0, 0, 0, 270);
    if (night) { sky.addColorStop(0, '#0a1020'); sky.addColorStop(1, '#1c2440'); } else if (dusk) { sky.addColorStop(0, '#3a3a6a'); sky.addColorStop(0.6, '#c86a4a'); sky.addColorStop(1, '#f0a85a'); } else { sky.addColorStop(0, '#6aa8e0'); sky.addColorStop(1, '#bfe0f4'); }
    g.fillStyle = sky; g.fillRect(0, 0, W, 400);
    if (night) { g.fillStyle = '#fff'; for (let i = 0; i < 40; i++) { g.globalAlpha = 0.3 + rnd() * 0.6; g.fillRect(rnd() * W, rnd() * 200, 2, 2); } g.globalAlpha = 1; }
    g.save(); g.translate(0, -120);   // 아래 1/4 은 대화창이 덮으니 장면을 위로
    // 건물 실루엣
    for (let x = -20; x < W; ) {
      const bw = 70 + rnd() * 110, bh = 120 + rnd() * 200, col = night ? '#141a28' : dusk ? '#4a3a4a' : ['#8a96a8', '#9aa4b2', '#7e8a9c', '#a8a49a'][Math.floor(rnd() * 4)];
      g.fillStyle = col; g.fillRect(x, 380 - bh, bw, bh);
      g.fillStyle = night ? 'rgba(255,220,140,.75)' : 'rgba(255,255,255,.28)';
      for (let wy = 380 - bh + 14; wy < 360; wy += 22) for (let wx = x + 10; wx < x + bw - 14; wx += 20) if (rnd() < (night ? 0.45 : 0.8)) g.fillRect(wx, wy, 10, 12);
      x += bw + 6;
    }
    // 보도·연석·차도
    g.fillStyle = night ? '#3a3e46' : '#b8b4aa'; g.fillRect(0, 380, W, 56);
    g.fillStyle = night ? '#5a5e66' : '#d8d4ca'; g.fillRect(0, 432, W, 8);
    const road = g.createLinearGradient(0, 440, 0, H); road.addColorStop(0, night ? '#22252c' : '#4a4e56'); road.addColorStop(1, night ? '#16181e' : '#34373e');
    g.fillStyle = road; g.fillRect(0, 440, W, H - 440 + 130);
    if (a.kind === 'ped') { g.fillStyle = 'rgba(240,240,240,.85)'; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(60 + i * 100, 470); g.lineTo(120 + i * 100, 470); g.lineTo(100 + i * 120 - 30, H); g.lineTo(40 + i * 120 - 30, H); g.closePath(); g.fill(); } }
    else { g.fillStyle = '#e8c04a'; g.fillRect(0, 560, W, 5); g.fillRect(0, 570, W, 5); g.fillStyle = 'rgba(255,255,255,.75)'; for (let x = 20; x < W; x += 140) g.fillRect(x, 500, 70, 6); }
    if (D.weather === 'rain') { g.fillStyle = 'rgba(160,190,230,.12)'; for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(rnd() * W, 520 + rnd() * 180, 60 + rnd() * 80, 8, 0, 0, 7); g.fill(); } }
    // 가로등 (밤)
    if (night || dusk) for (const lx of [90, 860]) { g.fillStyle = '#2a2e36'; g.fillRect(lx, 220, 8, 220); g.fillRect(lx - 30, 220, 40, 6); const gl = g.createRadialGradient(lx - 26, 228, 4, lx - 26, 228, 200); gl.addColorStop(0, 'rgba(255,220,150,.55)'); gl.addColorStop(1, 'rgba(255,220,150,0)'); g.fillStyle = gl; g.fillRect(lx - 230, 30, 400, 420); }
    // 상대 차 (보행자 사고면 없음)
    if (a.kind !== 'ped') drawCar(g, a, sev, rnd);
    else drawPedStuff(g, sev, rnd);
    // 내 스쿠터 (경미하면 서 있고, 그 이상이면 넘어져 있음)
    drawScooter(g, a.kind === 'ped' ? 300 : 860, 600, sev >= 1 || a.kind === 'ped', sev, rnd);
    // 파편·유리
    const nShard = [6, 22, 48][sev];
    for (let i = 0; i < nShard; i++) { const x = 180 + rnd() * 600, y = 560 + rnd() * 150, s = 3 + rnd() * (sev + 2) * 3; g.fillStyle = rnd() < 0.5 ? 'rgba(200,230,255,.8)' : rnd() < 0.5 ? '#222' : '#c84a2a'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + s, y + s * 0.4); g.lineTo(x + s * 0.3, y + s); g.closePath(); g.fill(); }
    if (sev >= 2) { g.fillStyle = 'rgba(10,10,14,.55)'; g.beginPath(); g.ellipse(330, 640, 150, 26, 0.05, 0, 7); g.fill(); }   // 기름 웅덩이
    // 비상 삼각대·라바콘
    if (sev >= 1) triangle(g, 880, 620, night);
    if (sev >= 2) { cone(g, 60, 650); cone(g, 920, 690); }
    // 대형: 연기·경광등 빛
    if (sev >= 2) { for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(${night ? 90 : 150},${night ? 90 : 150},${night ? 100 : 160},${0.18 + rnd() * 0.15})`; g.beginPath(); g.arc(160 + rnd() * 80, 320 - i * 34 + rnd() * 20, 40 + i * 9, 0, 7); g.fill(); } }
    g.restore();
    if (night) { g.fillStyle = 'rgba(0,0,20,.18)'; g.fillRect(0, 0, W, H); }
    if (D.weather === 'snow') { g.fillStyle = 'rgba(255,255,255,.85)'; for (let i = 0; i < 160; i++) { g.beginPath(); g.arc(rnd() * W, rnd() * H, 1 + rnd() * 2.5, 0, 7); g.fill(); } }
  }
  function drawCar(g, a, sev, rnd) {
    const c = a.car || {}, big = a.carName === '버스' || a.carName === '트럭', col = '#' + ((c.color != null ? c.color : 0x8a96a8) >>> 0).toString(16).padStart(6, '0');
    const x0 = big ? -60 : 10, y0 = big ? 330 : 420, L = big ? 480 : 400, Hh = big ? 220 : 120, ground = 590;
    g.save();
    if (sev >= 2) { g.translate(x0 + L / 2, ground); g.rotate(-0.05); g.translate(-(x0 + L / 2), -ground); }
    // 그림자
    g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(x0 + L / 2, ground + 6, L * 0.52, 16, 0, 0, 7); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 3;
    // 차체
    g.fillStyle = col;
    if (big) { rr(g, x0, y0, L, Hh, 14); g.fill(); g.stroke(); g.fillStyle = 'rgba(180,210,240,.75)'; for (let i = 0; i < 5; i++) { rr(g, x0 + 20 + i * 96, y0 + 22, 80, 64, 6); g.fill(); } }
    else {
      g.beginPath(); g.moveTo(x0, ground - 20); g.lineTo(x0 + 6, y0 + 60); g.quadraticCurveTo(x0 + 20, y0 + 44, x0 + 70, y0 + 40); g.lineTo(x0 + 120, y0 + 4); g.quadraticCurveTo(x0 + 200, y0 - 18, x0 + 290, y0 + 4); g.lineTo(x0 + 340, y0 + 40); g.quadraticCurveTo(x0 + L - 10, y0 + 44, x0 + L, y0 + 66); g.lineTo(x0 + L, ground - 20); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = 'rgba(170,205,235,.8)'; g.beginPath(); g.moveTo(x0 + 132, y0 + 12); g.quadraticCurveTo(x0 + 200, y0 - 6, x0 + 210, y0 + 10); g.lineTo(x0 + 210, y0 + 40); g.lineTo(x0 + 92, y0 + 40); g.closePath(); g.fill(); g.beginPath(); g.moveTo(x0 + 220, y0 + 10); g.quadraticCurveTo(x0 + 270, y0 + 2, x0 + 318, y0 + 40); g.lineTo(x0 + 220, y0 + 40); g.closePath(); g.fill();
      g.strokeStyle = shade(col, 0.6); g.beginPath(); g.moveTo(x0 + 214, y0 + 44); g.lineTo(x0 + 214, ground - 26); g.stroke();
      g.fillStyle = '#fff6c0'; rr(g, x0 + L - 24, y0 + 64, 20, 14, 4); g.fill(); g.fillStyle = '#d02a2a'; rr(g, x0 + 4, y0 + 66, 16, 14, 4); g.fill();
      if (a.carName === '택시') { g.fillStyle = '#f2c94a'; rr(g, x0 + 190, y0 - 34, 54, 18, 4); g.fill(); g.fillStyle = '#333'; g.font = 'bold 12px sans-serif'; g.fillText('TAXI', x0 + 202, y0 - 20); }
    }
    // 바퀴
    for (const wx of big ? [x0 + 90, x0 + L - 90] : [x0 + 84, x0 + L - 84]) { g.fillStyle = '#16161a'; g.beginPath(); g.arc(wx, ground - 18, big ? 38 : 32, 0, 7); g.fill(); g.fillStyle = '#8a8e96'; g.beginPath(); g.arc(wx, ground - 18, big ? 16 : 13, 0, 7); g.fill(); }
    // 부서진 곳 (규모만큼): 찌그러짐·긁힘·깨진 등·떨어진 범퍼
    const hx = x0 + L - 40, hy = big ? y0 + 140 : y0 + 80;
    g.strokeStyle = 'rgba(20,20,24,.7)'; g.lineWidth = 2.5;
    for (let i = 0; i < 3 + sev * 4; i++) { g.beginPath(); g.moveTo(hx - rnd() * 90, hy - 20 + rnd() * 50); g.lineTo(hx - rnd() * 90, hy - 20 + rnd() * 50); g.stroke(); }
    if (sev >= 1) { g.fillStyle = shade(col, 0.55); g.beginPath(); g.moveTo(hx - 80, hy - 10); g.quadraticCurveTo(hx - 40, hy + 26, hx + 10, hy - 6); g.quadraticCurveTo(hx - 30, hy + 6, hx - 80, hy - 10); g.fill(); g.fillStyle = 'rgba(200,230,255,.9)'; for (let i = 0; i < 6; i++) g.fillRect(hx + 8 + rnd() * 30, ground - 10 + rnd() * 20, 4, 3); }
    if (sev >= 2) { g.fillStyle = shade(col, 0.7); g.save(); g.translate(x0 + L - 10, ground - 34); g.rotate(0.5); rr(g, -10, 0, 90, 16, 5); g.fill(); g.restore(); g.fillStyle = shade(col, 0.5); g.beginPath(); g.moveTo(x0 + 300, y0 + 40); g.lineTo(x0 + 360, y0 + 10); g.lineTo(x0 + 400, y0 + 44); g.closePath(); g.fill(); }
    g.restore();
  }
  function drawPedStuff(g, sev, rnd) {
    // 떨어진 장바구니·물건
    g.fillStyle = '#e8e2d2'; g.save(); g.translate(260, 620); g.rotate(0.4); rr(g, -40, -30, 80, 60, 6); g.fill(); g.restore();
    for (let i = 0; i < 5 + sev * 3; i++) { g.fillStyle = pick(['#d84a3a', '#f0c84a', '#6ab04a', '#e8e8e8']); g.beginPath(); g.arc(200 + rnd() * 200, 600 + rnd() * 90, 8 + rnd() * 8, 0, 7); g.fill(); }
    if (sev >= 1) { const gl = g.createRadialGradient(0, 300, 10, 0, 300, 380); gl.addColorStop(0, 'rgba(255,60,60,.35)'); gl.addColorStop(1, 'rgba(255,60,60,0)'); g.fillStyle = gl; g.fillRect(0, 0, 400, 720); }
  }
  function drawScooter(g, x, y, down, sev, rnd) {
    g.save(); g.translate(x, y); if (down) g.rotate(-1.35);
    g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 3;
    g.fillStyle = '#16161a'; g.beginPath(); g.arc(-60, 0, 26, 0, 7); g.arc(70, 0, 26, 0, 7); g.fill();
    g.fillStyle = '#2ac1bc'; g.beginPath(); g.moveTo(-70, -20); g.quadraticCurveTo(-60, -70, 0, -66); g.lineTo(40, -40); g.lineTo(70, -30); g.lineTo(80, -10); g.lineTo(-40, -10); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#16161a'; rr(g, -50, -84, 70, 16, 6); g.fill();
    g.strokeStyle = '#3a3e46'; g.lineWidth = 6; g.beginPath(); g.moveTo(60, -30); g.lineTo(40, -110); g.lineTo(20, -116); g.stroke();
    g.fillStyle = '#f4f4f4'; g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 3; rr(g, -96, -150, 80, 66, 6); g.fill(); g.stroke(); g.fillStyle = '#ffa030'; g.fillRect(-96, -128, 80, 10);
    g.restore();
    if (down && sev >= 2) { g.fillStyle = '#f4f4f4'; g.save(); g.translate(x - 150, y + 40); g.rotate(0.6); rr(g, -34, -26, 68, 52, 6); g.fill(); g.restore(); g.fillStyle = 'rgba(180,90,40,.55)'; g.beginPath(); g.ellipse(x - 120, y + 70, 60, 12, 0, 0, 7); g.fill(); }
  }
  function triangle(g, x, y, night) { g.fillStyle = '#e83a2a'; g.beginPath(); g.moveTo(x, y - 46); g.lineTo(x + 30, y); g.lineTo(x - 30, y); g.closePath(); g.fill(); g.fillStyle = night ? '#ffeeaa' : '#fff'; g.beginPath(); g.moveTo(x, y - 30); g.lineTo(x + 17, y - 6); g.lineTo(x - 17, y - 6); g.closePath(); g.fill(); g.fillStyle = '#e83a2a'; g.beginPath(); g.moveTo(x, y - 22); g.lineTo(x + 10, y - 9); g.lineTo(x - 10, y - 9); g.closePath(); g.fill(); }
  function cone(g, x, y) { g.fillStyle = '#ff7a2a'; g.beginPath(); g.moveTo(x, y - 60); g.lineTo(x + 22, y); g.lineTo(x - 22, y); g.closePath(); g.fill(); g.fillStyle = '#fff'; g.fillRect(x - 12, y - 34, 24, 8); g.fillStyle = '#2a2a2a'; g.fillRect(x - 28, y, 56, 6); }

  /* ================= 화면 ================= */
  let el = null, cur = null, raf = 0, last = 0;
  function build() {
    if (el) return;
    const d = document.createElement('div'); d.id = 'acu';
    d.innerHTML = `<div class="rbox"><canvas class="abg" width="960" height="720"></canvas><canvas class="anpc" width="420" height="580"></canvas><canvas class="afx" width="960" height="720"></canvas>
      <div class="asign"></div>
      <div class="agauge"><div class="agl"><span class="me"></span><span class="ttl">과실 비율</span><span class="op"></span></div><div class="agb"><i></i><b></b></div><div class="agsev"></div><div class="agtip"></div></div>
      <div class="amy"></div>
      <div class="rdlg"><div class="rnm"></div><div class="abanner"></div><div class="rtx"></div><div class="rch"></div></div><div class="atip"></div></div>`;
    document.body.appendChild(d);
    el = { root: d, bg: d.querySelector('.abg'), npc: d.querySelector('.anpc'), fx: d.querySelector('.afx'), sign: d.querySelector('.asign'), gauge: d.querySelector('.agauge'), tip: d.querySelector('.agtip'), name: d.querySelector('.rnm'), text: d.querySelector('.rtx'), ch: d.querySelector('.rch'), btip: d.querySelector('.atip'), dlg: d.querySelector('.rdlg'), my: d.querySelector('.amy'), banner: d.querySelector('.abanner') };
    el.ch.addEventListener('click', e => {
      if (arg) {   // 🗣 설전 모드
        if (cur && cur.shown < cur.text.length) { skip(); return; }
        const c = e.target.closest('[data-ag]'), it = e.target.closest('[data-ai]');
        if (c) { const k = c.dataset.ag; if (k === 'next') arg.hooks.next(); else if (k === 'done') arg.hooks.done(); else arg.hooks.card(k); }
        else if (it && !it.classList.contains('off')) arg.hooks.item(it.dataset.ai);
        return;
      }
      const b = e.target.closest('[data-c]'); if (b) choose(+b.dataset.c);
    });
    el.dlg.addEventListener('click', e => { if (!e.target.closest('[data-c]')) skip(); });
    // 선택지 툴팁 (비활성 버튼에도 뜨게 — disabled 속성 대신 .off)
    el.ch.addEventListener('mousemove', e => {
      const b = e.target.closest('[data-tip]');
      if (!b) { el.btip.style.display = 'none'; return; }
      const r = el.root.querySelector('.rbox').getBoundingClientRect();
      el.btip.textContent = b.dataset.tip; el.btip.style.display = 'block';
      el.btip.style.left = (e.clientX - r.left + 14) + 'px'; el.btip.style.top = (e.clientY - r.top - 34) + 'px';
    });
    el.ch.addEventListener('mouseleave', () => { el.btip.style.display = 'none'; });
  }
  A.isOpen = () => !!cur;
  A.open = function (a) {
    build();
    if (!a.look) a.look = makeLook(a);
    const sev = a.kind === 'ped' ? Math.min(2, sevOf(a)) : sevOf(a), mood = moodOf(a);
    cur = { a, sev, mood, t: 0, text: '', shown: 0, choices: [], parts: [], spawnT: 0, fxs: [] };
    el.my.innerHTML = ''; el.my.className = 'amy'; el.banner.innerHTML = ''; el.root.classList.remove('arguing'); el.npc.style.transform = '';
    el.root.style.display = 'flex';
    A.preload(a.look);
    if (!A._layoutT || performance.now() - A._layoutT > 5000) { A._layoutT = performance.now(); AccCompose.load().then(() => { if (cur && cur.a.look) cur.a.look._art = null; }); }   // 조합 콘솔에서 바꾼 값 반영
    paintBg(a, sev);
    const S = SEV[sev];
    el.sign.innerHTML = `${a.kind === 'ped' ? '🚑 인명 사고' : '💥 교통사고'}<small>${a.kind === 'ped' ? '보행자' : a.carName} · ${fmtTime(Game.D.time)}</small>`;
    el.gauge.querySelector('.agsev').innerHTML = `<span style="background:${S.col}">${S.ic} ${S.name}</span>`;
    renderGauge();
    const L = a.look, who = a.thug ? `${a.thug.name.includes(a.thug.kind) ? a.thug.name : a.thug.kind + ' ' + a.thug.name}` : `${a.kind === 'ped' ? '보행자' : '상대 운전자'} ${L.name}${a.thug ? '' : ` <small>${L.outfit.job}</small>`}`;
    el.name.innerHTML = `${MOODTXT[mood]} ${who}`;
    el.root.style.setProperty('--rc', mood === 'angry' || mood === 'smug' ? '#c0392b' : mood === 'sorry' ? '#2a8a6a' : mood === 'hurt' ? '#b0602a' : '#4a6a8a');
    say(`"${a.line || '…'}"`, menu());
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
  };
  A.close = function () { if (el) { el.root.style.display = 'none'; el.btip.style.display = 'none'; } cur = null; if (raf) { cancelAnimationFrame(raf); raf = 0; } };
  function renderGauge() {
    const a = cur.a, u = a.u, m = Game.accAmounts(a);
    el.gauge.querySelector('.me').innerHTML = `나 <b>${u}</b>`;
    el.gauge.querySelector('.op').innerHTML = `<b>${10 - u}</b> 상대`;
    el.gauge.querySelector('.agb i').style.width = (u * 10) + '%';
    el.gauge.querySelector('.agb b').style.left = (u * 10) + '%';
    const share = m.share > 0 ? `내 부담 <b class="bad">${Math.round(faultShare(u) * 100)}% · ${won(m.share)}</b>` : m.share < 0 ? `상대 부담 → 내가 <b class="good">${won(-m.share)}</b> 받음` : '5:5 — 서로 비용 없음';
    const road = (() => { try { const ne = World.nearestEdge(a.x, a.z, 30); return ne && ne.e.name; } catch (e) { return ''; } })();
    el.tip.innerHTML = `<b>📋 사고 상황</b><ul>${a.why.map(w => `<li>${w}</li>`).join('')}</ul>
      <table><tr><td>상대</td><td>${a.kind === 'ped' ? '보행자' : a.carName}${a.look ? ' · ' + a.look.name : ''}</td></tr>
      <tr><td>${a.kind === 'ped' ? '치료비·위자료' : '상대 차 수리비'}</td><td>${won(a.cost)}</td></tr>${a.myCost ? `<tr><td>내 오토바이·치료비</td><td>${won(a.myCost)}</td></tr>` : ''}
      <tr><td>정산</td><td>${share}</td></tr><tr><td>장소·시각</td><td>${road || '은하시'} · ${fmtTime(Game.D.time)}</td></tr>
      <tr><td>규모</td><td>${SEV[cur.sev].ic} ${SEV[cur.sev].name}</td></tr></table>`;
  }
  function menu() {
    const a = cur.a, S = Game.S, m = Game.accAmounts(a), c = [];
    const up = Math.max(0, m.newPrem - m.prem);
    c.push({ label: '🛡 보험 처리', sub: m.share < 0 ? `상대 보험사 입금 +${won(-m.share)}` : `보험료 +${won(up)}/일`, tip: m.share > 0 ? `자기부담금 ${won(m.deduct)} · 보험료 ${won(m.prem)} → ${won(m.newPrem)}/일` : m.share < 0 ? '오늘 정산 때 입금 · 내 보험료 변동 없음' : '쌍방 과실 — 보험료 소폭 인상', run: () => Game.act('accIns') });
    const can = m.share <= 0 || S.money >= m.share;
    c.push({ label: '🤝 합의', sub: m.share > 0 ? `합의금 ${won(m.share)}` : m.share < 0 ? `합의금 +${won(-m.share)} 받음` : '서로 비용 없음', off: !can, tip: can ? (m.share > 0 ? '지금 바로 지급 · 보험료 변동 없음' : '지금 바로 정리') : '보유금이 부족하다.', run: () => Game.act('accDeal') });
    if (!a.argued && !a.thug) c.push({ label: '🗣 설전', sub: '대화를 통해 과실을 따져보자.', tip: '말싸움 3판 — 잘 받아치면 내 과실이 줄고, 헛짚으면 늘어난다', run: () => Game.act('accArgue') });
    if (a.thug && !a.duelDone) c.push({ label: '👊 맞짱', sub: '이판사판 자웅을 겨뤄보자!', tip: '이기면 과실 0 · 지면 과실 10', run: () => Game.act('accDuel') });
    return c;
  }
  function say(text, choices) { cur.text = text; cur.shown = 0; cur.choices = choices || []; el.text.textContent = ''; el.ch.innerHTML = ''; }
  function showChoices() {
    el.ch.innerHTML = cur.choices.map((c, i) => `<button data-c="${i}" class="${c.off ? 'off' : ''}" ${c.tip ? `data-tip="${c.tip.replace(/"/g, '&quot;')}"` : ''}><kbd>${i + 1}</kbd> ${c.label}${c.sub ? `<small>${c.sub}</small>` : ''}</button>`).join('');
  }
  function skip() { if (!cur) return; if (cur.shown < cur.text.length) { cur.shown = cur.text.length; el.text.textContent = cur.text; if (arg) argueChoices(); else showChoices(); } }
  A.skip = skip; A._typing = () => !!cur && cur.shown < cur.text.length;
  function choose(i) {
    if (!cur) return;
    if (cur.shown < cur.text.length) { skip(); return; }
    const c = cur.choices[i]; if (!c) return;
    if (c.off) { Fx.sfx('bad'); UI.toast(c.tip || '지금은 할 수 없다', 'bad'); return; }
    Fx.sfx('step'); c.run();
  }
  A.key = function (code) {
    if (!cur) return;
    const m = /^(Digit|Numpad)([1-9])$/.exec(code);
    if (m) choose(+m[2] - 1);
    else if (code === 'Space' || code === 'Enter') skip();
  };
  A.choose = choose;   // 시험용

  /* ---------- 이모티콘 (사고자 머리 주변에서 뿜어져 나와 멀어질수록 흐려짐) ---------- */
  function headPos() {   // .anpc 는 상자 아래 가운데에 높이 86% — 머리(196,…) 위치를 960×720 좌표로
    const k = 720 * 0.86 / 580, left = 960 * 0.6 - 210 * k, top = 720 - 580 * k;
    return { x: left + 210 * k, y: top + 150 * k, k };
  }
  function emit() {
    const h = headPos(), set = EMO[cur.mood], n = cur.mood === 'angry' || cur.mood === 'smug' ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, sp = 70 + Math.random() * 60;
      cur.parts.push({ e: pick(set), x: h.x + Math.cos(ang) * 60, y: h.y + Math.sin(ang) * 50, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 20, x0: h.x, y0: h.y, s: 26 + Math.random() * 16, rot: (Math.random() - 0.5) * 0.6, life: 0 });
    }
  }
  function drawFx(dt) {
    const g = el.fx.getContext('2d'); g.clearRect(0, 0, 960, 720);
    cur.spawnT -= dt; if (cur.spawnT <= 0) { emit(); cur.spawnT = { angry: 0.32, smug: 0.4, hurt: 0.55, sorry: 0.6, calm: 0.9 }[cur.mood]; }
    const maxD = 260;
    for (const p of cur.parts) { p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 10 * dt; }
    cur.parts = cur.parts.filter(p => Math.hypot(p.x - p.x0, p.y - p.y0) < maxD && p.life < 4);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const p of cur.parts) {
      const d = Math.hypot(p.x - p.x0, p.y - p.y0), al = Math.max(0, 1 - d / maxD) * Math.min(1, p.life * 4);
      g.globalAlpha = al; g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.font = `${Math.round(p.s * (1 + d / maxD * 0.4))}px sans-serif`; g.fillText(p.e, 0, 0); g.restore();
    }
    g.globalAlpha = 1;
    if (cur.fxs && cur.fxs.length) drawArgueFx(g, dt); else if (arg) { el.npc.style.transform = 'translateX(-50%)'; el.root.querySelector('.rbox').style.transform = ''; }
    // 대형 사고 밤: 경광등 깜빡임
    if (cur.sev >= 2) { const on = Math.floor(cur.t * 3) % 2; const gl = g.createRadialGradient(on ? 0 : 960, 120, 10, on ? 0 : 960, 120, 320); gl.addColorStop(0, on ? 'rgba(255,40,40,.28)' : 'rgba(40,90,255,.28)'); gl.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gl; g.fillRect(0, 0, 960, 720); }
    else if (cur.sev >= 1 && Math.floor(cur.t * 2) % 2) { g.fillStyle = 'rgba(255,170,40,.10)'; g.fillRect(0, 380, 520, 260); }   // 비상등
  }
  function loop(ts) {
    raf = cur ? requestAnimationFrame(loop) : 0; if (!cur) return;
    const dt = Math.min(0.05, Math.max(0.001, (ts - last) / 1000)); last = ts;
    A.update(dt);
  }
  A.update = function (dt) {
    if (!cur) return;
    cur.t += dt;
    if (cur.shown < cur.text.length) { cur.shown = Math.min(cur.text.length, cur.shown + dt * 40); el.text.textContent = cur.text.slice(0, Math.floor(cur.shown)); if (cur.shown >= cur.text.length) { if (arg) argueChoices(); else showChoices(); } }
    try { drawPerson(el.npc.getContext('2d'), cur.a.look, cur.mood, cur.t, cur.shown < cur.text.length); }
    catch (e) {   // 그림 부품에서 문제가 나도 사람은 보이게 (코드 그림으로) — 이모티콘도 멈추지 않게
      if (!cur.drawErr) { cur.drawErr = true; console.warn('사고자 그림 오류 → 코드 그림으로', e); }
      A.noArt = true; try { drawPerson(el.npc.getContext('2d'), cur.a.look, cur.mood, cur.t, cur.shown < cur.text.length); } catch (e2) { }
    }
    drawFx(dt);
  };

  /* ================= 🗣 설전 모드 (argue.js 가 부른다) — 사고 화면 그대로 + 행동마다 이펙트 ================= */
  //  A.openArgue(a, hooks)  hooks: { card(id), item(id), next(), done() }
  //  A.argueRender(v)       v: { round, pers, u, u0, phase: 'pick'|'result'|'done', claim, mood, res, itemMsg, items, used, max, streak, end }
  //  A.argueFx(ev)          ev: { type: 'card'|'item'|'end', card, d, same, item, big, win }
  let arg = null;
  A.argueOpen = () => !!arg;
  A.openArgue = function (a, hooks) {
    A.open(a);
    cur.mode = 'argue'; cur.fxs = []; arg = { hooks, v: null };
    el.root.classList.add('arguing');
  };
  A.closeArgue = function () { arg = null; if (el) el.root.classList.remove('arguing'); if (cur) { cur.mode = null; cur.fxs = []; } };
  const SURF = { fact: 'calm', mad: 'angry', waver: 'sorry', bluff: 'calm', trap: 'sorry', madfact: 'angry', cold: 'calm' };
  A.argueRender = function (v) {
    if (!arg || !cur) return;
    arg.v = v;
    // 게이지: 설전 중 과실
    el.gauge.querySelector('.me').innerHTML = `나 <b>${v.u}</b>${v.u !== v.u0 ? ` <small class="${v.u < v.u0 ? 'gd' : 'bd'}">${v.u < v.u0 ? '▼' : '▲'}${Math.abs(v.u - v.u0)}</small>` : ''}`;
    el.gauge.querySelector('.op').innerHTML = `<b>${10 - v.u}</b> 상대`;
    el.gauge.querySelector('.agb i').style.width = (v.u * 10) + '%'; el.gauge.querySelector('.agb b').style.left = (v.u * 10) + '%';
    el.name.innerHTML = `🗣 설전 <b>${v.phase === 'done' ? '끝' : v.round + ' / 3'}</b> · <span title="${v.pers.desc}">${v.pers.name}</span>`;
    // 표정: 고를 때는 겉모습(속뜻은 숨김), 결과·끝에서는 반응대로
    cur.mood = v.phase === 'pick' ? (SURF[v.claim.kind] || 'calm') : v.phase === 'result' ? (v.res.d < 0 ? 'sorry' : v.res.d > 0 ? 'angry' : 'calm')
      : v.end.big === 'win' ? 'sorry' : v.end.big === 'lose' ? 'smug' : v.end.d < 0 ? 'sorry' : v.end.d > 0 ? 'angry' : 'calm';
    if (cur.a.kind === 'ped' && cur.mood !== 'angry') cur.mood = 'hurt';
    // 내 말 말풍선 (왼쪽 아래)
    const mine = v.phase === 'result' ? `${v.res.card.ic} ${v.res.mine}` : v.itemMsg && v.phase === 'pick' ? v.itemMsg.me : '';
    el.my.innerHTML = mine ? `<span>🛵 나</span>${mine}` : ''; el.my.className = 'amy' + (mine ? ' on' : '');
    // 대화창 글: 상대 말
    const text = v.phase === 'pick' ? `"${v.itemMsg ? v.itemMsg.them : v.claim.text}"` : v.phase === 'result' ? `"${v.res.react}"` : `"${v.end.line}"`;
    cur.text = text; cur.shown = 0; el.text.textContent = ''; el.ch.innerHTML = '';
    el.banner.innerHTML = v.phase === 'result' ? `<div class="ares ${v.res.d < 0 ? 'ok' : v.res.d > 0 ? 'no' : ''}">${v.res.d < 0 ? `✅ 먹혔다! 과실 ${v.res.d}` : v.res.d > 0 ? `💢 역효과! 과실 +${v.res.d}` : v.res.same ? '🚫 같은 수법은 안 통한다' : '➖ 별 효과 없음'}${v.res.crit || v.res.luck ? `<span class="aluck">${v.res.crit ? '<i class="crit">💥 치명타 ×2</i>' : ''}${v.res.luck ? '<i class="luck">🍀 행운 −1</i>' : ''}</span>` : ''}<small>상대는 ${v.res.tag} 상태였다</small></div>`
      : v.phase === 'done' ? `<div class="ares big ${v.end.big || (v.end.d < 0 ? 'ok' : v.end.d > 0 ? 'no' : '')}">${v.end.text}</div>` : v.streak ? `<div class="astreak ${v.streak.type}">${v.streak.text}</div>` : '';
  };
  function argueChoices() {
    const v = arg.v; if (!v) return;
    if (v.phase === 'pick') {
      const cards = [['logic', '📋', '논리로 반박', '사실·법규로 — 상대가 증거를 내세울 때'], ['heart', '🥺', '감성으로 호소', '사과·공감으로 — 상대가 화났을 때'], ['gas', '🌀', '가스라이팅', '기억을 흔든다 — 자신 없을 때 크게 먹힘 · 아니면 크게 불리']];
      el.ch.innerHTML = `<div class="acards">${cards.map(([id, ic, nm, tip], i) => `<button class="acard ${id}" data-ag="${id}" data-tip="${tip}"><kbd>${i + 1}</kbd><i>${ic}</i><b>${nm}</b></button>`).join('')}</div>
        <div class="aitems">${v.items.length ? `<span>🎒 ${v.used}/${v.max}</span>` + v.items.map((t, i) => `<button class="aitem ${t.off ? 'off' : ''}" data-ai="${t.id}" data-tip="${t.desc.replace(/"/g, '&quot;')}">${i < 5 ? `<kbd>${i + 4}</kbd>` : ''}${itemIcon('tool', t)} ${t.name} <small>×${t.n}</small></button>`).join('') : '<span class="none">🎒 설전 아이템 없음 — 편의점·병원·옷가게·장비 매장에서 판다</span>'}</div>`;
    } else el.ch.innerHTML = `<button class="pri anext" data-ag="${v.phase === 'done' ? 'done' : 'next'}">${v.phase === 'done' ? '처리하러 가기' : v.round >= 3 ? '마무리' : '다음 판'} <kbd>Enter</kbd></button>`;
  }
  // 이펙트
  const HEAD = () => { const k = 720 * 0.86 / 580; return { x: 960 * 0.6, y: 720 - 580 * k + 175 * k }; };
  const ME = { x: 150, y: 600 };
  const CARD_IC = { logic: '📋', heart: '🥺', gas: '🌀', cam: '🎥' };
  const ITEM_FX = { choco: ['🍫', ['🍫', '😋', '💕'], '#c89a6a'], candy: ['🍬', ['📢', '🔊', '❗'], '#ffd24a'], fart: ['💨', ['💨', '🤢', '😵'], '#7ac04a'], tears: ['💧', ['💧', '😢', '💦'], '#6ab0ff'],
    gum: ['😎', ['😎', '✨'], '#cfd8e2'], card: ['📇', ['📇', '⚖️', '😨'], '#e8e0c8'], kit: ['🩹', ['🩹', '💚', '✨'], '#6ad98a'], tattoo: ['💪', ['🐉', '😨', '💢'], '#4a6a8a'], blood: ['🩸', ['🩸', '😱', '💉'], '#d02a2a'], cam: ['🎥', ['📹', '▶️', '😶'], '#ffffff'] };
  const fx = o => { if (cur) { o.t = 0; cur.fxs = cur.fxs || []; cur.fxs.push(o); } };
  const burst = (set, n, sp) => { const h = HEAD(); for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, s = (sp || 160) * (0.6 + Math.random() * 0.6); fx({ k: 'p', e: set[i % set.length], x: h.x, y: h.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, dur: 1.2, size: 34 + Math.random() * 18 }); } };
  A.argueFx = function (ev) {
    if (!cur) return;
    const h = HEAD();
    if (ev.type === 'card' || ev.type === 'item') {
      const ic = ev.type === 'card' ? CARD_IC[ev.card] : (ITEM_FX[ev.item] || ['✨'])[0];
      fx({ k: 'proj', e: ic, x0: ME.x, y0: ME.y, x1: h.x, y1: h.y, dur: 0.38, size: 64 });
      setTimeout(() => {
        if (!cur) return;
        if (ev.type === 'item') {
          const I = ITEM_FX[ev.item] || ['✨', ['✨'], '#fff'];
          fx({ k: 'flash', col: I[2], a: 0.35, dur: 0.35 }); burst(I[1], 9, 180); fx({ k: 'shake', who: 'npc', amp: 6, dur: 0.35 });
          if (ev.item === 'fart') fx({ k: 'cloud', col: 'rgba(120,190,60,.35)', dur: 1.6 });
          if (ev.item === 'blood') fx({ k: 'splat', dur: 1.4 });
          if (ev.d != null) fx({ k: 'num', txt: ev.d < 0 ? `${ev.d}` : ev.d > 0 ? `+${ev.d}` : '0', col: ev.d < 0 ? '#5af08a' : '#ff5a4a', x: h.x + 90, y: h.y - 30, dur: 1.4 });
          return;
        }
        if (ev.crit) { fx({ k: 'stamp', txt: '💥 치명타 ×2!', col: ev.d < 0 ? '#ffe04a' : '#ff5a4a', dur: 1.5 }); fx({ k: 'flash', col: '#fff2a0', a: 0.6, dur: 0.25 }); fx({ k: 'shake', who: 'box', amp: 16, dur: 0.6 }); }
        if (ev.luck) { fx({ k: 'num', txt: '🍀 행운 −1', col: '#7ef0a0', x: h.x - 150, y: h.y - 70, dur: 1.6 }); burst(['🍀', '✨'], 6, 140); }
        if (ev.same && !ev.d) { fx({ k: 'stamp', txt: '🚫 같은 수법은 안 통해!', col: '#ffb03a', dur: 1.3 }); burst(['😒', '🙄'], 4, 120); return; }
        if (ev.d < 0) {
          fx({ k: 'flash', col: '#ffffff', a: 0.55, dur: 0.18 }); fx({ k: 'shake', who: 'npc', amp: 14, dur: 0.5 });
          burst(['💦', '😵', '💫', '❗'], 10, 200); fx({ k: 'num', txt: `${ev.d}`, col: '#5af08a', x: h.x + 90, y: h.y - 30, dur: 1.4 }); fx({ k: 'ring', col: '#ffffff', x: h.x, y: h.y, dur: 0.45 });
        } else if (ev.d > 0) {
          fx({ k: 'flash', col: '#ff2a1a', a: 0.45, dur: 0.3 }); fx({ k: 'lunge', dur: 0.6 }); fx({ k: 'shake', who: 'box', amp: 10, dur: 0.55 });
          burst(['💢', '🔥', '😡', '💥'], 12, 230); fx({ k: 'num', txt: `+${ev.d}`, col: '#ff5a4a', x: h.x + 90, y: h.y - 30, dur: 1.4 });
        } else { burst(['😑', '💨', '…'], 4, 90); fx({ k: 'num', txt: '0', col: '#cfd8e2', x: h.x + 90, y: h.y - 30, dur: 1.2 }); }
      }, 380);
    } else if (ev.type === 'end') {
      if (ev.big === 'win') { fx({ k: 'confetti', dur: 3 }); fx({ k: 'stamp', txt: '🌟 대성공!', col: '#ffd24a', dur: 2.2 }); fx({ k: 'flash', col: '#fff6c0', a: 0.5, dur: 0.4 }); }
      else if (ev.big === 'lose') { fx({ k: 'siren', dur: 3 }); fx({ k: 'stamp', txt: '💀 대실패…', col: '#ff5a4a', dur: 2.2 }); fx({ k: 'shake', who: 'box', amp: 12, dur: 0.6 }); burst(['🚓', '🚨', '📹'], 6, 160); }
      else if (ev.d < 0) { fx({ k: 'stamp', txt: '🎉 말로 이겼다!', col: '#5af08a', dur: 1.8 }); burst(['🎉', '✨', '👏'], 10, 200); }
      else if (ev.d > 0) { fx({ k: 'stamp', txt: '😓 말로 졌다…', col: '#ff8a7a', dur: 1.8 }); burst(['💢', '😤'], 6, 150); }
      else fx({ k: 'stamp', txt: '😑 본전', col: '#cfd8e2', dur: 1.5 });
    }
  };
  function drawArgueFx(g, dt) {
    let npcDx = 0, npcDy = 0, npcS = 1, boxDx = 0, boxDy = 0;
    for (const f of cur.fxs) {
      f.t += dt; const p = Math.min(1, f.t / f.dur);
      if (f.k === 'proj') { const e = 1 - Math.pow(1 - p, 2), x = f.x0 + (f.x1 - f.x0) * e, y = f.y0 + (f.y1 - f.y0) * e - Math.sin(p * Math.PI) * 90; g.save(); g.translate(x, y); g.rotate(p * 6); g.font = `${f.size}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(f.e, 0, 0); g.restore(); }
      else if (f.k === 'p') { f.x += f.vx * dt; f.y += f.vy * dt; f.vy += 160 * dt; g.globalAlpha = 1 - p; g.font = `${Math.round(f.size * (1 + p * 0.3))}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(f.e, f.x, f.y); g.globalAlpha = 1; }
      else if (f.k === 'flash') { g.globalAlpha = f.a * (1 - p); g.fillStyle = f.col; g.fillRect(0, 0, 960, 720); g.globalAlpha = 1; }
      else if (f.k === 'num') { g.globalAlpha = p < 0.8 ? 1 : (1 - p) * 5; g.font = `900 ${Math.round(72 + Math.sin(Math.min(1, p * 4) * Math.PI) * 18)}px sans-serif`; g.textAlign = 'center'; g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.7)'; const y = f.y - p * 70; g.strokeText(f.txt, f.x, y); g.fillStyle = f.col; g.fillText(f.txt, f.x, y); g.globalAlpha = 1; }
      else if (f.k === 'ring') { g.globalAlpha = 1 - p; g.strokeStyle = f.col; g.lineWidth = 10 * (1 - p) + 2; g.beginPath(); g.arc(f.x, f.y, 40 + p * 180, 0, 7); g.stroke(); g.globalAlpha = 1; }
      else if (f.k === 'stamp') { const s = p < 0.15 ? 2.2 - p / 0.15 * 1.2 : 1; g.globalAlpha = p < 0.8 ? 1 : (1 - p) * 5; g.save(); g.translate(480, 300); g.rotate(-0.08); g.scale(s, s); g.font = '900 64px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 10; g.strokeStyle = 'rgba(0,0,0,.75)'; g.strokeText(f.txt, 0, 0); g.fillStyle = f.col; g.fillText(f.txt, 0, 0); g.restore(); g.globalAlpha = 1; }
      else if (f.k === 'cloud') { g.globalAlpha = (1 - p) * 0.9; g.fillStyle = f.col; for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(380 + i * 70, 300 + Math.sin(i * 1.7 + f.t * 2) * 40, 80 + i * 6, 0, 7); g.fill(); } g.globalAlpha = 1; }
      else if (f.k === 'splat') { g.globalAlpha = 1 - p; g.fillStyle = '#b0101a'; for (let i = 0; i < 14; i++) { const a = i * 2.4, r = 40 + (i * 37) % 200; g.beginPath(); g.arc(480 + Math.cos(a) * r, 330 + Math.sin(a) * r * 0.7, 10 + (i * 13) % 26, 0, 7); g.fill(); } g.globalAlpha = 1; }
      else if (f.k === 'confetti') { if (!f.bits) f.bits = Array.from({ length: 90 }, () => ({ x: Math.random() * 960, y: -Math.random() * 300, v: 140 + Math.random() * 220, r: Math.random() * 6, c: ['#ffd24a', '#5af08a', '#ff6a8a', '#6ab0ff', '#fff'][Math.floor(Math.random() * 5)] })); for (const b of f.bits) { b.y += b.v * dt; b.r += dt * 6; g.save(); g.translate(b.x + Math.sin(b.r) * 10, b.y); g.rotate(b.r); g.fillStyle = b.c; g.fillRect(-6, -3, 12, 6); g.restore(); } }
      else if (f.k === 'siren') { const on = Math.floor(f.t * 5) % 2, gl = g.createRadialGradient(on ? 0 : 960, 160, 10, on ? 0 : 960, 160, 520); gl.addColorStop(0, on ? 'rgba(255,40,40,.5)' : 'rgba(40,90,255,.5)'); gl.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gl; g.fillRect(0, 0, 960, 720); }
      else if (f.k === 'shake') { const a = f.amp * (1 - p); const dx = (Math.random() - 0.5) * 2 * a, dy = (Math.random() - 0.5) * 2 * a; if (f.who === 'npc') { npcDx += dx; npcDy += dy; } else { boxDx += dx; boxDy += dy; } }
      else if (f.k === 'lunge') { npcS *= 1 + Math.sin(p * Math.PI) * 0.12; npcDy += -Math.sin(p * Math.PI) * 10; }
    }
    cur.fxs = cur.fxs.filter(f => f.t < f.dur);
    el.npc.style.transform = `translateX(-50%) translate(${npcDx}px, ${npcDy}px) scale(${npcS})`;
    el.root.querySelector('.rbox').style.transform = boxDx || boxDy ? `translate(${boxDx}px, ${boxDy}px)` : '';
  }

  A._make = makeLook;   // 시험용 (몽타주 미리보기)
  A._draw = drawPerson; A._scene = drawScene;
  return A;
})();
