export const POSITION_LABEL: Record<string, string> = {
  TOP: '탑',
  JUNGLE: '정글',
  MID: '미드',
  ADC: '원딜',
  SUPPORT: '서폿',
  FILL: '상관없음',
  NONE: '없음',
  UNKNOWN: '기록 없음',
};
export const LANES = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'];
export const POSITIONS = [...LANES, 'FILL'];
/** 부 포지션은 '없음'도 고를 수 있다 */
export const SUB_POSITIONS = [...POSITIONS, 'NONE'];

export const TIER_LABEL: Record<string, string> = {
  IRON: '아이언',
  BRONZE: '브론즈',
  SILVER: '실버',
  GOLD: '골드',
  PLATINUM: '플래티넘',
  EMERALD: '에메랄드',
  DIAMOND: '다이아몬드',
  MASTER: '마스터',
  GRANDMASTER: '그랜드마스터',
  CHALLENGER: '챌린저',
};

export const STATUS_LABEL: Record<string, string> = {
  PENDING: '승인 대기',
  ACTIVE: '활동',
  SUSPENDED: '정지',
  REJECTED: '거절',
  LEFT: '탈퇴',
  OPEN: '참가 신청 중',
  DRAFTING: '팀 뽑는 중',
  LOCKED: '팀 확정',
  COMPLETED: '완료',
  CANCELED: '취소',
};

export function tierText(tier?: string | null, rank?: string | null, lp?: number | null) {
  if (!tier) return '언랭';
  const apex = ['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(tier);
  return `${TIER_LABEL[tier] || tier}${apex ? '' : ' ' + (rank || '')}${lp !== undefined && lp !== null ? ` ${lp}LP` : ''}`;
}

/** 시작 일시: 모바시(모이면 바로 시작)면 '모바시' */
export function startText(m: { startWhenFull?: boolean; scheduledAt?: string | null }) {
  return m.startWhenFull ? '모바시' : dateTime(m.scheduledAt);
}

/** 5인 모집 방 종류 */
export function partyLabel(mapType?: string, kind?: string, capacity?: number) {
  if (kind === 'SCRIM') return `${mapType === 'HOWLING_ABYSS' ? '칼바람 ' : ''}내전 ${capacity}인`;
  return mapType === 'HOWLING_ABYSS' ? '칼바람 5인' : '자유랭크 5인';
}

export function dateTime(v: string | number | Date | null | undefined) {
  if (!v) return '-';
  const d = new Date(v);
  return d.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit' });
}

export function dateOnly(v: string | number | Date | null | undefined) {
  if (!v) return '-';
  return new Date(v).toLocaleDateString('ko-KR', { year: 'numeric', month: 'numeric', day: 'numeric' });
}

export function ago(v: string | number | Date | null | undefined) {
  if (!v) return '';
  const s = Math.round((Date.now() - new Date(v).getTime()) / 1000);
  if (s < 60) return '방금';
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return `${Math.floor(s / 86400)}일 전`;
}

export function duration(sec: number) {
  return `${Math.floor(sec / 60)}분 ${String(sec % 60).padStart(2, '0')}초`;
}

export function signed(n: number | null | undefined) {
  if (n === null || n === undefined) return '-';
  return n > 0 ? `+${n}` : String(n);
}

export function winRate(w: number, g: number) {
  return g ? Math.round((w / g) * 100) : 0;
}
export const SITE_NAME = 'JUYEOP.LOL';

/**
 * 점수 이름. 라이엇 공식 랭크와 헷갈리지 않게 한 곳에서 관리한다.
 * RATING: 화면에 쓰는 이름, RATING_SHORT: 짧은 자리(합계·차이)에 쓰는 이름
 */
export const RATING = '내전레이팅';
export const RATING_SHORT = '레이팅';
export const RATING_NOTE = '라이엇 공식 랭크와 무관한 클랜 내전 점수예요';
/** 문의처. 공개 저장소에 개인 연락처를 넣지 않도록 web/.env 의 VITE_CONTACT 로 넣는다. */
export const CONTACT: string = (import.meta as any).env?.VITE_CONTACT || '클랜 디스코드·오픈채팅의 운영자';

/** 서버와 같은 처음 점수 계산: 현재 티어 60% + 최고 티어 40%, 현재보다 낮아지지 않음 */
const TIER_ORDER = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND'];
const APEX_TIERS = ['MASTER', 'GRANDMASTER', 'CHALLENGER'];
const DIV: Record<string, number> = { IV: 0, III: 1, II: 2, I: 3 };
export function tierPoints(tier?: string | null, rank?: string | null, lp?: number | string | null) {
  if (!tier) return 500;
  if (APEX_TIERS.includes(tier)) return 3000 + Math.floor(Math.max(0, Number(lp) || 0) / 100) * 100;
  const t = TIER_ORDER.indexOf(tier);
  if (t < 0) return 500;
  return 1000 + (t * 4 + (DIV[rank || 'IV'] ?? 0) - 8) * 100;
}
export function startRating(cur: { tier?: string | null; rank?: string | null; lp?: any }, peak?: { tier?: string | null; rank?: string | null; lp?: any } | null) {
  const c = tierPoints(cur.tier, cur.rank, cur.lp);
  if (!peak?.tier || peak.tier === 'NONE') return c;
  return Math.max(c, Math.round((c * 0.6 + tierPoints(peak.tier, peak.rank, peak.lp) * 0.4) / 10) * 10);
}

/** 좁은 카드용 짧은 티어 표기: 플래4, 에메1, 다이아2, 마스터 250 */
const TIER_SHORT: Record<string, string> = { IRON: '아이언', BRONZE: '브론즈', SILVER: '실버', GOLD: '골드', PLATINUM: '플래', EMERALD: '에메', DIAMOND: '다이아', MASTER: '마스터', GRANDMASTER: '그마', CHALLENGER: '챌린저' };
const RANK_NUM: Record<string, string> = { I: '1', II: '2', III: '3', IV: '4' };
export function tierShort(tier?: string | null, rank?: string | null, lp?: number | null) {
  if (!tier) return '언랭';
  const apex = ['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(tier);
  return `${TIER_SHORT[tier] || tier}${apex ? (lp !== undefined && lp !== null ? ` ${lp}` : '') : RANK_NUM[rank || ''] || ''}`;
}

/** KDA 점수 (킬+어시)/데스. 데스 0이면 Perfect */
export function kdaScore(k: number | null | undefined, d: number | null | undefined, a: number | null | undefined) {
  if (k == null) return '-';
  if (!d) return 'Perfect';
  return ((k + (a || 0)) / d).toFixed(2);
}

/** "17/5/9 · KDA 5.20" */
export function kdaText(k: number | null | undefined, d: number | null | undefined, a: number | null | undefined) {
  if (k == null) return '-';
  return `${k}/${d ?? 0}/${a ?? 0} · KDA ${kdaScore(k, d, a)}`;
}
