export interface Envelope {
  id: string;
  label: string;
  words: string[];
}

export interface ExpansionCluster {
  id: string;
  name: string;
  words: string[];
}

/**
 * 기본판 표준 봉투 6개 (각 5단어, 총 30단어)
 * 고유명사가 아닌 직관적이고 다채로운 한국어 명사 구성
 */
export const CLASSIC_ENVELOPES: Envelope[] = [
  {
    id: 'env-1',
    label: '봉투 A',
    words: ['태풍', '여권', '바이올린', '그림자', '비밀번호'],
  },
  {
    id: 'env-2',
    label: '봉투 B',
    words: ['등대', '질투', '에스프레소', '나침반', '유리창'],
  },
  {
    id: 'env-3',
    label: '봉투 C',
    words: ['화산', '지하철', '모래시계', '망원경', '영수증'],
  },
  {
    id: 'env-4',
    label: '봉투 D',
    words: ['오케스트라', '사막', '우산', '일기장', '청진기'],
  },
  {
    id: 'env-5',
    label: '봉투 E',
    words: ['신호등', '초콜릿', '잠수함', '무지개', '도서관'],
  },
  {
    id: 'env-6',
    label: '봉투 F',
    words: ['캠프파이어', '판결', '카메라', '백신', '열기구'],
  },
];

/**
 * 기본판 셔플용 추가 봉투 6개 (각 5단어, 총 30단어)
 */
export const CLASSIC_EXTRA_ENVELOPES: Envelope[] = [
  {
    id: 'extra-1',
    label: '봉투 A',
    words: ['눈보라', '거울', '피아노', '소포', '미로'],
  },
  {
    id: 'extra-2',
    label: '봉투 B',
    words: ['항구', '희망', '케이크', '지도', '낙엽'],
  },
  {
    id: 'extra-3',
    label: '봉투 C',
    words: ['별똥별', '기차역', '손전등', '가위', '조각상'],
  },
  {
    id: 'extra-4',
    label: '봉투 D',
    words: ['온실', '경매', '목도리', '향수', '도장'],
  },
  {
    id: 'extra-5',
    label: '봉투 E',
    words: ['폭포', '알람', '체스', '장갑', '비행기'],
  },
  {
    id: 'extra-6',
    label: '봉투 F',
    words: ['박물관', '해질녘', '열쇠', '풍선', '저울'],
  },
];

/**
 * 히든 워드 확장판: 닮은 단어 30묶음 · 총 186단어
 * (6개 묶음 × 7단어 = 42단어, 24개 묶음 × 6단어 = 144단어 → 합계 186단어)
 */
