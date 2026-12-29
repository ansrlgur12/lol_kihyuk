/**
 * 팀 밸런스 (설계 문서 "팀 밸런스 데이터와 방식")
 * - 10명을 5:5로 나누는 126가지를 전부 계산
 * - 점수 = |블루 MMR 합 - 레드 MMR 합| + 양 팀 포지션 벌점
 * - 포지션 벌점: 주 0, FILL 20, 부 30, 그 밖 100, 부 포지션 없음(NONE)인데 주 포지션이 아니면 300 (한 팀 안 5자리 배정 120가지 중 최소)
 */
import { LANES, type Lane, type PositionValue } from './positions';

export interface BalancePlayer {
  userId: string;
  nickname: string;
  mmr: number;
  mainPosition: PositionValue;
  subPosition: PositionValue | 'NONE';
}

export interface TeamSlot {
  userId: string;
  nickname: string;
  mmr: number;
  position: Lane;
  penalty: number;
}

export interface BalanceProposal {
  score: number;
  mmrDiff: number;
  blueSum: number;
  redSum: number;
  bluePenalty: number;
  redPenalty: number;
  blue: TeamSlot[];
  red: TeamSlot[];
}

export const PENALTY_MAIN = 0;
export const PENALTY_FILL = 20;
export const PENALTY_SUB = 30;
export const PENALTY_OTHER = 100;
/** 부 포지션 없음: 주 포지션 말고는 되도록 안 보낸다 */
export const PENALTY_NONE = 300;

export function positionPenalty(p: Pick<BalancePlayer, 'mainPosition' | 'subPosition'>, lane: Lane): number {
  if (p.mainPosition === lane) return PENALTY_MAIN;
  if (p.subPosition === 'NONE' && p.mainPosition !== 'FILL') return PENALTY_NONE;
  let best = PENALTY_OTHER;
  if (p.mainPosition === 'FILL' || p.subPosition === 'FILL') best = Math.min(best, PENALTY_FILL);
  if (p.subPosition === lane) best = Math.min(best, PENALTY_SUB);
  return best;
}

function permutations<T>(arr: T[]): T[][] {
  if (arr.length <= 1) return [arr.slice()];
  const out: T[][] = [];
  arr.forEach((x, i) => {
    const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
    for (const p of permutations(rest)) out.push([x, ...p]);
  });
  return out;
}

const LANE_PERMS: Lane[][] = permutations([...LANES]);

/** 5명에게 다섯 포지션을 벌점이 가장 낮게 배정한다. 동점이면 먼저 나온 배정. */
export function bestAssignment(team: BalancePlayer[]): { penalty: number; slots: TeamSlot[] } {
  if (team.length !== 5) throw new Error('팀은 5명이어야 합니다');
  let best: { penalty: number; slots: TeamSlot[] } | null = null;
  for (const perm of LANE_PERMS) {
    let penalty = 0;
    for (let i = 0; i < 5; i++) penalty += positionPenalty(team[i], perm[i]);
    if (!best || penalty < best.penalty) {
      best = {
        penalty,
        slots: team.map((p, i) => ({
          userId: p.userId,
          nickname: p.nickname,
          mmr: p.mmr,
          position: perm[i],
          penalty: positionPenalty(p, perm[i]),
        })),
      };
    }
  }
  const order = (l: Lane) => LANES.indexOf(l);
  best!.slots.sort((a, b) => order(a.position) - order(b.position));
  return best!;
}

function combinations(n: number, k: number, start = 0, prefix: number[] = [], out: number[][] = []): number[][] {
  if (prefix.length === k) {
    out.push(prefix.slice());
    return out;
  }
  for (let i = start; i < n; i++) {
    prefix.push(i);
    combinations(n, k, i + 1, prefix, out);
    prefix.pop();
  }
  return out;
}

/** 10명을 받아 점수가 가장 낮은 조합을 limit개 돌려준다. */
export function proposeTeams(players: BalancePlayer[], limit = 3): BalanceProposal[] {
  if (players.length !== 10) throw new Error('참가자가 정확히 10명이어야 팀을 나눌 수 있습니다');
  // 0번 선수를 항상 블루에 두면 좌우 뒤집힌 중복이 사라져 126가지가 된다.
  const others = combinations(9, 4).map((c) => [0, ...c.map((i) => i + 1)]);
  const proposals: BalanceProposal[] = others.map((blueIdx) => {
    const set = new Set(blueIdx);
    const blue = players.filter((_, i) => set.has(i));
    const red = players.filter((_, i) => !set.has(i));
    const b = bestAssignment(blue);
    const r = bestAssignment(red);
    const blueSum = blue.reduce((s, p) => s + p.mmr, 0);
    const redSum = red.reduce((s, p) => s + p.mmr, 0);
    const mmrDiff = Math.abs(blueSum - redSum);
    return {
      score: mmrDiff + b.penalty + r.penalty,
      mmrDiff,
      blueSum,
      redSum,
      bluePenalty: b.penalty,
      redPenalty: r.penalty,
      blue: b.slots,
      red: r.slots,
    };
  });
  proposals.sort((a, b) => a.score - b.score || a.mmrDiff - b.mmrDiff);
  return proposals.slice(0, limit);
}
