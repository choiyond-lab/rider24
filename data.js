'use strict';
/* 라이더 24시 — 수치·목록 데이터 */

const CFG = {
  SW: 3.2,          // 인도 폭
  CURB: 0.16,       // 연석 높이
  STOPGAP: 4.4,     // 신호 교차로 가장자리 ~ 정지선 (횡단보도 포함)
  STOPGAP_MIN: 1.0, // 비신호(골목) 교차로
  NOTIF_SEC: 15,    // 폰 상단 콜 알림이 떠 있는 시간(초)
  DAY_START: 8 * 60,   // 8시 시작 (등교 시간대)
  DAY_END: 24 * 60,
  SEC_PER_MIN: 1.4, // 게임 1분 = 실제 1.4초
  DIST_SCALE: 8,    // 월드 1m = 표시 8m (배달 거리·연비 계산용)
  FUEL_PRICE: 1700,
  SAVE_KEY: 'rider24_newmap_save_v1',   // 새 월드맵은 저장을 따로 쓴다
  MAP_SEED: 7,      // 새 월드맵 생성 시드 (골목·필지·건물 배치)
  VSCALE: 0.62,     // 차량·오토바이 크기 배율 (차로가 좁아서 실제보다 작게)
  HSCALE: 0.63,     // 사람 크기 배율 (2026-11-20: 0.7 → 10% 작게)
};

/* ---------- (예전 바둑판 지도 — 새 월드맵에서는 mapgen.js 를 쓰고 이 값은 쓰지 않는다) ----------
   x축 = 서→동, z축 = 북→남 (북쪽 끝은 한강·올림픽대로)
   A = 대로(편도 3차로), B = 간선(편도 2차로), C = 골목(편도 1차로, 신호 없음) */
