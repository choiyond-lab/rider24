// 🗣 설전 (2026-11-25) — 사고 처리 화면에서 "따져 본다": 상대와 말싸움 3판으로 과실 비율을 다시 정한다 (사고 한 건에 한 번)
//  · 판마다 상대가 한마디 한다. 말의 '진짜 속뜻'을 읽고 카드 셋 중 하나를 고른다 (속뜻은 고른 뒤에만 알려 준다)
//      📋 증거·사실   → 논리 −1 · 감성 0 · 가스라이팅 +2
//      🔥 흥분        → 감성 −1 · 논리 +1 · 가스라이팅 +2
//      😶 자신 없음   → 가스라이팅 −2 · 논리 0 · 감성 0
//    변칙 (겉과 속이 다르다)
//      🎭 허세  : 증거가 있는 척 (블랙박스… 있었을걸요? 아마…) → 자신 없음처럼 (가스라이팅이 먹힌다)
//      🪤 함정  : 자신 없는 척하며 영상을 확인하자고 한다 → 가스라이팅 +2 · 논리 −1
//      💢 흥분+증거 : 화도 나 있고 영상도 있다 → 감성 −1 · 논리 0 · 가스라이팅 +2
//      🧊 조용한 분노 : 차분해 보이지만 속은 부글부글 → 흥분처럼 (감성만 먹힌다, 논리 +1)
//    · 이기면 상대가 흔들려 다음 판에 '자신 없음'이 잘 나오고, 역효과가 나면 상대가 기세등등해져 '흥분·증거'가 잘 나온다
//    · 같은 카드를 연달아 쓰면 먹힐 수가 30% 확률로 "같은 수법은 안 통해요" (0)
//    · 운(나쁨): 먹히는 수도 10%는 안 먹힌다 (0)
//    · 🍀 운(좋음): 어떤 카드든 10% 로 −1 더 (−2→−3, −1→−2, 0→−1, +1→0, +2→+1)
//    · 💥 치명타: 3% 로 그 판 수치 ×2 (좋은 쪽이든 나쁜 쪽이든) — 그 판에 아이템을 썼으면 안 터진다
//  · 3판 합계 제한 없음 (2026-11-26, 예전엔 −3~+3) — 과실은 0~10 안에서만
//  · 🌟 대성공 (−5): 3판 모두 먹힘 + 12대 중과실 아님 + 35% + 하루 한 번 → 상대가 "제가 잘못했네요" (7:3 → 2:8)
//    💀 대실패 (+5): 역효과 2번 이상, 또는 증거 앞에서 가스라이팅이 터짐 + 35% → 블랙박스 공개·경찰 신고
const Argue = (() => {
  const A = {};
  /* ---------- 🎒 설전 아이템 (소비) — 가방에 넣어 다니다가 설전 중 카드 고르기 전에 쓴다 (설전 한 번에 최대 2개) ---------- */
  const TOOLS = [
    { id: 'choco', icon: '🍫', name: '초콜릿', price: 2000, shop: ['cvs'], desc: '흥분한 상대에게 건네 진정시킨다 → 이번 말이 누그러진다 (흥분·조용한 분노 → 자신 없음, 흥분+증거 → 증거만)' },
    { id: 'candy', icon: '🍬', name: '목캔디', price: 1500, shop: ['cvs'], desc: '목소리를 키워 주변에 소란을 피운다 → 소심형·능구렁이는 당황(자신 없음) · 다혈질은 더 흥분 · 꼼꼼형은 녹음한다(증거)' },
    { id: 'fart', icon: '💨', name: '방구탄', price: 3000, shop: ['cvs'], desc: '고약한 냄새 → 상대가 빨리 끝내고 싶어 한다: 이번 판은 역효과 없음 + 이번 판으로 설전 끝 (앞서 있을 때 굳히기) · 다혈질은 40% 더 화낸다(+1)' },
    { id: 'tears', icon: '💧', name: '인공눈물', price: 2500, shop: ['cvs', 'hospital'], desc: '눈물 연기 → 이번 판 감성 카드 효과 2배 (안 먹힐 말에도 −1)' },
    { id: 'gum', icon: '😎', name: '포커페이스 껌', price: 2000, shop: ['cvs'], desc: '표정 관리 → 이번 판 역효과를 막는다 (가스라이팅 보험)' },
    { id: 'card', icon: '📇', name: '가짜 변호사 명함', price: 5000, shop: ['cvs'], desc: '"법무법인 은하" 명함을 내민다 → 꼼꼼형·소심형이 위축(증거·함정 → 자신 없음, 남은 판도 흔들림, 대성공 확률 +15%) · 능구렁이는 50% 들통(+1)' },
    { id: 'kit', icon: '🩹', name: '응급치료 키트', price: 15000, shop: ['hospital', 'cvs'], desc: '다친 사람을 바로 치료 → 보행자 사고: 과실 −1 · 치료비 40% 줄고 상대가 진정 / 차 사고: 상대가 호의적으로' },
    { id: 'tattoo', icon: '💪', name: '문신 팔토시', price: 12000, shop: ['cloth'], desc: '소매를 걷어 문신을 보여 준다 → 소심형은 겁먹음(가스라이팅 −3) · 능구렁이는 허세로 · 다혈질은 맞불(흥분+증거) · 꼼꼼형은 "협박이네요" (25% +1)' },
    { id: 'blood', icon: '🩸', name: '가짜피 분장 세트', price: 8000, shop: ['cloth'], desc: '크게 다친 척 → 바로 과실 −2 · 꼼꼼형·능구렁이에게는 30% 들통나서 +2 (대실패 위험)' },
    { id: 'cam', icon: '🎥', name: '헬멧캠 메모리 카드', price: 20000, shop: ['gear'], desc: '내 영상을 틀어 준다 (카드 대신 이번 판 행동) → 상대가 증거·함정·허세·흥분+증거면 −2, 아니면 −1' },
  ];
  const TB = {}; for (const t of TOOLS) TB[t.id] = t;
  A.TOOLS = TOOLS; A.TB = TB;
  const MAX_ITEMS = 2;
  let open = false, st = null, sim = false;
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const PERS = {
    neat: { name: '🧐 꼼꼼형', desc: '휴대폰으로 현장 사진부터 찍는다. 블랙박스 얘기를 자주 한다', mix: { fact: 0.42, mad: 0.1, waver: 0.18, bluff: 0.06, trap: 0.16, madfact: 0.04, cold: 0.04 }, av: '🧐' },
    hot: { name: '😤 다혈질', desc: '얼굴이 벌겋다. 목소리가 점점 커진다', mix: { fact: 0.1, mad: 0.42, waver: 0.12, bluff: 0.08, trap: 0.03, madfact: 0.15, cold: 0.1 }, av: '😡' },
    meek: { name: '😟 소심형', desc: '눈을 잘 못 마주친다. 말끝을 흐린다', mix: { fact: 0.1, mad: 0.1, waver: 0.42, bluff: 0.18, trap: 0.1, madfact: 0.02, cold: 0.08 }, av: '😟' },
    sly: { name: '🦊 능구렁이', desc: '웃고 있지만 눈빛이 날카롭다. 말을 이리저리 돌린다', mix: { fact: 0.15, mad: 0.1, waver: 0.12, bluff: 0.2, trap: 0.25, madfact: 0.05, cold: 0.13 }, av: '😏' },
  };
  // 진짜 속뜻 → 카드별 과실 변화 (음수 = 내게 유리)
  const FX = {
    fact: { logic: -1, heart: 0, gas: 2 }, mad: { logic: 1, heart: -1, gas: 2 }, waver: { logic: 0, heart: 0, gas: -2 },
    bluff: { logic: 0, heart: 0, gas: -2 }, trap: { logic: -1, heart: 0, gas: 2 }, madfact: { logic: 0, heart: -1, gas: 2 }, cold: { logic: 1, heart: -1, gas: 2 },
  };
  const TAG = { fact: '📋 증거·사실을 내세우는', mad: '🔥 흥분한', waver: '😶 자신 없어 하는', bluff: '🎭 허세를 부리는 (사실 증거가 없는)', trap: '🪤 자신 없는 척 떠보는 (영상을 확인하려는)', madfact: '💢 화도 났고 증거도 있는', cold: '🧊 차분한 척하지만 부글부글 끓는' };
  // 상대가 하는 말 — car / ped
  const SAY = {
    car: {
      fact: ['제 블랙박스에 다 찍혔어요. 그쪽이 먼저 들어왔잖아요.', '사진 다 찍어 놨어요. 차선 어디 있는지 보세요.', '보험사 오면 영상 보면 다 나와요. 그쪽 과실이에요.', '오토바이가 차로 사이로 빠지는 거 다 봤어요. 뒤차 블랙박스에도 있을 거고요.', '여기 CCTV 있는 거 아시죠? 저기 전봇대 위요.', '저 깜빡이 켜고 3초 기다렸어요. 영상에 소리까지 다 녹음돼요.', '타이어 자국 보세요. 그쪽이 브레이크를 늦게 밟았잖아요.', '저 제한속도 지켰어요. 내비 주행 기록 보여 드릴까요?'],
      mad: ['아 진짜 짜증나네! 이 차 산 지 한 달 됐다고요!!', '배달 오토바이들 맨날 이렇게 막 다니잖아요!!', '지금 장난해요? 바빠 죽겠는데!!', '어디서 사과도 안 하고 서 있어요?!', '아니 이 범퍼 얼마짜린 줄 알아요?! 미치겠네 진짜!!', '오늘 회사도 늦었는데 이게 뭐야!! 아 진짜!!', '내 차 긁힌 거 보여요? 보이냐고요!!', '배달이 그렇게 급해요? 사람 죽일 뻔했잖아요!!'],
      waver: ['어… 제가 깜빡이를 켰던가…? 잘 기억이…', '저도 폰을 잠깐 봤나… 아, 아니에요…', '신호가… 노란불이었나…? 잘 모르겠네요…', '제가 좀 빨랐나…? 음…', '어… 백미러를 봤던 것 같기도 하고… 아닌가…', '네비 보느라… 아니 뭐, 잠깐이었는데…', '저 원래 이 길 처음이라… 차선이 좀 헷갈려서…', '그게… 갑자기라서… 정신이 없었어요…'],
      bluff: ['블랙박스… 있죠. 아마 찍혔을걸요? 메모리 카드가… 음, 있을 거예요.', '제 동생이 보험사 다녀요. 이런 건 무조건 그쪽 과실이래요. …아마도요.', '저기 CCTV… 있지 않나? 있을 거예요, 보통 있잖아요.', '영상이요? 집에 가서 보면 다 나와요. 지금은 좀… 아무튼 있어요.', '경찰 부르면 다 밝혀져요. …부를까요? 아니 뭐, 부르면 그렇다는 거죠.'],
      trap: ['기억은 잘 안 나는데… 블랙박스 같이 한번 볼까요? 지금 바로 틀어 드릴게요.', '저도 헷갈리네요… 그럼 영상 보고 정해요. 어떠세요?', '제가 깜빡이를 켰던가… 아, 블랙박스에 소리 녹음되는데 확인해 보죠.', '음… 잘 모르겠으니까 저기 CCTV 관리실에 같이 가 볼래요?', '정확히는 모르겠는데요… 뒤차 아저씨가 다 봤대요. 불러 올까요?'],
      madfact: ['영상에 다 있다니까?! 지금 나랑 해보자는 거예요?!', '블랙박스 보여 줘요?! 보여 주면 할 말 없을 거예요!!', '사진 다 찍었어요!! 어디서 우기고 있어?!', '내 앞에서 차선 넘는 거 다 찍혔다고!! 아 진짜 열받네!!'],
      cold: ['…괜찮아요. 근데 보험사에 다 말할 거예요. 하나도 빠짐없이.', '아니에요, 화 안 났어요. …정말 안 났어요.', '네, 그럴 수 있죠. 그럴 수 있어요. (주먹을 꽉 쥔다)', '웃기네요. 정말 웃겨요. …하하.', '말씀 계속하세요. 다 듣고 있으니까요. 전부.'],
    },
    ped: {
      fact: ['저 횡단보도 건너고 있었어요. CCTV 있어요 저기.', '목격자도 있어요. 저분이 다 봤대요.', '보도 쪽이었잖아요. 사진 찍어 둘게요.', '초록불이었어요. 신호등 바로 밑에 카메라 있어요.', '저 편의점 사장님이 다 봤대요. 증언해 주신대요.', '제 스마트워치에 시간 다 찍혀요. 신호 바뀐 시간이랑 맞춰 보면 돼요.'],
      mad: ['아파 죽겠는데 지금 뭐 하는 거예요!!', '사람을 치고 그냥 서 있어요?!', '병원비 다 물어내요!! 진짜 화나네!', '무릎 까진 거 봐요!! 이거 흉 지면 어쩔 거예요!!', '우리 엄마가 알면 난리 나요!! 진짜!!', '오토바이를 왜 인도로 타요?! 미쳤어요?!'],
      waver: ['저도… 폰 보면서 걷긴 했는데…', '갑자기 튀어나간 건… 제가 맞나…?', '어… 신호 바뀌기 전이었나… 기억이…', '이어폰을 끼고 있어서… 소리를 못 들었나…', '제가 좀 급하게 뛰긴 했는데… 음…', '거기가 횡단보도였나…? 아니었나…'],
      bluff: ['목격자… 있어요. 아까 누가 봤어요. 어디 갔지…?', 'CCTV 있을 거예요. 요즘은 다 있잖아요. …아마.', '저 변호사 친구 있어요. 이런 건 무조건 제가 이긴대요. …그런 것 같대요.'],
      trap: ['저도 잘 모르겠어요… 저기 가게 CCTV 같이 확인해 볼래요?', '기억이 잘… 그럼 경찰 불러서 확인해 보면 되죠?', '음… 지나가던 분이 다 찍었대요. 영상 보내 달라고 할까요?'],
      madfact: ['저 사람이 다 봤다잖아요!! 어디서 거짓말이에요?!', 'CCTV 있다고요!! 확인해 보면 될 거 아니에요!!'],
      cold: ['…괜찮아요. 일단 병원부터 가 볼게요. 진단서 끊어서요.', '네, 그럴 수 있죠. …연락처 주세요. 꼭 주세요.', '화 안 났어요. 근데 다리가 좀 이상하네요. 많이요.'],
    },
  };
  // 내 말 (카드별)
  const MINE = {
    logic: ['영상 보면 제가 먼저 차로에 있었죠. 진로 변경은 그쪽 주의 의무예요.', '도로교통법 제19조 보시면, 안전거리 확보는 뒤차 책임이에요.', '제 속도는 제한속도 안이었어요. 기록 다 남아요.', '사진 찍으신 거 보면 그쪽 차 바퀴가 이미 선을 넘었네요.', '부딪힌 위치를 보세요. 옆면이잖아요. 끼어든 쪽이 그쪽이란 뜻이에요.', '보험사 판례 기준으로 이런 건 보통 7:3 반대예요. 제가 3이요.'],
    heart: ['정말 죄송해요… 많이 놀라셨죠? 다친 데는 없으세요?', '저도 하루 종일 배달하다 보니… 정말 죄송합니다. 같이 잘 해결해 봐요.', '진정하세요, 일단 다치신 데 없는 게 제일이잖아요. 제가 성의껏 할게요.', '새 차인데 정말 속상하시겠어요… 제가 그 마음 알아요.', '저 오늘 첫 배달인데… 한 번만 좋게 봐주시면 안 될까요? (고개를 숙인다)', '음료라도 하나 드세요. 놀라셨을 텐데… 천천히 얘기해요.'],
    gas: ['아니, 분명히 깜빡이 안 켜셨어요. 그래서 제가 못 피한 거잖아요.', '기억 안 나세요? 아까 폰 보고 계셨잖아요. 제가 봤는데.', '지금 헷갈리시는 거예요. 그쪽이 먼저 움직였어요. 확실해요.', '많이 놀라셔서 기억이 섞이신 거예요. 원래 사고 나면 그래요.', '방금 "제가 좀 빨랐나" 하셨잖아요. 그쪽 입으로요.', '제가 이 길만 3년째 다녀요. 그 차선은 그쪽이 들어오면 안 되는 데예요.'],
  };
  const CARD = [
    { id: 'logic', ic: '📋', name: '논리로 반박', tip: '사실·법규로 따진다 — 상대가 증거를 내세울 때' },
    { id: 'heart', ic: '🥺', name: '감성으로 호소', tip: '사과·공감으로 달랜다 — 상대가 화났을 때' },
    { id: 'gas', ic: '🌀', name: '가스라이팅', tip: '기억을 흔들고 몰아간다 — 상대가 자신 없을 때 크게 먹힌다 · 아니면 크게 불리' },
  ];
  const REACT = {
    good: ['…음, 듣고 보니 그렇네요.', '…알겠어요, 그건 제가 좀 그랬네요.', '아… 그런가요… 할 말이 없네요.', '…그, 그건 그렇긴 한데…', '(한숨) …네, 맞는 말이에요.'],
    none: ['그래서요?', '그건 그거고요.', '…글쎄요.', '그 얘기는 아까 했잖아요.', '흠. 계속해 보세요.'],
    same: ['아까랑 똑같은 얘기네요? 같은 수법은 안 통해요.', '레퍼토리가 그거밖에 없어요?', '그 말 또 하시네. 안 넘어가요.'],
    bad: ['뭐라고요?! 지금 저를 바보로 알아요?!', '아니 이 사람이 진짜! 경찰 불러요!', '영상 보면 다 나온다니까요?!', '하… 지금 말 다 했어요? 보험사에 그대로 전할게요.', '어이가 없네요. 녹음하고 있는 거 아시죠?'],
  };

  A.uiOpen = () => open;
  A.start = function (acc) {
    if (acc.argued) return;
    const ped = acc.kind === 'ped';
    acc.pers = acc.pers || (ped ? pick(['hot', 'hot', 'neat', 'meek', 'sly']) : pick(['neat', 'hot', 'meek', 'sly']));
    const heavy = acc.why.some(w => /12대 중과실/.test(w));
    st = { acc, ped, heavy, pers: PERS[acc.pers], round: 0, u0: acc.u, u: acc.u, sum: 0, log: [], claim: null, res: null, lean: 0, last: null, used: [], mods: {}, jackBonus: 0, endNow: false, blewItem: false };
    Game.D.time += 3;
    open = true;
    // 화면은 사고 처리 화면 그대로 (acc.js 설전 모드) — 카드·아이템·다음·끝
    if (!sim) AccUI.openArgue(acc, { card: k => act(k), item: id => act('item:' + id), next: () => act('next'), done: () => act('done') });
    next();
  };
  // 상대 말의 속뜻 고르기: 성격 비율 + 흐름(이기면 흔들림 → 자신 없음·허세↑, 지면 기세 → 흥분·증거↑)
  function claimKind() {
    const mx = Object.assign({}, st.pers.mix);
    if (st.cardLean) { mx.waver += 0.15; mx.fact *= 0.6; mx.trap *= 0.6; }
    if (st.lean < 0) { mx.waver += 0.15; mx.bluff += 0.05; mx.fact *= 0.7; mx.mad *= 0.7; }
    if (st.lean > 0) { mx.mad += 0.12; mx.fact += 0.1; mx.madfact += 0.05; mx.waver *= 0.6; }
    const pool = st.ped ? SAY.ped : SAY.car;
    let tot = 0; for (const k in mx) if (pool[k] && pool[k].length) tot += mx[k];
    let r = Math.random() * tot;
    for (const k in mx) { if (!pool[k] || !pool[k].length) continue; if ((r -= mx[k]) < 0) return k; }
    return 'fact';
  }
  function next() {
    st.round++; st.res = null; st.mods = {}; st.itemMsg = null; st.itemUsed = false;
    const kind = claimKind(), pool = (st.ped ? SAY.ped : SAY.car)[kind];
    const used = new Set(st.log.map(l => l.text));
    const left = pool.filter(t => !used.has(t));
    st.claim = { kind, text: pick(left.length ? left : pool) };
    draw();
  }
  function act(k) {
    Fx.sfx('step');
    if (k === 'next') { if (st.round >= 3 || st.endNow) finish(); else next(); return; }
    if (k.startsWith('item:')) { useItem(k.slice(5)); return; }
    if (k === 'done') { close(); return; }
    if (st.res) return;
    const card = CARD.find(c => c.id === k); if (!card) return;
    let d = FX[st.claim.kind][k], why = '';
    if (k === 'heart' && st.mods.tears) d = d < 0 ? d * 2 : d === 0 ? -1 : d;       // 💧 인공눈물
    if (k === 'gas' && d < 0 && st.mods.gasBonus) d += st.mods.gasBonus;              // 💪 겁먹은 상대
    if (d < 0 && st.last === k && Math.random() < 0.3) { d = 0; why = 'same'; }   // 같은 카드 연달아 (30%)
    else if (d < 0 && Math.random() < 0.1) d = 0;                                  // 운(나쁨): 먹힐 카드도 10%는 안 먹힌다
    let luck = false, crit = false;
    if (Math.random() < 0.1) { d -= 1; luck = true; }                              // 🍀 운(좋음): 어떤 카드든 10% 로 −1 더 (−2→−3, 0→−1, +2→+1)
    if (d !== 0 && !st.itemUsed && Math.random() < 0.03) { d *= 2; crit = true; }  // 💥 치명타: 3% 로 수치 2배 (좋든 나쁘든 · 이번 판에 아이템을 썼으면 안 터짐)
    if (d > 0 && st.mods.noBad) d = 0;                                             // 😎 껌 · 💨 방구탄
    st.sum += d; st.lean = d < 0 ? -1 : d > 0 ? 1 : 0; st.last = k;
    setU();   // 3판 합계 제한 없음 (과실은 0~10 안에서만)
    st.res = { card, d, luck, crit, mine: pick(MINE[k]), react: pick(why === 'same' && d === 0 ? REACT.same : d < 0 ? REACT.good : d > 0 ? REACT.bad : REACT.none) };
    st.log.push({ kind: st.claim.kind, card: k, d, text: st.claim.text, blew: k === 'gas' && d > 0 && (st.claim.kind === 'fact' || st.claim.kind === 'trap' || st.claim.kind === 'madfact') });
    if (d < 0) Fx.sfx('ok'); else if (d > 0) Fx.sfx('bad');
    st.res.same = why === 'same';
    if (!sim) AccUI.argueFx({ type: 'card', card: k, d, same: why === 'same', luck, crit });
    draw();
  }
  const clampU = u => Math.max(0, Math.min(10, u));
  const setU = () => { st.u = clampU(st.u0 + st.sum); };   // 2026-11-26: 3판 합계 제한(−3~+3, 12대 중과실 −2) 없앰
  // 아이템 쓰기: 이번 판 상대 말(속뜻)을 바꾸거나, 이번 판 카드 효과를 보정하거나, 바로 과실을 움직인다
  function useItem(id) {
    const S = Game.S, t = TB[id]; if (!t || !(S.tools && S.tools[id] > 0) || st.res || st.used.length >= MAX_ITEMS || st.used.includes(id)) return;
    S.tools[id]--; if (!S.tools[id]) delete S.tools[id];
    st.used.push(id); st.itemUsed = true;   // 이번 판엔 치명타 없음
    const sum0 = st.sum; setTimeout(() => { if (st && !sim) AccUI.argueFx({ type: 'item', item: id, d: st.sum !== sum0 ? st.sum - sum0 : null }); }, 0);
    const pk = st.acc.pers, c = st.claim, say = (me, them) => { st.itemMsg = { me: t.icon + ' ' + me, them }; };
    const calm = k => { if (k === 'mad' || k === 'cold') return 'waver'; if (k === 'madfact') return 'fact'; return k; };
    if (id === 'choco') {
      const was = c.kind; c.kind = calm(c.kind);
      if (was !== c.kind) { st.lean = -1; say('(초콜릿을 건넨다) 이거라도 드시면서 천천히 얘기해요.', '…(우물우물) 달달하네요. 좀… 진정되네요.'); }
      else say('(초콜릿을 건넨다) 이거 드세요.', '아… 감사합니다. 근데 그거랑 이건 별개예요.');
    } else if (id === 'candy') {
      if (pk === 'meek' || pk === 'sly') { c.kind = 'waver'; say('(목캔디를 깨물고) 여러분!! 여기 좀 보세요!! 사고 났어요!!', '어, 어… 왜 이렇게 소리를 지르세요… 사람들 다 쳐다보잖아요…'); }
      else if (pk === 'hot') { c.kind = 'mad'; st.lean = 1; say('(목캔디를 깨물고) 여러분!! 이 사람 좀 보세요!!', '뭐야?! 지금 나랑 소리 지르기 해보자는 거야?!'); }
      else { c.kind = 'fact'; say('(목캔디를 깨물고) 여러분!! 여기 사고 났어요!!', '소란 피우시는 거 다 녹음되고 있어요. 계속하세요.'); }
    } else if (id === 'fart') {
      if (pk === 'hot' && Math.random() < 0.4) { st.sum += 1; setU(); say('(뿌우웅…)', '이게 무슨 냄새야?! 사람 놀려?! (과실 +1)'); }
      else { st.mods.noBad = true; st.endNow = true; say('(뿌우웅…)', '윽… 아, 됐어요 됐어. 빨리 끝내요, 숨 막혀…'); }
    } else if (id === 'tears') { st.mods.tears = true; say('(눈가가 촉촉해진다) …저 오늘 정말 힘든 날이었어요…', '어… 우, 우는 거예요…?');
    } else if (id === 'gum') { st.mods.noBad = true; say('(껌을 씹으며 표정 관리)', '…무슨 생각 하는지 모르겠네.');
    } else if (id === 'card') {
      if (pk === 'sly' && Math.random() < 0.5) { st.sum += 1; setU(); say('(명함을 내민다) 제 담당 변호사님이에요.', '법무법인 은하…? (폰으로 검색) 없는 데네요? 이런 걸로 장난치시면 안 되죠. (과실 +1)'); }
      else if (pk === 'neat' || pk === 'meek') { if (c.kind === 'fact' || c.kind === 'trap' || c.kind === 'bluff') c.kind = 'waver'; st.lean = -1; st.cardLean = true; st.jackBonus += 0.15; say('(명함을 내민다) 이 건은 제 변호사님하고 얘기하시죠.', '벼, 변호사요…? 아니 그렇게까지 할 건…'); }
      else say('(명함을 내민다) 제 변호사님이에요.', '변호사? 불러요, 불러! 나도 무서울 거 없어!');
    } else if (id === 'kit') {
      if (st.ped) { st.sum -= 1; setU(); st.acc.cost = Math.round(st.acc.cost * 0.6 / 1000) * 1000; c.kind = calm(c.kind); say('(응급치료 키트를 열어 상처를 소독하고 붕대를 감는다)', '아… 고마워요… 생각보다 많이 안 다쳤나 봐요. (과실 −1 · 치료비 −40%)'); }
      else { st.lean = -1; c.kind = calm(c.kind); say('(응급치료 키트를 꺼낸다) 혹시 다치신 데는 없으세요?', '아… 저는 괜찮아요. 그래도 신경 써 주셔서 고맙네요.'); }
    } else if (id === 'tattoo') {
      if (pk === 'meek') { c.kind = 'waver'; st.mods.gasBonus = -1; st.lean = -1; say('(소매를 슥 걷어 올린다. 용 문신이 보인다)', '히익… 아, 아니 저는 그냥… 좋게 해결하고 싶어서…'); }
      else if (pk === 'sly') { c.kind = 'bluff'; say('(소매를 슥 걷어 올린다)', '하하… 멋지시네요. 저도… 아는 형님들 많아요. (눈이 흔들린다)'); }
      else if (pk === 'hot') { c.kind = 'madfact'; st.lean = 1; say('(소매를 슥 걷어 올린다)', '뭐? 문신? 그래서 뭐!! 영상 다 있다고!!'); }
      else if (Math.random() < 0.25) { st.sum += 1; setU(); c.kind = 'fact'; say('(소매를 슥 걷어 올린다)', '지금 협박하시는 거죠? 녹음됐어요. 경찰 부를게요. (과실 +1)'); }
      else { c.kind = 'fact'; say('(소매를 슥 걷어 올린다)', '…그런다고 영상이 바뀌진 않아요.'); }
    } else if (id === 'blood') {
      if ((pk === 'neat' || pk === 'sly') && Math.random() < 0.3) { st.sum += 2; setU(); st.blewItem = true; say('(가짜 피를 바르고 비틀거린다) 아이고… 머리가…', '…그거 물감이잖아요. 손에 묻어 나오는데요? 보험사기예요 이거. (과실 +2)'); }
      else { st.sum -= 2; setU(); c.kind = calm(c.kind); say('(가짜 피를 바르고 비틀거린다) 아이고… 머리가… 핑 돌아요…', '어, 어떡해!! 피, 피 나요! 괜찮으세요?! (과실 −2)'); }
    } else if (id === 'cam') {
      const d = ['fact', 'trap', 'bluff', 'madfact'].includes(c.kind) ? -2 : -1;
      st.sum += d; setU(); st.lean = -1; st.last = 'cam';
      st.res = { card: { ic: '🎥', name: '헬멧캠 영상' }, d, mine: '(폰에 헬멧캠 영상을 띄워 보여 준다) 여기 보세요. 제 쪽 영상이에요.', react: d === -2 ? '…영상이 있었네요. (할 말을 잃는다)' : '…음. 그렇긴 하네요.' };
      st.log.push({ kind: c.kind, card: 'cam', d, text: c.text });
      Fx.sfx('ok'); draw(); return;
    }
    Fx.sfx('ok'); draw();
  }
  function finish() {
    const a = st.acc, D = Game.D, wins = st.log.filter(l => l.d < 0).length, bads = st.log.filter(l => l.d > 0).length, blew = st.log.some(l => l.blew);
    let to = st.u, big = null;
    // 🌟 대성공: 3판 모두 먹힘 + 12대 중과실 아님 + 35% + 오늘 처음
    if (wins >= 3 && !st.heavy && !D.argueJackpot && Math.random() < 0.35 + st.jackBonus) { big = 'win'; D.argueJackpot = true; to = clampU(st.u0 - 5); }
    // 💀 대실패: 역효과 2번 이상 또는 증거 앞에서 가스라이팅이 터짐 + 35%
    else if ((bads >= 2 || blew || st.blewItem) && Math.random() < 0.35) { big = 'lose'; to = clampU(st.u0 + 5); }
    st.u = to; st.big = big;
    a.u = to; a.argued = true;
    a.why.push(`🗣 설전 결과: 내 과실 ${st.u0} → ${to}${big === 'win' ? ' — 🌟 대성공 (상대가 잘못을 인정)' : big === 'lose' ? ' — 💀 대실패 (상대가 증거를 들이밀고 신고)' : to < st.u0 ? ' (말로 이겼다)' : to > st.u0 ? ' (말로 졌다)' : ' (본전)'}`);
    st.done = true;
    if (big === 'win') { Fx.sfx('coin'); UI.toast('🌟 설전 대성공! 상대가 완전히 말려들었다', 'gold'); }
    else if (big === 'lose') { Fx.sfx('crash'); UI.toast('💀 설전 대실패… 상대가 블랙박스를 틀고 경찰을 불렀다', 'bad'); }
    if (!sim) AccUI.argueFx({ type: 'end', big, d: to - st.u0 });
    draw();
  }
  function close() {
    open = false;
    const a = st.acc; st = null;
    AccUI.closeArgue();
    UI.accident(a);   // 바뀐 과실로 사고 처리 화면을 다시
  }
  A.key = function (code) {
    if (!st) return;
    if (AccUI.isOpen() && AccUI._typing && AccUI._typing()) { if (code === 'Enter' || code === 'Space' || /^(Digit|Numpad)/.test(code)) { AccUI.skip(); return; } }
    const m = /^(Digit|Numpad)([1-9])$/.exec(code);
    if (m && !st.res && !st.done) {
      const n = +m[2];
      if (n <= 3) act(CARD[n - 1].id);
      else { const have = TOOLS.filter(t => Game.S.tools && Game.S.tools[t.id] > 0), t = have[n - 4]; if (t) act('item:' + t.id); }   // 4~ = 아이템
    }
    else if ((code === 'Enter' || code === 'Space') && st.done) act('done');
    else if ((code === 'Enter' || code === 'Space') && st.res) act('next');
  };
  function draw() {
    if (sim) return;
    const S = Game.S, wins = st.log.filter(l => l.d < 0).length, bads = st.log.filter(l => l.d > 0).length;
    const v = { round: st.round, pers: st.pers, u: st.u, u0: st.u0, claim: st.claim, itemMsg: st.itemMsg,
      phase: st.done ? 'done' : st.res ? 'result' : 'pick',
      items: TOOLS.filter(t => S.tools && S.tools[t.id] > 0).map(t => ({ id: t.id, icon: t.icon, name: t.name, n: S.tools[t.id], desc: t.desc, off: st.used.length >= MAX_ITEMS || st.used.includes(t.id) })), used: st.used.length, max: MAX_ITEMS,
      streak: st.done ? null : (wins === st.log.length && wins >= 1 && !st.heavy && !Game.D.argueJackpot) ? { type: 'good', text: `🔥 연속 적중 ${wins}/3 — 3판 모두 먹히면 대성공 기회` } : (bads >= 1 || st.log.some(l => l.blew)) ? { type: 'bad', text: `⚠ 역효과 ${bads}번 — ${bads >= 2 || st.log.some(l => l.blew) ? '대실패 위험!' : '한 번 더 헛짚으면 대실패 위험'}` } : null };
    if (st.res) v.res = Object.assign({ tag: TAG[st.claim.kind] }, st.res);
    if (st.done) {
      const d = st.u - st.u0, big = st.big;
      v.end = { big, d, line: big === 'win' ? '…생각해 보니 제가 잘못했네요. 제 보험으로 처리할게요. 정말 죄송합니다.' : big === 'lose' ? '여기 블랙박스 영상이요. 경찰관님, 이 사람이 거짓말까지 했어요.' : d < 0 ? '…알겠어요, 그렇게 하죠.' : d > 0 ? '말 다 했어요? 보험사에 그대로 다 말할 거예요!' : '서로 할 말은 다 했네요.',
        text: big === 'win' ? `🌟 대성공! 상대가 잘못을 인정했다 — 내 과실 ${st.u0} → ${st.u}` : big === 'lose' ? `💀 대실패… 거짓말이 들통났다 — 내 과실 ${st.u0} → ${st.u}` : d < 0 ? `🎉 말로 이겼다! 내 과실 ${st.u0} → ${st.u}` : d > 0 ? `😓 말로 졌다… 내 과실 ${st.u0} → ${st.u}` : '😑 본전 — 과실 비율 그대로' };
    }
    AccUI.argueRender(v);
  }
  // 시험용: 자동 대전 (전략 fn(속뜻, 상태) → 카드 id)
  A._sim = function (acc, strat) { sim = true; try { A.start(acc); for (let r = 0; r < 3; r++) { act(strat(st.claim.kind, st)); act('next'); } const out = { u0: st.u0, u: st.u, big: st.big }; open = false; st = null; return out; } finally { sim = false; } };
  return A;
})();
