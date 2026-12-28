/**
 * 내전MMR 규칙 (설계 문서 "내전 MMR 계산"·"초기 MMR", 2026-12-28 확정)
 * - 승리: +10 (포지션 상관없음)
 * - 패배: 그 경기에서 맡은 포지션이 주 포지션이면 -10, 부 포지션이나 그 밖의 포지션이면 -5
 * - 초기값: 솔로 랭크 티어 기준 800~1500, 단계마다 +25 (IV +0 ... I +75), 언랭·조회 실패 1000
 */
import type { PositionValue } from './positions';

export const WIN_DELTA = 10;
export const LOSS_MAIN_DELTA = -10;
export const LOSS_OTHER_DELTA = -5;
export const DEFAULT_INITIAL_MMR = 1000;

export const TIER_BASE: Record<string, number> = {
  IRON: 800,
  BRONZE: 900,
  SILVER: 1000,
  GOLD: 1100,
  PLATINUM: 1200,
  EMERALD: 1300,
  DIAMOND: 1400,
  MASTER: 1500,
  GRANDMASTER: 1500,
  CHALLENGER: 1500,
};

const DIVISION_BONUS: Record<string, number> = { IV: 0, III: 25, II: 50, I: 75 };
const APEX = new Set(['MASTER', 'GRANDMASTER', 'CHALLENGER']);

export function initialMmrFromTier(tier?: string | null, division?: string | null): number {
  if (!tier || !(tier in TIER_BASE)) return DEFAULT_INITIAL_MMR;
  if (APEX.has(tier)) return TIER_BASE[tier];
  return TIER_BASE[tier] + (DIVISION_BONUS[division || 'IV'] ?? 0);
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