const ROADTYPE = {
  // 도로 폭은 그대로, 차선만 늘림: 대로 왕복 8차로(차로 2.5m), 간선 왕복 6차로(2.2m), 골목 왕복 4차로(1.6m, 중앙선 있음)
  // lanes = 중앙선에서 각 차로 중심까지 거리, rider = 오토바이가 주로 다니는 줄(1·2차로 사이)
  A: { hw: 10.6, lanes: [1.5, 4.0, 6.5, 9.0], speed: 15.5, rider: 2.75, label: '대로' },
  B: { hw: 7.2, lanes: [1.36, 3.57, 5.79], speed: 12.5, rider: 2.47, label: '로' },
  C: { hw: 3.6, lanes: [1.0, 2.6], speed: 7.5, rider: 1.8, label: '골목' },
};
const MAP = {
  SX: 772, SZ: 762,
  // 남북으로 뻗은 도로 (서→동)
  xRoads: [
    { p: 38, t: 'C' }, { p: 105, t: 'A', name: '강남대로' }, { p: 148, t: 'C' }, { p: 190, t: 'C' },
    { p: 238, t: 'B', name: '논현로' }, { p: 283, t: 'C' }, { p: 326, t: 'C' }, { p: 372, t: 'B', name: '언주로' },
    { p: 416, t: 'C' }, { p: 460, t: 'C' }, { p: 508, t: 'B', name: '선릉로' }, { p: 553, t: 'C' },
    { p: 597, t: 'C' }, { p: 645, t: 'B', name: '삼성로' }, { p: 690, t: 'C' }, { p: 735, t: 'C' },
  ],
  // 동서로 뻗은 도로 (북→남)
  zRoads: [
    { p: 62, t: 'B', name: '압구정로' }, { p: 106, t: 'C' }, { p: 155, t: 'A', name: '도산대로' }, { p: 198, t: 'C' },
    { p: 240, t: 'C' }, { p: 285, t: 'B', name: '학동로' }, { p: 328, t: 'C' }, { p: 370, t: 'C' },
    { p: 415, t: 'B', name: '봉은사로' }, { p: 458, t: 'C' }, { p: 500, t: 'C' }, { p: 548, t: 'A', name: '테헤란로' },
    { p: 593, t: 'C' }, { p: 636, t: 'C' }, { p: 682, t: 'B', name: '역삼로' }, { p: 725, t: 'C' },
  ],
  districts: [
    { name: '신사동', x: 70, z: 110 }, { name: '압구정동', x: 330, z: 30 }, { name: '청담동', x: 620, z: 110 },
    { name: '논현동', x: 200, z: 330 }, { name: '역삼동', x: 300, z: 640 }, { name: '삼성동', x: 640, z: 470 },
    { name: '대치동', x: 650, z: 720 }, { name: '학동', x: 440, z: 300 },
  ],
  // 지하철역: xRoads 번호, zRoads 번호 (교차로 모퉁이에 출입구)
  stations: [
    { name: '강남역', i: 1, j: 11, line: 2 }, { name: '역삼역', i: 5, j: 11, line: 2 }, { name: '선릉역', i: 10, j: 11, line: 2 },
    { name: '삼성역', i: 13, j: 11, line: 2 }, { name: '신논현역', i: 1, j: 8, line: 9 }, { name: '언주역', i: 7, j: 8, line: 9 },
    { name: '선정릉역', i: 10, j: 8, line: 9 }, { name: '논현역', i: 1, j: 5, line: 7 }, { name: '학동역', i: 4, j: 5, line: 7 },
    { name: '신사역', i: 1, j: 2, line: 3 }, { name: '압구정역', i: 4, j: 0, line: 3 },
  ],
  parks: [
    { name: '도산공원', x: 394, z: 176 }, { name: '선정릉', x: 530, z: 436 }, { name: '선정릉', x: 575, z: 436 },
    { name: '선정릉', x: 530, z: 479 }, { name: '학동공원', x: 304, z: 306 },
  ],
  // 여러 블록을 묶은 대형 건물 (블록 번호 범위). mall = 창고형·쇼핑몰, mixed = 주상복합(위에 아파트 탑)
  megas: [
    { bi0: 0, bi1: 1, bj0: 1, bj1: 1, kind: 'mixed', name: '신사 센트럴 타워', short: '신사센트럴' },
    { bi0: 8, bi1: 8, bj0: 1, bj1: 2, kind: 'mixed', name: '압구정 스카이 주상복합', short: '압구정스카이' },
    { bi0: 12, bi1: 13, bj0: 1, bj1: 1, kind: 'mall', name: '청담 리버 몰', short: '청담리버몰' },
    { bi0: 5, bi1: 5, bj0: 3, bj1: 4, kind: 'mall', name: '논현 리빙 몰', short: '논현리빙몰' },
    { bi0: 11, bi1: 12, bj0: 3, bj1: 4, kind: 'mall', name: '청담 창고형 마트', short: '청담마트' },
    { bi0: 2, bi1: 3, bj0: 6, bj1: 6, kind: 'mixed', name: '논현 트윈 주상복합', short: '논현트윈' },
    { bi0: 0, bi1: 0, bj0: 9, bj1: 10, kind: 'mall', name: '신논현 아울렛', short: '신논현아울렛' },
    { bi0: 6, bi1: 7, bj0: 10, bj1: 11, kind: 'mall', name: '강남 스퀘어 몰', short: '강남스퀘어' },
    { bi0: 14, bi1: 16, bj0: 9, bj1: 11, kind: 'mixed', name: '삼성 그랜드 센터', short: '삼성그랜드' },
    { bi0: 2, bi1: 3, bj0: 12, bj1: 12, kind: 'mixed', name: '강남역 센트럴 타워', short: '강남센트럴' },
    { bi0: 2, bi1: 3, bj0: 13, bj1: 13, kind: 'mall', name: '역삼 푸드 몰', short: '역삼푸드몰' },
    { bi0: 7, bi1: 7, bj0: 13, bj1: 14, kind: 'mixed', name: '역삼 리버뷰 주상복합', short: '역삼리버뷰' },
    { bi0: 8, bi1: 9, bj0: 13, bj1: 14, kind: 'mall', name: '도곡 창고형 할인점', short: '도곡할인점' },
    // 2차 추가분
    { bi0: 14, bi1: 14, bj0: 1, bj1: 2, kind: 'mixed', name: '청담 하이엔드 타워', short: '청담하이엔드' },
    { bi0: 0, bi1: 1, bj0: 7, bj1: 7, kind: 'mall', name: '논현 가구 아울렛', short: '논현가구' },
    { bi0: 8, bi1: 9, bj0: 7, bj1: 8, kind: 'mixed', name: '언주 스카이 시티', short: '언주스카이' },
    { bi0: 10, bi1: 10, bj0: 6, bj1: 7, kind: 'mall', name: '선릉 메디컬 몰', short: '선릉메디컬' },
    { bi0: 8, bi1: 9, bj0: 9, bj1: 10, kind: 'mall', name: '언주 창고형 마켓', short: '언주마켓' },
    { bi0: 0, bi1: 1, bj0: 12, bj1: 13, kind: 'mixed', name: '강남 게이트 타워', short: '강남게이트' },
    { bi0: 11, bi1: 12, bj0: 12, bj1: 12, kind: 'mall', name: '선릉 비즈 몰', short: '선릉비즈' },
    { bi0: 11, bi1: 11, bj0: 13, bj1: 14, kind: 'mixed', name: '대치 센트럴 주상복합', short: '대치센트럴' },
    { bi0: 15, bi1: 15, bj0: 12, bj1: 13, kind: 'mall', name: '삼성 컨벤션 스퀘어', short: '삼성컨벤션' },
    { bi0: 12, bi1: 13, bj0: 6, bj1: 7, kind: 'mall', name: '청담 스타일 몰', short: '청담스타일' },
    { bi0: 5, bi1: 6, bj0: 13, bj1: 14, kind: 'mixed', name: '역삼 더 타워', short: '역삼더타워' },
    { bi0: 3, bi1: 4, bj0: 9, bj1: 9, kind: 'mall', name: '논현 먹자 플라자', short: '논현먹자' },
  ],
  // 아파트 단지 (사각형 범위)
  // 아파트 단지. lux = 고급 단지(울타리·경비실, 오토바이 출입 금지 → 정문에서 걸어서 배달)
  aptZones: [
    { x0: 180, x1: 560, z0: 0, z1: 58, lux: true, names: ['압구정 현대', '압구정 한양', '압구정 미성', '압구정 신현대'] },
    { x0: 560, x1: 772, z0: 600, z1: 762, lux: true, names: ['래미안 대치팰리스', '대치 아이파크', '대치 SK뷰', '대치 선경'] },
    { x0: 0, x1: 100, z0: 380, z1: 520 },
  ],
  // 시설 위치 목표 (가장 가까운 필지에 배치)
  facilities: [
    { kind: 'gas', x: 140, z: 330, road: 'AB' }, { kind: 'gas', x: 470, z: 140, road: 'AB' }, { kind: 'gas', x: 620, z: 660, road: 'AB' },
    { kind: 'garage', x: 260, z: 480, road: 'BC' }, { kind: 'garage', x: 560, z: 250, road: 'BC' },
    { kind: 'cvs', x: 80, z: 240 }, { kind: 'cvs', x: 330, z: 120 }, { kind: 'cvs', x: 430, z: 430 }, { kind: 'cvs', x: 200, z: 600 },
    { kind: 'cvs', x: 660, z: 300 }, { kind: 'cvs', x: 520, z: 700 }, { kind: 'cvs', x: 300, z: 380 },
    { kind: 'police', x: 440, z: 560, road: 'AB', name: '역삼지구대' }, { kind: 'police', x: 160, z: 175, road: 'AB', name: '신사지구대' },
    { kind: 'home', x: 300, z: 350, road: 'C' },
    { kind: 'hospital', x: 470, z: 330, road: 'AB', name: '강남 중앙병원' },
  ],
};