export const EXPANSION_CLUSTERS: ExpansionCluster[] = [
  { id: 'c01', name: '날씨·기상', words: ['태풍', '폭우', '안개', '우박', '번개', '가뭄', '무지개'] },
  { id: 'c02', name: '감정·심리', words: ['질투', '후회', '설렘', '고독', '분노', '안도', '향수'] },
  { id: 'c03', name: '바다·항해', words: ['등대', '파도', '항구', '닻', '산호', '난파선', '해협'] },
  { id: 'c04', name: '우주·천체', words: ['은하', '행성', '혜성', '블랙홀', '운석', '성운', '망원경'] },
  { id: 'c05', name: '음악·악기', words: ['바이올린', '피아노', '첼로', '지휘자', '화음', '선율', '교향곡'] },
  { id: 'c06', name: '불·열기', words: ['화산', '용암', '불꽃', '모닥불', '재', '연기', '촛불'] },
  { id: 'c07', name: '요리·주방', words: ['오븐', '프라이팬', '도마', '냄비', '국자', '레시피'] },
  { id: 'c08', name: '커피·카페', words: ['에스프레소', '아메리카노', '라떼', '원두', '바리스타', '카페인'] },
  { id: 'c09', name: '시간·기록', words: ['모래시계', '달력', '자정', '새벽', '추억', '일기장'] },
  { id: 'c10', name: '금융·거래', words: ['영수증', '적금', '주식', '환율', '배당', '담보'] },
  { id: 'c11', name: '교통·이동', words: ['지하철', '고속도로', '신호등', '터널', '교차로', '승강장'] },
  { id: 'c12', name: '여행·공항', words: ['여권', '탑승권', '면세점', '기내', '캐리어', '환승'] },
  { id: 'c13', name: '식물·숲', words: ['소나무', '이끼', '단풍', '씨앗', '뿌리', '수목원'] },
  { id: 'c14', name: '의학·병원', words: ['청진기', '백신', '처방전', '수술실', '진통제', '체온계'] },
  { id: 'c15', name: '빛·그림자', words: ['그림자', '반사', '스포트라이트', '프리즘', '실루엣', '형광등'] },
  { id: 'c16', name: '법·재판', words: ['판결', '변호사', '증거', '배심원', '법정', '구속'] },
  { id: 'c17', name: '의복·직물', words: ['코트', '목도리', '스웨터', '비단', '단추', '지퍼'] },
  { id: 'c18', name: '학교·시험', words: ['칠판', '장학금', '졸업장', '수능', '교과서', '성적표'] },
  { id: 'c19', name: '도구·수리', words: ['망치', '드라이버', '렌치', '나사', '사포', '줄자'] },
  { id: 'c20', name: '영화·사진', words: ['카메라', '렌즈', '필름', '감독', '시나리오', '자막'] },
  { id: 'c21', name: '동물·야생', words: ['여우', '부엉이', '돌고래', '카멜레온', '고슴도치', '늑대'] },
  { id: 'c22', name: '디지털·보안', words: ['비밀번호', '알고리즘', '방화벽', '서버', '클라우드', '암호화'] },
  { id: 'c23', name: '건축·공간', words: ['다락방', '베란다', '복도', '지하실', '기둥', '아치'] },
  { id: 'c24', name: '스포츠·경기', words: ['마라톤', '펜싱', '승부차기', '심판', '결승선', '기록'] },
  { id: 'c25', name: '추리·미스터리', words: ['단서', '알리바이', '자물쇠', '미로', '지문', '용의자'] },
  { id: 'c26', name: '문학·책', words: ['도서관', '소설', '시집', '책갈피', '각주', '초판'] },
  { id: 'c27', name: '도시·풍경', words: ['마천루', '골목길', '가로등', '광장', '분수대', '육교'] },
  { id: 'c28', name: '사막·극지', words: ['사막', '오아시스', '빙하', '만년설', '모래바람', '툰드라'] },
  { id: 'c29', name: '디저트·빵', words: ['초콜릿', '마카롱', '크루아상', '티라미수', '바닐라', '시럽'] },
  { id: 'c30', name: '우편·통신', words: ['우체국', '우표', '소포', '엽서', '안테나', '무전기'] },
];

export const ALL_CLASSIC_WORDS: string[] = Array.from(
  new Set(CLASSIC_ENVELOPES.flatMap((e) => e.words))
);

export const ALL_EXPANSION_WORDS: string[] = Array.from(
  new Set(EXPANSION_CLUSTERS.flatMap((c) => c.words))
);

/**
 * 확장판 봉투 6개 생성 (서로 다른 묶음에서 5개씩 추출해 편중 방지)
 */
export function buildExpansionEnvelopes(seed?: number): Envelope[] {
  const clusters = [...EXPANSION_CLUSTERS];
  // Fisher-Yates shuffle
  let s = seed ?? Math.floor(Math.random() * 1_000_000);
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
  for (let i = clusters.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [clusters[i], clusters[j]] = [clusters[j], clusters[i]];
  }
  const labels = ['봉투 A', '봉투 B', '봉투 C', '봉투 D', '봉투 E', '봉투 F'];
  return labels.map((label, idx) => {
    const slice = clusters.slice(idx * 5, idx * 5 + 5);
    const words = slice.map((c) => c.words[Math.floor(rand() * c.words.length)]);
    return {
      id: `exp-env-${idx + 1}`,
      label,
      words,
    };
  });
}

export function shuffleClassicEnvelopes(): Envelope[] {
  const pool = [...CLASSIC_ENVELOPES, ...CLASSIC_EXTRA_ENVELOPES].flatMap((e) => e.words);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const labels = ['봉투 A', '봉투 B', '봉투 C', '봉투 D', '봉투 E', '봉투 F'];
  return labels.map((label, idx) => ({
    id: `cls-shuf-${idx + 1}`,
    label,
    words: pool.slice(idx * 5, idx * 5 + 5),
  }));
}
