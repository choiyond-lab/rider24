// 가게 안 화면 (음식점·시설 공통)
//  · 음식점: 문 앞에서 E → 사장/직원과 대화 · 픽업 (Rest.open)
//  · 시설(편의점·카페·주유소·병원·오토바이 센터·옷가게·장비 매장): 문 앞에서 F → 점원과 대화 · 구매 화면 (Rest.openShop)
// 배경 그림 · 점원 상반신(배경과 따로 그림) · 아래 대화 상자 · 선택지.
// 나중에 그림이 생기면 Rest.ART 에 경로만 넣으면 바뀐다. 특수 NPC·퀘스트 선택지는 Rest.special / Rest.addChoice 로 붙인다.
const Rest = (() => {
  const R = {};
  /* ---------- 그림 자리: 가게 이름(또는 시설 종류) → 배경 이미지, NPC id(또는 역할) → 상반신 이미지 ---------- */
  R.ART = { bg: {}, npc: {}, food: {} };
  // 🎨 GPT 픽셀아트 (2026-11-26, art/specs.json → 에셋생성.js → art/에셋가공.html) — 가게마다 직원 3명(사장·직원1·직원2) 한 장 + 가게 안 배경 + 포장 음식
  //   그림이 없으면 예전 코드 그림 그대로 (img() 가 못 읽으면 null)
  const REST_SLUG = {"김밥나라":"gimbap","버거킹덤":"burger","카페 온도":"cafe_ondo","본가 설렁탕":"seolleong","홍콩반점":"hongkong","떡볶이 연구소":"tteok","쌀국수 사이공":"pho","마라탕 화룡":"mala","족발 야시장":"jokbal","돈까스 클럽":"donkatsu","스시 하나":"sushi","엄마손 치킨":"chicken","화덕 피자":"pizza","찜닭 명가":"jjimdak"};
  const CREW_SEX = {"gimbap":"ffm","burger":"mfm","cafe_ondo":"fmf","seolleong":"mfm","hongkong":"mmf","tteok":"ffm","pho":"ffm","mala":"mfm","jokbal":"mfm","donkatsu":"mfm","sushi":"mmf","chicken":"fmf","pizza":"mfm","jjimdak":"fmf","cafe":"fmf","cvs":"mfm","gas":"mmf","hospital":"mff","garage":"mmf","cloth":"fmf","gear":"mmf","gym":"mmf","broker":"mfm"};   // 그림 속 사람 성별 (사장·직원1·직원2) — 이름도 여기에 맞춘다
  for (const [nm, sl] of Object.entries(REST_SLUG)) { R.ART.bg[nm] = 'art/bg/bg_rest_' + sl + '.' + (window.ART_EXT || 'png'); R.ART.food[nm] = 'art/npc/food_' + sl + '.' + (window.ART_EXT || 'png'); }
  for (const k of ['cafe', 'cvs', 'gas', 'hospital', 'garage', 'cloth', 'gear', 'gym', 'broker']) R.ART.bg[k] = 'art/bg/bg_shop_' + k + '.' + (window.ART_EXT || 'png');   // 예) R.ART.bg['김밥나라'] = 'img/rest/gimbap.png'; R.ART.bg['cvs'] = 'img/shop/cvs.png'; R.ART.npc['owner'] = 'img/npc/owner.png'
  // 🎒 배달통 속 음식 아이콘 (포장 음식 그림 art/npc/food_*) — 그림이 없는 픽업(퀵·손님 태우기)은 가게 이모지
  R.foodIcon = (o, cls) => { const rr = o && o.rest && o.rest.rest, src = rr && R.ART.food[rr.name]; return src ? '<img class="iic' + (cls ? ' ' + cls : '') + '" src="' + src + '" alt="' + rr.icon + '" draggable="false" onerror="this.outerHTML=this.alt">' : (rr ? rr.icon : '📦'); };
  R.special = [];                     // 특수 NPC: { id, name, role: '단골 손님', when(venue, time) → true면 등장, look: {...}, greet: '…' }
  const extra = [];                   // 퀘스트 선택지: fn(venue, npc, orders) → { label, sub, run() } 또는 null
  R.addChoice = fn => extra.push(fn);
  const imgCache = {};
  const img = src => { if (!src) return null; let i = imgCache[src]; if (!i) { i = imgCache[src] = new Image(); i.src = src; } return i.complete && i.naturalWidth ? i : null; };

  // 🏃 가까운(60m) 음식점·시설의 배경·직원 그림을 미리 읽어 둔다 — 들어갔을 때 바로 새 그림이 뜨게 (game.js 가 1초마다 부른다)
  const pre = new Set();
  R.preloadNear = function (x, z) {
    const crew = (key, kind) => { const c = crewOf(key, kind); for (const k of ['owner', 'staff1', 'staff2']) if (c[k] && c[k].img) img(c[k].img); };
    for (const r of World.restaurants) if (!pre.has(r) && Math.hypot(r.door.x - x, r.door.z - z) < 60) { pre.add(r); img(R.ART.bg[r.rest.name]); img(R.ART.food[r.rest.name]); crew(r.name, 'rest'); }
    for (const p of World.places) if (KIND[p.kind] && !pre.has(p) && Math.hypot(p.x - x, p.z - z) < 60) { pre.add(p); img(R.ART.bg[p.kind]); crew(p.kind + ':' + (p.name || '') + ':' + Math.round(p.x) + ',' + Math.round(p.z), p.kind); }
  };
  /* ---------- 시설 종류 ---------- */
  const KIND = {
    cafe: { col: '#7a5a3a', icon: '☕', title: '카페', uni: 'apron', role: { owner: '사장님', staff1: '바리스타', staff2: '바리스타' }, buy: '☕ 주문하기', buySub: '커피·빵 사 두기' },
    cvs: { col: '#2e7d4f', icon: '🏪', title: '편의점 24', uni: 'vest', role: { owner: '점장님', staff1: '알바생', staff2: '알바생' }, buy: '🛒 물건 고르기', buySub: '먹을 것·음료·휴식' },
    gas: { col: '#c0392b', icon: '⛽', title: '은하 주유소', uni: 'gas', role: { owner: '소장님', staff1: '주유원', staff2: '주유원' }, buy: '⛽ 주유하기', buySub: '휘발유' },
    hospital: { col: '#c62828', icon: '🏥', title: '병원', uni: 'gown', role: { owner: '의사 선생님', staff1: '간호사', staff2: '간호사' }, buy: '🩺 접수하기', buySub: '진료·치료' },
    garage: { col: '#1f4e79', icon: '🔧', title: '오토바이 센터', uni: 'overall', role: { owner: '사장님', staff1: '정비사', staff2: '정비사' }, buy: '🔧 정비·개조 맡기', buySub: '소모품·개조·기종' },
    cloth: { col: '#7a3a8a', icon: '👕', title: '옷가게', uni: 'shop', role: { owner: '점장님', staff1: '직원', staff2: '직원' }, buy: '👕 옷 둘러보기', buySub: '헬멧·옷·신발' },
    gear: { col: '#26262c', icon: '🏍', title: '바이크 장비 매장', uni: 'shop', role: { owner: '점장님', staff1: '직원', staff2: '직원' }, buy: '🏍 장비 둘러보기', buySub: '보호 장비' },
    gym: { col: '#8a1a1a', icon: '🥊', title: '은하 복싱클럽', uni: 'shop', role: { owner: '관장님', staff1: '트레이너', staff2: '트레이너' }, buy: '🥊 기술 배우기', buySub: '커맨드 기술 · 스파링' },
    broker: { col: '#1a3a6a', icon: '📈', title: '은하증권 본사', uni: 'shop', role: { owner: '지점장님', staff1: 'PB 상담역', staff2: '상담원' }, buy: '📚 상담·교육', buySub: '파생상품 교육·리포트' },
  };
  R.KIND = KIND;

  /* ---------- 가게 사람들: 가게마다 정해진 사장 1 + 직원 2 (이름·생김새는 가게 이름으로 고정) ---------- */
  const SURN = ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임', '한', '오', '서', '신', '권', '황', '송', '홍'];
  const GM = ['철수', '민호', '정훈', '태식', '동욱', '성진', '재석', '영호', '준기', '상우'];
  const GF = ['영희', '미영', '수진', '은지', '혜원', '지은', '소라', '현정', '나래', '보람'];
  const SKIN = ['#f3d2b3', '#eac39f', '#e0b48c', '#d6a47a', '#f6dcc4'];
  const HAIR = ['#1d1a18', '#2d2420', '#3e2c22', '#5a3a26', '#151515'];
  const SHIRT = ['#f2f2f0', '#2b2f36', '#3b5c8a', '#6a7d5a', '#e6e0d0'];
  const FASHION = ['#e8d4c0', '#2b2f36', '#8a2a3a', '#3a5a7a', '#f2f2f0', '#c89a3a'];
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { let a = seed | 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const pk = (r, a) => a[Math.floor(r() * a.length)];
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const crews = new Map();
  // key: 가게를 가르는 이름, kind: 'rest'(음식점) 또는 시설 종류
  function crewOf(key, kind) {
    let c = crews.get(key); if (c) return c;
    const r = rng(hash(key)), K = KIND[kind];
    const mk = role => {
      const f = r() < 0.5, owner = role === 'owner';
      const n = {
        id: key + ':' + role, role, f, name: pk(r, SURN) + pk(r, f ? GF : GM),
        skin: pk(r, SKIN), hair: owner && r() < 0.45 ? pk(r, ['#8a8a88', '#a8a49c', '#6a6662']) : pk(r, HAIR),
        style: f ? pk(r, ['long', 'bob', 'bun', 'pony']) : pk(r, ['short', 'crew', 'side', owner ? 'bald' : 'short']),
        hat: owner ? (r() < 0.5 ? 'chef' : 'none') : (r() < 0.55 ? 'cap' : r() < 0.4 ? 'band' : 'none'),
        glasses: r() < (owner ? 0.4 : 0.2), shirt: owner ? '#f4f4f2' : pk(r, SHIRT),
        mood: role === 'staff2' ? 'tired' : 'bright', old: owner, uni: 'apron',
      };
      if (K) {   // 시설 직원은 그 가게 옷차림으로
        n.uni = K.uni; n.roleName = K.role[role];
        n.hat = 'none';
        if (kind === 'cvs') { n.shirt = pk(r, ['#f2f2f0', '#d8dde2', '#2b2f36']); n.hat = !owner && r() < 0.3 ? 'cap' : 'none'; }
        if (kind === 'cafe') { n.shirt = owner ? '#f4f4f2' : pk(r, ['#2b2f36', '#f2f2f0']); n.hat = !owner && r() < 0.35 ? 'band' : 'none'; }
        if (kind === 'gas') { n.shirt = '#f2f2f0'; n.hat = 'cap'; }
        if (kind === 'hospital') { if (owner) { n.shirt = '#3b5c8a'; n.uni = 'gown'; n.glasses = r() < 0.6; } else { n.shirt = '#8ec6d8'; n.uni = 'scrub'; n.f = true; n.name = pk(r, SURN) + pk(r, GF); n.style = pk(r, ['bun', 'bob', 'pony']); } n.mood = 'bright'; }
        if (kind === 'garage') { n.shirt = '#2a3a5a'; n.hat = r() < 0.5 ? 'cap' : r() < 0.5 ? 'band' : 'none'; }
        if (kind === 'cloth' || kind === 'gear') { n.shirt = pk(r, FASHION); n.mood = role === 'staff2' ? 'tired' : 'bright'; }
      }
      // 🎨 그림이 있는 가게면 그 그림 속 사람으로 (성별·이름 맞춤)
      const slug = kind === 'rest' ? (REST_SLUG[key] || (Object.entries(REST_SLUG).find(([nm]) => String(key).startsWith(nm)) || [])[1])   /* '김밥나라 은하점' → 김밥나라 */ : kind, sx = slug && CREW_SEX[slug];
      if (sx) {
        const i = { owner: 0, staff1: 1, staff2: 2 }[role], f2 = sx[i] === 'f';
        n.img = 'art/npc/crew_' + slug + '_' + i + '.' + (window.ART_EXT || 'png');
        if (f2 !== n.f) { n.f = f2; n.name = n.name[0] + pk(r, f2 ? GF : GM); }
      }
      return n;
    };
    c = { owner: mk('owner'), staff1: mk('staff1'), staff2: mk('staff2') };
    crews.set(key, c); return c;
  }
  // 시간표: 아침(~11시)·밤(21시~)은 사장, 점심~저녁은 직원 1·2가 한 시간씩 번갈아 (병원은 접수대에 간호사, 편의점 밤은 야간 알바)
  function npcAt(venue, key, kind, t) {
    for (const s of R.special) if (s.when && s.when(venue, t)) return s;
    const c = crewOf(key, kind), h = t / 60;
    if (kind === 'hospital') return Math.floor(h) % 2 === 0 ? c.staff1 : c.staff2;
    if (kind === 'cvs' && h >= 21) return c.staff2;
    if (h < 11 || h >= 21) return c.owner;
    return Math.floor(h) % 2 === 0 ? c.staff1 : c.staff2;
  }
  R.npcAt = (rest, t) => npcAt(rest, rest.name, 'rest', t); R.crewOf = rest => crewOf(rest.name, 'rest');
  const roleName = n => n.roleName || (n.role === 'owner' ? '사장님' : n.role === 'staff1' || n.role === 'staff2' ? '직원' : (n.role || ''));
  const tone = n => n.role === 'owner' ? 'owner' : n.mood === 'tired' ? 'tired' : 'bright';

  /* ---------- 대사: 음식점 ---------- */
  const L = {
    greetReady: {
      owner: ['어서 와요! 아, 배달이구나. 잠깐만요~ …자, 다 됐어요!', '어이구 기사님 오셨네. 잠시만… 마침 딱 나왔어요!', '왔어요? 배달이죠? 잠깐만요~ 여기 포장 다 해 놨어요.'],
      bright: ['어서오세요~! 아, 배달이시구나! 잠시만요… 네, 방금 나왔어요!', '어서오세요! 배달 기사님이시죠? 잠깐만요~ 다 됐어요!'],
      tired: ['…어서오세요. 아, 배달이요? 잠시만요… 여기요.', '어서오세요… 배달이죠. 나왔어요.'],
    },
    greetCook: {
      owner: ['어서 와요! 아, 배달이구나. 지금 한창 만드는 중이라 {n}분만 기다려 줘요.', '어이구 벌써 왔어요? 빠르네~ 아직 {n}분은 더 걸려요.'],
      bright: ['어서오세요~! 배달이시죠? 아직 조리 중이에요. {n}분 정도 걸려요!', '앗, 기사님 빨리 오셨네요! 주방에서 지금 만들고 있어요. {n}분만요!'],
      tired: ['어서오세요… 아 배달. 아직이에요. {n}분쯤?', '…배달이요? 아직 안 나왔어요. {n}분 정도요.'],
    },
    greetNone: {
      owner: ['어서 와요! …응? 기사님, 우리 가게 주문은 지금 없는데?', '어서 오세요~ 배달 기사님이네. 오늘은 우리 콜 없어요?'],
      bright: ['어서오세요~! 어… 저희 가게 배달 건은 없는 것 같은데요?', '어서오세요! 기사님, 혹시 다른 가게랑 헷갈리신 거 아니에요?'],
      tired: ['…어서오세요. 배달 건 없는데요.', '어서오세요… 지금 저희 주문 없어요.'],
    },
    give: {
      owner: ['자, 여기요! 뜨거우니까 조심해서 가요.', '맛있게 해 놨으니까 안 쏟게 잘 부탁해요!', '여기 있어요. 손님한테 맛있게 드시라고 전해 줘요~'],
      bright: ['여기 있습니다! 조심히 다녀오세요~', '포장 꼼꼼하게 했어요! 화이팅!', '네, 여기요! 오늘도 안전 운전하세요~'],
      tired: ['여기요. …조심히 가세요.', '네, 여기 있어요.', '…여기요. 수고하세요.'],
    },
    small: {
      all: ['요즘 경기가 영 안 좋아요. 배달 앱 수수료는 오르고… 남는 게 없어요.', '요즘 손님들 리뷰가 제일 무서워요 ㅎㅎ', '기사님들 덕분에 장사해요, 진짜로.', '저 앞 사거리 신호 엄청 길죠? 저도 매일 거기서 기다려요.', '요즘 차 많이 막히죠? 아까부터 경적 소리가 끊이질 않네요.'],
      owner: ['이 자리에서만 십오 년째예요. 동네가 많이 변했지…', '우리 애도 대학 가면 배달 알바 한다는데, 걱정이야.', '옛날엔 전화로 주문받았는데, 요즘은 다 앱이야. 편하긴 한데…'],
      bright: ['저 사실 다음 달부터 라이더 해 볼까 고민 중이에요! 어때요, 할 만해요?', '사장님 몰래 말씀드리는 건데, 오늘 주문 진짜 많아요 ㅋㅋ', '헬멧 멋있네요! 어디서 사셨어요?'],
      tired: ['저 오늘 마감까지예요… 우리 둘 다 힘내요.', '…주문이 끝이 없네요. 하아.', '어제 잠을 못 자서요… 신경 쓰지 마세요.'],
      morning: ['아침부터 고생 많으세요. 커피는 드셨어요?'],
      lunch: ['점심이라 주문이 밀려서 정신이 하나도 없어요!'],
      dinner: ['저녁 피크라 길 많이 막히죠? 조심히 다니세요.'],
      night: ['이 시간까지 일하세요? 밤길 조심하세요.'],
      rain: ['비 오는 날은 주문이 두 배예요. 길 미끄러우니까 진짜 조심하세요.'],
      snow: ['눈 오는데 오토바이 타도 괜찮아요? 바퀴 미끄러질 텐데…'],
      heat: ['오늘 진짜 덥죠? 물 꼭 챙겨 드세요. 쓰러지면 큰일 나요.'],
      event: ['오늘 {ev} 때문에 길 막혔다면서요? 손님들 주문도 늦게 들어와요.'],
      hurt: ['어디 다치신 데는 없어요? 얼굴이 안 좋아 보여요.'],
      combo: ['오늘 엄청 빠르시던데요? 기사님 빠르다고 소문났어요 ㅎㅎ'],
    },
    snack: {
      owner: '기사님 고생 많네. 이거 {s} 하나 먹고 해요. 밥은 먹고 다녀야지!',
      bright: '기사님 고생 많으시죠? 이거 {s} 서비스예요. 드시고 힘내세요!',
      tired: '…이거 {s}요. 남은 거예요. 드세요.',
    },
    snackOf: { '김밥나라': '김밥 꽁다리', '버거킹덤': '감자튀김', '카페 온도': '아이스 아메리카노', '본가 설렁탕': '식혜', '홍콩반점': '군만두', '떡볶이 연구소': '어묵 국물', '쌀국수 사이공': '짜조', '마라탕 화룡': '꿔바로우', '족발 야시장': '막국수', '돈까스 클럽': '미니 돈까스', '스시 하나': '유부초밥', '엄마손 치킨': '닭다리', '화덕 피자': '피자 한 조각', '찜닭 명가': '당면 한 접시' },
    soup: ['본가 설렁탕', '홍콩반점', '떡볶이 연구소', '쌀국수 사이공', '마라탕 화룡', '찜닭 명가'],
    bye: { owner: '조심히 가요~', bright: '안녕히 가세요~!', tired: '…안녕히 가세요.' },
  };
  /* ---------- 대사: 시설 ---------- */
  const SL = {
    greet: {
      cvs: { owner: ['어서오세요~ 오늘도 배달 다니세요? 천천히 보세요.', '어서오세요! 기사님 또 오셨네~'], bright: ['어서오세요~! 1+1 행사 하는 것도 있어요!', '어서오세요! 필요한 거 있으시면 말씀하세요~'], tired: ['…어서오세요.', '어서오세요… 계산은 여기서 해 드려요.'] },
      cafe: { owner: ['어서오세요~ 오늘은 뭘로 드릴까요?', '어서오세요! 기사님 늘 드시던 걸로?'], bright: ['어서오세요~! 주문 도와드릴까요?', '어서오세요! 오늘 원두 진짜 좋아요~'], tired: ['…어서오세요. 주문하시겠어요?'] },
      gas: { owner: ['어서오세요! 기름 넣으시게요?', '어이구 기사님, 오늘도 많이 달리셨네. 주유하시게?'], bright: ['어서오세요~! 얼마나 넣어 드릴까요?', '어서오세요! 가득이요?'], tired: ['…어서오세요. 주유요?'] },
      hospital: { owner: ['어디가 불편하세요?'], bright: ['어서오세요~ 접수 도와드릴게요. 어디가 불편하세요?', '안녕하세요! 처음 오셨어요? 신분증 보여 주시고요~'], tired: ['접수하시게요? 성함이요…'] },
      garage: { owner: ['어서 와요! 어디 고장 났어? 소리 이상해?', '왔어요? 오늘은 뭐 손볼까?'], bright: ['어서오세요! 정비 받으시게요?', '어서오세요~ 오토바이 상태 한번 봐 드릴까요?'], tired: ['…어서오세요. 뭐 고치시게요?'] },
      cloth: { owner: ['어서오세요~ 편하게 둘러보세요!', '어서오세요! 이번 시즌 신상 들어왔어요~'], bright: ['어서오세요~! 찾으시는 거 있으세요?', '어서오세요! 입어 보셔도 돼요~'], tired: ['…어서오세요. 둘러보세요.'] },
      gym: { owner: ['왔어? 주먹 쥐는 법부터 다시 배워야겠구만.', '어이 배달 청년, 오늘도 한 판 붙고 왔나?'], bright: ['어서오세요! 체험 스파링 해 보실래요?', '안녕하세요~ 기술 배우러 오셨어요?'], tired: ['…줄넘기 300개 하고 오세요.'] },
      broker: { owner: ['어서 오십시오. 투자 상담 받으러 오셨습니까?', '반갑습니다. 은하증권 본사입니다.'], bright: ['안녕하세요~ 은하증권입니다! 상담 도와드릴까요?', '어서오세요! 계좌는 앱으로 바로 쓰시면 되고요, 교육은 여기서 받으셔야 해요.'], tired: ['…어서오세요. 오늘 장 정말 힘드네요.'] },
      gear: { owner: ['어서오세요. 라이더시죠? 보호 장비는 목숨이에요.', '어서오세요! 장비 보러 오셨어요?'], bright: ['어서오세요~! 헬멧 새로 들어왔어요!', '어서오세요! 라이더 수트 한번 보실래요?'], tired: ['…어서오세요. 천천히 보세요.'] },
    },
    small: {
      cvs: ['밤에 물빛동 창고길 쪽엔 가지 마세요… 수상한 사람이 라이더한테 뭘 옮겨 달라고 한대요. 돈은 엄청 준다던데, 경찰한테 걸리면…', '요즘 라이더분들 새벽에 진짜 많이 오세요. 다들 고생이죠.', '자양강장제가 제일 잘 나가요. 다들 피곤한가 봐요.', '저 이번 달까지만 하고 그만둬요… 사장님한텐 비밀!', '삼각김밥은 전주비빔이 진리예요. 진짜로요.', '밤에 취객 오면 무서워요. 기사님이 좀 있다 가 주세요 ㅎㅎ'],
      cafe: ['요즘 원두값이 너무 올라서 큰일이에요.', '라이더분들은 아이스 아메리카노 제일 많이 드세요.', '저 사장님 몰래 라떼 아트 연습 중이에요 ㅋㅋ', '오후엔 근처 회사분들이 단체 주문을 하세요. 배달도 엄청 나가요.'],
      gas: ['물빛동 공장 쪽에서 밤마다 오토바이들이 상자 싣고 나가더라고요. 무슨 일인지는 몰라도 다들 엄청 서둘러요.', '기름값이 또 올랐어요. 저희도 남는 게 없어요.', '오토바이는 연비가 좋아서 부럽네요. 차는 기름 먹는 하마예요.', '타이어 공기압은 자주 봐 줘야 해요. 미끄러지면 큰일 나요.', '여기 주유소 이십 년 됐어요. 이 동네 라이더는 다 알아요.'],
      hospital: ['요즘 오토바이 사고 환자 진짜 많아요. 헬멧 꼭 쓰세요.', '무리하지 마세요. 쓰러져서 실려 오시는 분들 꽤 돼요.', '더운 날엔 물 자주 드세요. 열사병 환자가 많아요.', '대기 시간이 좀 있어요. 오늘 환자가 많네요.'],
      garage: ['창고길 뒷문 그 작업복 친구들 알아? 저녁 일곱 시 반 넘으면 나와. 걔들 일 하다가 오토바이 압수당한 놈 여럿 봤어. 돈은 세게 주지만.', '브레이크 패드는 아끼지 마. 그게 목숨 값이야.', '요즘 마개조 하는 친구들 많은데, 경찰한테 걸리면 골치 아파.', '오일은 제때 갈아 줘. 엔진 퍼지면 수리비가 몇 배야.', '이 차 관리 잘했네~ 다들 너처럼만 타면 우리 굶어 죽어 ㅎㅎ'],
      cloth: ['요즘은 라이더 패션도 유행이래요. 바람막이 잘 나가요.', '이 색 손님한테 잘 어울릴 것 같은데요?', '세일은 다음 주부터예요. 쉿~'],
      gym: ['가드는 그냥 들고만 있으면 안 돼. 맞기 직전에 딱! 그게 패링이야.', '건달들은 로우킥 좋아해. 앉아서 막아.', '잡기는 가드로 못 막아. 대신 헛치면 빈틈이 크지.', '어퍼컷으로 띄우면 떨어질 때 한 대 더 넣을 수 있어.', '도발은… 그냥 기분이야. 효과는 없어.', '체력 없을 땐 싸우지 마. 시작 체력이 지금 체력이니까.'],
      broker: ['선물은 레버리지라 한 방에 날아가요. 꼭 손절 라인 정하세요.', '음식점 사장님들이 의외로 정보통이에요. 단골들이 이것저것 흘리거든요.', '비 오는 날엔 배달24가 잘 오르더라고요. 기사님들 덕분에요 ㅎㅎ', '코인은 밤에 더 무서워요. 자고 일어나면 반토막 나 있기도 하고…', '뉴스에서 "중대 발표 예정" 나오면 그날은 출렁여요. 방향은 아무도 모르고요.', '상한가는 30%예요. 하루에 그 이상은 안 올라요. 코인은 그런 거 없고요.'],
      gear: ['헬멧은 무조건 풀페이스예요. 얼굴 갈리면 답 없어요.', '수트 하나 있으면 넘어져도 덜 다쳐요. 진짜로.', '장갑은 손바닥에 패드 있는 걸로 고르세요.'],
    },
    thanks: { owner: ['감사합니다~ 또 오세요!', '고마워요~ 조심히 다녀요!'], bright: ['감사합니다~!', '네~ 감사합니다! 좋은 하루 되세요!'], tired: ['…감사합니다.', '네, 감사합니다.'] },
    thanksBy: { broker: ['성투하세요! (성공 투자하세요)', '감사합니다. 손절도 투자입니다!'], hospital: ['수납 완료됐어요. 몸조심하세요~', '진료 끝났어요. 무리하지 마세요!'], garage: ['다 됐어! 시운전 한번 해 봐.', '끝났어요. 이제 쌩쌩할 거야~'], gas: ['가득 넣었어요! 안전 운전하세요~', '주유 끝났습니다~'] },
    bye: { owner: '또 와요~', bright: '안녕히 가세요~!', tired: '…안녕히 가세요.' },
  };
  const MENU = {
    '김밥나라': ['참치김밥 4,500', '라볶이 6,000', '쫄면 6,500', '돈까스 8,000'], '버거킹덤': ['킹덤버거 6,900', '치즈버거 5,500', '감자튀김 2,500', '콜라 2,000'],
    '카페 온도': ['아메리카노 3,500', '라떼 4,000', '크루아상 3,000', '바닐라라떼 4,500'], '본가 설렁탕': ['설렁탕 10,000', '도가니탕 14,000', '수육 25,000', '공기밥 1,000'],
    '홍콩반점': ['짜장면 6,000', '짬뽕 7,500', '탕수육 16,000', '볶음밥 7,000'], '떡볶이 연구소': ['떡볶이 5,000', '순대 4,500', '튀김 4,000', '어묵 3,000'],
    '쌀국수 사이공': ['양지쌀국수 9,500', '분짜 11,000', '짜조 6,000', '반미 7,000'], '마라탕 화룡': ['마라탕 100g 2,000', '마라샹궈 18,000', '꿔바로우 15,000', '볶음밥 6,000'],
    '족발 야시장': ['족발 中 32,000', '보쌈 中 30,000', '막국수 7,000', '주먹밥 3,000'], '돈까스 클럽': ['등심까스 9,500', '치즈까스 11,000', '우동 6,000', '카레 8,000'],
    '스시 하나': ['모둠초밥 15,000', '연어초밥 14,000', '우동 7,000', '유부초밥 5,000'], '엄마손 치킨': ['후라이드 18,000', '양념치킨 19,000', '반반 19,000', '치킨무 500'],
    '화덕 피자': ['마르게리타 16,000', '페퍼로니 18,000', '고르곤졸라 17,000', '콜라 2,000'], '찜닭 명가': ['찜닭 中 26,000', '찜닭 大 32,000', '당면 추가 2,000', '공기밥 1,000'],
  };
  const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] != null ? v[k] : '');
  const lines = (set, n) => set[tone(n)] || set.bright;

  /* ---------- 화면 ---------- */
  let el = null, cur = null;
  function build() {
    if (el) return;
    const d = document.createElement('div'); d.id = 'rst';
    d.innerHTML = `<div class="rbox"><canvas id="rstBg" width="960" height="720"></canvas><canvas id="rstNpc" width="420" height="580"></canvas>
      <div class="rsign" id="rstSign"></div><div class="rord" id="rstOrd"></div>
      <div class="rdlg" id="rstDlg"><div class="rnm" id="rstName"></div><div class="rtx" id="rstText"></div><div class="rch" id="rstCh"></div></div>
      <div class="rget" id="rstGet"><canvas width="320" height="240"></canvas><div class="rgt"></div><div class="rgs"></div></div>
      <div class="rshop" id="rstShop"><div class="sh-hd"><b id="shTitle"></b><div class="sh-tabs" id="shTabs"></div><span class="sh-money" id="shMoney"></span><button class="sh-x" data-x="1">✕ 닫기 <kbd>Esc</kbd></button></div>
        <div class="sh-bd"><div class="sh-grid" id="shGrid"></div><div class="sh-det" id="shDet"></div></div>
        <div class="sh-say" id="shSay"></div></div></div>`;
    document.body.appendChild(d);
    el = { root: d, bg: d.querySelector('#rstBg'), npc: d.querySelector('#rstNpc'), sign: d.querySelector('#rstSign'), ord: d.querySelector('#rstOrd'), name: d.querySelector('#rstName'), text: d.querySelector('#rstText'), ch: d.querySelector('#rstCh'), dlg: d.querySelector('#rstDlg'), get: d.querySelector('#rstGet'),
      shop: d.querySelector('#rstShop'), shTitle: d.querySelector('#shTitle'), shTabs: d.querySelector('#shTabs'), shMoney: d.querySelector('#shMoney'), shGrid: d.querySelector('#shGrid'), shDet: d.querySelector('#shDet'), shSay: d.querySelector('#shSay') };
    el.get.addEventListener('animationend', () => el.get.classList.remove('on'));
    el.ch.addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (b) choose(+b.dataset.c); });
    el.dlg.addEventListener('click', e => { if (!e.target.closest('[data-c]')) skip(); });
    el.shop.addEventListener('click', e => {
      const t = e.target.closest('[data-x],[data-cat],[data-i],[data-q],[data-buy]'); if (!t) return;
      if (t.dataset.x) closePanel();
      else if (t.dataset.cat != null) { shop.cat = t.dataset.cat; shop.sel = 0; shop.qty = 1; renderPanel(); }
      else if (t.dataset.i != null) { shop.sel = +t.dataset.i; shop.qty = 1; renderPanel(); Fx.sfx('step'); }
      else if (t.dataset.q) { shop.qty = Math.max(1, Math.min(shop.qmax || 1, shop.qty + +t.dataset.q)); renderPanel(); }
      else if (t.dataset.buy) doBuy();
    });
  }
  const orders = () => cur && cur.rest ? Game.G.active.filter(o => o.rest === cur.rest && o.state === 'toRest') : [];
  const leftMin = () => { const os = orders(); return os.length ? Math.max(0, Math.ceil(Math.max(...os.map(o => o.readyAt)) - Game.D.time)) : 0; };
  function openCommon(c) {
    build();
    cur = Object.assign({ talked: false, picked: false, t: 0, text: '', shown: 0, choices: [], speak: 0 }, c);
    shop = null; el.shop.classList.remove('on');
    el.root.style.display = 'flex';
    el.root.style.setProperty('--rc', cur.col);
    el.sign.innerHTML = `${cur.icon} ${cur.title}<small>${fmtTime(Game.D.time)}</small>`;
    el.name.textContent = (roleName(cur.npc) ? roleName(cur.npc) + ' · ' : '') + cur.npc.name;
    drawBg();
  }
  // 음식점
  R.open = function (rest) {
    const D = Game.D;
    img(R.ART.food[rest.rest.name]);   // 픽업 그림 미리 읽기 (픽업할 때 바로 보이게)
    openCommon({ rest, place: null, kind: 'rest', col: rest.rest.color, icon: rest.rest.icon, title: rest.name, npc: npcAt(rest, rest.name, 'rest', D.time), shopKind: rest.rest.icon === '☕' ? 'cafe' : null });
    const os = orders(), n = leftMin(), npc = cur.npc;
    const g = npc.greet ? npc.greet : fill(pick(lines(os.length ? (n > 0 ? L.greetCook : L.greetReady) : L.greetNone, npc)), { n });
    say(g, menu());
  };
  // 시설 (편의점·카페·주유소·병원·센터·옷가게·장비 매장)
  R.openShop = function (place) {
    const K = KIND[place.kind]; if (!K) return false;
    const key = place.kind + ':' + (place.name || '') + ':' + Math.round(place.x) + ',' + Math.round(place.z);
    const title = place.kind === 'cvs' ? K.title : place.kind === 'gas' ? K.title : (place.name || K.title);
    openCommon({ rest: null, place, kind: place.kind, col: K.col, icon: K.icon, title, npc: npcAt(place, key, place.kind, Game.D.time), shopKind: place.kind });
    const npc = cur.npc;
    say(npc.greet || pick(lines(SL.greet[place.kind], npc)), menu());
    return true;
  };
  R.close = function () { if (el) { el.root.style.display = 'none'; el.get.classList.remove('on'); el.shop.classList.remove('on'); } cur = null; shop = null; };
  R.isOpen = () => !!cur;
  function menu() {
    const c = [];
    if (cur.place) {   // 시설
      const K = KIND[cur.kind];
      c.push({ label: K.buy, sub: K.buySub, run: () => openPanel(cur.kind) });
      c.push({ label: cur.talked ? '💬 이야기 나눴다' : '💬 대화한다', sub: cur.talked ? '' : '⏱ +1분', off: cur.talked, run: talkShop });
      for (const f of extra) { const x = f(cur.place, cur.npc, []); if (x) c.push(x); }
      c.push({ label: '🚪 나간다', sub: '', run: () => Game.leaveRest() });
      return c;
    }
    const os = orders(), n = leftMin();
    c.push({ label: cur.talked ? '💬 이야기 나눴다' : '💬 대화한다', sub: cur.talked ? '' : '⏱ +1분', off: cur.talked, run: talk });
    if (os.length) c.push(n > 0 ? { label: '📦 기다렸다 픽업', sub: `⏱ 조리 ${n}분 남음 (+${n}분)`, run: pickup } : { label: `📦 픽업한다${os.length > 1 ? ` (${os.length}건)` : ''}`, sub: '바로', run: pickup });
    if (cur.shopKind) c.push({ label: '☕ 메뉴 주문 (사 두기)', sub: '가방에 넣기', run: () => openPanel(cur.shopKind) });
    if (Market.hasTV(cur.rest)) c.push({ label: cur.tv ? '📺 뉴스 봤다' : '📺 TV 뉴스 보기', sub: cur.tv ? '' : '⏱ +5분 · 경제 소식', off: cur.tv, run: () => { cur.tv = true; Game.D.time += 5; say(Market.newsText(cur.rest.name), menu()); } });
    for (const f of extra) { const x = f(cur.rest, cur.npc, os); if (x) c.push(x); }
    c.push({ label: '🚪 돌아간다', sub: os.length ? '음식은 나중에' : '', run: () => Game.leaveRest() });
    return c;
  }
  function say(text, choices) { cur.text = text; cur.shown = 0; cur.choices = choices || []; el.text.textContent = ''; el.ch.innerHTML = ''; renderOrd(); }
  function showChoices() {
    el.ch.innerHTML = cur.choices.map((c, i) => `<button data-c="${i}" ${c.off ? 'disabled' : ''}><kbd>${i + 1}</kbd> ${c.label}${c.sub ? `<small>${c.sub}</small>` : ''}</button>`).join('');
  }
  function skip() { if (!cur) return; if (cur.shown < cur.text.length) { cur.shown = cur.text.length; el.text.textContent = cur.text; showChoices(); } }
  function choose(i) {
    if (!cur) return;
    if (cur.shown < cur.text.length) { skip(); return; }
    const c = cur.choices[i]; if (!c || c.off) return;
    Fx.sfx('step'); c.run();
  }
  R.key = function (code) {
    if (!cur) return;
    if (shop) { panelKey(code); return; }
    if (el.get.classList.contains('on') && (code === 'Space' || code === 'Enter')) { el.get.classList.remove('on'); return; }   // 획득 그림 빨리 닫기
    const m = /^(Digit|Numpad)([1-9])$/.exec(code);
    if (m) choose(+m[2] - 1);
    else if (code === 'Space' || code === 'Enter') { if (cur.shown < cur.text.length) skip(); else if (cur.choices.length === 1) choose(0); }
    else if (code === 'Escape' || code === 'KeyE' || code === 'KeyF') Game.leaveRest();
  };
  function renderOrd() {
    const os = orders(), D = Game.D;
    el.ord.innerHTML = os.length ? '<b>🧾 주문서</b>' + os.map(o => { const n = Math.ceil(o.readyAt - D.time); return `<div>${o.rest.rest.icon} → ${o.dest.name}<span class="${n > 0 ? '' : 'ok'}">${n > 0 ? '조리 ' + n + '분' : '완료'}</span></div>`; }).join('') : '';
    el.ord.style.display = os.length ? 'block' : 'none';
  }

  /* ---------- 대화: 음식점 ---------- */
  function talk() {
    const D = Game.D, os = orders(), npc = cur.npc;
    cur.talked = true; D.time += 1;
    D.snacks = D.snacks || {};
    // 1) 낮은 확률: 간식 (가게마다 하루 한 번)
    if (!D.snacks[cur.rest.name] && Math.random() < 0.15) {
      D.snacks[cur.rest.name] = true;
      const hp = 12 + Math.floor(Math.random() * 7); D.hp = Math.min(100, D.hp + hp);
      say(fill(L.snack[tone(npc)], { s: L.snackOf[cur.rest.rest.name] || '간식' }) + `  (체력 +${hp})`, menu());
      Fx.sfx('coin'); return;
    }
    // 1.5) 낮은 확률: 주식·코인 귀띔 (가게마다 하루 한 번, 맞을 확률 70%)
    { const tip = Market.restTip(cur.rest, npc); if (tip) { say(tip, menu()); Fx.sfx('ok'); return; } }
    // 2) 이번 배달 주의사항
    if (os.length && Math.random() < 0.5) {
      const o = pick(os), c = [];
      if (o.stairs) c.push(`그 ${o.dest.name.replace(/ \(.*\)/, '')} ${o.floor}층은 엘리베이터 없는 빌라예요. 계단 각오하세요~`);
      if (Game.usesElevator(o) && o.floor >= 10) c.push(`${o.floor}층이요? 거기 엘리베이터 엄청 느려요. 시간 넉넉히 잡으세요.`);
      if (o.dest.lux) c.push('그 단지는 오토바이 못 들어가요. 정문에 세우고 뛰어가셔야 해요.');
      if (o.reg) c.push(`아, ${o.cust.nm} 님? 우리 가게 단골이세요. 친절하게 해 드리면 팁 잘 주세요.`);
      if (o.ask) { const f = Game.FOODS.find(q => q.id === o.ask); c.push(`그분 ${f.name} 좋아하시던데… 가방에 있으면 챙겨 드려요. ${f.icon}`); }
      if (o.long) c.push('거기 꽤 멀어요. 다리 건너가야 할걸요? 서두르세요.');
      if (L.soup.includes(cur.rest.rest.name)) c.push('국물 요리라 급하게 꺾거나 넘어지면 다 쏟아져요. 살살 가 주세요!');
      if (['apt', 'office', 'villa'].includes(o.dest.type) && !o.evDone) c.push('door');
      const e = Game.estimate(o); if (e.eta > e.limit - 3) c.push('손님이 빨리 좀 달래요… 많이 급하신가 봐요. 서둘러 주세요!');
      if (c.length) {
        let t = pick(c);
        if (t === 'door') { o.evDone = true; t = `참, 그 집 공동현관 비밀번호 바뀌었대요. 메모해 드릴게요. 문 앞에서 헤매지 마세요~  (이번 배달은 문 앞에서 헤매지 않는다)`; }
        say(t, menu()); return;
      }
    }
    // 3) 스몰토크 (시간·날씨·오늘 일에 맞춰)
    say(pick(smallPool(L.small.all.concat(L.small[tone(npc)] || []))), menu());
  }
  function smallPool(base) {
    const D = Game.D, S = L.small, h = D.time / 60, pool = base.slice();
    if (h < 11) pool.push(...S.morning); else if (h >= 11.5 && h < 13.5) pool.push(...S.lunch); else if (h >= 17.5 && h < 20) pool.push(...S.dinner); else if (h >= 21) pool.push(...S.night);
    if (S[D.weather]) pool.push(...S[D.weather], ...S[D.weather]);
    if (D.eventOn && D.event) pool.push(fill(S.event[0], { ev: D.event.name }));
    if (D.hp < 40 || (D.st && D.st.acc)) pool.push(...S.hurt);
    if ((D.combo || 0) >= 4) pool.push(...S.combo, ...S.combo);
    return pool;
  }
  /* ---------- 대화: 시설 (가끔 덤) ---------- */
  function talkShop() {
    const D = Game.D, S = Game.S, npc = cur.npc, k = cur.kind;
    cur.talked = true; D.time += 1;
    D.freebie = D.freebie || {};
    const key = cur.npc.id;
    if (!D.freebie[key] && Math.random() < 0.18) {
      D.freebie[key] = true;
      if (k === 'cvs' && Game.bagCount() < Game.bagCap()) { S.inv.gimbap = (S.inv.gimbap || 0) + 1; say('이거 유통기한 임박이라 폐기해야 하는 건데… 그냥 가져가세요! 🍙  (삼각김밥 +1, 가방에 넣었다)', menu()); Fx.sfx('coin'); return; }
      if (k === 'cafe' && Game.bagCount() < Game.bagCap()) { S.inv.americano = (S.inv.americano || 0) + 1; say('쿠폰 도장 열 개 다 찍으셨네요! 아메리카노 한 잔 서비스예요~ ☕  (아메리카노 +1, 가방에 넣었다)', menu()); Fx.sfx('coin'); return; }
      if (k === 'hospital') { D.hp = Math.min(100, D.hp + 5); say('사탕 하나 드세요~ 당 떨어지면 안 돼요. 🍬  (체력 +5)', menu()); Fx.sfx('coin'); return; }
      if (k === 'garage') { S.parts.tire = Math.min(1, S.parts.tire + 0.08); say('잠깐, 타이어 공기압 낮네. 이건 그냥 넣어 줄게~  (타이어 상태 +8%)', menu()); Fx.sfx('coin'); return; }
      if (k === 'gas') { D.heat = Math.max(0, (D.heat || 0) - 30); say('날도 더운데 생수 한 병 가져가요. 서비스!  (체온 게이지 -30)', menu()); Fx.sfx('coin'); return; }
    }
    say(pick(smallPool(SL.small[k] || L.small.all)), menu());
  }
  function pickup() {
    const D = Game.D, n = leftMin();
    if (n > 0) D.time += n;   // 주방 앞에서 기다린다
    const got = orders().filter(o => D.time >= o.readyAt);
    const k = Game.restPickup(cur.rest);
    cur.picked = true; drawBg();   // 조리대 위 포장 봉투가 사라진다
    if (k) showGet(got);
    const g = pick(lines(L.give, cur.npc));
    say((n > 0 ? `(주방에서 지글지글… ${n}분 기다렸다)\n` : '') + (k > 1 ? `${k}건 다 챙겼어요. ` : '') + g, menu());
  }

  /* ---------- 구매 화면: 분류 탭 · 물건 칸 · 오른쪽 자세히 보기(수량·사기) ---------- */
  let shop = null;
  function shopItems(kind) {
    const S = Game.S, D = Game.D, st = Game.stats(), out = [];
    const money = p => p > 0 && S.money < p ? '돈이 부족하다' : '';
    const food = (shop, cat) => Game.FOODS.forEach((f, i) => {
      if (f.shop !== shop) return;
      const have = S.inv[f.id] || 0;
      out.push({ cat, icon: f.icon, img: itemIcon('food', f), name: f.name, price: f.price, qty: true, badge: have ? have + '개' : '',
        desc: [f.note, `가방에 넣어 두었다가 멈춘 뒤 <kbd>${i + 1}</kbd> 키로 꺼내 먹는다`, `가방 ${Game.bagCount()} / ${Game.bagCap()}칸 · 같은 음식은 5개까지 한 칸`],
        why: () => money(f.price) || (Game.bagCount() >= Game.bagCap() && have % 5 === 0 ? '가방이 가득 찼다' : ''), buy: () => Game.act('buyFood', f.id), btn: '사기' });
    });
    const hpLine = () => `지금 체력 ${Math.ceil(D.hp)} / 100`;
    // 🎒 사고 대비 (설전 아이템, argue.js)
    const tools = shop => { for (const t of Argue.TOOLS) if (t.shop.includes(shop)) { const have = (S.tools && S.tools[t.id]) || 0;
      out.push({ cat: '🗣 사고 대비', icon: t.icon, img: itemIcon('tool', t), name: t.name, price: t.price, qty: true, badge: have ? have + '개' : '',
        desc: [t.desc, '사고가 나서 🗣 설전할 때 카드 고르기 전에 쓴다 (설전 한 번에 최대 2개)', `가방 ${Game.bagCount()} / ${Game.bagCap()}칸 · 같은 아이템은 5개까지 한 칸`],
        why: () => money(t.price) || (Game.toolRoom(t.id) ? '' : '가방이 가득 찼다'), buy: () => Game.act('buyTool', t.id), btn: '사기' }); } };
    if (kind === 'cvs') {
      food('cvs', '먹을 것');
      out.push({ cat: '바로 마시기·쉬기', icon: '🥤', name: '이온음료', price: 2000, desc: ['그 자리에서 바로 마신다', '체온 게이지 -70 (더운 날 열사병 예방)', `지금 체온 게이지 ${Math.round(D.heat || 0)}%`], why: () => money(2000), buy: () => Game.act('drink'), btn: '마시기' });
      tools('cvs');
      out.push({ cat: '바로 마시기·쉬기', icon: '🪑', name: '창가 자리에서 쉬기', price: 0, desc: ['10분 동안 앉아서 쉰다', '체력 +20 · 체온 게이지 -45', hpLine()], why: () => '', buy: () => Game.act('restCvs'), btn: '쉬기' });
    } else if (kind === 'cafe') {
      food('cafe', '음료·빵');
    } else if (kind === 'gas') {
      const need = Math.max(0, st.tank - S.fuel), full = Math.ceil(need * CFG.FUEL_PRICE / 100) * 100;
      const gauge = `연료 ${S.fuel.toFixed(1)} / ${st.tank.toFixed(1)}L · 약 ${(S.fuel * st.kmpl).toFixed(0)}km 주행 가능`;
      out.push({ cat: '주유', icon: '⛽', name: '가득 채우기', price: full, desc: [`${need.toFixed(1)}L · 리터당 ${fmtWon(CFG.FUEL_PRICE)}`, gauge], why: () => need < 0.05 ? '이미 가득 찼다' : (S.money <= 0 ? '돈이 없다' : ''), buy: () => Game.act('fuelFull'), btn: '주유' });
      out.push({ cat: '주유', icon: '💵', name: '5,000원어치', price: Math.min(5000, full), desc: [`약 ${(5000 / CFG.FUEL_PRICE).toFixed(1)}L`, gauge], why: () => need < 0.05 ? '이미 가득 찼다' : money(Math.min(5000, full)), buy: () => Game.act('fuel5000'), btn: '주유' });
    } else if (kind === 'hospital') {
      tools('hospital');
      out.push({ cat: '진료', icon: '🩺', name: '진료·치료 받기', price: 30000, desc: ['체력을 100으로 회복 · 체온 정상', '⏱ 20분 걸린다', hpLine()], why: () => D.hp >= 99 ? '지금은 치료가 필요 없다' : money(30000), buy: () => Game.act('treat'), btn: '진료' });
    } else if (kind === 'garage') {
      const st = Game.stats();
      for (const p of PARTS) {
        const c = S.parts[p.id], br = S.broken[p.id], g = partState(p, c, br, st);
        out.push({ cat: '소모품 정비', icon: p.icon, name: p.name, price: p.price, badge: br ? '고장' : Math.round(c * 100) + '%', bad: !!br || c < 0.25, gauge: { v: br ? 0 : c, txt: g.word, col: g.col },
          desc: [br ? '⚠ ' + p.broken : p.tip, g.left, g.eff, br || c < 0.97 ? '교체하면 → <b style="color:#7ee0a0">100%</b>' : ''], why: () => !br && c > 0.97 ? '아직 새것이다' : money(p.price), buy: () => Game.act('repair', p.id), btn: '교체' });
      }
      for (const u of UPGRADES) {
        const lv = Game.up(u.id), mx = lv >= u.max;
        out.push({ cat: '성능 개조', icon: u.icon, name: u.name, price: mx ? 0 : u.price[lv], badge: u.max > 1 ? `${lv}/${u.max}` : mx ? '장착' : '', bad: u.illegal, desc: [u.desc, upCompare(u, lv, mx, st), u.illegal ? '⚠ 불법 개조 — 단속에 걸리면 벌금' : '', mx ? '이미 끝까지 장착했다' : ''], why: () => mx ? '이미 장착했다' : money(u.price[lv]), buy: () => Game.act('upgrade', u.id), btn: '장착', priceTxt: mx ? '완료' : null });
      }
      for (const b of BIKES) {
        const own = S.owned.includes(b.id), on = S.bike === b.id;
        out.push({ cat: '기종 변경', icon: b.icon, name: b.name, price: own ? 0 : b.price, badge: on ? '탑승 중' : own ? '보유' : '', desc: [b.desc, on ? '<span style="color:#9aa6b2">지금 타고 있는 기종</span>' : bikeCompare(b)], why: () => on ? '지금 타고 있다' : own ? '' : money(b.price), buy: () => Game.act('buyBike', b.id), btn: own ? '갈아타기' : '구입', priceTxt: own ? '보유' : null });
      }
    } else if (kind === 'gym') {
      for (const k of Duel.SKILLS) { const has = Duel.has(k.id);
        out.push({ cat: '커맨드 기술', icon: '🥊', name: k.name, price: has ? 0 : k.price, badge: has ? '습득' : k.cmd, desc: [k.cmd + ' — ' + k.desc, '⏱ 1시간 훈련', '배우면 맞짱에서 쓸 수 있다 (스파링에선 미리 연습 가능)'],
          why: () => has ? '이미 배웠다' : money(k.price), buy: () => Duel.learn(k.id), btn: '배우기', priceTxt: has ? '습득' : null }); }
      out.push({ cat: '스파링', icon: '🤼', name: '스파링 (연습 대전)', price: 10000, desc: ['체육관 앞에서 트레이너와 연습 대전 — 결과는 과실과 상관없다', '배우지 않은 기술도 연습할 수 있다', '맞은 만큼 체력은 줄어든다'], why: () => money(10000), buy: () => Game.act('spar'), btn: '스파링' });
    } else if (kind === 'broker') {
      const edu = Market.edu();
      out.push({ cat: '교육', icon: '🎓', name: '파생상품 투자 교육', price: edu ? 0 : Market.EDU_PRICE, badge: edu ? '수료' : '',
        desc: ['선물·옵션 거래 자격 — 투자 앱(Tab › 📈 투자) › 🎯 선물·옵션 탭이 열린다', '레버리지·강제 청산·옵션 만기를 배운다', '⏱ 2시간 걸린다'],
        why: () => edu ? '이미 수료했다' : money(Market.EDU_PRICE), buy: () => Market.educate(), btn: '수강', priceTxt: edu ? '수료' : null });
      out.push({ cat: '리포트', icon: '📊', name: '오늘의 애널리스트 리포트', price: Market.REPORT_PRICE, badge: D.mktReport ? '받음' : '',
        desc: ['종목·코인 전망 2건 (맞을 확률 약 80%)', '투자 앱 › 📒 정보 수첩에 적힌다', '하루 한 번'],
        why: () => D.mktReport ? '오늘은 이미 받았다' : money(Market.REPORT_PRICE), buy: () => Market.report(), btn: '받기' });
    } else if (kind === 'cloth' || kind === 'gear') {
      tools(kind);
      const eq = S.gear.eq, own = S.gear.own;
      for (const [slot, sname, sic] of GEAR_SLOTS) for (const g of GEAR.filter(q => q.slot === slot && q.shop.includes(kind))) {
        const worn = Object.values(eq).includes(g.id), have = own.includes(g.id);
        out.push({ cat: sic + ' ' + sname, icon: g.icon, img: itemIcon('gear', g), name: g.name, price: have || worn ? 0 : g.price, badge: worn ? '착용 중' : have ? '가방' : g.premium ? '최고급' : '',
          desc: [g.def ? `사고 충격 -${Math.round(g.def * 100)}% (보호력 합 최대 60%)` : '보호 효과 없음', g.covers ? '상·하의 한 벌' : '', `지금 보호력 ${Math.round(Game.gearDef() * 100)}% · 가방 ${Game.bagCount()}/${Game.bagCap()}칸`],
          why: () => worn ? '이미 입고 있다' : have ? '' : (Game.bagCount() >= Game.bagCap() ? '가방이 가득 찼다' : money(g.price)),
          buy: () => Game.act(have ? 'equipGear' : 'buyGear', g.id), btn: have ? '입기' : '사기', priceTxt: worn ? '착용 중' : have ? '보유' : null });
      }
    }
    return out;
  }
  /* ---------- 🔧 오토바이 센터: 지금 상태 보여 주기 ---------- */
  const pctCol = v => v >= 0.5 ? '#7ee0a0' : v >= 0.25 ? '#ffd24a' : '#ff7a6a';
  // 부품 하나의 상태 말·색·남은 거리·지금 영향 (game.js wearPart: 1km 마다 1/수명 × 기종 마모 × 0.4 씩 닳는다)
  function partState(p, c, br, st) {
    const word = br ? '고장' : c < 0.25 ? '교체 필요' : c < 0.5 ? '주의' : c < 0.97 ? '양호' : '새것';
    const col = br ? '#ff5a4a' : pctCol(c);
    const kmLeft = Math.round(c * p.life / (st.wear * Game.WEAR_MUL));
    const left = br ? '<b style="color:#ff7a6a">지금 고장 — 바로 교체해야 한다</b>' : p.id === 'frame' ? '사고·넘어짐으로만 상한다' : `앞으로 약 <b>${kmLeft.toLocaleString()}km</b> 더 탈 수 있다`;
    let eff = '';
    if (p.id === 'frame') eff = `핸들링 지금 <b>${Math.round(br ? 72 : (0.86 + 0.14 * c) * 100)}%</b>`;
    else if (!br && c < 0.5) eff = '닳을수록 고장 확률이 올라간다';
    if (p.id === 'filter' && (br || c < 0.2)) eff = '⚠ 엔진오일이 2.5배 빨리 닳고 있다';
    return { word, col, left, eff };
  }
  const cmp = (lab, a, b, unit, dig) => { const f = v => (+v).toFixed(dig || 0); const up = b > a + 1e-9, dn = b < a - 1e-9; return `${lab} ${f(a)}${unit} → <b style="color:${up ? '#7ee0a0' : dn ? '#ff8a7a' : '#c6d0da'}">${f(b)}${unit}</b>`; };
  function upCompare(u, lv, mx, st) {
    if (mx) return '';
    const kmh = st.maxV * 3.6;
    if (u.id === 'engine') { const e = lv, k = (1 + 0.08 * (e + 1)) / (1 + 0.08 * e); return `지금 → 장착 후: ${cmp('최고', kmh, kmh * k, 'km/h')} · ${cmp('연비', st.kmpl, st.kmpl * (1 - 0.05 * (e + 1)) / (1 - 0.05 * e), 'km/L', 1)}`; }
    if (u.id === 'brake') return `지금 → 장착 후: ${cmp('제동력', 100, 125, '%')}`;
    if (u.id === 'bag') return `지금 → 장착 후: ${cmp('배달통', st.bag, Math.min(5, st.bag + 1), '칸')}`;
    return '';
  }
  function bikeCompare(b) {
    const S = Game.S, cur = BIKES.find(q => q.id === S.bike) || b;
    return `지금(${cur.name}) → 이 기종<br>${cmp('최고', cur.maxKmh, b.maxKmh, 'km/h')} · ${cmp('연비', cur.kmpl, b.kmpl, 'km/L')}<br>${cmp('탱크', cur.tank, b.tank, 'L', 1)} · ${cmp('배달통', cur.bag, b.bag, '건')}`;
  }
  // 왼쪽 아래 "내 오토바이 지금 상태" 요약 (모든 탭에서)
  function garageSummary() {
    const S = Game.S, st = Game.stats(), b = BIKES.find(q => q.id === S.bike) || BIKES[0];
    const chips = PARTS.map(p => { const c = S.parts[p.id], br = S.broken[p.id], v = br ? 0 : c;
      return `<span class="gp ${br ? 'br' : ''}" title="${p.name}"><em>${p.icon}</em><i><u style="width:${Math.round(v * 100)}%;background:${br ? '#ff5a4a' : pctCol(c)}"></u></i><small>${br ? '고장' : Math.round(c * 100) + '%'}</small></span>`; }).join('');
    const avg = PARTS.reduce((a, p) => a + (S.broken[p.id] ? 0 : S.parts[p.id]), 0) / PARTS.length, nb = PARTS.filter(p => S.broken[p.id]).length;
    return `<div class="sh-note"><div class="gh"><b>${b.icon} 내 오토바이 지금 상태</b><span style="color:${nb ? '#ff7a6a' : pctCol(avg)}">${nb ? '고장 ' + nb + '곳' : '평균 ' + Math.round(avg * 100) + '%'}</span></div>
      <div class="gs">${b.name} · 최고 ${Math.round(st.maxV * 3.6)}km/h · 연비 ${st.kmpl.toFixed(0)}km/L · 핸들링 ${Math.round(st.handling / b.handling * 100)}% · 연료 ${S.fuel.toFixed(1)}/${st.tank.toFixed(1)}L</div>
      <div class="gps">${chips}</div></div>`;
  }
  function openPanel(kind) {
    shop = { kind, cat: null, sel: 0, qty: 1, qmax: 1, say: '' };
    const K = KIND[kind];
    el.shTitle.textContent = `${K.icon} ${cur.place ? cur.title : (cur.title + ' 주문')}`;
    el.shop.classList.add('on');
    shop.say = kind === 'hospital' ? '접수 도와드릴게요~' : kind === 'garage' ? '어디 손볼까?' : kind === 'gas' ? '얼마나 넣어 드릴까요?' : '천천히 보세요~';
    renderPanel(); Fx.sfx('step');
  }
  function closePanel() { shop = null; el.shop.classList.remove('on'); if (cur) say(cur.place ? '더 필요한 거 있으세요?' : '또 필요한 거 있으면 말씀하세요~', menu()); }
  function renderPanel() {
    if (!shop) return;
    const S = Game.S, all = shopItems(shop.kind), cats = [...new Set(all.map(i => i.cat))];
    if (shop.cat == null || !cats.includes(shop.cat)) shop.cat = cats[0];
    const items = all.filter(i => i.cat === shop.cat);
    shop.items = items; shop.sel = Math.max(0, Math.min(items.length - 1, shop.sel));
    el.shTabs.innerHTML = cats.length > 1 ? cats.map(c => `<button data-cat="${c}" class="${c === shop.cat ? 'on' : ''}">${c}</button>`).join('') : '';
    el.shMoney.textContent = '💰 ' + fmtWon(S.money);
    const pTxt = it => it.priceTxt || (it.price > 0 ? fmtWon(it.price) : '무료');
    el.shGrid.innerHTML = items.map((it, i) => `<button class="sh-it ${i === shop.sel ? 'on' : ''} ${it.why() ? 'no' : ''}" data-i="${i}"><span class="ic">${it.img || it.icon}</span><span class="nm">${it.name}</span><span class="pr">${pTxt(it)}</span>${it.badge ? `<span class="bd ${it.bad ? 'bad' : ''}">${it.badge}</span>` : ''}</button>`).join('');
    if (shop.kind === 'garage') el.shGrid.insertAdjacentHTML('beforeend', garageSummary());
    const it = items[shop.sel];
    if (!it) { el.shDet.innerHTML = ''; return; }
    const why = it.why();
    let qmax = 1;
    if (it.qty && !why) { qmax = it.price > 0 ? Math.max(1, Math.min(9, Math.floor(S.money / it.price))) : 9; }
    shop.qmax = qmax; shop.qty = Math.min(shop.qty, qmax);
    const tot = it.price * (it.qty ? shop.qty : 1);
    el.shDet.innerHTML = `<div class="dic">${it.img || it.icon}</div><div class="dnm">${it.name}</div>
      ${it.gauge ? `<div class="dgauge"><div class="gl"><span>지금 상태</span><b style="color:${it.gauge.col}">${it.gauge.txt} · ${Math.round(it.gauge.v * 100)}%</b></div><i><u style="width:${Math.round(it.gauge.v * 100)}%;background:${it.gauge.col}"></u></i></div>` : ''}
      <div class="dds">${it.desc.filter(Boolean).map(d => `<div>${d}</div>`).join('')}</div>
      ${it.qty ? `<div class="dq"><button data-q="-1" ${shop.qty <= 1 ? 'disabled' : ''}>−</button><b>${shop.qty}</b><button data-q="1" ${shop.qty >= qmax ? 'disabled' : ''}>+</button><span>개</span></div>` : ''}
      <div class="dtot">${it.priceTxt ? it.priceTxt : tot > 0 ? '합계 <b>' + fmtWon(tot) + '</b>' : '<b>무료</b>'}</div>
      <button class="btn pri dbuy" data-buy="1" ${why ? 'disabled' : ''}>${it.btn}${it.qty && shop.qty > 1 ? ' ×' + shop.qty : ''} <kbd>Enter</kbd></button>
      <div class="dwhy">${why || ''}</div>`;
    el.shSay.innerHTML = shop.say ? `<b>${roleName(cur.npc) || ''} ${cur.npc.name}</b> “${shop.say}”` : '';
  }
  function doBuy() {
    const it = shop && shop.items[shop.sel]; if (!it || it.why()) return;
    const S = Game.S, m0 = S.money, sig = JSON.stringify([S.tools, S.inv, S.parts, S.broken, S.up, S.bike, S.owned, S.gear, Math.round(S.fuel * 100), Math.round(Game.D.hp)]);
    const n = it.qty ? shop.qty : 1;
    for (let i = 0; i < n; i++) { if (it.why()) break; it.buy(); }
    const sig2 = JSON.stringify([S.tools, S.inv, S.parts, S.broken, S.up, S.bike, S.owned, S.gear, Math.round(S.fuel * 100), Math.round(Game.D.hp)]);
    if (S.money !== m0 || sig !== sig2) {
      const by = SL.thanksBy[shop.kind];
      shop.say = pick(by && Math.random() < 0.7 ? by : lines(SL.thanks, cur.npc));
      el.shDet.classList.remove('ok'); void el.shDet.offsetWidth; el.shDet.classList.add('ok');
    }
    shop.qty = 1; renderPanel();
  }
  function panelKey(code) {
    if (code === 'Escape' || code === 'Backspace') { closePanel(); return; }
    if (code === 'Enter' || code === 'Space') { doBuy(); return; }
    const n = shop.items ? shop.items.length : 0, cols = 3;
    if (code === 'ArrowRight' || code === 'KeyD') shop.sel = Math.min(n - 1, shop.sel + 1);
    else if (code === 'ArrowLeft' || code === 'KeyA') shop.sel = Math.max(0, shop.sel - 1);
    else if (code === 'ArrowDown' || code === 'KeyS') shop.sel = Math.min(n - 1, shop.sel + cols);
    else if (code === 'ArrowUp' || code === 'KeyW') shop.sel = Math.max(0, shop.sel - cols);
    else if (code === 'Tab' || code === 'KeyQ' || code === 'KeyE') {   // 분류 넘기기
      const cats = [...new Set(shopItems(shop.kind).map(i => i.cat))], i = cats.indexOf(shop.cat);
      shop.cat = cats[(i + (code === 'KeyQ' ? cats.length - 1 : 1)) % cats.length]; shop.sel = 0;
    } else if (code === 'Equal' || code === 'NumpadAdd') shop.qty = Math.min(shop.qmax, shop.qty + 1);
    else if (code === 'Minus' || code === 'NumpadSubtract') shop.qty = Math.max(1, shop.qty - 1);
    else return;
    shop.qty = code.startsWith('Arrow') || /Key[WASDQE]|Tab/.test(code) ? 1 : shop.qty;
    renderPanel();
  }

  /* ---------- 픽업한 음식: 그림이 한 번 튀어나오고 '획득' 글이 뜬 뒤 사라진다 ---------- */
  function showGet(os) {
    const box = el.get, rest = cur.rest, F = 'rgba(30,20,16,.55)';
    const g = box.querySelector('canvas').getContext('2d'), W = 320, H = 240;
    g.clearRect(0, 0, W, H);
    const rg = g.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, 150); rg.addColorStop(0, 'rgba(255,214,110,.55)'); rg.addColorStop(1, 'rgba(255,214,110,0)'); g.fillStyle = rg; g.fillRect(0, 0, W, H);
    g.save(); g.translate(W / 2, H / 2); g.strokeStyle = 'rgba(255,220,140,.35)'; g.lineWidth = 6; for (let i = 0; i < 12; i++) { g.rotate(Math.PI / 6); g.beginPath(); g.moveTo(0, 70); g.lineTo(0, 112); g.stroke(); } g.restore();
    const art = img(R.ART.food[rest.rest.name]);
    if (art) { const s = Math.min((W - 40) / art.width, (H - 20) / art.height); g.drawImage(art, (W - art.width * s) / 2, (H - art.height * s) / 2, art.width * s, art.height * s); }
    else {
      const n = Math.min(3, os.length);
      for (let i = n - 1; i >= 0; i--) {
        const x = W / 2 + (i - (n - 1) / 2) * 58, y = 128 + i * 4, s = i === 0 ? 1 : 0.86;
        g.save(); g.translate(x, y); g.scale(s, s); g.rotate((i - (n - 1) / 2) * 0.08);
        g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(0, 78, 62, 10, 0, 0, 7); g.fill();
        g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = F;
        g.fillStyle = '#d9b47c'; g.beginPath(); g.moveTo(-52, -40); g.lineTo(52, -40); g.lineTo(58, 76); g.lineTo(-58, 76); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = '#c49a60'; g.beginPath(); g.moveTo(-52, -40); g.lineTo(52, -40); g.lineTo(46, -64); g.lineTo(-46, -64); g.closePath(); g.fill(); g.stroke();
        g.strokeStyle = '#8a6a40'; g.beginPath(); g.moveTo(-14, -64); g.quadraticCurveTo(0, -86, 14, -64); g.stroke();
        g.fillStyle = rest.rest.color; g.strokeStyle = F; g.beginPath(); g.arc(0, 16, 32, 0, 7); g.fill(); g.stroke();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 16, 25, 0, 7); g.fill();
        g.font = '30px "Segoe UI Emoji", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(rest.rest.icon, 0, 18);
        g.fillStyle = '#f6f2e6'; g.save(); g.rotate(0.12); g.fillRect(24, -36, 26, 34); g.fillStyle = '#9a9a9a'; for (let l = 0; l < 4; l++) g.fillRect(28, -30 + l * 7, 18, 2); g.restore();
        g.restore();
      }
      g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 4; g.lineCap = 'round';
      for (const dx of [-22, 0, 22]) { g.beginPath(); g.moveTo(W / 2 + dx, 52); g.bezierCurveTo(W / 2 + dx - 10, 40, W / 2 + dx + 10, 30, W / 2 + dx, 16); g.stroke(); }
    }
    const o = os[0], fl = o.dest.type === 'house' ? '' : ' ' + o.floor + '층';
    box.querySelector('.rgt').textContent = os.length > 1 ? `🎉 음식 ${os.length}건 픽업 완료!` : `🎉 ${rest.rest.icon} ${rest.rest.name} 음식 픽업 완료!`;
    box.querySelector('.rgs').innerHTML = os.map(q => `📦 배달통에 넣었다 → <b>${q.dest.name}${q.dest.type === 'house' ? '' : ' ' + q.floor + '층'}</b>`).join('<br>') || fl;
    box.classList.remove('on'); void box.offsetWidth; box.classList.add('on');
    clearTimeout(box._t); box._t = setTimeout(() => box.classList.remove('on'), 2600);
    Fx.sfx('coin');
  }

  /* ---------- 그림 도우미 ---------- */
  function mix(a, b, t) {
    const p = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    const x = p(a), y = p(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
  }
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  const KF = '"Malgun Gothic", sans-serif', EF = '"Segoe UI Emoji", sans-serif';
  // 바깥이 보이는 창 (시간·날씨에 따라)
  function windowView(g, x, y, w, h, frame) {
    const D = Game.D, hh = D.time / 60;
    const sky = hh < 17 ? (D.weather === 'rain' || D.weather === 'snow' ? ['#8a96a4', '#b4bcc6'] : ['#7fb6e6', '#cfe6f6']) : hh < 19.5 ? ['#e48a5a', '#f6c890'] : ['#141c30', '#2a3654'];
    g.save(); rr(g, x, y, w, h, 6); g.clip();
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, sky[0]); gr.addColorStop(1, sky[1]); g.fillStyle = gr; g.fillRect(x, y, w, h);
    g.fillStyle = hh >= 19.5 ? '#0c1220' : 'rgba(60,70,84,.55)';
    for (let i = 0; i < 6; i++) { const bw = w / 5, bx = x + i * bw * 0.9 - 6, bt = y + h * (0.35 + ((i * 37) % 30) / 100); g.fillRect(bx, bt, bw * 0.8, y + h - bt); }
    if (hh >= 19.5) { g.fillStyle = '#ffd97a'; for (let i = 0; i < 18; i++) g.fillRect(x + 8 + (i * 37) % (w - 16), y + h * 0.45 + (i * 23) % (h * 0.5), 6, 8); }
    if (D.weather === 'rain') { g.strokeStyle = 'rgba(220,230,240,.55)'; g.lineWidth = 1.5; for (let i = 0; i < 40; i++) { const px = x + (i * 53) % w, py = y + (i * 37) % h; g.beginPath(); g.moveTo(px, py); g.lineTo(px - 5, py + 16); g.stroke(); } }
    if (D.weather === 'snow') { g.fillStyle = '#fff'; for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(x + (i * 53) % w, y + (i * 37) % h, 2.2, 0, 7); g.fill(); } }
    g.restore();
    g.strokeStyle = frame || '#5a4434'; g.lineWidth = 10; rr(g, x, y, w, h, 6); g.stroke();
    g.lineWidth = 6; g.beginPath(); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y + h); g.stroke();
  }
  function lamps(g, xs, warm) {
    for (const x of xs) {
      g.strokeStyle = '#3a3030'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 30); g.stroke();
      g.fillStyle = '#2a2424'; g.beginPath(); g.moveTo(x - 26, 50); g.lineTo(x + 26, 50); g.lineTo(x + 12, 30); g.lineTo(x - 12, 30); g.fill();
      const c = warm ? '255,220,150' : '230,245,255', lg = g.createRadialGradient(x, 54, 2, x, 70, 120); lg.addColorStop(0, `rgba(${c},.5)`); lg.addColorStop(1, `rgba(${c},0)`); g.fillStyle = lg; g.fillRect(x - 130, 40, 260, 160);
    }
  }
  function tubeLights(g, xs) { for (const x of xs) { g.fillStyle = '#e8eef2'; rr(g, x - 70, 10, 140, 12, 5); g.fill(); const lg = g.createLinearGradient(0, 22, 0, 120); lg.addColorStop(0, 'rgba(235,248,255,.35)'); lg.addColorStop(1, 'rgba(235,248,255,0)'); g.fillStyle = lg; g.fillRect(x - 110, 22, 220, 100); } }
  function signBoard(g, text, col, x, y, w) { g.fillStyle = col; rr(g, x, y, w, 60, 12); g.fill(); g.fillStyle = 'rgba(0,0,0,.18)'; rr(g, x, y + 46, w, 14, 0); g.fill(); g.fillStyle = '#fff'; g.font = `bold 28px ${KF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x + w / 2, y + 28); }
  function finish(g, W, H) {
    const hh = Game.D.time / 60;
    if (hh >= 19.5) { g.fillStyle = 'rgba(16,22,44,.22)'; g.fillRect(0, 0, W, H); }
    else if (hh >= 17) { g.fillStyle = 'rgba(255,150,80,.08)'; g.fillRect(0, 0, W, H); }
    const vg = g.createRadialGradient(W / 2, H / 2, 200, W / 2, H / 2, 620); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.35)'); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  }
  const em = (g, s, x, y, px) => { g.font = `${px}px ${EF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y); };

  /* ---------- 그림: 배경 ---------- */
  function drawBg() {
    const g = el.bg.getContext('2d'), W = 960, H = 720;
    const src = R.ART.bg[cur.rest ? cur.rest.rest.name : cur.kind], art = img(src);
    if (!art && src) {
      const im = imgCache[src], c0 = cur;
      if (im && !im.complete) {   // 그림이 늦게 오면: 예전 코드 그림을 잠깐 보여 주지 말고 빈 배경으로 기다렸다가 그때 다시
        const re = () => { if (cur === c0) drawBg(); };
        im.addEventListener('load', re, { once: true }); im.addEventListener('error', re, { once: true });
        const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#2a3442'); gr.addColorStop(1, '#141a22'); g.fillStyle = gr; g.fillRect(0, 0, W, H); return;
      }
    }
    if (art) { const s = Math.max(W / art.width, H / art.height); g.drawImage(art, (W - art.width * s) / 2, (H - art.height * s) / 2, art.width * s, art.height * s); return; }
    if (cur.place) { drawShopBg(g, W, H); finish(g, W, H); return; }
    drawRestBg(g, W, H); finish(g, W, H);
  }
  function drawRestBg(g, W, H) {
    const rest = cur.rest, col = rest.rest.color;
    let gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, mix(col, '#f1e6d2', 0.8)); gr.addColorStop(1, mix(col, '#d8c8ae', 0.7));
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.fillStyle = mix(col, '#3a2a20', 0.45); g.fillRect(0, 330, W, H - 330);
    g.fillStyle = 'rgba(255,255,255,.12)'; for (let x = 0; x < W; x += 48) g.fillRect(x, 330, 2, H - 330);
    g.fillStyle = mix(col, '#2a1e16', 0.6); g.fillRect(0, 322, W, 10);
    windowView(g, 40, 70, 220, 220);
    g.lineWidth = 6; g.strokeStyle = '#5a4434'; g.beginPath(); g.moveTo(40, 180); g.lineTo(260, 180); g.stroke();
    if (Market.hasTV(rest)) {   // 벽걸이 TV (뉴스)
      g.fillStyle = '#5a5a60'; g.fillRect(146, 20, 8, 46);
      g.fillStyle = '#16181c'; rr(g, 62, 60, 176, 108, 6); g.fill();
      const tg = g.createLinearGradient(0, 68, 0, 160); tg.addColorStop(0, '#1d4f8a'); tg.addColorStop(1, '#0e2c52'); g.fillStyle = tg; g.fillRect(70, 68, 160, 92);
      g.fillStyle = '#c62828'; g.fillRect(70, 136, 160, 24); g.fillStyle = '#fff'; g.font = `bold 13px ${KF}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText('속보 · 은하경제', 76, 148);
      g.fillStyle = '#ffd23a'; g.fillText('은하지수 ' + Market.index().toFixed(1), 76, 84);
      g.strokeStyle = '#ff6a6a'; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < 8; i++) { const x = 80 + i * 19, y = 120 - Math.sin(i * 1.7 + Game.S.day) * 10 - i * 1.5; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
      g.textAlign = 'center';
    }
    signBoard(g, rest.rest.icon + ' ' + rest.rest.name, col, 330, 26, 300);
    g.fillStyle = '#2a2420'; rr(g, 320, 130, 320, 190, 8); g.fill();
    gr = g.createLinearGradient(0, 130, 0, 320); gr.addColorStop(0, '#6a5440'); gr.addColorStop(1, '#3a2c22'); g.fillStyle = gr; rr(g, 330, 140, 300, 170, 4); g.fill();
    g.fillStyle = '#9a9aa0'; for (let i = 0; i < 5; i++) g.fillRect(350 + i * 56, 170, 36, 4);
    g.fillStyle = 'rgba(255,255,255,.18)'; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(380 + i * 44, 270 - (i % 2) * 18, 16 + (i % 3) * 4, 0, 7); g.fill(); }
    g.fillStyle = '#f2ead8'; for (let i = 0; i < 4; i++) { g.save(); g.translate(352 + i * 74, 132); g.rotate((i % 2 ? 1 : -1) * 0.06); g.fillRect(0, 0, 30, 40); g.restore(); }
    g.fillStyle = '#5a4434'; rr(g, 690, 60, 240, 230, 8); g.fill();
    g.fillStyle = '#1e2a24'; rr(g, 700, 70, 220, 210, 4); g.fill();
    g.fillStyle = '#f4f0e0'; g.font = `bold 20px ${KF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('MENU', 810, 96);
    g.font = `15px ${KF}`; g.textAlign = 'left';
    (MENU[rest.rest.name] || ['대표 메뉴', '세트 메뉴', '사이드', '음료']).forEach((m, i) => { const [a, b] = m.split(/ (?=[\d,]+$)/); g.fillStyle = '#f4f0e0'; g.fillText(a, 716, 134 + i * 36); g.textAlign = 'right'; g.fillStyle = '#ffd97a'; g.fillText(b || '', 906, 134 + i * 36); g.textAlign = 'left'; });
    g.textAlign = 'center';
    g.fillStyle = mix(col, '#c8b090', 0.6); g.fillRect(0, 300, W, 26);
    g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 326, W, 6);
    g.fillStyle = '#2b2f36'; rr(g, 120, 262, 70, 40, 5); g.fill(); g.fillStyle = '#6ac0e8'; g.fillRect(128, 268, 54, 22);
    g.fillStyle = '#c8c8cc'; g.beginPath(); g.arc(238, 300, 14, Math.PI, 0); g.fill(); g.fillStyle = '#888'; g.fillRect(222, 298, 32, 4);
    const ready = orders().filter(o => Game.D.time >= o.readyAt).length;
    for (let i = 0; i < Math.min(3, ready); i++) { const x = 700 + i * 70; g.fillStyle = '#d8b884'; g.fillRect(x, 236, 56, 66); g.fillStyle = '#c4a26e'; g.fillRect(x, 236, 56, 10); em(g, rest.rest.icon, x + 28, 276, 26); }
    lamps(g, [140, 820], true);
    g.fillStyle = '#8a5a3a'; g.fillRect(28, 420, 50, 54); g.fillStyle = '#3f7a3a'; for (let i = 0; i < 7; i++) { g.beginPath(); g.ellipse(53 + Math.cos(i) * 16, 400 - i * 6, 10, 26, Math.cos(i * 2) * 0.6, 0, 7); g.fill(); }
  }
  // 시설 배경: 종류마다 벽·진열대·계산대
  function drawShopBg(g, W, H) {
    const k = cur.kind, col = cur.col, S = Game.S;
    const wall = (top, bot) => { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, top); gr.addColorStop(1, bot); g.fillStyle = gr; g.fillRect(0, 0, W, H); };
    const counter = (c, c2) => { g.fillStyle = c; g.fillRect(0, 300, W, 26); g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(0, 326, W, 6); g.fillStyle = c2; g.fillRect(0, 332, W, H - 332); g.fillStyle = 'rgba(255,255,255,.07)'; for (let x = 0; x < W; x += 60) g.fillRect(x, 332, 2, H - 332); };
    const pos = x => { g.fillStyle = '#2b2f36'; rr(g, x, 254, 76, 46, 5); g.fill(); g.fillStyle = '#6ac0e8'; g.fillRect(x + 8, 260, 60, 26); g.fillStyle = '#444'; g.fillRect(x + 30, 286, 16, 14); };
    if (k === 'cvs') {
      wall('#f4f6f2', '#dfe6de');
      g.fillStyle = col; g.fillRect(0, 0, W, 16); g.fillStyle = '#f0a030'; g.fillRect(0, 16, W, 6);
      tubeLights(g, [200, 480, 760]);
      signBoard(g, '🏪 편의점 24', col, 360, 34, 240);
      // 왼쪽: 과자·라면 진열대
      g.fillStyle = '#c8ccd0'; g.fillRect(24, 96, 270, 210);
      const pc = ['#e84a3a', '#f0c030', '#3a8ad8', '#4ab060', '#f08a30', '#a050c0', '#ffffff'];
      for (let r = 0; r < 4; r++) { g.fillStyle = '#9aa0a6'; g.fillRect(24, 140 + r * 48, 270, 5); for (let i = 0; i < 11; i++) { g.fillStyle = pc[(i * 3 + r * 5) % pc.length]; rr(g, 30 + i * 24, 104 + r * 48, 20, 34, 3); g.fill(); } }
      // 가운데 (사람 뒤): 담배·상품 칸
      g.fillStyle = '#3a3f46'; g.fillRect(330, 100, 300, 160);
      for (let r = 0; r < 5; r++) for (let i = 0; i < 14; i++) { g.fillStyle = pc[(i + r * 2) % pc.length]; g.fillRect(338 + i * 21, 108 + r * 30, 16, 24); }
      // 오른쪽: 음료 냉장고
      g.fillStyle = '#d8dde2'; rr(g, 670, 70, 270, 236, 6); g.fill();
      for (let d = 0; d < 3; d++) {
        g.fillStyle = 'rgba(140,200,240,.35)'; g.fillRect(680 + d * 86, 80, 80, 216);
        for (let r = 0; r < 4; r++) for (let i = 0; i < 5; i++) { g.fillStyle = pc[(i + r + d * 2) % pc.length]; rr(g, 684 + d * 86 + i * 15, 92 + r * 52, 12, 40, 4); g.fill(); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(686 + d * 86 + i * 15, 96 + r * 52, 3, 30); }
        g.fillStyle = '#9aa0a6'; g.fillRect(756 + d * 86, 170, 3, 40);
      }
      counter('#e6e2d8', '#c9cdd2');
      pos(130);
      // 핫바 온장고
      g.fillStyle = '#c84a2a'; rr(g, 230, 248, 70, 52, 4); g.fill(); g.fillStyle = 'rgba(255,220,180,.6)'; g.fillRect(236, 254, 58, 30); g.fillStyle = '#b8602a'; for (let i = 0; i < 4; i++) rr(g, 240 + i * 13, 262, 10, 18, 4), g.fill();
      g.fillStyle = '#333'; g.font = `bold 14px ${KF}`; g.textAlign = 'center'; g.fillText('1+1 행사', 830, 330 - 8);
    } else if (k === 'cafe') {
      wall('#e9dcc6', '#cbb79a');
      g.fillStyle = '#6a4a32'; for (let x = 0; x < W; x += 24) g.fillRect(x, 0, 12, 60);   // 나무 벽판
      lamps(g, [160, 800], true);
      signBoard(g, '☕ ' + cur.title, col, 330, 24, 300);
      windowView(g, 40, 90, 220, 200);
      // 메뉴 칠판
      g.fillStyle = '#5a4434'; rr(g, 680, 70, 250, 220, 8); g.fill(); g.fillStyle = '#26302a'; rr(g, 690, 80, 230, 200, 4); g.fill();
      g.fillStyle = '#f4f0e0'; g.font = `bold 20px ${KF}`; g.textAlign = 'center'; g.fillText('MENU', 805, 104);
      g.font = `15px ${KF}`;
      Game.FOODS.filter(f => f.shop === 'cafe').concat([{ name: '바닐라라떼', price: 4500 }, { name: '아이스티', price: 3000 }]).slice(0, 5).forEach((f, i) => { g.textAlign = 'left'; g.fillStyle = '#f4f0e0'; g.fillText(f.name, 706, 140 + i * 30); g.textAlign = 'right'; g.fillStyle = '#ffd97a'; g.fillText(fmtWon(f.price).replace('원', ''), 904, 140 + i * 30); });
      // 가운데: 원두 선반
      g.fillStyle = '#7a5a3a'; g.fillRect(330, 120, 300, 8); g.fillRect(330, 200, 300, 8);
      for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#c8a070' : '#8a6040'; rr(g, 344 + i * 36, 86, 26, 34, 4); g.fill(); g.fillStyle = i % 3 ? '#f2ead8' : '#e8d0b0'; rr(g, 344 + i * 36, 160, 26, 40, 13); g.fill(); }
      counter('#8a6a4a', '#5a4434');
      // 에스프레소 머신
      g.fillStyle = '#c8ccd0'; rr(g, 110, 214, 150, 86, 8); g.fill(); g.fillStyle = '#2b2f36'; g.fillRect(124, 228, 122, 20); g.fillStyle = '#555'; for (const x of [140, 200]) g.fillRect(x, 248, 26, 26);
      // 빵 진열장
      g.fillStyle = 'rgba(220,240,250,.5)'; rr(g, 680, 236, 200, 64, 6); g.fill(); g.strokeStyle = '#9aa0a6'; g.lineWidth = 2; g.stroke();
      for (let i = 0; i < 5; i++) em(g, ['🥐', '🧁', '🥯', '🍩', '🥐'][i], 704 + i * 38, 272, 26);
    } else if (k === 'gas') {
      wall('#e4e8ec', '#c8d0d8');
      tubeLights(g, [480]);
      g.fillStyle = col; g.fillRect(0, 0, W, 20);
      // 큰 창: 바깥 주유기·지붕
      windowView(g, 30, 60, 430, 236, '#6a7480');
      g.save(); rr(g, 30, 60, 430, 236, 6); g.clip();
      g.fillStyle = '#e8e8ea'; g.fillRect(30, 60, 430, 40); g.fillStyle = col; g.fillRect(30, 96, 430, 10);
      for (const x of [110, 300]) { g.fillStyle = '#d8dce0'; rr(g, x, 160, 60, 136, 6); g.fill(); g.fillStyle = col; g.fillRect(x, 160, 60, 22); g.fillStyle = '#1e2a34'; g.fillRect(x + 10, 192, 40, 26); g.fillStyle = '#2b2f36'; g.fillRect(x + 54, 200, 8, 60); }
      g.restore();
      // 가격판
      g.fillStyle = '#1e2228'; rr(g, 690, 60, 240, 170, 8); g.fill();
      g.font = `bold 18px ${KF}`; g.textAlign = 'left'; g.fillStyle = '#fff'; g.fillText('오늘의 유가', 708, 92);
      g.font = `bold 22px ${KF}`; g.fillStyle = '#ffd24a'; g.fillText('휘발유', 708, 136); g.textAlign = 'right'; g.fillText(CFG.FUEL_PRICE.toLocaleString(), 912, 136);
      g.textAlign = 'left'; g.fillStyle = '#7ad0ff'; g.fillText('경　유', 708, 176); g.textAlign = 'right'; g.fillText((CFG.FUEL_PRICE - 120).toLocaleString(), 912, 176);
      signBoard(g, '⛽ 주유소', col, 490, 26, 170);
      // 카 용품 선반
      g.fillStyle = '#b8bec4'; g.fillRect(500, 140, 160, 6); g.fillRect(500, 210, 160, 6);
      for (let i = 0; i < 6; i++) { g.fillStyle = ['#2a6ad8', '#e8a020', '#3a3a3a'][i % 3]; rr(g, 506 + i * 26, 104, 20, 36, 3); g.fill(); g.fillStyle = ['#c83a2a', '#2a8a4a'][i % 2]; rr(g, 506 + i * 26, 174, 20, 36, 3); g.fill(); }
      counter('#9aa4ae', '#6a7480');
      pos(740);
    } else if (k === 'hospital') {
      wall('#e6f2ee', '#cfe2dc');
      tubeLights(g, [200, 480, 760]);
      // 접수·수납 간판 (빨간 십자)
      g.fillStyle = '#fff'; rr(g, 340, 26, 280, 62, 10); g.fill(); g.strokeStyle = '#c62828'; g.lineWidth = 3; g.stroke();
      g.fillStyle = '#c62828'; g.fillRect(366, 44, 26, 8); g.fillRect(375, 35, 8, 26);
      g.font = `bold 26px ${KF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('접수 · 수납', 500, 58);
      // 대기 번호
      g.fillStyle = '#1e2228'; rr(g, 690, 70, 240, 100, 8); g.fill(); g.fillStyle = '#ff5a4a'; g.font = `bold 20px ${KF}`; g.fillText('진료 대기', 810, 96); g.font = `bold 40px ${KF}`; g.fillText(String(100 + Math.floor(Game.D.time) % 60), 810, 138);
      // 왼쪽 포스터·손소독
      g.fillStyle = '#fff'; rr(g, 50, 80, 180, 220, 6); g.fill(); g.strokeStyle = '#9ac8b8'; g.lineWidth = 3; g.stroke();
      g.fillStyle = '#2a7a6a'; g.font = `bold 20px ${KF}`; g.fillText('손 씻기 생활화', 140, 112); em(g, '🧼', 140, 180, 56); g.fillStyle = '#4a5a58'; g.font = `14px ${KF}`; g.fillText('30초 이상 깨끗하게', 140, 250);
      // 오른쪽 대기 의자·TV
      g.fillStyle = '#2b2f36'; rr(g, 700, 190, 200, 100, 6); g.fill(); g.fillStyle = '#3a6a9a'; g.fillRect(708, 198, 184, 84);
      g.fillStyle = '#fff'; g.font = `bold 15px ${KF}`; g.fillText('건강 정보 채널', 800, 240);
      // 가운데 (사람 뒤): 파일 선반
      g.fillStyle = '#d8e4e0'; g.fillRect(330, 110, 300, 170);
      for (let r = 0; r < 3; r++) { g.fillStyle = '#a8b8b4'; g.fillRect(330, 160 + r * 50, 300, 4); for (let i = 0; i < 16; i++) { g.fillStyle = ['#f2c84a', '#7ab0e0', '#f08a7a', '#9ad08a'][(i + r) % 4]; g.fillRect(338 + i * 18, 120 + r * 50, 14, 40); } }
      counter('#f4f6f4', '#bcd2cc');
      pos(140);
      g.fillStyle = '#c8e8f0'; rr(g, 260, 262, 30, 38, 6); g.fill(); g.fillStyle = '#2a7aa0'; g.fillRect(266, 256, 18, 8);   // 손소독제
    } else if (k === 'garage') {
      wall('#b4b8bc', '#8a8e92');
      g.fillStyle = 'rgba(0,0,0,.08)'; for (let y = 0; y < 300; y += 40) g.fillRect(0, y, W, 2);   // 블록 벽
      tubeLights(g, [240, 720]);
      signBoard(g, '🔧 오토바이 센터', col, 340, 22, 280);
      // 공구판 (사람 뒤)
      g.fillStyle = '#c8a878'; g.fillRect(320, 100, 320, 190);
      g.fillStyle = 'rgba(60,40,20,.25)'; for (let y = 110; y < 290; y += 16) for (let x = 330; x < 640; x += 16) g.fillRect(x, y, 3, 3);
      g.strokeStyle = '#4a5058'; g.lineWidth = 7; g.lineCap = 'round';
      for (let i = 0; i < 7; i++) { const x = 350 + i * 40; g.beginPath(); g.moveTo(x, 120); g.lineTo(x, 190 + (i % 3) * 18); g.stroke(); g.beginPath(); g.arc(x, 120, 8, 0, 7); g.stroke(); }
      g.strokeStyle = '#c83a2a'; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(370 + i * 90, 230); g.lineTo(400 + i * 90, 270); g.stroke(); }
      g.lineCap = 'butt';
      // 왼쪽 타이어 더미
      for (let i = 0; i < 4; i++) { g.fillStyle = '#1e2024'; g.beginPath(); g.ellipse(140, 280 - i * 36, 90, 22, 0, 0, 7); g.fill(); g.fillStyle = '#3a3e44'; g.beginPath(); g.ellipse(140, 280 - i * 36, 40, 9, 0, 0, 7); g.fill(); }
      // 오른쪽 리프트 위 오토바이
      g.fillStyle = '#c8ccd0'; g.fillRect(680, 250, 240, 14); g.fillStyle = '#6a7078'; g.fillRect(790, 264, 20, 40);
      g.fillStyle = '#1e2024'; for (const x of [720, 880]) { g.beginPath(); g.arc(x, 220, 30, 0, 7); g.fill(); g.fillStyle = '#8a9098'; g.beginPath(); g.arc(x, 220, 10, 0, 7); g.fill(); g.fillStyle = '#1e2024'; }
      g.fillStyle = col; g.beginPath(); g.moveTo(730, 200); g.lineTo(780, 160); g.lineTo(860, 160); g.lineTo(880, 200); g.closePath(); g.fill(); g.fillStyle = '#2b2f36'; g.fillRect(770, 150, 70, 12);
      // 오일 드럼
      g.fillStyle = '#2a5a9a'; rr(g, 40, 330 - 90, 60, 90, 6); g.fill(); g.fillStyle = '#c8c8c8'; g.fillRect(40, 262, 60, 4); g.fillRect(40, 300, 60, 4);
      counter('#6a5a48', '#5a5e62');
      g.fillStyle = 'rgba(30,30,30,.35)'; g.beginPath(); g.ellipse(520, 520, 110, 26, 0, 0, 7); g.fill();   // 기름 얼룩
      pos(220);
    } else if (k === 'gym') {   // 복싱장: 링 · 샌드백
      wall('#3a2a2a', '#241818');
      lamps(g, [200, 480, 760], true);
      signBoard(g, '🥊 ' + cur.title, col, 330, 22, 300);
      g.fillStyle = '#5a1a1a'; rr(g, 120, 160, 720, 170, 6); g.fill();
      for (const y of [175, 205, 235]) { g.strokeStyle = '#e8e8e8'; g.lineWidth = 4; g.beginPath(); g.moveTo(120, y); g.lineTo(840, y); g.stroke(); }
      for (const x of [120, 840]) { g.fillStyle = '#c8c8c8'; g.fillRect(x - 6, 150, 12, 130); }
      for (const x of [60, 900]) { g.strokeStyle = '#555'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 70); g.stroke(); g.fillStyle = '#8a1a1a'; rr(g, x - 26, 70, 52, 150, 22); g.fill(); g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(x - 20, 90, 6, 110); }
      g.fillStyle = '#f2ead8'; g.font = `bold 22px ${KF}`; g.textAlign = 'center'; g.fillText('NO PAIN NO GAIN', 480, 128);
      counter('#4a2a2a', '#2a1a1a');
      pos(700);
    } else if (k === 'broker') {   // 증권사 객장: 시세 전광판
      wall('#dfe6ee', '#b8c4d2');
      tubeLights(g, [180, 480, 780]);
      g.fillStyle = '#10161d'; rr(g, 60, 40, 840, 230, 10); g.fill();
      g.fillStyle = '#ffd23a'; g.font = `bold 22px ${KF}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText('📈 은하증권  실시간 시세', 84, 66);
      g.font = `bold 18px ${KF}`;
      Market.STOCKS.forEach((x, i) => {
        const q = Game.S.mkt && Game.S.mkt.st[x.id]; if (!q) return;
        const ch = q.p / q.prev - 1, cx = 84 + (i % 2) * 410, cy = 100 + Math.floor(i / 2) * 32;
        g.fillStyle = '#e8eef4'; g.textAlign = 'left'; g.fillText(x.name, cx, cy);
        g.fillStyle = ch > 0 ? '#ff5a5a' : ch < 0 ? '#4a9aff' : '#c8ccd0'; g.textAlign = 'right';
        g.fillText(q.p.toLocaleString('ko-KR') + '  ' + (ch >= 0 ? '▲' : '▼') + (Math.abs(ch) * 100).toFixed(2) + '%', cx + 370, cy);
      });
      g.textAlign = 'center';
      counter('#2a4a7a', '#e8eef4');
      g.fillStyle = '#c8d4e0'; rr(g, 40, 300, 120, 30, 6); g.fill(); g.fillStyle = '#1a3a6a'; g.font = `bold 16px ${KF}`; g.fillText('상담 창구', 100, 316);
      pos(220);
    } else {   // 옷가게 · 장비 매장
      const gear = k === 'gear';
      wall(gear ? '#3a3a40' : '#f2ece6', gear ? '#26262c' : '#ddd2c8');
      lamps(g, [160, 480, 800], true);
      signBoard(g, (gear ? '🏍 ' : '👕 ') + cur.title, col, 330, 22, 300);
      // 옷걸이 봉 (양옆)
      for (const [x0, x1] of [[30, 290], [670, 930]]) {
        g.strokeStyle = gear ? '#9aa0a6' : '#8a6a4a'; g.lineWidth = 5; g.beginPath(); g.moveTo(x0, 110); g.lineTo(x1, 110); g.stroke();
        for (let i = 0; i < 8; i++) {
          const x = x0 + 16 + i * ((x1 - x0 - 32) / 7), c = gear ? ['#1a1a1e', '#c83a2a', '#2a2a30', '#e8a020'][i % 4] : ['#e84a6a', '#3a7ad8', '#f2f2f0', '#2a8a5a', '#f0c030', '#7a3a8a'][i % 6];
          g.strokeStyle = '#555'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, 110); g.lineTo(x, 122); g.stroke();
          g.fillStyle = c; g.beginPath(); g.moveTo(x - 22, 130); g.lineTo(x - 12, 122); g.lineTo(x + 12, 122); g.lineTo(x + 22, 130); g.lineTo(x + 18, 230); g.lineTo(x - 18, 230); g.closePath(); g.fill();
          g.strokeStyle = 'rgba(0,0,0,.25)'; g.stroke();
        }
      }
      // 가운데 (사람 뒤): 헬멧·신발 선반
      g.fillStyle = gear ? '#4a4a52' : '#d8ccc0'; g.fillRect(330, 110, 300, 180);
      for (let r = 0; r < 2; r++) { g.fillStyle = gear ? '#6a6a72' : '#b8a898'; g.fillRect(330, 196 + r * 90, 300, 6); for (let i = 0; i < 5; i++) em(g, r === 0 ? (gear ? '🪖' : '🧢') : (gear ? '🥾' : '👟'), 362 + i * 58, 168 + r * 90, 38); }
      // 거울
      g.fillStyle = '#c8d8e0'; rr(g, 40, 250, 60, 70, 6); g.fill(); g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(48, 258, 10, 50);
      counter(gear ? '#2a2a30' : '#c8b8a8', gear ? '#1e1e24' : '#a89888');
      pos(760);
      g.fillStyle = gear ? '#c83a2a' : '#e84a6a'; rr(g, 120, 262, 120, 38, 6); g.fill(); g.fillStyle = '#fff'; g.font = `bold 16px ${KF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(gear ? 'SAFETY FIRST' : 'NEW SEASON', 180, 281);
    }
  }

  /* ---------- 그림: 점원 상반신 (배경과 따로) ---------- */
  function drawBody(g, n, cx, H, col) {
    const O = 'rgba(30,20,16,.55)', u = n.uni || 'apron';
    const torso = c => { g.fillStyle = c; g.beginPath(); g.moveTo(cx - 70, 290); g.quadraticCurveTo(cx - 150, 300, cx - 160, 380); g.lineTo(cx - 170, H + 10); g.lineTo(cx + 170, H + 10); g.lineTo(cx + 160, 380); g.quadraticCurveTo(cx + 150, 300, cx + 70, 290); g.closePath(); g.fill(); g.stroke(); };
    const panel = (c, s, w0, w1) => { g.fillStyle = c; g.beginPath(); g.moveTo(cx + s * w0, 296); g.lineTo(cx + s * 150, 340); g.lineTo(cx + s * 168, H + 10); g.lineTo(cx + s * w1, H + 10); g.lineTo(cx + s * (w1 - 6), 380); g.closePath(); g.fill(); g.stroke(); };
    torso(n.shirt);
    let tag = true, iconAt = null;
    if (u === 'apron') {
      g.fillStyle = col; g.beginPath(); g.moveTo(cx - 88, 360); g.lineTo(cx + 88, 360); g.lineTo(cx + 110, H + 10); g.lineTo(cx - 110, H + 10); g.closePath(); g.fill(); g.stroke();
      g.strokeStyle = col; g.lineWidth = 12; g.beginPath(); g.moveTo(cx - 80, 364); g.lineTo(cx - 52, 300); g.moveTo(cx + 80, 364); g.lineTo(cx + 52, 300); g.stroke();
      g.strokeStyle = O; g.lineWidth = 4; iconAt = [cx - 50, 420];
    } else if (u === 'vest') {   // 편의점 조끼 (앞이 트임)
      for (const s of [-1, 1]) panel(col, s, 54, 26);
      g.fillStyle = '#f0a030'; g.fillRect(cx - 150, 450, 116, 10); g.fillRect(cx + 34, 450, 116, 10);
      iconAt = [cx - 90, 410];
    } else if (u === 'gas') {   // 주유소 조끼 (반사띠)
      for (const s of [-1, 1]) panel(col, s, 50, 22);
      g.fillStyle = '#e8eef2'; for (const y of [440, 500]) { g.fillRect(cx - 160, y, 136, 12); g.fillRect(cx + 24, y, 136, 12); }
      iconAt = [cx - 90, 400];
    } else if (u === 'gown') {   // 의사 가운 + 청진기
      g.fillStyle = '#fbfbfb'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx + s * 40, 292); g.lineTo(cx + s * 156, 340); g.lineTo(cx + s * 170, H + 10); g.lineTo(cx + s * 30, H + 10); g.lineTo(cx + s * 4, 400); g.closePath(); g.fill(); g.stroke(); }
      g.strokeStyle = '#3a3a40'; g.lineWidth = 5; g.beginPath(); g.moveTo(cx - 40, 300); g.quadraticCurveTo(cx - 54, 400, cx - 10, 440); g.moveTo(cx + 40, 300); g.quadraticCurveTo(cx + 54, 400, cx + 10, 440); g.stroke();
      g.fillStyle = '#9aa0a6'; g.beginPath(); g.arc(cx, 448, 12, 0, 7); g.fill(); g.strokeStyle = O; g.lineWidth = 4;
      g.fillStyle = '#c62828'; g.fillRect(cx + 70, 430, 30, 6);   // 주머니 펜
    } else if (u === 'scrub') {   // 간호사 근무복 (V넥)
      g.fillStyle = n.skin; g.beginPath(); g.moveTo(cx - 34, 292); g.lineTo(cx, 350); g.lineTo(cx + 34, 292); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(30,60,80,.5)'; g.beginPath(); g.moveTo(cx - 34, 292); g.lineTo(cx, 350); g.lineTo(cx + 34, 292); g.stroke(); g.strokeStyle = O;
      g.fillStyle = 'rgba(255,255,255,.35)'; rr(g, cx - 120, 440, 60, 40, 4); g.fill();
    } else if (u === 'overall') {   // 정비사 작업복 + 수건
      g.fillStyle = mix(n.shirt, '#000000', 0.2); g.beginPath(); g.moveTo(cx - 50, 292); g.lineTo(cx - 20, 330); g.lineTo(cx, 300); g.lineTo(cx + 20, 330); g.lineTo(cx + 50, 292); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = 'rgba(20,20,20,.35)'; for (const [x, y, r] of [[-80, 470, 14], [60, 520, 10], [100, 430, 8]]) { g.beginPath(); g.arc(cx + x, y, r, 0, 7); g.fill(); }
      g.fillStyle = '#f2f2f0'; g.beginPath(); g.moveTo(cx + 60, 296); g.quadraticCurveTo(cx + 140, 300, cx + 150, 380); g.lineTo(cx + 120, 384); g.quadraticCurveTo(cx + 116, 320, cx + 56, 316); g.closePath(); g.fill(); g.stroke();
      iconAt = [cx - 90, 410];
    } else if (u === 'shop') {   // 옷가게: 카디건 + 목걸이 이름표
      g.fillStyle = mix(n.shirt, '#ffffff', 0.35); for (const s of [-1, 1]) panel(mix(n.shirt, '#ffffff', 0.4), s, 46, 40);
      g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); g.moveTo(cx - 30, 300); g.lineTo(cx, 420); g.lineTo(cx + 30, 300); g.stroke(); g.strokeStyle = O; g.lineWidth = 4;
      g.fillStyle = '#fff'; rr(g, cx - 32, 420, 64, 30, 4); g.fill(); g.stroke(); g.fillStyle = '#333'; g.font = `bold 13px ${KF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n.name, cx, 435);
      tag = false;
    }
    if (tag) { g.fillStyle = '#fff'; rr(g, cx + 30, 392, 60, 22, 4); g.fill(); g.fillStyle = '#333'; g.font = `bold 13px ${KF}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n.name, cx + 60, 404); }
    if (iconAt) { g.fillStyle = '#000'; em(g, cur.icon, iconAt[0], iconAt[1], 30); }
  }
  function drawNpc(t) {
    const g = el.npc.getContext('2d'), n = cur.npc, W = 420, H = 580;
    g.clearRect(0, 0, W, H);
    const nsrc = n.img || R.ART.npc[n.id] || R.ART.npc[n.role], art = img(nsrc);
    if (!art && nsrc && !imgCache[nsrc].complete) return;   // 그림을 읽는 중: 코드 그림 대신 잠깐 비워 둔다
    if (art) { const s = Math.min(W / art.width, H / art.height); g.drawImage(art, (W - art.width * s) / 2, H - art.height * s, art.width * s, art.height * s); return; }
    const col = cur.col, talking = cur.shown < cur.text.length, bob = Math.sin(t * 1.8) * 3;
    g.save(); g.translate(0, bob);
    g.lineJoin = 'round'; g.strokeStyle = 'rgba(30,20,16,.55)'; g.lineWidth = 4;
    const cx = 210, hy = 190;
    // 뒷머리(긴 머리)
    g.fillStyle = n.hair;
    if (n.style === 'long') { rr(g, cx - 78, hy - 40, 156, 190, 50); g.fill(); g.stroke(); }
    if (n.style === 'pony') { g.beginPath(); g.ellipse(cx + 70, hy + 10, 22, 60, -0.3, 0, 7); g.fill(); g.stroke(); }
    // 몸통·옷 (가게마다 다른 옷차림)
    drawBody(g, n, cx, H, col);
    g.strokeStyle = 'rgba(30,20,16,.55)'; g.lineWidth = 4;
    // 목·얼굴
    g.fillStyle = n.skin; g.fillRect(cx - 24, hy + 60, 48, 46); g.strokeRect(cx - 24, hy + 60, 48, 46);
    g.beginPath(); g.ellipse(cx, hy + 8, 66, 78, 0, 0, 7); g.fill(); g.stroke();
    g.beginPath(); g.ellipse(cx - 66, hy + 14, 12, 18, 0, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.ellipse(cx + 66, hy + 14, 12, 18, 0, 0, 7); g.fill(); g.stroke();
    // 앞머리
    g.fillStyle = n.hair;
    if (n.style !== 'bald') {
      g.beginPath();
      if (n.style === 'crew') g.ellipse(cx, hy - 46, 66, 34, 0, Math.PI, 0);
      else if (n.style === 'side') { g.moveTo(cx - 68, hy - 6); g.quadraticCurveTo(cx - 70, hy - 84, cx + 4, hy - 80); g.quadraticCurveTo(cx + 72, hy - 76, cx + 68, hy - 10); g.quadraticCurveTo(cx + 20, hy - 50, cx - 68, hy - 6); }
      else { g.moveTo(cx - 70, hy + (n.style === 'bob' || n.style === 'long' ? 40 : 0)); g.quadraticCurveTo(cx - 74, hy - 86, cx, hy - 82); g.quadraticCurveTo(cx + 74, hy - 86, cx + 70, hy + (n.style === 'bob' || n.style === 'long' ? 40 : 0)); g.quadraticCurveTo(cx + 40, hy - 40, cx, hy - 34); g.quadraticCurveTo(cx - 40, hy - 40, cx - 70, hy + (n.style === 'bob' || n.style === 'long' ? 40 : 0)); }
      g.closePath(); g.fill(); g.stroke();
      if (n.style === 'bun') { g.beginPath(); g.arc(cx, hy - 86, 24, 0, 7); g.fill(); g.stroke(); }
    }
    // 모자
    if (n.hat === 'chef') { g.fillStyle = '#fff'; rr(g, cx - 56, hy - 92, 112, 34, 6); g.fill(); g.stroke(); for (const [x, y, r] of [[-34, -110, 30], [0, -124, 36], [34, -110, 30]]) { g.beginPath(); g.arc(cx + x, hy + y, r, 0, 7); g.fill(); g.stroke(); } g.fillRect(cx - 54, hy - 104, 108, 20); }
    else if (n.hat === 'cap') { g.fillStyle = col; g.beginPath(); g.ellipse(cx, hy - 44, 68, 44, 0, Math.PI, 0); g.closePath(); g.fill(); g.stroke(); g.fillStyle = mix(col, '#000000', 0.25); g.beginPath(); g.ellipse(cx + 10, hy - 44, 62, 12, 0, 0, Math.PI); g.fill(); g.stroke(); }
    else if (n.hat === 'band') { g.fillStyle = col; g.fillRect(cx - 66, hy - 52, 132, 16); g.strokeRect(cx - 66, hy - 52, 132, 16); }
    // 눈·눈썹 (가끔 깜빡)
    const blink = (t % 4.2) < 0.13, ey = hy + 4;
    g.strokeStyle = mix(n.hair, '#000000', 0.2); g.lineWidth = 5; g.lineCap = 'round';
    const tired = n.mood === 'tired';
    g.beginPath(); g.moveTo(cx - 40, ey - 22 + (tired ? 4 : 0)); g.lineTo(cx - 14, ey - 26); g.moveTo(cx + 14, ey - 26); g.lineTo(cx + 40, ey - 22 + (tired ? 4 : 0)); g.stroke();
    g.fillStyle = '#2a2220';
    if (blink) { g.lineWidth = 4; g.beginPath(); g.moveTo(cx - 36, ey); g.lineTo(cx - 18, ey); g.moveTo(cx + 18, ey); g.lineTo(cx + 36, ey); g.stroke(); }
    else { g.beginPath(); g.ellipse(cx - 27, ey, 7, tired ? 5 : 9, 0, 0, 7); g.fill(); g.beginPath(); g.ellipse(cx + 27, ey, 7, tired ? 5 : 9, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(cx - 25, ey - 3, 2.2, 0, 7); g.arc(cx + 29, ey - 3, 2.2, 0, 7); g.fill(); }
    if (n.glasses) { g.strokeStyle = '#2a2a2e'; g.lineWidth = 3.5; rr(g, cx - 46, ey - 15, 38, 30, 9); g.stroke(); rr(g, cx + 8, ey - 15, 38, 30, 9); g.stroke(); g.beginPath(); g.moveTo(cx - 8, ey - 2); g.lineTo(cx + 8, ey - 2); g.stroke(); }
    if (!tired) { g.fillStyle = 'rgba(240,120,110,.28)'; g.beginPath(); g.ellipse(cx - 40, ey + 26, 13, 8, 0, 0, 7); g.ellipse(cx + 40, ey + 26, 13, 8, 0, 0, 7); g.fill(); }
    if (n.old) { g.strokeStyle = 'rgba(120,80,60,.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - 50, ey + 8); g.lineTo(cx - 44, ey + 12); g.moveTo(cx + 50, ey + 8); g.lineTo(cx + 44, ey + 12); g.stroke(); }
    // 코·입 (말하는 동안 입이 움직인다)
    g.strokeStyle = 'rgba(120,70,50,.6)'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx - 2, ey + 14); g.quadraticCurveTo(cx + 6, ey + 26, cx - 4, ey + 30); g.stroke();
    const my = ey + 46, open = talking ? Math.abs(Math.sin(t * 16)) : 0;
    if (open > 0.15) { g.fillStyle = '#7a2a2a'; g.beginPath(); g.ellipse(cx, my, 13, 4 + open * 9, 0, 0, 7); g.fill(); }
    else { g.strokeStyle = '#7a3a32'; g.lineWidth = 4; g.beginPath(); if (tired) { g.moveTo(cx - 12, my); g.lineTo(cx + 12, my); } else { g.moveTo(cx - 16, my - 4); g.quadraticCurveTo(cx, my + 10, cx + 16, my - 4); } g.stroke(); }
    g.restore();
  }

  /* ---------- 매 프레임 (가게 안에 있을 때만) ---------- */
  R.update = function (dt) {
    if (!cur) return;
    cur.t += dt;
    if (cur.shown < cur.text.length) {
      cur.shown = Math.min(cur.text.length, cur.shown + dt * 42);
      el.text.textContent = cur.text.slice(0, Math.floor(cur.shown));
      if (cur.shown >= cur.text.length) showChoices();
    }
    drawNpc(cur.t);
    if (shop) { shop.tick = (shop.tick || 0) + dt; if (shop.tick > 1) { shop.tick = 0; el.shMoney.textContent = '💰 ' + fmtWon(Game.S.money); } }
  };
  return R;
})();