/* ---------- 사고·보험 ---------- */
// 💰 경제 밸런스 (2026-11-26) — 32평 아파트(8,500만)를 적극적 ~100일 · 보통 ~150일 · 느긋 ~200일에 살 수 있게 (경제시뮬.js 격자 탐색으로 맞춤: 90~95 · 145~164 · 212~214일)
//   하루 벌이 = 🎯 첫 목표(3건) 보너스가 바닥 + 배달 건수만큼 더 + 🏅 등급 보너스 — 짧게 일해도 굴러가고, 오래 일하면 덜 늘어난다
const ECON = {
  PAY_MUL: 1.3,        // 배달료(기본·장거리·날씨 할증)·특별 의뢰 배율
  SIDE_MUL: 1,         // 특수 퀘스트(일진·소매치기·응급 혈액) 사례금 배율
  RATING: [[4.8, 0.15], [4.5, 0.05]],   // 평점(최근 20건) 이상이면 배달료 +%
  MKT_DAY_CAP: 20000000,                // 📈 한 종목(코인 포함)을 하루에 살 수 있는 한도 — 호가 잔량 (BUG-0004: 큰돈이 투자로만 불어나던 것)
  FUT_MAX: 3000000,                     // 🎯 선물 증거금 한도 (한 건)
  SECRET_MUL: 0.5,     // 🌙 창고길 밤 의뢰 보수 배율 (위험한 한탕이 배달을 압도하지 않게)
  PEAK: { lunch: 1.2, dinner: 1.4, night: 1.3, slow: 0.9 },   // 시간대 배달료 배율 (paySlot)
};
// 🏅 라이더 등급 — 출근한 날(배달 1건 이상) · 누적 배달이 둘 다 차면 그날 정산 때 승급. 배달료 보너스는 영구, 축하금·선물은 한 번
const RANKS = [
  { icon: '🔰', name: '신입 라이더', bonus: 0 },
  { icon: '🥉', name: '정식 라이더', days: 3, deliv: 10, bonus: 0.15, cash: 300000, gift: { up: 'bag' }, giftTxt: '📦 대형 배달통 1단계 무료 설치 (동시 배달 +1건)' },
  { icon: '🥈', name: '숙련 라이더', days: 5, deliv: 20, bonus: 0.30, cash: 1000000, gift: { up: 'engine' }, giftTxt: '🔧 엔진 보어업 1단계 무료 (최고속 +8%)' },
  { icon: '🥇', name: '에이스 라이더', days: 8, deliv: 35, bonus: 0.50, cash: 1500000, gift: { bike: 'biz125' }, giftTxt: '🛵 비즈 125 지급 (배달통 3칸·최고 97km/h)' },
  { icon: '💎', name: '마스터 라이더', days: 25, deliv: 150, bonus: 0.70, cash: 2000000, gift: { up: 'bag' }, giftTxt: '📦 대형 배달통 다음 단계 무료' },
  { icon: '👑', name: '레전드 라이더', days: 50, deliv: 350, bonus: 0.90, cash: 5000000, gift: { bike: 'maxi300' }, giftTxt: '🏍️ 맥시 300 지급 (배달통 4칸·최고 126km/h)' },
];
// 🎯 오늘의 목표 — 하루 배달 건수를 채우면 바로 보너스 (등급 보너스만큼 더)
//   첫 목표(3건)가 가장 크다 — 짧게 일하는 사람도 하루 벌이의 바닥이 생긴다 (느긋하게 해도 집을 살 수 있게)
const MISSIONS = [{ n: 3, cash: 260000 }, { n: 6, cash: 10000 }, { n: 10, cash: 10000 }];
const INS = {
  BASE: 5000,        // 하루 유상운송 보험료 기본
  PER_FAULT: 0.06,   // 과실 1당 보험 등급 상승
  DECAY: 0.02,       // 무사고 하루당 등급 하락
  MAX: 3.0,
  DEDUCT_RATE: 0.1, DEDUCT_MIN: 10000, DEDUCT_MAX: 80000,  // 보험 처리 시 자기부담금
};
// 과실(유저 몫 0~10) → 처리비용 중 유저 부담 비율. 9:1 = 90%, 5:5 = 0, 1:9 = 90% 받음
function faultShare(u) {
  if (u === 5) return 0;
  const k = Math.abs(u - 5), r = k >= 5 ? 1 : k * 0.225;
  return u > 5 ? r : -r;
}
const OWNER_LINES = {
  angry: ['아니 이렇게 박으면 어떡합니까!', '눈은 어디 두고 다녀요?!', '배달 오토바이들 진짜…', '차 긁힌 거 봐요, 이거!'],
  calm: ['다치신 데는 없어요? 일단 처리합시다.', '어휴… 서로 조심 좀 합시다.', '블랙박스 다 찍혔으니 처리하죠.'],
  sorry: ['아이고 죄송합니다, 제가 못 봤네요…', '괜찮으세요? 제 잘못입니다.', '급하게 움직이다가… 죄송해요.'],
  ped: ['아야야… 사람을 치면 어떡해요!', '다리가… 병원 가야겠어요!', '인도로 다니면 어떡해요!'],
  run: ['야!! 뺑소니다!!', '거기 서!! 신고할 거야!', '번호판 다 봤어!!'],
};

