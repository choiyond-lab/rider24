// 🧩 사고자 부품 합치기 (2026-11-26) — 게임(acc.js)과 조합 콘솔(art/조합콘솔.html)이 같이 쓴다
//  층 (아래 → 위): 남자 = 몸통 → 얼굴 → 머리 / 여자 = 몸통 → 뒷머리 → 얼굴 → 앞머리
//  · 몸통(outfit_*)은 목까지 있는 그림 — 목 윗부분이 얼굴 턱 밑으로 들어간다 (목 위 = 얼굴 턱 − over)
//  · 얼굴(face_*)은 턱까지 (턱 높이는 가공 때 재서 layout.auto.chin 에)
//  · 머리는 얼굴을 따라 움직인다 (얼굴 조정값 + 머리 조정값)
//  · 몸통 피부(목·손)를 얼굴 피부색에 맞춘다 (g.skinMatch)
//  조정값: art/acc/layout.json — { g: { over, faceDy, bodyDy, bodyS }, parts: { 파일이름: { dx, dy, s } }, auto: { chin: { face파일: y } } }
const AccCompose = (() => {
  const C = {};
  const W = 420, H = 580, HEADX = 210, HEADY = 168, HEADW = 150, NT = 250;   // 가공 기준 (art/에셋가공.html 과 같은 값)
  C.K = { W, H, HEADX, HEADY, HEADW, NT };
  C.DEF = { g: { over: 22, faceDy: 0, bodyDy: 0, bodyS: 1, skinMatch: true }, parts: {}, auto: { chin: {} } };
  const use = j => { C.layout = Object.assign(JSON.parse(JSON.stringify(C.DEF)), j); C.layout.g = Object.assign({}, C.DEF.g, j.g || {}); C.layout.parts = j.parts || {}; C.layout.auto = Object.assign({ chin: {} }, j.auto || {}); };
  C.layout = JSON.parse(JSON.stringify(C.DEF));
  if (typeof window !== 'undefined' && window.ACC_LAYOUT) use(window.ACC_LAYOUT);   // art/acc/layout.js (로더가 먼저 읽음)
  C.load = async function (url) {
    // 서버로 열었으면 layout.json 을 새로 읽고(조합콘솔에서 바꾼 값 바로 반영), 파일로 열어 fetch 가 막히면 layout.js 값 그대로
    try { const r = await fetch((url || 'art/acc/layout.json') + '?t=' + Date.now()); if (r.ok) use(await r.json()); }
    catch (e) { if (window.ACC_LAYOUT) use(window.ACC_LAYOUT); }
    return C.layout;
  };
  // 조정값: 얼굴은 표정(_n/_a/_s)과 상관없이 'face_m1' 하나로, 나머지는 파일 이름 그대로
  C.base = n => String(n || '').replace(/^(face_[mf]\d)_[nas]$/, '$1');
  const P = n => Object.assign({ dx: 0, dy: 0, s: 1 }, C.layout.parts[C.base(n)] || {});
  C.P = P;
  // (ax, ay) 를 기준으로 s 배 + (dx, dy) 옮겨 그리기
  const put = (g, im, ax, ay, s, dx, dy) => g.drawImage(im, ax - ax * s + dx, ay - ay * s + dy, W * s, H * s);
  // 피부: 붉은 기 도는 밝은 색 (파란 천·회색·흰색은 빼고)
  const isSkin = (r, g, b) => r > 90 && r > g && g > b && r - b > 25 && r - b < 140 && r - g < 85 && r < 252;   // 입술처럼 붉은 건 뺀다
  function skinAvg(img, y0, y1, x0, x1) {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, W, H).data; let r = 0, gg = 0, b = 0, n = 0;
    for (let y = Math.max(0, y0 | 0); y < Math.min(H, y1 | 0); y++) for (let x = Math.max(0, x0 | 0); x < Math.min(W, x1 | 0); x++) { const i = (y * W + x) * 4; if (d[i + 3] > 200 && isSkin(d[i], d[i + 1], d[i + 2])) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; } }
    return n > 30 ? [r / n, gg / n, b / n] : null;
  }
  // 몸통 피부를 얼굴 피부색 쪽으로 (채널별 비율)
  function matchSkin(body, faceImg, chin) {
    try {
      // 볼(눈 아래 · 코 양옆)에서만 잰다 — 입술·벌린 입·이를 섞으면 목이 분홍·하얗게 된다
      const a = skinAvg(faceImg, HEADY + HEADW * 0.08, HEADY + HEADW * 0.3, HEADX - HEADW * 0.36, HEADX - HEADW * 0.14);
      const b2 = skinAvg(faceImg, HEADY + HEADW * 0.08, HEADY + HEADW * 0.3, HEADX + HEADW * 0.14, HEADX + HEADW * 0.36);
      const fs = a && b2 ? [(a[0] + b2[0]) / 2, (a[1] + b2[1]) / 2, (a[2] + b2[2]) / 2] : a || b2;
      const c = document.createElement('canvas'); c.width = body.width || body.naturalWidth; c.height = body.height || body.naturalHeight; const g = c.getContext('2d'); g.drawImage(body, 0, 0);
      if (!fs) return c;
      const d = g.getImageData(0, 0, c.width, c.height), p = d.data, Wc = c.width;
      // 목 자리(목 위 NT 부터 아래로 · 가운데)는 하얗게 그려진 목도 잡게 느슨하게, 나머지(손)는 엄격하게
      const neckBox = (x, y) => y >= NT - 6 && y < NT + HEADW * 0.75 && Math.abs(x - HEADX) < HEADW * 0.45;
      const loose = (r, g2, b) => r > 120 && r >= g2 && g2 >= b - 4 && r - b > 6 && r - b < 140 && r - g2 < 85;
      const skinAt = (i) => { const j = i >> 2, x = j % Wc, y = (j - x) / Wc; return neckBox(x, y) ? loose(p[i], p[i + 1], p[i + 2]) : isSkin(p[i], p[i + 1], p[i + 2]); };
      // 비율은 목에서 잰다 (얼굴 바로 아래라 여기가 맞아야 한다) — 목을 못 찾으면 피부 전체
      let r = 0, gg = 0, b = 0, n = 0;
      for (let i = 0; i < p.length; i += 4) { if (p[i + 3] < 200) continue; const j = i >> 2, x = j % Wc, y = (j - x) / Wc; if (neckBox(x, y) && loose(p[i], p[i + 1], p[i + 2])) { r += p[i]; gg += p[i + 1]; b += p[i + 2]; n++; } }
      if (n < 30) { r = gg = b = n = 0; for (let i = 0; i < p.length; i += 4) if (p[i + 3] > 200 && isSkin(p[i], p[i + 1], p[i + 2])) { r += p[i]; gg += p[i + 1]; b += p[i + 2]; n++; } }
      if (n < 30) return c;
      const cl = v => Math.max(0.6, Math.min(1.4, v)), k = [cl(fs[0] / (r / n)), cl(fs[1] / (gg / n)), cl(fs[2] / (b / n))];
      for (let i = 0; i < p.length; i += 4) if (p[i + 3] > 20 && skinAt(i)) { p[i] = Math.min(255, p[i] * k[0]); p[i + 1] = Math.min(255, p[i + 1] * k[1]); p[i + 2] = Math.min(255, p[i + 2] * k[2]); }
      g.putImageData(d, 0, 0); return c;
    } catch (e) { return body; }   // 픽셀을 못 읽는 곳(file://)에서는 그대로
  }
  // imgs: { face, body, hair } 또는 { face, body, hairBack, hairFront } (이미 색을 입힌 캔버스/이미지)
  // names: { face, body, hair, hairBack, hairFront } (조정값을 찾을 파일 이름)
  C.draw = function (g, imgs, names) {
    const L = C.layout, G = L.g, fp = P(names.face);
    const chin0 = (L.auto.chin && L.auto.chin[names.face]) || (HEADY + HEADW * 0.62);
    // 얼굴 변환 (기준: 귀 높이 가운데)
    const fs = fp.s, fdx = fp.dx, fdy = fp.dy + (G.faceDy || 0);
    const chin = HEADY + (chin0 - HEADY) * fs + fdy;
    // 몸통: 목 위(NT)가 턱 − over 에 오게, 기준 (HEADX, NT)
    const bp = P(names.body), bs = bp.s * (G.bodyS || 1);
    const bodyTop = chin - (G.over || 0) * fs + bp.dy + (G.bodyDy || 0);
    let body = imgs.body; if (G.skinMatch && body) body = matchSkin(body, imgs.faceRaw || imgs.face, chin0);
    if (body) put(g, body, HEADX, NT, bs, fdx + bp.dx, bodyTop - NT);
    const hair = (im, n) => { if (!im) return; const hp = P(n); put(g, im, HEADX, HEADY, fs * hp.s, fdx + hp.dx, fdy + hp.dy); };
    if (imgs.hairBack) hair(imgs.hairBack, names.hairBack);
    if (imgs.face) put(g, imgs.face, HEADX, HEADY, fs, fdx, fdy);
    if (imgs.hairFront) hair(imgs.hairFront, names.hairFront); else if (imgs.hair) hair(imgs.hair, names.hair);
  };
  return C;
})();
if (typeof module !== 'undefined') module.exports = AccCompose;
