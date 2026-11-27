// 📱 모바일 터치 조작 (2026-11-27)
//   index.html 이 휴대폰·태블릿(손가락 화면)으로 판정하면 window.TOUCH = true, <html class="touch"> — 이때만 동작한다
//   (PC 에서 시험: 주소에 ?touch=1 · 휴대폰에서 끄기: ?touch=0)
//   · 왼쪽 아래 아무 데나 엄지를 대면 조이스틱 — 주행(앞·뒤·좌우), 걷기, 집 안, 맞짱 이동
//     (오토바이 조향·걷기 방향은 기울인 만큼 부드럽게: Game.G.stick → game.js rideUpdate/footUpdate)
//   · 오른쪽 화면을 끌면 고개 돌리기 / 집에서는 카메라 돌리기, 두 손가락 오므리기 = 집 카메라 확대·축소
//   · 오른쪽 아래 버튼은 지금 상황(오토바이·도보·맞짱·집·계단·사진…)에 맞게 바뀐다
//   버튼은 진짜 키보드·마우스 신호를 흉내 내서(keydown/keyup·mousedown) 게임 코드는 PC 와 같은 길로 처리된다
(function () {
  if (!window.TOUCH) return;
  const G = () => Game.G, $ = id => document.getElementById(id);
  const canvas = () => $('c3d');

  /* ---------- 가짜 키·마우스 신호 ---------- */
  const held = new Set();
  function keyDown(code) { if (held.has(code)) return; held.add(code); window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true })); }
  function keyUp(code) { if (!held.has(code)) return; held.delete(code); window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code, bubbles: true })); }
  function tapKey(code) { keyDown(code); setTimeout(() => keyUp(code), 60); }
  function mouseDown(btn) { canvas().dispatchEvent(new MouseEvent('mousedown', { button: btn, bubbles: true, cancelable: true })); }
  function mouseUp(btn) { window.dispatchEvent(new MouseEvent('mouseup', { button: btn, bubbles: true })); }
  function look(dx, dy) { window.dispatchEvent(new MouseEvent('mousemove', { movementX: dx, movementY: dy, bubbles: true })); }
  const buzz = ms => { try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(ms); } catch (e) { /* 진동 없음 */ } };
  function releaseAll() { for (const c of [...held]) keyUp(c); mouseUp(2); stickEnd(); }

  /* ---------- 화면 만들기 ---------- */
  const root = document.createElement('div'); root.id = 'tc';
  root.innerHTML = `<div id="tcStickZone"></div><div id="tcLookZone"></div>
    <div id="tcStick"><i></i></div>
    <div id="tcBtns"></div>
    <div id="tcTop"><button id="tcMenu" data-tk="Tab">☰<small>메뉴</small></button><button id="tcFull">⛶</button></div>`;
  document.body.appendChild(root);
  const stickEl = $('tcStick'), knob = stickEl.querySelector('i'), btnBox = $('tcBtns');

  /* ---------- 조이스틱 (왼쪽) ---------- */
  const R = 52;   // 손잡이가 움직이는 반지름(px)
  let st = null;   // { id, x0, y0 }
  const DIRS = [['KeyW', 0, -1], ['KeyS', 0, 1], ['KeyA', -1, 0], ['KeyD', 1, 0]];
  function stickSet(x, y) {
    const g = G();
    g.stick = { on: true, x, y };
    // 방향 키: 맞짱·집·도보는 키 신호로도 받는다 (콤보 입력 등). 주행은 앞뒤만 키, 조향은 아날로그
    const T = 0.42;
    const want = { KeyW: y < -T, KeyS: y > T, KeyA: x < -T, KeyD: x > T };
    for (const [c] of DIRS) want[c] ? keyDown(c) : keyUp(c);
  }
  function stickEnd() {
    st = null; stickEl.style.display = 'none';
    try { G().stick = null; } catch (e) { /* 게임 준비 전 */ }
    for (const [c] of DIRS) keyUp(c);
  }
  const zone = $('tcStickZone');
  zone.addEventListener('touchstart', e => {
    e.preventDefault(); wake();
    if (st) return;
    const t = e.changedTouches[0];
    st = { id: t.identifier, x0: t.clientX, y0: t.clientY };
    stickEl.style.display = 'block'; stickEl.style.left = t.clientX + 'px'; stickEl.style.top = t.clientY + 'px';
    knob.style.transform = 'translate(-50%,-50%)';
    stickSet(0, 0);
  }, { passive: false });
  zone.addEventListener('touchmove', e => {
    e.preventDefault();
    if (!st) return;
    for (const t of e.changedTouches) {
      if (t.identifier !== st.id) continue;
      let dx = t.clientX - st.x0, dy = t.clientY - st.y0;
      const d = Math.hypot(dx, dy);
      if (d > R * 1.6) {   // 많이 끌면 받침이 따라온다
        const k = (d - R * 1.6) / d; st.x0 += dx * k; st.y0 += dy * k; dx = t.clientX - st.x0; dy = t.clientY - st.y0;
        stickEl.style.left = st.x0 + 'px'; stickEl.style.top = st.y0 + 'px';
      }
      const m = Math.min(1, Math.hypot(dx, dy) / R), a = Math.atan2(dy, dx);
      const kx = Math.cos(a) * m, ky = Math.sin(a) * m;
      knob.style.transform = `translate(calc(-50% + ${kx * R}px), calc(-50% + ${ky * R}px))`;
      stickSet(kx, ky);
    }
  }, { passive: false });
  const zEnd = e => { if (st && [...e.changedTouches].some(t => t.identifier === st.id)) stickEnd(); };
  zone.addEventListener('touchend', zEnd); zone.addEventListener('touchcancel', zEnd);

  /* ---------- 시점 돌리기 (오른쪽 화면 끌기) · 집 카메라 확대 ---------- */
  const lookZ = $('tcLookZone');
  let lk = null, pinch = null;
  lookZ.addEventListener('touchstart', e => {
    e.preventDefault(); wake();
    if (e.touches.length >= 2 && G().mode === 'home') {
      const [a, b] = [...e.touches].filter(t => !st || t.identifier !== st.id);
      if (a && b) { pinch = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); lk = null; return; }
    }
    const t = e.changedTouches[0];
    lk = { id: t.identifier, x: t.clientX, y: t.clientY };
  }, { passive: false });
  lookZ.addEventListener('touchmove', e => {
    e.preventDefault();
    if (pinch != null) {
      const T = [...e.touches].filter(t => !st || t.identifier !== st.id);
      if (T.length >= 2) {
        const d = Math.hypot(T[0].clientX - T[1].clientX, T[0].clientY - T[1].clientY);
        if (Math.abs(d - pinch) > 6) { canvas().dispatchEvent(new WheelEvent('wheel', { deltaY: d < pinch ? 100 : -100, bubbles: true, cancelable: true })); pinch = d; }
      }
      return;
    }
    if (!lk) return;
    for (const t of e.changedTouches) {
      if (t.identifier !== lk.id) continue;
      const dx = t.clientX - lk.x, dy = t.clientY - lk.y; lk.x = t.clientX; lk.y = t.clientY;
      look(dx * 1.4, dy * 1.4);
    }
  }, { passive: false });
  const lEnd = e => { if (e.touches.length < 2) pinch = null; if (lk && [...e.changedTouches].some(t => t.identifier === lk.id)) lk = null; };
  lookZ.addEventListener('touchend', lEnd); lookZ.addEventListener('touchcancel', lEnd);

  /* ---------- 상황별 버튼 (오른쪽 아래) ---------- */
  // b: [이름, 아이콘, 동작, 크기]  동작 = 'k:Code'(톡) · 'h:Code'(누르는 동안) · 'm:0'(마우스 톡) · 'mh:2'(마우스 누르는 동안)
  function buttons() {
    const g = G(), P = Game.P, m = g.mode;
    if (m === 'play') {
      // 2026-11-27 사용자 배치: 콜 수락·거절·목적지 버튼은 뺐다 — 폰을 톡 하면 지도(주문 목록)가 열려 거기서 수락·거절·안내 대상 고르기
      // 니트로: 오토바이 센터에서 개조하기 전에는 회색(눌러도 안내만), 쓴 뒤 다시 찰 때까지도 회색
      const nitroOff = !Game.up('nitro') ? 'lock' : P.nitroCd > 0 ? 'cd' : '';
      // 액셀 = 위 화살표(누르는 동안) — 조이스틱이 쓰는 W 와 따로라 왼손으로 방향만 잡고 오른손으로 가속할 수 있다
      if (P.onBike) return [['브레이크', '🛑', 'h:Space', 'big'], ['액셀', '⏫', 'h:ArrowUp', 'acc'], ['니트로', '🚀', 'k:ShiftLeft', '', nitroOff], ['경적', '📯', 'k:KeyQ'], ['내리기', '🚶', 'k:KeyE'], ['이용', '✋', 'k:KeyF']];
      return [['주먹', '👊', 'm:0', 'big'], ['점프', '⤴️', 'k:Space'], ['가드', '🛡️', 'mh:2'], ['달리기', '🏃', 'h:ShiftLeft'], ['타기', '🛵', 'k:KeyE'], ['이용', '✋', 'k:KeyF']];
    }
    if (m === 'duel') return [['약공', '👊', 'm:0', 'big'], ['강공', '🦵', 'm:2'], ['가드', '🛡️', 'h:Space'], ['도발', '😤', 'k:KeyQ']];
    if (m === 'home') return Home.uiOpen() ? [] : [['사용', '✋', 'k:KeyE', 'big'], ['달리기', '🏃', 'h:ShiftLeft'], ['나가기', '🚪', 'k:Escape']];
    if (m === 'stairs') return [['연타!', '🏃', 'k:Space', 'huge']];
    if (m === 'photo') return [['찰칵', '📸', 'k:Space', 'huge']];
    return [];
  }
  // 🛵 거리(play)에서는 자리를 따로 정한다 (2026-11-27 사용자가 직접 옮겨 본 배치)
  //   오른쪽 줄(아래→위): 큰 버튼(브레이크) · acc(액셀, 같은 크기) — 걸을 때는 그 자리에 e(달리기)
  //   그 왼쪽 줄(아래→위): d(경적) · c(니트로) · a(내리기) · b(이용) — 폰은 그 왼쪽
  const FREE = { '내리기': 'a', '타기': 'a', '이용': 'b', '니트로': 'c', '점프': 'c', '경적': 'd', '가드': 'd', '달리기': 'e' };
  const freeP = b => (b[3] === 'big' || b[3] === 'acc' ? b[3] : FREE[b[0]] || 'e');
  let sig = '';
  function render() {
    const free = G().mode === 'play';
    const B = buttons(), s = free + ':' + B.map(b => b.join('|')).join(',');
    if (s === sig) return; sig = s;
    // 오른쪽 위 작은 글자 = PC 키 (튜토리얼·안내문의 [F]·[E] 와 짝 맞추기)
    const keyName = a => { const c = a.split(':')[1]; return /^Key/.test(c) ? c.slice(3) : c === 'Space' ? '␣' : /^Shift/.test(c) ? '⇧' : c === 'ArrowUp' ? '↑' : ''; };
    // 자리 고정 (3×3): 큰 버튼은 늘 오른쪽 아래, 콜 수락·거절은 맨 윗줄 — 콜이 떠도 다른 버튼이 움직이지 않는다
    //   1행: s5 · 거절 · 수락 / 2행: s3 · s1 · 큰 버튼 / 3행: s4 · s2 · 큰 버튼
    const SLOT = ['2/2', '3/2', '2/1', '3/1', '1/1'];
    let si = 0;
    const area = b => b[3] === 'big' ? 'grid-area: 2 / 3 / 4 / 4' : b[3] === 'ok' ? 'grid-area: 1 / 3' : b[3] === 'no' ? 'grid-area: 1 / 2' : b[3] === 'huge' ? '' : `grid-area: ${SLOT[si++] || 'auto'}`;
    btnBox.innerHTML = B.map((b, i) => `<button class="tb ${b[3] || ''}${b[4] ? ' dis ' + b[4] : ''}" ${free ? `data-p="${freeP(b)}"` : `style="${area(b)}"`} data-i="${i}" data-a="${b[2]}"><span>${b[1]}</span><small>${b[0]}</small>${keyName(b[2]) && b[3] !== 'huge' ? `<em>${keyName(b[2])}</em>` : ''}</button>`).join('');
    btnBox.className = 'n' + B.length + (free ? ' free' : '');
  }
  function act(a, down) {
    const [k, v] = a.split(':');
    if (k === 'k') { if (down) tapKey(v); }
    else if (k === 'h') down ? keyDown(v) : keyUp(v);
    else if (k === 'm') { if (down) { mouseDown(+v); setTimeout(() => mouseUp(+v), 60); } }
    else if (k === 'mh') down ? mouseDown(+v) : mouseUp(+v);
  }
  const pressed = new Map();   // touch id → button
  btnBox.addEventListener('touchstart', e => {
    e.preventDefault(); wake();
    for (const t of e.changedTouches) {
      const b = t.target.closest && t.target.closest('.tb'); if (!b) continue;
      if (b.classList.contains('lock')) { UI.toast('🔒 니트로는 오토바이 센터에서 개조한 뒤 쓸 수 있어요'); continue; }
      pressed.set(t.identifier, b); b.classList.add('on'); act(b.dataset.a, true);
      buzz(12);
    }
  }, { passive: false });
  const bEnd = e => {
    for (const t of e.changedTouches) {
      const b = pressed.get(t.identifier); if (!b) continue;
      pressed.delete(t.identifier); b.classList.remove('on'); act(b.dataset.a, false);
    }
  };
  btnBox.addEventListener('touchend', bEnd); btnBox.addEventListener('touchcancel', bEnd);

  // 위 버튼: 메뉴(Tab) · 전체 화면
  $('tcMenu').addEventListener('click', () => tapKey('Tab'));
  if (!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen)) $('tcFull').style.display = 'none';   // 아이폰 사파리는 전체 화면을 지원하지 않는다 (홈 화면에 추가하면 꽉 찬다)
  $('tcFull').addEventListener('click', () => {
    const d = document, el = d.documentElement;
    if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
    else {
      const p = (el.requestFullscreen || el.webkitRequestFullscreen); if (!p) return;
      Promise.resolve(p.call(el)).then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* 지원 안 함 */ } }).catch(() => {});
    }
  });

  /* ---------- HUD 를 손가락으로 ---------- */
  // 가방 음식: 숫자 키 대신 톡 (멈춘 뒤 먹기)
  document.addEventListener('click', e => {
    const s = e.target.closest && e.target.closest('#inv .il span'); if (!s) return;
    const k = s.querySelector('kbd'); if (k) tapKey('Digit' + k.textContent.trim());
  });
  // 계단·사진: 패널 아무 데나 톡해도 Space
  $('mg').addEventListener('touchstart', e => {
    const m = G().mode; if (m !== 'stairs' && m !== 'photo') return;
    if (e.target.closest('button')) return;
    e.preventDefault(); tapKey('Space');
  }, { passive: false });
  // 소리: 첫 손가락 떼기에서 오디오 켜기 (브라우저 규칙)
  document.addEventListener('touchend', () => { try { Fx.initAudio(); } catch (e) { /* 준비 전 */ } }, { passive: true });
  // 두 번 톡 확대·길게 눌러 메뉴 막기
  document.addEventListener('dblclick', e => e.preventDefault());
  document.addEventListener('contextmenu', e => { if (!e.target.closest('#bigCv')) e.preventDefault(); });

  /* ---------- 매 순간 상태 맞추기 ---------- */
  let lastMode = '';
  function wake() { /* 손가락이 닿으면 바로 다시 그리기 */ tick(); }
  function tick() {
    let g; try { g = G(); } catch (e) { return; }
    if (!g) return;
    const m = g.mode, hud = $('hud');
    const show = (m === 'play' || m === 'duel' || m === 'home' || m === 'stairs' || m === 'photo') && !(m === 'home' && Home.uiOpen());
    const blocking = (typeof AccUI !== 'undefined' && AccUI.isOpen()) || Argue.uiOpen() || Secret.uiOpen() || Side.uiOpen() || (Bug.uiOpen && Bug.uiOpen());
    root.classList.toggle('on', show && !blocking);
    root.classList.toggle('mini', m === 'stairs' || m === 'photo');
    root.classList.toggle('home', m === 'home');
    root.classList.toggle('top', ['title', 'modal', 'play', 'home', 'summary', 'gameover'].includes(m) && !blocking);   // ☰ 메뉴·⛶ 전체 화면 (맞짱·식당 등에선 숨김)
    $('tcMenu').style.display = m === 'play' && !blocking ? '' : 'none';
    if (m !== lastMode) { releaseAll(); lastMode = m; }
    if (!show || blocking) { if (held.size || st) releaseAll(); }
    render();
    void hud;
  }
  setInterval(tick, 150);
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
  window.TouchUI = { tick, releaseAll };
})();