const BIKES = [
  { id: 'city100', name: '시티 100', icon: '🛵', price: 0, maxKmh: 72, accel: 5.0, brake: 9.0, handling: 1.0, kmpl: 50, tank: 4.5, bag: 2, wear: 1.0,
    desc: '중고 100cc 스쿠터. 느리지만 기름을 적게 먹는다.' },
  { id: 'cub110', name: '커브 110', icon: '🏍️', price: 380000, maxKmh: 80, accel: 5.5, brake: 9.0, handling: 1.08, kmpl: 55, tank: 4.0, bag: 2, wear: 0.6,
    desc: '배달의 정석 언더본. 연비 최고, 소모품이 오래간다.' },
  { id: 'biz125', name: '비즈 125', icon: '🛵', price: 950000, maxKmh: 97, accel: 6.8, brake: 10.5, handling: 1.0, kmpl: 45, tank: 7.0, bag: 3, wear: 1.0,
    desc: '125cc 비즈니스 스쿠터. 배달통이 커서 3건 묶음 가능.' },
  { id: 'maxi300', name: '맥시 300', icon: '🏍️', price: 2200000, maxKmh: 126, accel: 8.4, brake: 12.0, handling: 0.86, kmpl: 35, tank: 12.0, bag: 4, wear: 1.15,
    desc: '300cc 빅스쿠터. 빠르고 4건까지 싣지만 기름을 많이 먹고 둔하다.' },
];

// life: 표시 km 기준 수명
const PARTS = [
  { id: 'tire',   name: '타이어',      icon: '🛞', life: 320, price: 48000, tip: '요철·연석·포트홀을 세게 밟으면 펑크 확률↑', broken: '펑크! 최고속도·접지력 급감' },
  { id: 'oil',    name: '엔진오일',    icon: '🛢️', life: 240, price: 16000, tip: '최고속으로 오래 달리면 빨리 닳는다',       broken: '엔진 과열! 출력 저하' },
  { id: 'filter', name: '오일필터',    icon: '🧽', life: 480, price: 9000,  tip: '낡으면 엔진오일이 2.5배 빨리 닳는다',       broken: '필터 막힘! 오일 소모 급증' },
  { id: 'pad',    name: '브레이크 패드', icon: '🧱', life: 300, price: 22000, tip: '급브레이크(Space)를 자주 밟으면 고장 확률↑', broken: '패드 마모! 제동력 급감' },
  { id: 'plug',   name: '점화플러그',  icon: '⚡', life: 420, price: 11000, tip: '비 오는 날·시동 걸 때 고장 확률↑',          broken: '시동 불량! 가끔 시동이 꺼진다' },
  { id: 'frame',  name: '차체·프레임', icon: '🏍️', life: 99999, price: 65000, tip: '사고·넘어짐으로만 상한다. 많이 상하면 핸들이 둔해진다', broken: '프레임 휨! 핸들링이 크게 둔해진다' },
];

