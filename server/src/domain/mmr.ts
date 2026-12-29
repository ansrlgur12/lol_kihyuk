/**
 * 내전MMR 규칙 (설계 문서 "내전 MMR 계산"·"초기 MMR", 2026-12-28 확정)
 * - 승리: +10 (포지션 상관없음)
 * - 패배: 그 경기에서 맡은 포지션이 주 포지션이면 -10, 부 포지션이나 그 밖의 포지션이면 -5
 * - 초기값 (2026-12-28 Moon 변경): 현재 솔로 랭크 티어 기준. 실버 IV가 1000점이고 한 단계마다 100점
 *   (실버 III 1100, 실버 II 1200, 실버 I 1300, 골드 IV 1400 …, 아이언 IV 200, 다이아몬드 I 2900)
 *   마스터 이상은 3000점 + LP 100점마다 100점. 언랭·조회 실패는 500점 (2026-12-29 Moon 변경, 전에는 1000점)
 */
import type { PositionValue } from './positions';

export const WIN_DELTA = 10;
export const LOSS_MAIN_DELTA = -10;
export const LOSS_OTHER_DELTA = -5;
export const DEFAULT_INITIAL_MMR = 1000;
/** 언랭·조회 실패 처음 점수 (실버 IV와 같으면 안 돼서 2026-12-29 Moon이 1000 → 500으로 내림) */
export const UNRANKED_INITIAL_MMR = 500;

/** 다이아몬드까지 티어 순서. IV가 그 티어의 시작 점수 */
export const TIER_ORDER = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND'];
export const APEX_TIERS = ['MASTER', 'GRANDMASTER', 'CHALLENGER'];
export const DIVISION_STEP = 100;
export const APEX_BASE = 3000;
const DIVISION_INDEX: Record<string, number> = { IV: 0, III: 1, II: 2, I: 3 };
const SILVER_IV_INDEX = 2 * 4;

export function initialMmrFromTier(tier?: string | null, division?: string | null, lp?: number | null): number {
  if (!tier) return UNRANKED_INITIAL_MMR;
  if (APEX_TIERS.includes(tier)) return APEX_BASE + Math.floor(Math.max(0, lp ?? 0) / 100) * DIVISION_STEP;
  const t = TIER_ORDER.indexOf(tier);
  if (t < 0) return UNRANKED_INITIAL_MMR;
  return DEFAULT_INITIAL_MMR + (t * 4 + (DIVISION_INDEX[division || 'IV'] ?? 0) - SILVER_IV_INDEX) * DIVISION_STEP;
}

/**
 * 한 참가자의 내전MMR 변동.
 * 주 포지션이 FILL(상관없음)인 회원은 어느 자리에 서도 주 포지션으로 출전한 것으로 본다.
 */
export function mmrDelta(
  won: boolean,
  playedPosition: PositionValue | null | undefined,
  mainPosition: PositionValue | null | undefined,
): number {
  if (won) return WIN_DELTA;
  if (mainPosition && (mainPosition === 'FILL' || mainPosition === playedPosition)) {
    return LOSS_MAIN_DELTA;
  }
  return LOSS_OTHER_DELTA;
}

/** 처음 점수에서 현재 티어와 직전 3시즌 최고 티어의 비중 (2026-12-28 Moon 결정: 60 : 40) */
export const CURRENT_WEIGHT = 0.6;
export const PEAK_WEIGHT = 0.4;

/**
 * 처음 내전레이팅 = 현재 티어 점수 60% + 최고 티어 점수 40% (10점 단위 반올림).
 * 현재 티어 점수보다 낮아지지 않는다. 최고 티어가 없으면 현재 티어 점수 그대로.
 */
export function blendedInitialMmr(
  current: { tier?: string | null; rank?: string | null; lp?: number | null },
  peak?: { tier?: string | null; rank?: string | null; lp?: number | null } | null,
): number {
  const cur = initialMmrFromTier(current.tier, current.rank, current.lp);
  if (!peak?.tier) return cur;
  const p = initialMmrFromTier(peak.tier, peak.rank, peak.lp);
  return Math.max(cur, Math.round((cur * CURRENT_WEIGHT + p * PEAK_WEIGHT) / 10) * 10);
}

/** 회원 정보로 처음 점수 계산 */
export const initialMmrOfUser = (u: { soloTier?: string | null; soloRank?: string | null; soloLp?: number | null; peakTier?: string | null; peakRank?: string | null; peakLp?: number | null }) =>
  blendedInitialMmr({ tier: u.soloTier, rank: u.soloRank, lp: u.soloLp }, { tier: u.peakTier, rank: u.peakRank, lp: u.peakLp });
