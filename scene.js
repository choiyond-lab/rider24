// 🎬 퀘스트 장면 화면 (2026-11-26) — 사고 처리 화면(acc.js)과 같은 짜임: 배경 그림 + 인물(픽셀아트) + 대화창 + 의뢰서
//   SceneUI.open({
//     owner: 'side',                          // 누가 열었나 (Side.uiOpen 등에서 확인)
//     bg: 'bg_hospital',                      // art/bg/<이름>.png (없으면 그라데이션)
//     sign: '❗ 은하 중앙병원 응급실 앞', sub: '간호사가 아이스박스를 들고 뛰어나왔다',
//     lines: [{ who: '간호사', img: 'npc_nurse', emo: 'sorry', text: '…' }, …],   // 차례로 (클릭·Space 로 넘김). img = art/npc/<이름>.png
//     card: { title: '🩸 응급 혈액 배송', rows: [['📦 물건', '…'], …], notes: ['…'] },   // 오른쪽 위 의뢰서 (notes 는 마우스를 올리면)
//     choices: [{ label, sub, tip, off, run, pri }], esc: () => …,
//   })
//   인물 그림이 없으면 큰 이모티콘(who 앞 글자)으로 대신한다
const SceneUI = (() => {
  const S = {};
  const EMO = { angry: ['💢', '😡', '🔥'], sorry: ['😥', '💦', '🙏'], sad: ['😢', '💧', '💦'], happy: ['✨', '😊', '💖', '🎉'], smug: ['😏', '💢', '😤'], shady: ['💨', '🚬', '…'], urgent: ['❗', '💦', '⏰'] };
  let el = null, cur = null, raf = 0, last = 0;
  const imgs = {};
  const load = src => { if (!src) return null; let im = imgs[src]; if (!im) { im = imgs[src] = new Image(); im.src = src; } return im; };
  const npcSrc = n => n ? 'art/npc/' + n + '.' + (window.ART_EXT || 'png') : null, bgSrc = n => n ? 'art/bg/' + n + '.' + (window.ART_EXT || 'png') : null;
  function build() {
    if (el) return;
    const d = document.createElement('div'); d.id = 'scn';
    d.innerHTML = `<div class="rbox"><img class="sbg" alt=""><div class="sbgf"></div><img class="snpc" alt=""><div class="semo"></div><canvas class="sfx" width="960" height="720"></canvas>
      <div class="ssign"></div><div class="scard"></div>
      <div class="rdlg"><div class="rnm"></div><div class="rtx"></div><div class="rnext">▼</div><div class="rch"></div></div><div class="stip"></div></div>`;
    document.body.appendChild(d);
    el = { root: d, bg: d.querySelector('.sbg'), bgf: d.querySelector('.sbgf'), npc: d.querySelector('.snpc'), emo: d.querySelector('.semo'), fx: d.querySelector('.sfx'), sign: d.querySelector('.ssign'), card: d.querySelector('.scard'), dlg: d.querySelector('.rdlg'), name: d.querySelector('.rnm'), text: d.querySelector('.rtx'), next: d.querySelector('.rnext'), ch: d.querySelector('.rch'), tip: d.querySelector('.stip') };
    el.ch.addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) choose(+b.dataset.c); });
    el.dlg.addEventListener('click', e => { if (!e.target.closest('[data-c]')) advance(); });
    el.ch.addEventListener('mousemove', e => {
      const b = e.target.closest('[data-tip]'); if (!b) { el.tip.style.display = 'none'; return; }
      const r = el.root.querySelector('.rbox').getBoundingClientRect();
      el.tip.textContent = b.dataset.tip; el.tip.style.display = 'block'; el.tip.style.left = (e.clientX - r.left + 14) + 'px'; el.tip.style.top = (e.clientY - r.top - 34) + 'px';
    });
    el.ch.addEventListener('mouseleave', () => { el.tip.style.display = 'none'; });
  }
  S.isOpen = owner => !!cur && (!owner || cur.owner === owner);
  S.open = function (spec) {
    build();
    cur = Object.assign({ li: 0, shown: 0, t: 0, parts: [], spawnT: 0 }, spec);
    cur.lines = (spec.lines || []).filter(Boolean);
    el.root.style.display = 'flex';
    const bg = load(bgSrc(spec.bg));
    el.bg.style.display = 'none'; el.bgf.style.background = spec.bgCol || 'linear-gradient(#2a3a52, #141a22)';
    if (bg) { const show = () => { if (bg.naturalWidth) { el.bg.src = bg.src; el.bg.style.display = 'block'; } }; if (bg.complete) show(); else bg.onload = show; }
    el.sign.innerHTML = `${spec.sign || ''}${spec.sub ? `<small>${spec.sub}</small>` : ''}`;
    el.root.style.setProperty('--rc', spec.color || '#c9902a');
    renderCard();
    showLine(0);
    Game.G.mode = 'modal'; Game.G.keys = {};
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
  };
  S.close = function () { if (!cur) return; el.root.style.display = 'none'; el.tip.style.display = 'none'; cur = null; if (raf) { cancelAnimationFrame(raf); raf = 0; } if (Game.G.mode === 'modal') Game.G.mode = 'play'; };
  function renderCard() {
    const c = cur.card;
    if (!c) { el.card.style.display = 'none'; return; }
    el.card.style.display = 'block';
    el.card.innerHTML = `<b>${c.title || '📋 의뢰'}</b>${(c.rows || []).map(([k, v]) => `<div><span>${k}</span><em>${v}</em></div>`).join('')}${c.notes && c.notes.length ? `<div class="snote">ⓘ 주의사항 <small>(마우스를 올려 보기)</small><ul>${c.notes.map(n => `<li>${n}</li>`).join('')}</ul></div>` : ''}`;
  }
  function showLine(i) {
    cur.li = i; cur.shown = 0;
    const L = cur.lines[i] || { who: '', text: '' };
    el.name.innerHTML = L.who || '';
    el.name.style.display = L.who ? 'block' : 'none';
    el.text.textContent = ''; el.ch.innerHTML = ''; el.next.style.display = 'none';
    const im = load(npcSrc(L.img));
    el.npc.style.display = 'none'; el.emo.style.display = 'none';
    if (im) { const show = () => { if (cur && cur.lines[cur.li] === L && im.naturalWidth) { el.npc.src = im.src; el.npc.style.display = 'block'; el.emo.style.display = 'none'; } }; if (im.complete) show(); else { im.onload = show; im.onerror = () => { if (cur && cur.lines[cur.li] === L) { el.emo.textContent = L.face || (L.who ? [...L.who][0] : ''); el.emo.style.display = L.face ? 'block' : 'none'; } }; } }
    if (!im || (im.complete && !im.naturalWidth)) { el.emo.textContent = L.face || (L.who ? [...L.who][0] : ''); el.emo.style.display = L.face ? 'block' : 'none'; }
    cur.emoSet = EMO[L.emo] || null; cur.parts = [];
  }
  const fullText = () => (cur.lines[cur.li] || { text: '' }).text;
  const lastLine = () => cur.li >= cur.lines.length - 1;
  function advance() {
    if (!cur) return;
    const t = fullText();
    if (cur.shown < t.length) { cur.shown = t.length; el.text.textContent = t; afterText(); return; }
    if (!lastLine()) { Fx.sfx('step'); showLine(cur.li + 1); }
  }
  function afterText() { if (lastLine()) showChoices(); else el.next.style.display = 'block'; }
  function showChoices() {
    el.ch.innerHTML = (cur.choices || []).map((c, i) => `<button data-c="${i}" class="${c.off ? 'off' : ''} ${c.pri ? 'pri' : ''} ${c.warn ? 'warn' : ''}" ${c.tip ? `data-tip="${String(c.tip).replace(/"/g, '&quot;')}"` : ''}><kbd>${i + 1}</kbd> ${c.label}${c.sub ? `<small>${c.sub}</small>` : ''}</button>`).join('');
  }
  function choose(i) {
    if (!cur) return;
    if (cur.shown < fullText().length || !lastLine()) { advance(); return; }
    const c = (cur.choices || [])[i]; if (!c) return;
    if (c.off) { Fx.sfx('bad'); if (c.tip) UI.toast(c.tip, 'bad'); return; }
    Fx.sfx('step'); c.run();
  }
  S.key = function (code) {
    if (!cur) return;
    if (code === 'Escape') { if (cur.esc) cur.esc(); return; }
    const m = /^(Digit|Numpad)([1-9])$/.exec(code);
    if (m) choose(+m[2] - 1);
    else if (code === 'Space' || code === 'Enter') { if (cur.shown >= fullText().length && lastLine() && (cur.choices || []).length === 1) choose(0); else advance(); }
  };
  S.choose = choose; S.advance = advance;
  // 이모티콘 (인물 머리 주변에서 뿜어져 나와 멀어질수록 흐려짐)
  function drawFx(dt) {
    const g = el.fx.getContext('2d'); g.clearRect(0, 0, 960, 720);
    if (!cur.emoSet) return;
    const hx = 960 * 0.6, hy = 720 * 0.3;
    cur.spawnT -= dt;
    if (cur.spawnT <= 0) { cur.spawnT = 0.5; const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, sp = 60 + Math.random() * 50; cur.parts.push({ e: cur.emoSet[Math.floor(Math.random() * cur.emoSet.length)], x: hx + Math.cos(a) * 70, y: hy + Math.sin(a) * 60, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0 }); }
    const maxD = 240; g.textAlign = 'center'; g.textBaseline = 'middle';
    cur.parts = cur.parts.filter(p => { p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; return Math.hypot(p.x - hx, p.y - hy) < maxD && p.life < 4; });
    for (const p of cur.parts) { const d = Math.hypot(p.x - hx, p.y - hy); g.globalAlpha = Math.max(0, 1 - d / maxD) * Math.min(1, p.life * 4); g.font = `${Math.round(30 * (1 + d / maxD * 0.4))}px sans-serif`; g.fillText(p.e, p.x, p.y); }
    g.globalAlpha = 1;
  }
  function loop(ts) { raf = cur ? requestAnimationFrame(loop) : 0; if (!cur) return; const dt = Math.min(0.05, Math.max(0.001, (ts - last) / 1000)); last = ts; S.update(dt); }
  S.update = function (dt) {
    if (!cur) return;
    cur.t += dt;
    const t = fullText();
    if (cur.shown < t.length) { cur.shown = Math.min(t.length, cur.shown + dt * 40); el.text.textContent = t.slice(0, Math.floor(cur.shown)); if (cur.shown >= t.length) afterText(); }
    el.npc.style.transform = `translateX(-50%) translateY(${Math.sin(cur.t * 1.6) * 0.5}%)`;
    drawFx(dt);
  };
  return S;
})();