const UPGRADES = [
  { id: 'engine', name: '엔진 보어업',     icon: '🔧', max: 3, price: [90000, 180000, 320000], illegal: false, desc: '단계당 최고속 +8%, 가속 +10% (연비 -5%)' },
  { id: 'brake',  name: '강화 브레이크',   icon: '🛑', max: 1, price: [70000], illegal: false, desc: '제동력 +25%, 패드 마모 -30%' },
  { id: 'tire',   name: '전천후 타이어',   icon: '🌧️', max: 1, price: [110000], illegal: false, desc: '비·눈길 접지력 +0.15' },
  { id: 'bag',    name: '대형 배달통',     icon: '📦', max: 3, price: [60000, 140000, 260000], illegal: false, desc: '단계당 배달통 한 칸 해금 (동시 배달 +1건, 최대 5)' },
  { id: 'pack',   name: '사이드 수납함',   icon: '🧳', max: 4, price: [40000, 90000, 160000, 260000], illegal: false, desc: '단계당 소지품 5칸 해금 (기본 5칸 → 최대 25칸)' },
  { id: 'cool',   name: '쿨링 조끼',       icon: '🧊', max: 1, price: [45000], illegal: false, desc: '폭염 때 체온 상승 -35%' },
  { id: 'muffler',name: '직관 머플러',     icon: '💨', max: 1, price: [120000], illegal: true,  desc: '[마개조] 가속 +12%. 걸리면 벌금 1.5배' },
  { id: 'nitro',  name: '니트로 부스터',   icon: '🚀', max: 1, price: [260000], illegal: true,  desc: '[마개조] Shift로 3초간 폭발 가속 (재사용 20초)' },
  { id: 'neon',   name: 'LED 언더글로우',  icon: '🌈', max: 1, price: [80000], illegal: true,  desc: '[마개조] 밤에 번쩍번쩍. 팁 확률 2배' },
];

// cook: 조리 시간(게임 분) [최소, 최대]
const RESTAURANTS = [
  { name: '김밥나라',       icon: '🍙', cook: [3, 6],   color: '#e8a33d' },
  { name: '버거킹덤',       icon: '🍔', cook: [4, 7],   color: '#d9482b' },
  { name: '카페 온도',      icon: '☕', cook: [3, 5],   color: '#7a5a3a' },
  { name: '본가 설렁탕',    icon: '🍲', cook: [5, 8],   color: '#a8743a' },
  { name: '홍콩반점',       icon: '🍜', cook: [5, 9],   color: '#c0392b' },
  { name: '떡볶이 연구소',  icon: '🌶️', cook: [6, 10],  color: '#e0503a' },
  { name: '쌀국수 사이공',  icon: '🍜', cook: [6, 9],   color: '#3f8f5a' },
  { name: '마라탕 화룡',    icon: '🥘', cook: [8, 12],  color: '#b02a2a' },
  { name: '족발 야시장',    icon: '🍖', cook: [8, 12],  color: '#8a4a2a' },
  { name: '돈까스 클럽',    icon: '🍱', cook: [9, 13],  color: '#c98a2b' },
  { name: '스시 하나',      icon: '🍣', cook: [10, 15], color: '#2a6a9a' },
  { name: '엄마손 치킨',    icon: '🍗', cook: [12, 18], color: '#e0a020' },
  { name: '화덕 피자',      icon: '🍕', cook: [12, 20], color: '#b8482a' },
  { name: '찜닭 명가',      icon: '🍛', cook: [14, 20], color: '#6a3a2a' },
];

const WEATHER = {
  clear: { name: '맑음', icon: '☀️', grip: 1.0,  bonus: 0,    note: '달리기 좋은 날.' },
  rain:  { name: '비',   icon: '🌧️', grip: 0.72, bonus: 1000, note: '노면이 미끄럽다. 건당 우천 할증이 붙는다.' },
  snow:  { name: '눈',   icon: '❄️', grip: 0.50, bonus: 2000, note: '비 오는 날보다 훨씬 미끄럽다. 건당 폭설 할증이 붙는다.' },
  heat:  { name: '폭염', icon: '🥵', grip: 1.0,  bonus: 1500, note: '밖에 오래 있으면 열사병! 편의점에서 쉬어가자. 건당 폭염 할증이 붙는다.' },
};

// 시간(분) → 값. 구간 사이를 선형 보간한다.
function curve(points, t) {
  if (t <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    if (t <= points[i][0]) {
      const a = points[i - 1], b = points[i];
      return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]);
    }
  }
  return points[points.length - 1][1];
}
const H = h => h * 60;

