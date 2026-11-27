// 📈 주식 · 🪙 가상화폐 · 🎯 선물·옵션 (2026-11-24)
//  · 주식 10종목: 월~금 09:00~15:30 거래, 30분마다 가격이 바뀐다(09:00 시초가 갭 + 09:30~15:30 13번), 전날 종가 ±30% 상·하한가
//  · 가상화폐 4종: 언제나 거래, 10분마다 바뀐다(자는 동안에도 — 아침에 일어나면 밤새 움직인 값), 상·하한 없음
//  · 가격 = 날마다 정해지는 업계 흐름(섹터, 전날을 조금 이어 감) + 종목 흐름 + 30분마다 잡음 + 큰 사건(호재·악재, 하루 전에 정해짐)
//    → 숨은 흐름을 미리 정해 두니까 힌트·뉴스가 맞을 수도(약 70~75%) 틀릴 수도 있다
//  · 정보: 음식점 대화(낮은 확률, 종목·코인 귀띔 70%), TV 뉴스(집·TV 있는 식당 — 업계 호황/불황 75%, 내일 발표 예고), 증권사 리포트(80%)
//  · 중앙로 은하증권 본사에서 파생상품 교육(30만 원, 2시간)을 받으면 은하지수 선물(레버리지)·당일물 옵션 거래
//  · 오르내림이 ±5%를 넘을 때마다 폰 상단 알림 (주식 전 종목, 코인은 ±10%·가진 코인은 ±5%)
//  저장: S.mkt. 시간은 절대 분(abs = (일차-1)×1440 + 시각)으로 10분씩 따라가며 처리한다(밤사이·낮잠·병원도 한꺼번에)
const Market = (() => {
  const M = {};
  const SEC = { plat: '배달·플랫폼', food: '외식·식품', semi: '반도체·IT', auto: '자동차·모빌리티', bio: '바이오·제약', build: '건설·부동산', logi: '물류·유통', ent: '엔터·게임', energy: '정유·에너지', fin: '은행·금융', secu: '보안·경호' };
  const STOCKS = [
    { id: 'BD24', name: '배달24', sec: 'plat', p0: 48000, vol: 0.024, desc: '이 도시 배달 앱. 비·눈 오는 날 주문이 몰린다' },
    { id: 'GLXE', name: '은하전자', sec: 'semi', p0: 71500, vol: 0.017, desc: '은하시 대표 반도체 회사' },
    { id: 'HBMT', name: '한빛모터스', sec: 'auto', p0: 186000, vol: 0.018, desc: '자동차·오토바이 (시티 100 만든 곳)' },
    { id: 'SBIO', name: '새빛바이오', sec: 'bio', p0: 23400, vol: 0.035, desc: '새빛 대학병원과 신약 개발 — 출렁임이 크다' },
    { id: 'GLXC', name: '은하건설', sec: 'build', p0: 9850, vol: 0.022, desc: '아파트·재개발. 집값과 같이 간다' },
    { id: 'MBLG', name: '물빛물류', sec: 'logi', p0: 31200, vol: 0.019, desc: '물빛동 창고길 물류센터' },
    { id: 'NURI', name: '누리엔터', sec: 'ent', p0: 54300, vol: 0.03, desc: '아이돌·게임 — 소문에 민감' },
    { id: 'GLXO', name: '은하정유', sec: 'energy', p0: 112000, vol: 0.016, desc: '정유·주유소 (은하 주유소)' },
    { id: 'DBFD', name: '달빛푸드', sec: 'food', p0: 15600, vol: 0.015, desc: '분식·한식 프랜차이즈 (김밥나라·떡볶이 연구소·돈까스 클럽)' },
    { id: 'OMSF', name: '엄마손F&B', sec: 'food', p0: 21300, vol: 0.022, desc: '치킨·피자·버거 (엄마손 치킨·화덕 피자·버거킹덤)' },
    { id: 'HSMG', name: '한식명가', sec: 'food', p0: 8450, vol: 0.02, desc: '전통 한식 (본가 설렁탕·족발 야시장·찜닭 명가)' },
    { id: 'ASKT', name: '아시안키친', sec: 'food', p0: 36700, vol: 0.025, desc: '아시아 음식 (홍콩반점·쌀국수 사이공·마라탕 화룡·스시 하나)' },
    { id: 'GLXF', name: '은하금융지주', sec: 'fin', p0: 42100, vol: 0.011, desc: '은행·증권 — 가장 덜 출렁인다' },
    { id: 'GSEC', name: '은하시큐리티', sec: 'secu', p0: 27800, vol: 0.02, desc: '경호·보안·CCTV — 도시에 사건·사고가 늘면 오른다' },
  ];
  const COINS = [
    { id: 'GLX', name: '갤럭시코인', p0: 48000000, vol: 0.05, beta: 1, desc: '대장 코인' },
    { id: 'NOVA', name: '노바체인', p0: 3200000, vol: 0.07, beta: 1.2, desc: '두 번째로 큰 코인' },
    { id: 'MOON', name: '문토큰', p0: 850, vol: 0.12, beta: 1.5, desc: '잡코인 — 크게 오르내린다' },
    { id: 'DLB', name: '딸배코인', p0: 12, vol: 0.22, beta: 2, desc: '라이더 커뮤니티 밈 코인. 하루 ±20%는 기본' },
  ];
  M.SEC = SEC; M.STOCKS = STOCKS; M.COINS = COINS;
  const SB = {}; for (const s of STOCKS) SB[s.id] = s; const CB = {}; for (const c of COINS) CB[c.id] = c;
  const DOW = ['월', '화', '수', '목', '금', '토', '일'];
  M.dow = day => DOW[((day - 1) % 7 + 7) % 7];
  const biz = day => ((day - 1) % 7 + 7) % 7 < 5;
  const OPEN = 9 * 60, CLOSE = 15 * 60 + 30, OPT_LAST = 15 * 60;
  const FEE_BUY = 0.00015, FEE_SELL = 0.0023, COIN_FEE = 0.0005, OPT_MUL = 10000, EDU_PRICE = 300000, REPORT_PRICE = 30000;
  const S = () => Game.S, D = () => Game.D;
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const gauss = () => { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()); };
  const abs = (day, t) => (day - 1) * 1440 + t;
  const dayOf = T => Math.floor(T / 1440) + 1, tmOf = T => T - (dayOf(T) - 1) * 1440;
  function tickSize(p) { return p < 2000 ? 1 : p < 5000 ? 5 : p < 20000 ? 10 : p < 50000 ? 50 : p < 200000 ? 100 : p < 500000 ? 500 : 1000; }
  const roundStock = p => { const k = tickSize(p); return Math.max(k, Math.round(p / k) * k); };
  const roundCoin = p => p >= 1000 ? Math.round(p) : p >= 10 ? Math.round(p * 100) / 100 : Math.round(p * 1000) / 1000;
  const won = v => fmtWon(Math.round(v));
  const fmtP = p => p >= 1000 ? Math.round(p).toLocaleString('ko-KR') : p.toLocaleString('ko-KR', { maximumFractionDigits: 3 });
  const pct = v => (v >= 0 ? '+' : '') + (v * 100).toFixed(2) + '%';
  const cls = v => v > 0.00001 ? 'up' : v < -0.00001 ? 'dn' : '';

  /* ---------- 상태 ---------- */
  function mk() {
    const s = S(); if (!s) return null;
    if (!s.mkt) {
      const st = {}, cn = {};
      for (const x of STOCKS) { const p = roundStock(x.p0 * (0.92 + Math.random() * 0.16)); st[x.id] = { p, prev: p, open: p, hi: p, lo: p, ticks: [p], closes: [p] }; }
      for (const c of COINS) { const p = roundCoin(c.p0 * (0.9 + Math.random() * 0.2)); cn[c.id] = { p, h24: [p], closes: [p] }; }
      s.mkt = { v: 1, t: null, st, cn, plan: {}, news: {}, hold: {}, coin: {}, fut: [], opt: [], edu: false, notes: [], alert: {}, fid: 1, idx0: null };
    }
    for (const x of STOCKS) if (!s.mkt.st[x.id]) { const p = roundStock(x.p0 * (0.92 + Math.random() * 0.16)); s.mkt.st[x.id] = { p, prev: p, open: p, hi: p, lo: p, ticks: [p], closes: [p] }; s.mkt.past = false; }
    if (!s.mkt.pend) s.mkt.pend = [];
    if (!s.mkt.fav) s.mkt.fav = {};   // ⭐ 즐겨찾기 — 오르내림 알림은 이 종목들만
    if (!s.mkt.past) backfill(s.mkt);
    return s.mkt;
  }
  // 지난 기록 채우기: 게임을 막 시작해도 30일 종가·24시간 차트가 비어 보이지 않게, 지금 값에서 거꾸로 무작위로 걸어 만든다
  // (예전 저장도 한 번 채운다 — 이미 쌓인 기록 앞에 붙임)
  function backfill(m) {
    const back = (last, n, sd) => { const out = [last]; let p = last; for (let i = 1; i < n; i++) { p = p / Math.exp(sd * gauss()); out.unshift(p); } return out; };
    for (const x of STOCKS) {
      const q = m.st[x.id], need = 30 - q.closes.length;
      if (need > 0) q.closes = back(q.closes[0], need + 1, x.vol * 1.2).slice(0, -1).map(roundStock).concat(q.closes);
    }
    for (const c of COINS) {
      const q = m.cn[c.id], need = 30 - q.closes.length;
      if (need > 0) q.closes = back(q.closes[0], need + 1, c.vol).slice(0, -1).map(roundCoin).concat(q.closes);
      const h = 145 - q.h24.length;
      if (h > 0) q.h24 = back(q.h24[0], h + 1, c.vol / 12).slice(0, -1).map(roundCoin).concat(q.h24);
    }
    m.past = true;
  }
  function ensurePlan(m, day) {
    for (let d = Math.max(1, day - 2); d <= day + 1; d++) {
      if (m.plan[d]) continue;
      const pv = m.plan[d - 1], sec = {}, stk = {}, cn = {};
      for (const k in SEC) sec[k] = (pv ? pv.sec[k] * 0.45 : 0) + gauss() * 0.014;
      for (const x of STOCKS) stk[x.id] = gauss() * 0.009;
      const mood = (pv ? pv.mood * 0.4 : 0) + gauss() * 0.025;
      for (const c of COINS) cn[c.id] = mood * c.beta + gauss() * c.vol * 0.3;
      const ev = [];
      if (biz(d) && Math.random() < 0.4) ev.push(stockEvent(d));
      if (Math.random() < 0.22) ev.push(coinEvent(d));
      const brands = brandList(), craze = brands.length && Math.random() < 0.3 ? { brand: pick(brands), mag: 0.04 + Math.random() * 0.06 } : null;
      m.plan[d] = { sec, stk, cn, mood, ev, craze };
    }
    for (const k in m.plan) if (+k < day - 3) delete m.plan[k];
    if (m.pend) m.pend = m.pend.filter(e => !e.done || e.rest);
  }
  /* ---------- 큰 사건 (하루 전에 정해 둔다 → 소문·뉴스 예고가 가능) ---------- */
  const EV_TXT = {
    BD24: [['분기 최대 실적… 비 오는 날 주문 폭주', '라이더 파업 예고에 배달 대란 우려'], ['배달비 인하 경쟁 종료, 수수료 인상', '개인정보 유출 사고']],
    GLXE: [['차세대 칩 대형 수주', '해외 빅테크와 공급 계약'], ['공장 화재로 생산 차질', '핵심 기술 유출 의혹']],
    HBMT: [['전기 오토바이 신차 호평', '해외 공장 증설 발표'], ['대규모 리콜', '노조 파업 돌입']],
    SBIO: [['신약 임상 3상 성공', '대형 제약사에 기술 수출'], ['임상 실패 발표', '식약처 허가 반려']],
    GLXC: [['대규모 재개발 수주', '은하시 신도시 지정 수혜'], ['부실 공사 의혹', '미분양 급증']],
    MBLG: [['대형 쇼핑몰 물류 계약', '자동화 센터 완공'], ['창고길 물류센터 화재', '세무조사 착수']],
    NURI: [['소속 아이돌 월드투어 매진', '신작 게임 대박'], ['소속 가수 논란', '신작 게임 출시 연기']],
    GLXO: [['국제 유가 급등 수혜', '정제 마진 사상 최대'], ['유가 폭락', '정유 공장 사고']],
    DBFD: [['신메뉴 전국 품절 대란', '해외 진출 성공'], ['식중독 사태', '원재료 값 폭등']],
    OMSF: [['월드컵 특수 치킨 주문 폭발', '신메뉴 양념 소스 대박'], ['닭값 폭등', '가맹점 갑질 논란']],
    HSMG: [['K-푸드 열풍에 해외 매장 확대', '설렁탕 밀키트 완판'], ['원산지 표시 위반 적발', '한우 값 폭등']],
    ASKT: [['마라 열풍 재점화', '동남아 진출 성공'], ['위생 점검 무더기 적발', '수입 식자재 통관 지연']],
    GLXF: [['기준금리 인상 수혜', '역대급 배당 발표'], ['대형 금융 사고', '부실 대출 적발']],
    GSEC: [['대형 경호 계약 수주', '스마트 CCTV 전국 납품'], ['개인정보 유출 사고', '경호 실패 논란']],
  };
  function stockEvent(d) {
    const x = pick(STOCKS), good = Math.random() < 0.5, mag = (0.08 + Math.random() * 0.2) * (good ? 1 : -1);
    return { k: 'stock', id: x.id, good, mag, t: OPEN + 60 + 30 * Math.floor(Math.random() * 9), text: pick(EV_TXT[x.id][good ? 0 : 1]), done: false };
  }
  const CEV = { good: ['대형 거래소 상장 확정', '유명 기업가가 "갖고 있다" 한마디', '대형 은행이 보관 서비스 시작', '해외 ETF 승인'], bad: ['거래소 해킹 사고', '정부 규제 발표', '큰손 지갑에서 대량 매도', '개발자 잠적설'] };
  function coinEvent(d) {
    // 호재·악재 크기는 대칭 (로그 수익률) — 한쪽으로 쏠리면 길게 보면 끝없이 오른다 (시험: 딸배코인 40일 만에 160배)
    const c = pick(COINS), good = Math.random() < 0.5, big = c.id === 'DLB' || c.id === 'MOON';
    const mag = (good ? 1 : -1) * (0.12 + Math.random() * (big ? 0.6 : 0.3));
    return { k: 'coin', id: c.id, good, mag, t: 10 * Math.floor(Math.random() * 144), text: pick(CEV[good ? 'good' : 'bad']), done: false };
  }
  const nm = id => (SB[id] || CB[id]).name;

  /* ---------- 시세 진행 ---------- */
  let quiet = false;
  function step(m, T) {
    const day = dayOf(T), tm = tmOf(T);
    ensurePlan(m, day);
    const pl = m.plan[day];
    // 코인 (10분마다)
    for (const c of COINS) {
      const q = m.cn[c.id], s10 = c.vol / 12;
      let r = pl.cn[c.id] / 144 + s10 * gauss() - 0.0003 * Math.log(q.p / c.p0);   // 아주 약하게 처음 값 쪽으로 (길게 보면 범위 안에서 논다)
      if (Math.random() < 0.0015) r += (Math.random() < 0.5 ? -1 : 1) * (0.03 + Math.random() * 0.07);   // 가끔 급등락
      for (const e of pl.ev) if (e.k === 'coin' && e.id === c.id && !e.done && tm >= e.t) { e.done = true; r += e.mag; breaking(m, e, day, tm); }
      q.p = Math.max(c.p0 * 0.0005, roundCoin(q.p * Math.exp(r)));
      q.h24.push(q.p); if (q.h24.length > 145) q.h24.shift();
      alertCoin(m, c, q);
    }
    if (tm === 0) { for (const c of COINS) { const q = m.cn[c.id]; q.closes.push(q.p); if (q.closes.length > 30) q.closes.shift(); } judge(m, day - 1, 'coin'); }
    // 주식 (평일 09:00 시초가 · 09:30~15:30 30분마다 · 15:30 마감)
    if (!biz(day)) return;
    if (tm === OPEN) openDay(m, day, pl);
    else if (tm > OPEN && tm <= CLOSE && (tm - OPEN) % 30 === 0 && m.openDay === day) stockTick(m, day, tm, pl);
    if (tm === CLOSE && m.openDay === day) closeDay(m, day);
  }
  function mu(m, pl, x) {
    let v = (pl.sec[x.sec] || 0) + (pl.stk[x.id] || 0);
    if (pl.craze) v += x.id === brandCo(pl.craze.brand) ? pl.craze.mag : x.id === 'BD24' ? pl.craze.mag * 0.3 : 0;
    const d = D(); if (d && pl.wx) v += pl.wx[x.sec] || 0;
    return v;
  }
  function openDay(m, day, pl) {
    // 날씨: 비·눈 오는 날은 배달 앱이 웃는다
    const d = D(), w = d && S().day === day ? d.weather : 'clear';
    pl.wx = w === 'rain' || w === 'snow' ? { plat: 0.012, food: 0.004 } : w === 'heat' ? { food: 0.006, energy: 0.004 } : {};
    for (const x of STOCKS) {
      const q = m.st[x.id], prev = q.p;
      q.prev = prev; q.lim = 0;
      const r = mu(m, pl, x) * 0.3 + x.vol * 0.4 * gauss();
      q.p = clampLim(q, roundStock(prev * Math.exp(r)));
      q.open = q.hi = q.lo = q.p; q.ticks = [q.p];
      m.alert[x.id] = 0; alertStock(m, x, q);
    }
    m.openDay = day;
    checkFut(m);
  }
  function clampLim(q, p) {
    const up = roundStock(q.prev * 1.3), dn = roundStock(q.prev * 0.7);
    return Math.min(up, Math.max(dn, p));
  }
  function stockTick(m, day, tm, pl) {
    for (const x of STOCKS) {
      const q = m.st[x.id];
      let r = mu(m, pl, x) * 0.7 / 13 + x.vol * 0.9 / Math.sqrt(13) * gauss() - 0.002 * Math.log(q.p / x.p0);
      for (const e of pl.ev) if (e.k === 'stock' && e.id === x.id && !e.done && tm >= e.t) { e.done = true; r += e.mag * 0.75; e.rest = e.mag * 0.25; breaking(m, e, day, tm); }
      else if (e.k === 'stock' && e.id === x.id && e.rest) { r += e.rest; e.rest = 0; }
      for (const e of m.pend) if (e.id === x.id && !e.done && (day > e.day || (day === e.day && tm >= e.t))) { e.done = true; r += e.mag * 0.75; e.rest = e.mag * 0.25; e.restDay = day; breaking(m, e, day, tm); }
      else if (e.id === x.id && e.rest && e.restDay === day) { r += e.rest; e.rest = 0; }
      q.p = clampLim(q, roundStock(q.p * Math.exp(r)));
      q.hi = Math.max(q.hi, q.p); q.lo = Math.min(q.lo, q.p); q.ticks.push(q.p);
      alertStock(m, x, q);
    }
    checkFut(m);
  }
  function closeDay(m, day) {
    for (const x of STOCKS) { const q = m.st[x.id]; q.closes.push(q.p); if (q.closes.length > 30) q.closes.shift(); }
    // 당일물 옵션 만기 정산
    const I = M.index(); let got = 0, n = 0;
    for (const o of m.opt.filter(o => o.day === day)) { const v = Math.floor(Math.max(0, o.type === 'C' ? I - o.K : o.K - I) * OPT_MUL * o.n); got += v; n++; realize(v - o.cost); S().money += v; }
    m.opt = m.opt.filter(o => o.day !== day);
    if (n) note(`🎯 옵션 ${n}건 만기 정산 — ${got > 0 ? won(got) + ' 받았다' : '모두 휴지 조각이 됐다'} (은하지수 ${I.toFixed(1)})`, got > 0 ? 'good' : 'bad');
    judge(m, day, 'stock');
    m.openDay = null;
  }
  // 힌트·뉴스가 맞았는지 채점 (그날이 끝나면)
  function judge(m, day, kind) {
    for (const n of m.notes) {
      if (n.ok != null || n.forDay !== day || !n.dir) continue;
      if (kind === 'stock' && n.kind === 'stock') { const q = m.st[n.target]; n.ok = Math.sign(q.p - q.prev) === n.dir; }
      else if (kind === 'stock' && n.kind === 'sec') { const L = STOCKS.filter(x => x.sec === n.target); const avg = L.reduce((a, x) => a + m.st[x.id].p / m.st[x.id].prev - 1, 0) / L.length; n.ok = Math.sign(avg) === n.dir; }
      else if (kind === 'coin' && n.kind === 'coin') { n.ok = Math.sign(m.cn[n.target].p - n.ref) === n.dir; }
    }
  }
  function breaking(m, e, day, tm) {
    const txt = `${e.good ? '📈' : '📉'} [속보] ${nm(e.id)} ${e.text}`;
    m.notes.push({ day: S().day, time: tm, src: '속보', text: txt, kind: 'news', ok: null });
    trimNotes(m);
    if (!quiet) push({ ic: '📰', h: '은하경제 · 속보', t: `${nm(e.id)} ${e.text}`, d: e.good ? '호재 — 매수세 몰린다' : '악재 — 매도 물량 쏟아진다', up: e.good });
  }

  /* ---------- 오르내림 알림 (폰 상단) ---------- */
  const queue = []; let curNote = null;
  function push(n) { if (queue.length > 6) queue.shift(); queue.push(n); }
  function alertStock(m, x, q) {
    const ch = q.p / q.prev - 1, b = Math.trunc(ch / 0.05), last = m.alert[x.id] || 0;
    const lim = q.p >= roundStock(q.prev * 1.3) ? 1 : q.p <= roundStock(q.prev * 0.7) ? -1 : 0;
    if (lim && q.lim !== lim) { q.lim = lim; if (!quiet && m.fav[x.id]) push({ ic: lim > 0 ? '🚀' : '💥', h: '은하증권 · 시세 알림', t: `${x.name} ${lim > 0 ? '상한가' : '하한가'}! ${pct(ch)}`, d: `${fmtP(q.p)}원 · ${held(x.id)}`, up: lim > 0 }); m.alert[x.id] = b; return; }
    if (b !== 0 && Math.abs(b) > Math.abs(last) || (b !== 0 && Math.sign(b) !== Math.sign(last))) {
      m.alert[x.id] = b;
      if (!quiet && m.fav[x.id]) push({ ic: b > 0 ? '📈' : '📉', h: '은하증권 · 시세 알림', t: `${x.name} ${b > 0 ? '급등' : '급락'} ${pct(ch)}`, d: `${fmtP(q.p)}원 · 전일 대비 · ${held(x.id)}`, up: b > 0 });
    }
  }
  function alertCoin(m, c, q) {
    const ref = q.h24[0], ch = q.p / ref - 1, own = (m.coin[c.id] || {}).q > 0, step = own ? 0.05 : 0.1;
    // 같은 단계는 6시간 안에 다시 알리지 않는다 (±10% 언저리에서 오르내리며 같은 알림이 반복되던 것)
    const b = Math.trunc(ch / step), k = 'c:' + c.id, last = m.alert[k] || { b: 0, T: -1e9 };
    if (b === 0) return;
    if (Math.sign(b) !== Math.sign(last.b) || Math.abs(b) > Math.abs(last.b) || m.t - last.T > 360) {
      m.alert[k] = { b, T: m.t };
      if (!quiet && m.fav[c.id]) push({ ic: '🪙', h: '은하코인거래소 · 시세 알림', t: `${c.name} 24시간 ${pct(ch)}`, d: `${fmtP(q.p)}원${own ? ' · 보유 중' : ''}`, up: b > 0 });
    }
  }
  function held(id) { const h = mk().hold[id]; return h && h.q ? `보유 ${h.q}주` : '미보유'; }
  M.phoneNote = function () {
    const now = performance.now();
    if (curNote && now - curNote.at > 5500) curNote = null;
    if (!curNote && queue.length) { curNote = queue.shift(); curNote.at = now; }
    if (!curNote) return '';
    const n = curNote, life = 1 - (now - n.at) / 5500;
    return `<div class="h"><span>${n.ic} ${n.h}</span><span>지금</span></div><div class="t" style="color:${n.up ? '#ff6b6b' : '#5aa9ff'}">${n.t}</div><div class="d">${n.d}</div>
      <div class="bt"><button class="ac" data-ph="invest">📈 투자 앱 열기</button></div><div class="tm"><i style="width:${Math.round(Math.max(0, life) * 100)}%"></i></div>`;
  };
  M.dismissNote = () => { curNote = null; };

  /* ---------- 매 프레임: 게임 시간을 따라간다 ---------- */
  M.update = function () {
    const s = S(), d = D(); if (!s || !d || d.prem === undefined || d.over) return;
    const m = mk(), now = abs(s.day, d.time);
    if (m.t == null) {
      m.t = Math.floor(now / 10) * 10; const day = dayOf(m.t), tm = tmOf(m.t); ensurePlan(m, day);
      if (biz(day) && tm >= OPEN && tm < CLOSE) openDay(m, day, m.plan[day]);   // 장중에 처음 시작(예전 저장)하면 바로 연다
    }
    if (now - m.t < 10) return;
    const long = now - m.t > 90, before = long ? COINS.map(c => m.cn[c.id].p) : null, st0 = long ? STOCKS.map(x => m.st[x.id].p) : null;
    quiet = long;
    let n = 0; while (m.t + 10 <= now && n < 2000) { m.t += 10; step(m, m.t); n++; }
    quiet = false;
    if (long && n > 9) {   // 자고 일어났거나 오래 쉬었으면 요약 (밀린 알림은 버린다)
      queue.length = 0; curNote = null;
      const parts = COINS.map((c, i) => m.fav[c.id] ? `${c.id} ${pct(m.cn[c.id].p / before[i] - 1)}` : null).filter(Boolean);
      const sMove = STOCKS.map((x, i) => ({ x, ch: m.st[x.id].p / st0[i] - 1 })).filter(q => m.fav[q.x.id] && Math.abs(q.ch) > 0.0001).sort((a, b) => Math.abs(b.ch) - Math.abs(a.ch)).slice(0, 2);
      if (parts.length || sMove.length) push({ ic: '💤', h: '⭐ 즐겨찾기 · 그동안의 시세', t: parts.length ? parts.slice(0, 2).join(' · ') : sMove.map(q => q.x.name + ' ' + pct(q.ch)).join(', '), d: parts.slice(2).join(' · ') + (parts.length && sMove.length ? ' · 주식 ' + sMove.map(q => q.x.name + ' ' + pct(q.ch)).join(', ') : ''), up: true });
    }
  };
  M.index = function () { const m = mk(); if (!m) return 1000; return 1000 * STOCKS.reduce((a, x) => a + m.st[x.id].p / x.p0, 0) / STOCKS.length; };
  M.isOpen = () => { const s = S(), d = D(); if (!s || !d || d.prem === undefined) return false; const T = abs(s.day, d.time), day = dayOf(T), tm = tmOf(T); return biz(day) && tm >= OPEN && tm < CLOSE; };
  function nextOpenTxt() {
    const s = S(), d = D(), T = abs(s.day, d.time); let day = dayOf(T), tm = tmOf(T);
    if (biz(day) && tm < OPEN) return `오늘(${M.dow(day)}) 09:00 개장`;
    do day++; while (!biz(day));
    return `${M.dow(day)}요일 09:00 개장`;
  }

  /* ---------- 거래 ---------- */
  function realize(v) { const st = D().st; if (!st) return; st.invest = (st.invest || 0) + v; if (v > 0) { st.income += v; st.invGain = (st.invGain || 0) + v; } else st.spend.invest = (st.spend.invest || 0) - v; }
  function note(t, c) { UI.toast(t, c || 'good'); }
  // 하루 매수 한도 (종목·코인마다) — 큰돈은 하루에 다 못 들어간다 (BUG-0004)
  function dayRoom(m, id, amt) {
    const day = S().day; if (!m.dayBuy || m.dayBuy.day !== day) m.dayBuy = { day };
    if ((m.dayBuy[id] || 0) + amt > ECON.MKT_DAY_CAP) return false;
    m.dayBuy[id] = (m.dayBuy[id] || 0) + amt; return true;
  }
  M.dayLeft = id => { const m = mk(); return !m.dayBuy || m.dayBuy.day !== S().day ? ECON.MKT_DAY_CAP : Math.max(0, ECON.MKT_DAY_CAP - (m.dayBuy[id] || 0)); };
  M.buyStock = function (id, q) {
    const m = mk(), x = SB[id], s = S(); q = Math.floor(q);
    if (!M.isOpen()) return note('📕 장이 열려 있지 않다 — ' + nextOpenTxt(), 'bad');
    if (q < 1) return;
    const p = m.st[id].p, cost = Math.ceil(p * q * (1 + FEE_BUY));
    if (cost > s.money) return note('돈이 부족하다', 'bad');
    if (!dayRoom(m, id, cost)) return note(`📕 오늘 ${x.name} 매수 한도(${won(ECON.MKT_DAY_CAP)}) — 호가 잔량이 부족하다`, 'bad');
    s.money -= cost; const h = m.hold[id] || (m.hold[id] = { q: 0, cost: 0 }); h.q += q; h.cost += cost;
    note(`📈 ${x.name} ${q}주 매수 — ${won(cost)} (주당 ${fmtP(p)}원)`); Fx.sfx('coin'); return true;
  };
  M.sellStock = function (id, q) {
    const m = mk(), x = SB[id], s = S(), h = m.hold[id]; q = Math.floor(q);
    if (!M.isOpen()) return note('📕 장이 열려 있지 않다 — ' + nextOpenTxt(), 'bad');
    if (!h || h.q < 1 || q < 1) return; q = Math.min(q, h.q);
    const p = m.st[id].p, get = Math.floor(p * q * (1 - FEE_SELL)), base = h.cost * q / h.q, pnl = get - base;
    s.money += get; h.cost -= base; h.q -= q; if (!h.q) delete m.hold[id];
    realize(pnl);
    note(`💰 ${x.name} ${q}주 매도 — ${won(get)} · 손익 ${pnl >= 0 ? '+' : ''}${won(pnl)}`, pnl >= 0 ? 'gold' : 'bad'); Fx.sfx('coin'); return true;
  };
  M.buyCoin = function (id, amt) {
    const m = mk(), c = CB[id], s = S(); amt = Math.floor(Math.min(amt, s.money));
    if (amt < 1000) return note('최소 1,000원부터 살 수 있다', 'bad');
    if (!dayRoom(m, id, amt)) return note(`📕 오늘 ${c.name} 매수 한도(${won(ECON.MKT_DAY_CAP)}) — 남은 한도 ${won(M.dayLeft(id))}`, 'bad');
    const p = m.cn[id].p, q = amt * (1 - COIN_FEE) / p;
    s.money -= amt; const h = m.coin[id] || (m.coin[id] = { q: 0, cost: 0 }); h.q += q; h.cost += amt;
    note(`🪙 ${c.name} ${won(amt)}어치 매수 (${q < 1 ? q.toFixed(6) : q.toFixed(2)}개)`); Fx.sfx('coin'); return true;
  };
  M.sellCoin = function (id, frac) {
    const m = mk(), c = CB[id], s = S(), h = m.coin[id]; if (!h || h.q <= 0) return;
    const q = frac >= 1 ? h.q : h.q * frac, p = m.cn[id].p, get = Math.floor(q * p * (1 - COIN_FEE)), base = h.cost * q / h.q, pnl = get - base;
    s.money += get; h.cost -= base; h.q -= q; if (h.q * p < 1) delete m.coin[id];
    realize(pnl);
    note(`💰 ${c.name} 매도 — ${won(get)} · 손익 ${pnl >= 0 ? '+' : ''}${won(pnl)}`, pnl >= 0 ? 'gold' : 'bad'); Fx.sfx('coin'); return true;
  };
  // 선물: 은하지수 롱/숏 × 레버리지, 증거금. 손실이 증거금의 90%에 닿으면 강제 청산
  M.openFut = function (dir, lev, margin) {
    const m = mk(), s = S(); margin = Math.floor(margin);
    if (!m.edu) return note('🔒 파생상품 교육을 먼저 받아야 한다 (중앙로 은하증권 본사)', 'bad');
    if (!M.isOpen()) return note('📕 장이 열려 있지 않다 — ' + nextOpenTxt(), 'bad');
    if (margin < 10000 || margin > s.money) return note('증거금은 10,000원 이상, 가진 돈 안에서', 'bad');
    if (margin > ECON.FUT_MAX) return note(`증거금은 한 번에 ${won(ECON.FUT_MAX)}까지`, 'bad');
    s.money -= margin;
    m.fut.push({ id: m.fid++, dir, lev, margin, entry: M.index() });
    note(`🎯 은하지수 선물 ${dir > 0 ? '매수(상승 베팅)' : '매도(하락 베팅)'} ×${lev} — 증거금 ${won(margin)}`, 'gold'); Fx.sfx('coin'); return true;
  };
  const futPnl = f => f.dir * (M.index() / f.entry - 1) * f.lev * f.margin;
  M.closeFut = function (id, forced) {
    const m = mk(), f = m.fut.find(q => q.id === id); if (!f) return;
    if (!forced && !M.isOpen()) return note('📕 장이 열려 있지 않다 — ' + nextOpenTxt(), 'bad');
    const pnl = Math.max(-f.margin, futPnl(f)), back = Math.floor(f.margin + pnl);
    S().money += back; realize(pnl); m.fut = m.fut.filter(q => q !== f);
    if (forced) push({ ic: '⚠️', h: '은하증권 · 반대매매', t: `선물 ×${f.lev} 강제 청산`, d: `손실 ${won(-pnl)} — 증거금이 바닥났다`, up: false });
    else note(`🎯 선물 청산 — ${won(back)} 돌려받음 · 손익 ${pnl >= 0 ? '+' : ''}${won(pnl)}`, pnl >= 0 ? 'gold' : 'bad');
    Fx.sfx(pnl >= 0 ? 'coin' : 'bad'); return true;
  };
  function checkFut(m) { for (const f of m.fut.slice()) if (futPnl(f) <= -f.margin * 0.9) M.closeFut(f.id, true); }
  // 옵션 (당일물): 권리금 = 내재가치 + 시간가치 (남은 시간·변동성으로), 1포인트 = 10,000원. 15:30에 내재가치로 정산
  const phi = x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
  const Phi = x => { const t = 1 / (1 + 0.2316419 * Math.abs(x)), y = 1 - phi(x) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429)))); return x >= 0 ? y : 1 - y; };
  function optPrice(type, K) {
    const s = S(), d = D(), I = M.index(), tm = tmOf(abs(s.day, d.time)), left = Math.max(0, CLOSE - tm) / (CLOSE - OPEN);
    const sd = Math.max(0.01, I * 0.017 * Math.sqrt(left)), z = (I - K) / sd;
    const call = (I - K) * Phi(z) + sd * phi(z), put = call - (I - K);
    return Math.max(0.05, type === 'C' ? call : put);
  }
  M.optStrikes = () => { const I = M.index(), a = Math.round(I / 5) * 5; return [-20, -10, -5, 0, 5, 10, 20].map(k => a + k); };
  M.optPrice = optPrice;
  M.buyOpt = function (type, K, n) {
    const m = mk(), s = S(), d = D(); n = Math.floor(n);
    if (!m.edu) return note('🔒 파생상품 교육을 먼저 받아야 한다 (중앙로 은하증권 본사)', 'bad');
    if (!M.isOpen() || tmOf(abs(s.day, d.time)) >= OPT_LAST) return note('📕 옵션은 평일 09:00~15:00에만 살 수 있다', 'bad');
    const cost = Math.ceil(optPrice(type, K) * OPT_MUL * n * 1.02); if (n < 1 || cost > s.money) return note('돈이 부족하다', 'bad');
    s.money -= cost; m.opt.push({ id: m.fid++, type, K, n, cost, day: dayOf(abs(s.day, d.time)) });
    note(`🎯 은하지수 ${type === 'C' ? '콜(오른다)' : '풋(내린다)'} ${K} × ${n}계약 — ${won(cost)} · 오늘 15:30 만기`, 'gold'); Fx.sfx('coin'); return true;
  };
  M.sellOpt = function (id) {
    const m = mk(), o = m.opt.find(q => q.id === id); if (!o) return;
    if (!M.isOpen()) return note('📕 장이 닫혀 있다', 'bad');
    const get = Math.floor(optPrice(o.type, o.K) * OPT_MUL * o.n * 0.97), pnl = get - o.cost;
    S().money += get; realize(pnl); m.opt = m.opt.filter(q => q !== o);
    note(`🎯 옵션 매도 — ${won(get)} · 손익 ${pnl >= 0 ? '+' : ''}${won(pnl)}`, pnl >= 0 ? 'gold' : 'bad'); Fx.sfx('coin'); return true;
  };

  /* ---------- 자산 ---------- */
  M.worth = function () {
    const m = mk(); if (!m) return { cash: 0, stock: 0, coin: 0, deriv: 0, total: 0 };
    let stock = 0, coin = 0, deriv = 0;
    for (const id in m.hold) stock += m.hold[id].q * m.st[id].p;
    for (const id in m.coin) coin += m.coin[id].q * m.cn[id].p;
    for (const f of m.fut) deriv += f.margin + Math.max(-f.margin, futPnl(f));
    for (const o of m.opt) deriv += optPrice(o.type, o.K) * OPT_MUL * o.n;
    const cash = S().money;
    return { cash, stock, coin, deriv, total: cash + stock + coin + deriv };
  };

  /* ---------- 정보: 음식점 귀띔 · TV 뉴스 · 증권사 리포트 ---------- */
  function trimNotes(m) { while (m.notes.length > 80) m.notes.shift(); }
  // 다음 "주식 날"(오늘 장이 아직이면 오늘, 아니면 다음 평일)
  function targetDay() { const s = S(), d = D(), T = abs(s.day, d.time); let day = dayOf(T); if (biz(day) && tmOf(T) < CLOSE - 30) return day; do day++; while (!biz(day)); return day; }
  const whenTxt = day => { const s = S(), d = D(), today = dayOf(abs(s.day, d.time)); return day === today ? '오늘' : day === today + 1 ? '내일' : M.dow(day) + '요일'; };
  const TIP = {
    up: ['손님들이 그러는데 {n} 요즘 분위기가 장난 아니래요. {w} 오를 거라던데요?', '우리 가게 단골이 {n} 다니는데, 회사에 좋은 일 있다고 싱글벙글하더라고요. {w} 오를지도?', '{n}? 사장님이 어제 잔뜩 샀대요. 뭔가 들은 게 있나 봐요 ㅎㅎ', '증권사 다니는 손님이 {n} {w} 간다고 귀띔해 주던데… 저도 살까 봐요.'],
    down: ['{n} 다니는 손님이 그러는데 회사 분위기 엄청 안 좋대요… {w} 좀 빠질 거래요.', '{n} 그거 요즘 안 좋은 소문 돌던데요? 저 같으면 {w}는 안 사요.', '아까 손님들이 {n} 다 판다고 난리던데… {w} 떨어진다고.', '{n}? 에이, 거기 {w} 내린대요. 우리 형이 거기 다녀요.'],
    cup: ['요즘 젊은 손님들 다 {n} 얘기만 해요. 곧 간다고… 진짜일까요?', '배달 기사님들 단톡방에서 {n} 곧 오른다고 난리던데요? 🚀', '{n} 큰손들이 몰래 사 모은대요. 하루 이틀 안에 뭐 있을 거라고…'],
    cdown: ['{n} 그거 큰손들이 던진다던데요? 조심하세요.', '{n} 샀다가 반토막 난 손님이 울면서 국밥 드시고 가셨어요… 더 빠진대요.', '거래소에서 {n} 뭔가 문제 있다는 소문이 있던데요. 당분간 빠질 거래요.'],
    evg: ['{n}에서 {w} 큰 발표가 있대요. 좋은 소식이라던데… 쉿!', '{n} 다니는 손님이 {w} 대박 뉴스 나온다고 입이 근질근질하더라고요.'],
    evb: ['{n} {w} 뭔가 터진대요. 안 좋은 쪽으로… 소문이에요 소문.', '{n} 다니는 단골이 {w} 회사 뒤집어진다고 한숨 쉬던데요.'],
  };
  const fill = (t, o) => t.replace(/\{(\w+)\}/g, (_, k) => o[k]);
  // 음식점 대화 → 낮은 확률로 귀띔 (가게마다 하루 한 번, 적중률 70%)
  M.restTip = function (rest, npc) {
    const s = S(), d = D(), m = mk(); if (!m) return null;
    d.mktTips = d.mktTips || {};
    if (d.mktTips[rest.name] || Math.random() > 0.14) return null;
    d.mktTips[rest.name] = true;
    const who = `${rest.rest.icon} ${rest.name} ${npc && npc.name ? npc.name : ''}`.trim();
    return makeTip(m, who, 0.7);
  };
  function makeTip(m, who, acc) {
    const s = S(), d = D(), now = abs(s.day, d.time);
    let n;
    if (Math.random() < 0.65) {   // 주식
      const day = targetDay(); ensurePlan(m, day); const pl = m.plan[day];
      const ev = pl.ev.find(e => e.k === 'stock' && !e.done && Math.random() < 0.6);
      const x = ev ? SB[ev.id] : pick(STOCKS);
      const truth = ev ? (ev.good ? 1 : -1) : Math.sign((pl.sec[x.sec] || 0) + (pl.stk[x.id] || 0)) || 1;
      const dir = Math.random() < acc ? truth : -truth;
      const rep = who.includes('리포트');
      const t = rep ? `[리포트] ${x.name} — ${whenTxt(day)} ${dir > 0 ? '매수 의견 (상승 예상)' : '매도 의견 (하락 예상)'}${ev ? ' · 중대 발표 예정' : ''}`
        : fill(pick(ev ? (dir > 0 ? TIP.evg : TIP.evb) : (dir > 0 ? TIP.up : TIP.down)), { n: x.name, w: whenTxt(day) });
      n = { kind: 'stock', target: x.id, dir, forDay: day, text: t };
    } else {   // 코인: 앞으로 하루 (오늘 밤 12시 지나 다음 날 끝까지)
      const day = dayOf(now) + 1; ensurePlan(m, day);
      const c = pick(COINS), truth = Math.sign(m.plan[day].cn[c.id]) || 1, dir = Math.random() < acc ? truth : -truth;
      n = { kind: 'coin', target: c.id, dir, forDay: day, ref: m.cn[c.id].p, text: who.includes('리포트') ? `[리포트] ${c.name} — 앞으로 하루 ${dir > 0 ? '상승' : '하락'} 예상` : fill(pick(dir > 0 ? TIP.cup : TIP.cdown), { n: c.name }) };
    }
    Object.assign(n, { day: s.day, time: d.time, src: who, ok: null });
    m.notes.push(n); trimNotes(m);
    return `${n.text}  (📒 투자 앱 정보 수첩에 적어 뒀다)`;
  }
  // TV 뉴스: 업계 호황/불황(75%) · 내일 발표 예고 · 코인 시장 분위기 · 오늘 속보
  const NEWS = {
    up: ['{s} 업계 호황… "주문이 밀려 공장 풀가동"', '{s} 업종에 외국인 매수세 몰려', '{s}, 정부 지원책 발표에 기대감↑', '{s} 업계 실적 시즌 "역대급" 전망'],
    down: ['{s} 업계 불황 우려… 재고 쌓여', '{s} 업종 실적 부진 전망', '{s}, 규제 강화 소식에 투자 심리 위축', '{s} 업계 "올해 최악" 한숨'],
    cup: ['가상화폐 시장, 큰손 매수세 유입', '코인 거래량 급증… "다시 불장 오나"'], cdown: ['가상화폐 시장 찬바람… 투자자 이탈', '코인 규제 논의에 시장 위축'],
  };
  function newsSet() {
    const m = mk(), s = S(), d = D(), T = abs(s.day, d.time), key = dayOf(T) + (tmOf(T) < CLOSE ? 'a' : 'p');
    if (m.news[key]) return m.news[key];
    for (const k in m.news) if (parseInt(k) < dayOf(T) - 1) delete m.news[k];
    const day = targetDay(); ensurePlan(m, day); const pl = m.plan[day], w = whenTxt(day);
    const L = [];
    const secs = Object.keys(SEC).sort(() => Math.random() - 0.5).slice(0, 3);
    for (const k of secs) {
      const truth = Math.sign(pl.sec[k] || 0) || 1, dir = Math.random() < 0.75 ? truth : -truth;
      L.push({ ic: dir > 0 ? '📈' : '📉', t: fill(pick(dir > 0 ? NEWS.up : NEWS.down), { s: SEC[k] }), sub: `${w} 장 전망`, kind: 'sec', target: k, dir, forDay: day });
    }
    for (const e of pl.ev) if (e.k === 'stock' && !e.done && Math.random() < 0.6) L.push({ ic: '🔎', t: `${nm(e.id)}, ${w} 중대 발표 예정… 시장 촉각`, sub: '좋은 소식일지 나쁜 소식일지는 아무도 모른다' });
    const cd = dayOf(T) + 1; ensurePlan(m, cd);
    const cTruth = Math.sign(m.plan[cd].mood) || 1, cDir = Math.random() < 0.7 ? cTruth : -cTruth;
    L.push({ ic: '🪙', t: pick(cDir > 0 ? NEWS.cup : NEWS.cdown), sub: '가상화폐 (앞으로 하루)', kind: 'coin', target: 'GLX', dir: cDir, forDay: cd, ref: m.cn.GLX.p });
    const cz = M.craze(); if (cz) L.push({ ic: cz.icon, t: `오늘 '${cz.brand}' 주문 폭주… SNS 챌린지 열풍`, sub: `가맹 본사 ${SB[brandCo(cz.brand)].name}·배달24 수혜 기대` });
    if (d.weather === 'rain' || d.weather === 'snow') L.push({ ic: '☔', t: '궂은 날씨에 배달 앱 주문 폭주', sub: '배달24 수혜 기대' });
    if (d.event && d.eventOn) L.push({ ic: '📢', t: `${d.event.where} ${d.event.name}로 교통 통제`, sub: '은하시 소식' });
    for (const n of m.notes.filter(q => q.src === '속보' && q.day === s.day).slice(-2)) L.push({ ic: '⚡', t: n.text.replace(/^[📈📉] \[속보\] /u, ''), sub: '오늘 속보' });
    return (m.news[key] = L);
  }
  // 뉴스를 보면 정보 수첩에 적는다 (같은 뉴스는 한 번만)
  M.watchNews = function (where) {
    const m = mk(), s = S(), d = D(), L = newsSet();
    for (const n of L) if (n.kind && !m.notes.some(q => q.text === n.t && q.forDay === n.forDay)) m.notes.push({ day: s.day, time: d.time, src: '📺 ' + where, text: n.t, kind: n.kind, target: n.target, dir: n.dir, forDay: n.forDay, ref: n.ref, ok: null });
    trimNotes(m);
    return L;
  };
  M.newsText = function (where) { return '📺 은하 뉴스 — ' + fmtTime(D().time) + '\n' + M.watchNews(where).map(n => `${n.ic} ${n.t}`).join('\n'); };
  M.newsHtml = function (where) {
    return `<h1>📺 은하 뉴스</h1><div class="sub">${S().day}일차(${M.dow(dayOf(abs(S().day, D().time)))}) ${fmtTime(D().time)} · 경제 소식 (📒 투자 앱 정보 수첩에 적어 둔다)</div>
      <div class="newsl">${M.watchNews(where).map(n => `<div class="nw"><span class="ic">${n.ic}</span><div><b>${n.t}</b><small>${n.sub || ''}</small></div></div>`).join('')}</div>`;
  };
  // TV 있는 식당 (국밥·설렁탕·김밥·중국집·치킨·족발 같은 곳)
  M.hasTV = rest => !!rest && /설렁탕|국밥|김밥|반점|치킨|족발|감자탕|짜장|순대|해장/.test(rest.name || '');

  /* ---------- 증권사: 교육 · 리포트 ---------- */
  M.educate = function () {
    const m = mk(), s = S(), d = D();
    if (m.edu || s.money < EDU_PRICE) return;
    s.money -= EDU_PRICE; d.st.spend.etc += EDU_PRICE; d.time += 120; m.edu = true;
    UI.toast('🎓 파생상품 투자 교육 수료! (2시간) — 투자 앱 › 🎯 선물·옵션 탭이 열렸다', 'gold'); Fx.sfx('ok');
  };
  M.report = function () {
    const m = mk(), s = S(), d = D();
    if (d.mktReport || s.money < REPORT_PRICE) return;
    s.money -= REPORT_PRICE; d.st.spend.etc += REPORT_PRICE; d.mktReport = true;
    const a = makeTip(m, '📊 은하증권 리포트', 0.8), b = makeTip(m, '📊 은하증권 리포트', 0.8);
    UI.toast('📊 애널리스트 리포트를 받았다 — 정보 수첩에 2건 적었다', 'gold');
    return [a, b];
  };
  /* ---------- 오늘의 유행 메뉴 (30%): 그 브랜드 콜이 몰리고, 가맹 본사(+배달24)가 오른다 ---------- */
  const BRAND_CO = { '엄마손 치킨': 'OMSF', '화덕 피자': 'OMSF', '버거킹덤': 'OMSF', '본가 설렁탕': 'HSMG', '족발 야시장': 'HSMG', '찜닭 명가': 'HSMG',
    '홍콩반점': 'ASKT', '쌀국수 사이공': 'ASKT', '마라탕 화룡': 'ASKT', '스시 하나': 'ASKT', '김밥나라': 'DBFD', '떡볶이 연구소': 'DBFD', '돈까스 클럽': 'DBFD' };
  const brandCo = b => BRAND_CO[b] || 'DBFD';
  M.brandCo = b => SB[brandCo(b)];
  let brands = null;
  function brandList() { if (!brands && typeof World !== 'undefined' && World.restaurants) { const seen = new Map(); for (const r of World.restaurants) if (!seen.has(r.rest.name) && r.rest.icon !== '☕') seen.set(r.rest.name, r.rest.icon); brands = [...seen.keys()]; M._icons = seen; } return brands || []; }
  M.craze = function () {
    const m = mk(), s = S(), d = D(); if (!m || !d || d.prem === undefined) return null;
    const day = dayOf(abs(s.day, d.time)); ensurePlan(m, day); const c = m.plan[day].craze;
    return c ? { brand: c.brand, icon: (M._icons && M._icons.get(c.brand)) || '🍽', mag: c.mag, co: SB[brandCo(c.brand)].name } : null;
  };
  /* ---------- 게임 속 사건 → 주가 (30% 확률) ----------
     그 자리에서 힌트 한 줄을 돌려준다 (토스트로 보여 줌) · 정보 수첩에도 적힌다 · 정한 날 장중에 📰 속보와 함께 터진다 */
  const LINK_P = 0.3;
  function schedule(id, mag, text, dMin, dMax) {
    const m = mk(), s = S(), d = D(), T = abs(s.day, d.time), today = dayOf(T), tm = tmOf(T);
    let day = today + dMin + Math.floor(Math.random() * (dMax - dMin + 1)), t;
    while (!biz(day)) day++;
    if (day === today && tm >= CLOSE - 60) { day++; while (!biz(day)) day++; }
    if (day === today && tm >= OPEN) t = Math.ceil((tm + 30 + Math.random() * 60) / 30) * 30;
    else t = OPEN + 30 * (2 + Math.floor(Math.random() * 9));
    t = Math.min(t, CLOSE - 30);
    m.pend.push({ k: 'stock', id, good: mag > 0, mag, day, t, text, done: false, linked: true });
    return day;
  }
  function linkNote(src, text, id, dir, day) { const m = mk(), s = S(), d = D(); m.notes.push({ day: s.day, time: d.time, src, text, kind: 'stock', target: id, dir, forDay: day, ok: null }); trimNotes(m); }
  const KEY_CO = ['GLXE', 'HBMT', 'SBIO', 'GLXC', 'MBLG', 'NURI', 'GLXO', 'GLXF', 'BD24'];
  const hashId = s => { let h = 7; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return KEY_CO[h % KEY_CO.length]; };
  M.link = function (kind, o) {
    const m = mk(); if (!m || Math.random() > LINK_P) return null;
    o = o || {};
    if (kind === 'blood') {   // 살린(못 살린) 환자가 기업 핵심 인물 → 며칠 뒤
      const id = pick(KEY_CO), x = SB[id];
      if (o.ok) {
        const day = schedule(id, 0.08 + Math.random() * 0.1, '핵심 임원 응급 수술 끝에 극적 회복… 경영 복귀', 1, 3);
        linkNote('🏥 응급 혈액 배송', `그날 살린 환자가 ${x.name} 핵심 임원이었다 — 회복 소식이 나오면 오를지도`, id, 1, day);
        return `🏥 간호사에게 문자: "그 환자분 ${x.name} 높은 분이셨대요… 기사님 덕분에 살았어요!" — 며칠 뒤 회복 소식이 나오면 주가가 움직일지도 (📒 정보 수첩)`;
      }
      const day = schedule(id, -(0.07 + Math.random() * 0.09), '핵심 임원 건강 악화설… 경영 공백 우려', 1, 3);
      linkNote('🏥 응급 혈액 배송 실패', `수술이 늦어진 환자가 ${x.name} 핵심 임원이었다는 소문 — 내릴지도`, id, -1, day);
      return `🏥 병원 앞에서 수군거림: "수술받던 사람… ${x.name} 높은 사람이래…" — 주가에 안 좋은 소식이 나올지도 (📒 정보 수첩)`;
    }
    if (kind === 'bully' || kind === 'thief') {   // 치안이 불안하다 → 경호·보안 업체
      const day = schedule('GSEC', 0.06 + Math.random() * 0.09, kind === 'bully' ? '학교폭력 잇따라… 사설 경호·보안 수요 급증' : '도심 소매치기 기승… 보안 서비스 가입 폭주', 0, 1);
      linkNote(kind === 'bully' ? '🏫 일진 참교육 실패' : '🚇 소매치기 놓침', `은하시 치안이 불안하다는 이야기가 퍼진다 — 은하시큐리티가 오를지도`, 'GSEC', 1, day);
      return kind === 'bully' ? '📰 "은하시 학교폭력 심각" — 동네 단톡방이 들끓는다. 경호·보안 업체(은하시큐리티)가 웃을지도 (📒 정보 수첩)'
        : '📰 "도심 소매치기 기승" — 지나가던 사람들이 웅성거린다. 보안 업체(은하시큐리티)가 웃을지도 (📒 정보 수첩)';
    }
    if (kind === 'quick') {   // 퀵 서류 = 그 회사 계약서
      const id = hashId(o.name), x = SB[id], win = o.ok && Math.random() < 0.6;
      const day = schedule(id, win ? 0.06 + Math.random() * 0.1 : -(0.05 + Math.random() * 0.08), win ? '대형 계약 체결 성공' : '대형 계약 막판 무산', 0, 1);
      linkNote('📄 퀵 서류 배송', `${x.name} 계약 서류였다 — ${win ? '계약 성공, 오를지도' : '계약 실패, 내릴지도'}`, id, win ? 1 : -1, day);
      return win ? `📄 서류를 받은 직원: "덕분에 계약 따냈어요!!" — 봉투에 ${x.name} 로고가 있었다. 곧 발표가 나면 오를지도 (📒 정보 수첩)`
        : o.ok ? `📄 "…서류는 왔는데, 계약은 날아갔네요." — ${x.name} 서류였다. 주가에 안 좋은 소식이 나올지도 (📒 정보 수첩)`
          : `📄 서류가 제때 안 가서 ${x.name} 계약이 무산됐다는 소문… (📒 정보 수첩)`;
    }
    return null;
  };
  M.EDU_PRICE = EDU_PRICE; M.REPORT_PRICE = REPORT_PRICE;
  M.edu = () => !!(mk() && mk().edu);
  // 중앙로 고층 빌딩 하나를 증권사로 (시설 마커·지도·F 로 들어가기)
  M.initWorld = function () {
    let best = null, bs = -1;
    for (const B of World.buildings) {
      if (!B.door || B.lux || B.special === 'landmark' || World.places.some(p => p.b === B)) continue;
      const ne = World.nearestEdge(B.door.x, B.door.z, 30); if (!ne || ne.e.name !== '중앙로') continue;
      const f = B.floors || 0; if (f > bs) { bs = f; best = B; }
    }
    if (!best) return;
    best.name = '은하증권 본사';
    World.places.push({ kind: 'broker', x: best.door.x, z: best.door.z, r: 6, name: '은하증권 본사', icon: '📈', b: best });
    M.broker = best;
  };

  /* ---------- 📈 투자 앱 (Tab 메뉴) ---------- */
  let pe = null, tab = 'stock', sel = { stock: 'BD24', coin: 'GLX' }, exp = { stock: false, coin: false }, scrollTo = false, range = 'day', qty = 1, camt = 100000, fdir = 1, flev = 5, fmar = 100000, oN = 1;
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  function spark(arr, w, h, prevLine) {
    if (!arr || arr.length < 2) return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${h >= 60 ? `<text x="${w / 2}" y="${h / 2 + 4}" text-anchor="middle" font-size="13" fill="#6a7684">아직 시세가 없다 — 장이 열리면 그려진다</text>` : ''}</svg>`;
    let lo = Math.min(...arr), hi = Math.max(...arr); if (prevLine != null) { lo = Math.min(lo, prevLine); hi = Math.max(hi, prevLine); }
    const k = hi - lo || 1, X = i => (i / (arr.length - 1) * (w - 2) + 1).toFixed(1), Y = v => (h - 2 - (v - lo) / k * (h - 4)).toFixed(1);
    const up = arr[arr.length - 1] >= (prevLine != null ? prevLine : arr[0]), col = up ? '#ff5a5a' : '#4a9aff';
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${prevLine != null ? `<line x1="0" x2="${w}" y1="${Y(prevLine)}" y2="${Y(prevLine)}" stroke="rgba(255,255,255,.25)" stroke-dasharray="3 3"/>` : ''}<polyline fill="none" stroke="${col}" stroke-width="${w > 200 ? 2.2 : 1.6}" points="${arr.map((v, i) => X(i) + ',' + Y(v)).join(' ')}"/></svg>`;
  }
  M.renderPage = function (el) {
    pe = el;
    if (!el._wired) {
      el._wired = true;
      el.addEventListener('click', e => {
        const b = e.target.closest('[data-iv]'); if (!b || b.disabled) return;
        const k = b.dataset.iv, v = b.dataset.v;
        if (k === 'fav') { const m = mk(); if (m.fav[v]) delete m.fav[v]; else m.fav[v] = 1; UI.toast(m.fav[v] ? `⭐ ${nm(v)} 즐겨찾기 — 크게 오르내리면 폰으로 알려 준다` : `☆ ${nm(v)} 즐겨찾기 해제`); }
        else if (k === 'tab') tab = v;
        else if (k === 'sel') { if (sel[tab] === v) exp[tab] = !exp[tab]; else { sel[tab] = v; exp[tab] = true; qty = 1; } scrollTo = exp[tab]; }
        else if (k === 'range') range = v;
        else if (k === 'q') qty = Math.max(1, v === 'max' ? maxQty() : v === 'all' ? ((mk().hold[sel.stock] || {}).q || 1) : qty + +v);
        else if (k === 'buyS') M.buyStock(sel.stock, qty);
        else if (k === 'sellS') M.sellStock(sel.stock, qty);
        else if (k === 'camt') camt = v === 'all' ? Math.floor(S().money) : +v;
        else if (k === 'buyC') M.buyCoin(sel.coin, camt);
        else if (k === 'sellC') M.sellCoin(sel.coin, +v);
        else if (k === 'fdir') fdir = +v; else if (k === 'flev') flev = +v; else if (k === 'fmar') fmar = v === 'all' ? Math.floor(S().money) : +v;
        else if (k === 'openF') M.openFut(fdir, flev, fmar);
        else if (k === 'closeF') M.closeFut(+v);
        else if (k === 'oN') oN = Math.max(1, oN + +v);
        else if (k === 'buyO') { const [t, K] = v.split(':'); M.buyOpt(t, +K, oN); }
        else if (k === 'sellO') M.sellOpt(+v);
        Fx.sfx('step'); draw();
      });
      el.addEventListener('change', e => {
        const i = e.target.closest('[data-in]'); if (!i) return;
        const v = Math.max(0, Math.floor(+i.value || 0));
        if (i.dataset.in === 'qty') qty = Math.max(1, v); else if (i.dataset.in === 'camt') camt = v; else if (i.dataset.in === 'fmar') fmar = v;
        draw();
      });
    }
    draw();
  };
  function maxQty() { const p = mk().st[sel.stock].p; return Math.max(1, Math.floor(S().money / (p * (1 + FEE_BUY)))); }
  function draw() {
    if (!pe) return;
    const m = mk(); if (!m) { pe.innerHTML = '<h1>📈 투자</h1><p>출근한 뒤에 쓸 수 있다</p>'; return; }
    M.update();
    const s = S(), d = D(), w = M.worth(), T = abs(s.day, d.time), open = M.isOpen(), st = d.st || {};
    let h = `<h1>📈 투자 <small style="font-size:13px;color:#9aa6b2">은하증권 MTS · 은하코인거래소</small></h1>
      <div class="sub">${s.day}일차(${M.dow(dayOf(T))}) ${fmtTime(d.time)} · ${open ? '<b style="color:#ff6b6b">● 주식 장 열림</b> (15:30 마감)' : '<b style="color:#9aa6b2">○ 주식 장 마감</b> — ' + nextOpenTxt()} · 🪙 코인은 언제나 · 은하지수 <b>${M.index().toFixed(2)}</b></div>
      <div class="ivsum"><div><small>총자산</small><b>${won(w.total)}</b></div><div><small>💵 현금</small><b>${won(w.cash)}</b></div><div><small>📈 주식</small><b>${won(w.stock)}</b></div><div><small>🪙 코인</small><b>${won(w.coin)}</b></div><div><small>🎯 파생</small><b>${won(w.deriv)}</b></div><div><small>오늘 실현 손익</small><b class="${cls(st.invest || 0)}">${(st.invest || 0) >= 0 ? '+' : ''}${won(st.invest || 0)}</b></div></div>
      <div class="seg ivtabs">${[['stock', '📈 주식'], ['coin', '🪙 코인'], ['deriv', m.edu ? '🎯 선물·옵션' : '🔒 선물·옵션'], ['note', `📒 정보 수첩 ${m.notes.filter(n => n.ok == null && n.dir).length ? '(' + m.notes.filter(n => n.ok == null && n.dir).length + ')' : ''}`]].map(([k, l]) => `<button data-iv="tab" data-v="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    if (tab === 'stock') h += stockTab(m, open); else if (tab === 'coin') h += coinTab(m); else if (tab === 'deriv') h += derivTab(m, open); else h += noteTab(m);
    pe.innerHTML = h;
    // 고른 종목 줄을 맨 위로 — 그 아래 상세(매수·매도·그래프)가 한 화면에 다 들어온다
    if (scrollTo) { scrollTo = false; const r = pe.querySelector('.ivrow.on'); if (r) r.scrollIntoView({ block: 'start' }); }
  }
  function stockTab(m, open) {
    let L = '<div class="ivlist">';
    const rows = [];
    for (const x of STOCKS) {
      const q = m.st[x.id], ch = q.p / q.prev - 1, hd = m.hold[x.id];
      rows.push(`<button class="ivrow ${sel.stock === x.id && exp.stock ? 'on' : ''}" data-iv="sel" data-v="${x.id}"><span class="fav ${m.fav[x.id] ? 'on' : ''}" data-iv="fav" data-v="${x.id}" title="즐겨찾기 — 오르내림 알림을 받는다">${m.fav[x.id] ? '★' : '☆'}</span><span class="nm">${x.name}<small>${SEC[x.sec]}</small></span>${spark(q.ticks, 70, 26, q.prev)}<span class="pr">${fmtP(q.p)}<small class="${cls(ch)}">${pct(ch)}${q.lim ? (q.lim > 0 ? ' ↑상' : ' ↓하') : ''}</small></span>${hd ? `<span class="hd">${hd.q}주</span>` : '<span class="hd"></span>'}<span class="ar">${sel.stock === x.id && exp.stock ? '▴' : '▾'}</span></button>`);
    }
    const x = SB[sel.stock], q = m.st[x.id], hd = m.hold[x.id], ch = q.p / q.prev - 1;
    const arr = range === 'day' ? q.ticks : q.closes.concat(open ? [q.p] : []);
    const ev = hd ? hd.q * q.p : 0, pl = hd ? ev * (1 - FEE_SELL) - hd.cost : 0;
    // 2026-11-27: 스크롤 없이 한 화면 — 위: 이름·값·설명·시세 한 줄 / 아래 왼쪽: 보유·수량·매수·매도 / 아래 오른쪽: 그래프
    const R = `<div class="ivdet cmp"><div class="dh"><span class="fav big2 ${m.fav[x.id] ? 'on' : ''}" data-iv="fav" data-v="${x.id}">${m.fav[x.id] ? '★ 즐겨찾기' : '☆ 즐겨찾기'}</span><b>${x.name}</b> <small>${x.id} · ${SEC[x.sec]}</small> <span class="dd">${esc(x.desc)}</span><div class="big ${cls(ch)}">${fmtP(q.p)}원 <small>${pct(ch)}</small></div>
        <div class="kvl">전일 ${fmtP(q.prev)} · 시가 ${fmtP(q.open)} · 고가 ${fmtP(q.hi)} · 저가 ${fmtP(q.lo)} · 상한 <span class="up">${fmtP(roundStock(q.prev * 1.3))}</span> · 하한 <span class="dn">${fmtP(roundStock(q.prev * 0.7))}</span></div></div>
      <div class="ivgrid"><div class="ivtrade">
        <div class="ivhold">${hd ? `보유 <b>${hd.q}주</b> · 평균 ${fmtP(Math.round(hd.cost / hd.q))}원 · 수익률 <b class="${cls(pl)}">${pct(pl / hd.cost)} (${pl >= 0 ? '+' : ''}${won(pl)})</b>` : '<span style="color:#9aa6b2">보유 0주</span>'}</div>
        <div class="qrow">수량 <input type="number" min="1" value="${qty}" data-in="qty"> 주 <button class="btn" data-iv="q" data-v="1">+1</button><button class="btn" data-iv="q" data-v="10">+10</button><button class="btn" data-iv="q" data-v="max">최대</button>${hd ? '<button class="btn" data-iv="q" data-v="all">전부</button>' : ''}</div>
        <div class="qrow">예상 ${won(q.p * qty)} <small style="color:#9aa6b2">(사기 수수료 0.015% · 팔기 수수료·세금 0.23%)</small></div>
        <div class="qrow"><button class="btn buy" data-iv="buyS" ${open ? '' : 'disabled'}>매수</button><button class="btn sell" data-iv="sellS" ${open && hd ? '' : 'disabled'}>매도</button></div>
        ${open ? '' : `<div class="dwhy">장이 닫혀 있다 — ${nextOpenTxt()}</div>`}</div>
      <div class="ivchart"><div class="seg">${[['day', '오늘 30분봉'], ['days', '30일 종가']].map(([k, l]) => `<button data-iv="range" data-v="${k}" class="${range === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        ${spark(arr, 360, 150, range === 'day' ? q.prev : null)}</div></div></div>`;
    STOCKS.forEach((x, i) => { L += rows[i]; if (exp.stock && sel.stock === x.id) L += R; });
    return `<div class="ivw">${L}</div></div><div class="ivhint">종목을 누르면 아래로 상세가 열린다 · 한 번 더 누르면 닫힌다</div>`;
  }
  function coinTab(m) {
    let L = '<div class="ivlist">';
    const rows = [];
    for (const c of COINS) {
      const q = m.cn[c.id], ch = q.p / q.h24[0] - 1, hd = m.coin[c.id];
      rows.push(`<button class="ivrow ${sel.coin === c.id && exp.coin ? 'on' : ''}" data-iv="sel" data-v="${c.id}"><span class="fav ${m.fav[c.id] ? 'on' : ''}" data-iv="fav" data-v="${c.id}" title="즐겨찾기 — 오르내림 알림을 받는다">${m.fav[c.id] ? '★' : '☆'}</span><span class="nm">${c.name}<small>${c.id}</small></span>${spark(q.h24, 70, 26)}<span class="pr">${fmtP(q.p)}<small class="${cls(ch)}">${pct(ch)}</small></span><span class="hd">${hd ? won(hd.q * q.p) : ''}</span><span class="ar">${sel.coin === c.id && exp.coin ? '▴' : '▾'}</span></button>`);
    }
    const c = CB[sel.coin], q = m.cn[c.id], hd = m.coin[c.id], ch = q.p / q.h24[0] - 1;
    const arr = range === 'day' ? q.h24 : q.closes.concat([q.p]), ev = hd ? hd.q * q.p : 0, pl = hd ? ev * (1 - COIN_FEE) - hd.cost : 0;
    const R = `<div class="ivdet cmp"><div class="dh"><span class="fav big2 ${m.fav[c.id] ? 'on' : ''}" data-iv="fav" data-v="${c.id}">${m.fav[c.id] ? '★ 즐겨찾기' : '☆ 즐겨찾기'}</span><b>${c.name}</b> <small>${c.id}</small> <span class="dd">${esc(c.desc)} · 상·하한 없음 · 자는 동안에도 움직인다</span><div class="big ${cls(ch)}">${fmtP(q.p)}원 <small>24시간 ${pct(ch)}</small></div></div>
      <div class="ivgrid"><div class="ivtrade">
        <div class="ivhold">${hd ? `보유 <b>${hd.q < 1 ? hd.q.toFixed(6) : hd.q.toFixed(2)}개</b> · 평가 ${won(ev)} · 수익률 <b class="${cls(pl)}">${pct(pl / hd.cost)} (${pl >= 0 ? '+' : ''}${won(pl)})</b>` : '<span style="color:#9aa6b2">보유 0개</span>'}</div>
        <div class="qrow w">금액 <input type="number" min="1000" step="1000" value="${camt}" data-in="camt"> 원 <button class="btn" data-iv="camt" data-v="10000">1만</button><button class="btn" data-iv="camt" data-v="100000">10만</button><button class="btn" data-iv="camt" data-v="1000000">100만</button><button class="btn" data-iv="camt" data-v="all">전액</button></div>
        <div class="qrow w"><button class="btn buy" data-iv="buyC">매수</button>${hd ? `<button class="btn sell" data-iv="sellC" data-v="0.25">25% 매도</button><button class="btn sell" data-iv="sellC" data-v="0.5">50% 매도</button><button class="btn sell" data-iv="sellC" data-v="1">전부 매도</button>` : ''}</div>
        <div class="dwhy" style="color:#9aa6b2">수수료 0.05% · 24시간 거래</div></div>
      <div class="ivchart"><div class="seg">${[['day', '24시간'], ['days', '30일']].map(([k, l]) => `<button data-iv="range" data-v="${k}" class="${range === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        ${spark(arr, 360, 150)}</div></div></div>`;
    COINS.forEach((c, i) => { L += rows[i]; if (exp.coin && sel.coin === c.id) L += R; });
    return `<div class="ivw">${L}</div></div><div class="ivhint">종목을 누르면 아래로 상세가 열린다 · 한 번 더 누르면 닫힌다</div>`;
  }
  function derivTab(m, open) {
    if (!m.edu) return `<div class="ivlock">🔒 <b>선물·옵션은 교육을 받아야 거래할 수 있습니다</b><br>중앙로 <b>📈 은하증권 본사</b>(지도의 📈)에 가서 <kbd>F</kbd> → 상담·교육 → 파생상품 투자 교육 (${won(EDU_PRICE)} · 2시간)<br><small>선물: 은하지수가 오를지 내릴지에 레버리지(2·5·10배)로 베팅 — 증거금의 90%를 잃으면 강제 청산<br>옵션: 오늘 15:30 만기 콜(오른다)·풋(내린다) — 잃는 건 산 값까지, 맞으면 몇 배</small></div>`;
    const I = M.index(), idxHist = STOCKS[0] ? m.st.BD24.ticks.map((_, i) => 1000 * STOCKS.reduce((a, x) => a + (m.st[x.id].ticks[i] || m.st[x.id].p) / x.p0, 0) / STOCKS.length) : [];
    let h = `<div class="ivw"><div class="ivdet" style="flex:1"><div class="dh"><b>은하지수</b> <small>10종목 평균 (처음 = 1000)</small><div class="big">${I.toFixed(2)}</div></div>${spark(idxHist, 420, 110)}
      <h3>📊 은하지수 선물</h3>
      <div class="qrow">방향 <span class="seg">${[[1, '📈 매수 (오른다)'], [-1, '📉 매도 (내린다)']].map(([v, l]) => `<button data-iv="fdir" data-v="${v}" class="${fdir === v ? 'on' : ''}">${l}</button>`).join('')}</span></div>
      <div class="qrow">레버리지 <span class="seg">${[2, 5, 10].map(v => `<button data-iv="flev" data-v="${v}" class="${flev === v ? 'on' : ''}">×${v}</button>`).join('')}</span></div>
      <div class="qrow">증거금 <input type="number" min="10000" step="10000" value="${fmar}" data-in="fmar"> 원 <button class="btn" data-iv="fmar" data-v="100000">10만</button><button class="btn" data-iv="fmar" data-v="1000000">100만</button><button class="btn" data-iv="fmar" data-v="all">전액</button></div>
      <div class="qrow"><button class="btn buy" data-iv="openF" ${open ? '' : 'disabled'}>진입</button> <small style="color:#9aa6b2">지수 1% 움직이면 증거금의 ${flev}% 손익 · 손실 90%에서 강제 청산</small></div>`;
    for (const f of m.fut) { const p = futPnl(f); h += `<div class="ivpos"><span>${f.dir > 0 ? '📈 매수' : '📉 매도'} ×${f.lev} · 진입 ${f.entry.toFixed(2)} · 증거금 ${won(f.margin)}</span><b class="${cls(p)}">${p >= 0 ? '+' : ''}${won(p)}</b><button class="btn" data-iv="closeF" data-v="${f.id}" ${open ? '' : 'disabled'}>청산</button></div>`; }
    h += `<h3>🎟 은하지수 옵션 (오늘 15:30 만기 · 1포인트 = ${won(OPT_MUL)})</h3>
      <div class="qrow">계약 수 <button class="btn" data-iv="oN" data-v="-1">−</button><b>${oN}</b><button class="btn" data-iv="oN" data-v="1">+</button> <small style="color:#9aa6b2">콜: 지수가 행사가보다 오른 만큼 · 풋: 내린 만큼 받는다. 15:00까지 살 수 있다</small></div>
      <table class="kv opt"><tr><td>행사가</td><td>📈 콜 (권리금)</td><td>📉 풋 (권리금)</td></tr>`;
    const can = open && tmOf(abs(S().day, D().time)) < OPT_LAST;
    for (const K of M.optStrikes()) h += `<tr><td>${K}${Math.abs(K - I) < 2.5 ? ' ★' : ''}</td><td><button class="btn" data-iv="buyO" data-v="C:${K}" ${can ? '' : 'disabled'}>${won(optPrice('C', K) * OPT_MUL * 1.02)}</button></td><td><button class="btn" data-iv="buyO" data-v="P:${K}" ${can ? '' : 'disabled'}>${won(optPrice('P', K) * OPT_MUL * 1.02)}</button></td></tr>`;
    h += '</table>';
    for (const o of m.opt) { const v = optPrice(o.type, o.K) * OPT_MUL * o.n * 0.97; h += `<div class="ivpos"><span>${o.type === 'C' ? '📈 콜' : '📉 풋'} ${o.K} × ${o.n} · 산 값 ${won(o.cost)}</span><b class="${cls(v - o.cost)}">${won(v)}</b><button class="btn" data-iv="sellO" data-v="${o.id}" ${open ? '' : 'disabled'}>팔기</button></div>`; }
    return h + '</div></div>';
  }
  function noteTab(m) {
    if (!m.notes.length) return '<div class="ivlock">📒 아직 들은 정보가 없다<br><small>음식점에서 대화하면 가끔 귀띔을 듣는다 (맞을 확률 약 70%) · 집이나 TV 있는 식당(국밥·김밥·중국집·치킨…)에서 뉴스 보기 · 은하증권 리포트</small></div>';
    let h = '<div class="ivnotes">';
    for (const n of m.notes.slice().reverse()) {
      const badge = n.ok == null ? (n.dir ? `<span class="nb wait">⏳ ${n.forDay ? whenTxtAbs(n.forDay) : ''}</span>` : '') : n.ok ? '<span class="nb ok">✓ 맞았다</span>' : '<span class="nb no">✗ 빗나감</span>';
      const tg = n.target ? (SB[n.target] || CB[n.target] ? nm(n.target) : SEC[n.target]) : '';
      h += `<div class="ivnote"><div class="nt">${n.dir ? (n.dir > 0 ? '🔺' : '🔻') : '📰'} ${esc(n.text)}</div><div class="ns">${n.day}일차 ${fmtTime(n.time)} · ${esc(n.src)}${tg ? ' · ' + tg : ''} ${badge}</div></div>`;
    }
    return h + '</div>';
  }
  const whenTxtAbs = day => `${M.dow(day)}요일 결과 대기`;
  M.refresh = () => draw();
  return M;
})();