// 콜(주문) 수요: 점심 11~14시, 저녁 17~20시 피크 / 15~16시·21시 이후 한산
const DEMAND_CURVE = [
  [H(8), 0.22], [H(9), 0.30], [H(10.5), 0.40], [H(11), 1.0], [H(13.7), 1.0], [H(14.2), 0.45],
  [H(15), 0.12], [H(16), 0.12], [H(16.6), 0.35], [H(17), 1.25], [H(19.8), 1.25],
  [H(20.3), 0.6], [H(21), 0.2], [H(24), 0.12],
];
// 교통량: 출근 여파, 점심, 퇴근 정체
const TRAFFIC_CURVE = [
  [H(8), 1.0], [H(8.6), 1.0], [H(9), 0.9], [H(9.6), 0.75], [H(10.2), 0.3], [H(11.4), 0.3], [H(12), 0.55], [H(13.3), 0.55],
  [H(14), 0.32], [H(17), 0.4], [H(17.6), 1.0], [H(19.4), 1.0], [H(20), 0.45], [H(21.5), 0.15], [H(24), 0.08],
];

function demandAt(t) { return curve(DEMAND_CURVE, t); }
function trafficAt(t) { return curve(TRAFFIC_CURVE, t); }

// 시간대별 배달료 배율
function paySlot(t) {
  if (t >= H(11) && t < H(14)) return { mult: ECON.PEAK.lunch, label: '점심 피크' };
  if (t >= H(17) && t < H(20)) return { mult: ECON.PEAK.dinner, label: '저녁 피크' };
  if (t >= H(21)) return { mult: ECON.PEAK.night, label: '심야 할증' };
  if (t >= H(15) && t < H(16.5)) return { mult: ECON.PEAK.slow, label: '한산' };
  return { mult: 1.0, label: '기본' };
}
function trafficLabel(l) {
  if (l >= 0.85) return { text: '극심한 정체', color: '#ff5a4a' };
  if (l >= 0.55) return { text: '혼잡', color: '#ffb03a' };
  if (l >= 0.28) return { text: '보통', color: '#e8e06a' };
  return { text: '원활', color: '#6ad98a' };
}

const TAUNTS = ['야! 운전 똑바로 해!', '어디서 칼치기야!', '너 몇 건 뛰었냐?', '이 구역은 내 구역이다', '콜 뺏지 마라!', '한판 붙어?'];
const DRIVER_SHOUTS = ['빵!!', '빠앙—!', '야!!', '미쳤어?!', '운전을 어떻게 하는 거야!'];
const PED_SHOUTS = ['으악!', '사람 살려!', '경찰 불러!', '저 오토바이 뭐야!'];

function fmtWon(n) { return Math.round(n).toLocaleString('ko-KR') + '원'; }
function fmtTime(t) {
  const h = Math.floor(t / 60) % 24, m = Math.floor(t % 60);
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------- 장비(옷·헬멧): 슬롯 6칸. look = 겉모습, def = 사고 때 체력 감소를 줄이는 비율 ----------
   shop: 'cloth' 일반 옷가게, 'gear' 고급 바이크 장비 매장. 처음 입은 옷 중 일부는 가게에서 안 판다 */
// 🎨 아이템 아이콘 (2026-11-26, GPT 픽셀아트 — art/specs.json icons_* → art/에셋가공.html → art/icon/<f_|t_|g_><id>.png)
//  음식(food) f_ · 설전 아이템(tool) t_ · 옷·장비(gear) g_ — 그림을 못 읽으면 원래 이모지로 바뀐다. 툴팁·알림 글자는 이모지 그대로
const ICON_PRE = { food: 'f_', tool: 't_', gear: 'g_' };
function itemIcon(kind, it, cls) {
  if (!it) return '';
  const src = 'art/icon/' + ICON_PRE[kind] + it.id + '.' + ((typeof window !== 'undefined' && window.ART_EXT) || 'png');
  return '<img class="iic' + (cls ? ' ' + cls : '') + '" src="' + src + '" alt="' + it.icon + '" draggable="false" onerror="this.outerHTML=this.alt">';
}
const GEAR_SLOTS = [['head', '머리', '🪖'], ['top', '상의', '👕'], ['hands', '장갑', '🧤'], ['bottom', '하의', '👖'], ['feet', '신발', '👟'], ['acc', '액세서리', '🕶️']];
const GEAR = [
  // 처음 차림 — '초롱이 패션'
  { id: 'hat_cheap', slot: 'head', name: '싸구려 안전모', icon: '⛑️', price: 3000, shop: [], def: 0.02, look: { helmet: 'cap', hcol: 0xeeeeee } },
  { id: 'tee_ua', slot: 'top', name: '언더아머 반팔', icon: '👕', price: 25000, shop: [], def: 0, look: { shirt: 0x17171b, sleeve: 'short' } },
  { id: 'short_neon', slot: 'bottom', name: '형광색 반바지', icon: '🩳', price: 12000, shop: [], def: 0, look: { pants: 0xc8f526, leg: 'short' } },
  { id: 'slipper', slot: 'feet', name: '슬리퍼', icon: '🩴', price: 5000, shop: ['cloth'], def: 0, look: { shoe: 0x2a6af0 } },
  // 일반 옷가게 — 머리
  { id: 'hat_work', slot: 'head', name: '공사장 헬멧', icon: '⛑️', price: 8000, shop: ['cloth'], def: 0.03, look: { helmet: 'cap', hcol: 0xf2c21a } },
  { id: 'helm_half_s', slot: 'head', name: '반모 헬멧', icon: '🪖', price: 25000, shop: ['cloth'], def: 0.06, look: { helmet: 'half', hcol: 0x2a2a30 } },
  { id: 'helm_half', slot: 'head', name: '하프 헬멧', icon: '🪖', price: 45000, shop: ['cloth'], def: 0.08, look: { helmet: 'half3', hcol: 0x8a1a1a } },
  { id: 'helm_open', slot: 'head', name: '오픈페이스 헬멧', icon: '🪖', price: 80000, shop: ['cloth'], def: 0.1, look: { helmet: 'open', hcol: 0xe8e8e8 } },
  { id: 'helm_full', slot: 'head', name: '풀페이스 헬멧', icon: '🪖', price: 150000, shop: ['cloth', 'gear'], def: 0.14, look: { helmet: 'full', hcol: 0x1a1a1e } },
  // 상의
  { id: 'tee', slot: 'top', name: '반팔 티셔츠', icon: '👕', price: 10000, shop: ['cloth'], def: 0, look: { shirt: 0xf0f0f0, sleeve: 'short' } },
  { id: 'tee_arm', slot: 'top', name: '팔토시 + 반팔', icon: '👕', price: 15000, shop: ['cloth'], def: 0.01, look: { shirt: 0x3a6ad0, sleeve: 'toshi', arm: 0xf0f0f0 } },
  { id: 'mtm', slot: 'top', name: '맨투맨', icon: '👕', price: 25000, shop: ['cloth'], def: 0.01, look: { shirt: 0x6a7a8a, sleeve: 'long' } },
  { id: 'hood', slot: 'top', name: '후드티', icon: '🧥', price: 35000, shop: ['cloth'], def: 0.01, look: { shirt: 0x8a3a4a, sleeve: 'long', hood: true } },
  { id: 'train_top', slot: 'top', name: '트레이닝복 상의', icon: '🧥', price: 40000, shop: ['cloth'], def: 0.01, look: { shirt: 0x1a2a6a, sleeve: 'long', stripe: 0xf0f0f0 } },
  { id: 'shirt', slot: 'top', name: '셔츠', icon: '👔', price: 30000, shop: ['cloth'], def: 0, look: { shirt: 0xa8c8e8, sleeve: 'long' } },
  { id: 'jacket', slot: 'top', name: '재킷', icon: '🧥', price: 70000, shop: ['cloth'], def: 0.03, look: { shirt: 0x4a4a3a, sleeve: 'long' } },
  { id: 'windbreaker', slot: 'top', name: '바람막이', icon: '🧥', price: 55000, shop: ['cloth'], def: 0.02, look: { shirt: 0x2ac1bc, sleeve: 'long' } },
  { id: 'leather_jk', slot: 'top', name: '가죽재킷', icon: '🧥', price: 180000, shop: ['cloth', 'gear'], def: 0.08, look: { shirt: 0x1c1612, sleeve: 'long' } },
  // 하의
  { id: 'shorts', slot: 'bottom', name: '반바지', icon: '🩳', price: 10000, shop: ['cloth'], def: 0, look: { pants: 0x3a4a6a, leg: 'short' } },
  { id: 'train_pt', slot: 'bottom', name: '트레이닝복 하의', icon: '👖', price: 35000, shop: ['cloth'], def: 0.01, look: { pants: 0x1a2a6a, leg: 'long' } },
  { id: 'chino', slot: 'bottom', name: '면바지', icon: '👖', price: 30000, shop: ['cloth'], def: 0.01, look: { pants: 0xb8a078, leg: 'long' } },
  { id: 'jeans', slot: 'bottom', name: '청바지', icon: '👖', price: 45000, shop: ['cloth'], def: 0.02, look: { pants: 0x2a4a7a, leg: 'long' } },
  { id: 'leather_pt', slot: 'bottom', name: '가죽바지', icon: '👖', price: 160000, shop: ['cloth', 'gear'], def: 0.06, look: { pants: 0x18141a, leg: 'long' } },
  // 신발
  { id: 'sneakers', slot: 'feet', name: '운동화', icon: '👟', price: 50000, shop: ['cloth'], def: 0.01, look: { shoe: 0xf0f0f0 } },
  { id: 'safety', slot: 'feet', name: '안전화', icon: '🥾', price: 60000, shop: ['cloth'], def: 0.03, look: { shoe: 0x5a3a1a } },
  { id: 'boots_lt', slot: 'feet', name: '가죽부츠', icon: '🥾', price: 120000, shop: ['cloth', 'gear'], def: 0.03, look: { shoe: 0x2a1a12, boot: true } },
  // 장갑
  { id: 'gl_cotton', slot: 'hands', name: '면장갑', icon: '🧤', price: 3000, shop: ['cloth'], def: 0.005, look: { glove: 0xf2f2f2 } },
  { id: 'gl_work', slot: 'hands', name: '목장갑', icon: '🧤', price: 2000, shop: ['cloth'], def: 0.01, look: { glove: 0xe8e0c8 } },
  { id: 'gl_warm', slot: 'hands', name: '보온장갑', icon: '🧤', price: 15000, shop: ['cloth'], def: 0.01, look: { glove: 0x6a2a2a } },
  { id: 'gl_leather', slot: 'hands', name: '가죽장갑', icon: '🧤', price: 40000, shop: ['cloth', 'gear'], def: 0.03, look: { glove: 0x2a1a12 } },
  // 고급 바이크 장비 매장
  { id: 'helm_adv', slot: 'head', name: '어드벤처 헬멧', icon: '🪖', price: 320000, shop: ['gear'], def: 0.16, look: { helmet: 'adv', hcol: 0xd8d0b8 } },
  { id: 'rider_jk', slot: 'top', name: '라이더 재킷', icon: '🧥', price: 280000, shop: ['gear'], def: 0.12, look: { shirt: 0x2a2a30, sleeve: 'long', stripe: 0xd02a2a } },
  { id: 'rider_jk2', slot: 'top', name: '고급 라이더 재킷', icon: '🧥', price: 520000, shop: ['gear'], def: 0.16, look: { shirt: 0x14141a, sleeve: 'long', stripe: 0xf2c21a } },
  { id: 'rider_gl', slot: 'hands', name: '라이더 장갑', icon: '🧤', price: 60000, shop: ['gear'], def: 0.05, look: { glove: 0x1a1a1e } },
  { id: 'rider_gl2', slot: 'hands', name: '고급 라이더 장갑', icon: '🧤', price: 140000, shop: ['gear'], def: 0.07, look: { glove: 0x101014 } },
  { id: 'rider_pt', slot: 'bottom', name: '라이더 바지', icon: '👖', price: 220000, shop: ['gear'], def: 0.09, look: { pants: 0x22222a, leg: 'long' } },
  { id: 'rider_pt2', slot: 'bottom', name: '고급 라이더 바지', icon: '👖', price: 420000, shop: ['gear'], def: 0.12, look: { pants: 0x16161c, leg: 'long' } },
  { id: 'rider_bt', slot: 'feet', name: '라이더 부츠', icon: '🥾', price: 200000, shop: ['gear'], def: 0.05, look: { shoe: 0x1a1a1e, boot: true } },
  { id: 'rider_bt2', slot: 'feet', name: '고급 라이더 부츠', icon: '🥾', price: 380000, shop: ['gear'], def: 0.07, look: { shoe: 0x101014, boot: true } },
  { id: 'kneepad', slot: 'acc', name: '무릎·팔꿈치 보호대', icon: '🦵', price: 45000, shop: ['gear'], def: 0.04, look: { pad: 0x2a2a2a } },
  { id: 'spine', slot: 'acc', name: '척추 보호대', icon: '🦺', price: 160000, shop: ['gear'], def: 0.07, look: {} },
  { id: 'sunglass', slot: 'acc', name: '선글라스', icon: '🕶️', price: 15000, shop: ['cloth'], def: 0, look: { glasses: true } },
  // 최고급 라인 (매우 비쌈)
  { id: 'helm_sys', slot: 'head', name: '시스템 헬멧', icon: '🪖', price: 650000, shop: ['gear'], def: 0.2, look: { helmet: 'system', hcol: 0x3a3a44 }, premium: true },
  { id: 'suit', slot: 'top', covers: ['top', 'bottom'], name: '라이더 수트 (상·하의 한 벌)', icon: '🦸', price: 900000, shop: ['gear'], def: 0.26, look: { shirt: 0x1a1a22, sleeve: 'long', pants: 0x1a1a22, leg: 'long', stripe: 0x2ac1bc }, premium: true },
  { id: 'suit2', slot: 'top', covers: ['top', 'bottom'], name: '최고급 라이더 수트', icon: '🦸', price: 1800000, shop: ['gear'], def: 0.34, look: { shirt: 0xf2f2f2, sleeve: 'long', pants: 0xf2f2f2, leg: 'long', stripe: 0xd02a2a }, premium: true },
];
const GEAR_START = { head: 'hat_cheap', top: 'tee_ua', hands: null, bottom: 'short_neon', feet: 'slipper', acc: null };
