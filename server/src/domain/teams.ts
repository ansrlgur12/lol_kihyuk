/**
 * 여러 팀 나누기 (2026-12-28 Moon 결정)
 * - 방 인원 10·20·30명 → 5명씩 2·4·6팀, 1팀 대 2팀, 3팀 대 4팀, 5팀 대 6팀이 한 경기
 * - 자동 배정: 경기마다 두 팀의 내전레이팅 합 차이 + 티어 점수 합 차이의 절반 + 포지션 벌점이 가장 작게
 * - 릴레이 뽑기: 1라운드는 팀장이 1→n 순서로, 2라운드는 n→1 순서로 그 팀에서 마지막에 뽑힌 사람이 뽑는다. 팀마다 5명이 될 때까지 번갈아
 */
import { bestAssignment, type BalancePlayer, type TeamSlot } from './balance';

export const CAPACITIES = [10, 20, 30] as const;
export const TEAM_SIZE = 5;
export const TIER_WEIGHT = 0.5;

export interface TeamPlayer extends BalancePlayer {
  /** 현재 솔로 랭크 티어를 점수로 (언랭이면 내전레이팅과 같게 둔다) */
  tierScore: number;
}

export interface FormedTeam {
  no: number;
  slots: TeamSlot[];
  penalty: number;
  mmrSum: number;
  tierSum: number;
}

export interface GamePairing {
  gameNo: number;
  teams: [number, number];
  mmrDiff: number;
  tierDiff: number;
}

export interface TeamsProposal {
  score: number;
  teams: FormedTeam[];
  games: GamePairing[];
}

export const teamCount = (capacity: number) => capacity / TEAM_SIZE;

function formTeam(no: number, players: TeamPlayer[]): FormedTeam {
  const a = bestAssignment(players);
  return {
    no,
    slots: a.slots,
    penalty: a.penalty,
    mmrSum: players.reduce((s, p) => s + p.mmr, 0),
    tierSum: players.reduce((s, p) => s + p.tierScore, 0),
  };
}

/** 이미 나뉜 팀들을 점수 매긴다 (경기마다 두 팀 비교) */
export function scoreTeams(teams: FormedTeam[]): TeamsProposal {
  const games: GamePairing[] = [];
  let score = 0;
  for (let g = 0; g * 2 + 1 < teams.length; g++) {
    const a = teams[g * 2];
    const b = teams[g * 2 + 1];
    const mmrDiff = Math.abs(a.mmrSum - b.mmrSum);
    const tierDiff = Math.abs(a.tierSum - b.tierSum);
    games.push({ gameNo: g + 1, teams: [a.no, b.no], mmrDiff, tierDiff });
    score += mmrDiff + TIER_WEIGHT * tierDiff + a.penalty + b.penalty;
  }
  return { score: Math.round(score), teams, games };
}

function evaluate(groups: TeamPlayer[][]) {
  return scoreTeams(groups.map((g, i) => formTeam(i + 1, g)));
}

/** 같은 5명 조합은 다시 계산하지 않는다 */
function makeTeamCache() {
  const cache = new Map<string, Omit<FormedTeam, 'no'>>();
  return (no: number, players: TeamPlayer[]): FormedTeam => {
    const key = players.map((p) => p.userId).sort().join(',');
    let t = cache.get(key);
    if (!t) {
      const { no: _no, ...rest } = formTeam(0, players);
      t = rest;
      cache.set(key, t);
    }
    return { no, ...t };
  };
}

/** 작은 난수 생성기 (같은 씨앗이면 같은 결과) */
function rng(seed: number) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) % 1_000_000) / 1_000_000;
  };
}

/** 10명은 252가지를 전부 보고, 20·30명은 무작위 시작점에서 두 명씩 맞바꾸며 점수를 낮춘다. */
export function proposeMultiTeams(players: TeamPlayer[], nTeams: number, limit = 3, restarts = 150): TeamsProposal[] {
  if (players.length !== nTeams * TEAM_SIZE) throw new Error(`참가자가 ${nTeams * TEAM_SIZE}명이어야 해요`);
  const found = new Map<string, TeamsProposal>();
  const keyOf = (groups: TeamPlayer[][]) =>
    groups
      .map((g) => g.map((p) => p.userId).sort().join(','))
      .reduce<string[]>((acc, k, i, arr) => (i % 2 ? acc : [...acc, [k, arr[i + 1]].sort().join('|')]), [])
      .sort()
      .join('/');

  if (nTeams === 2) {
    // 0번 선수를 1팀에 두고 나머지 9명 중 4명을 고른다 (126가지)
    const idx = [...Array(9).keys()].map((i) => i + 1);
    const pick = (start: number, chosen: number[]) => {
      if (chosen.length === 4) {
        const set = new Set([0, ...chosen]);
        const g1 = players.filter((_, i) => set.has(i));
        const g2 = players.filter((_, i) => !set.has(i));
        const pr = evaluate([g1, g2]);
        found.set(keyOf([g1, g2]), pr);
        return;
      }
      for (let i = start; i < idx.length; i++) pick(i + 1, [...chosen, idx[i]]);
    };
    pick(0, []);
  } else {
    const team = makeTeamCache();
    const pairScore = (t: FormedTeam[], g: number) => {
      const a = t[g * 2];
      const b = t[g * 2 + 1];
      return Math.abs(a.mmrSum - b.mmrSum) + TIER_WEIGHT * Math.abs(a.tierSum - b.tierSum) + a.penalty + b.penalty;
    };
    for (let r = 0; r < restarts; r++) {
      const rand = rng(r * 7919 + players.length);
      const order = players.slice().sort(() => rand() - 0.5);
      const groups: TeamPlayer[][] = [...Array(nTeams)].map((_, i) => order.slice(i * TEAM_SIZE, (i + 1) * TEAM_SIZE));
      const teams = groups.map((g, i) => team(i + 1, g));
      let improved = true;
      while (improved) {
        improved = false;
        for (let t1 = 0; t1 < nTeams; t1++) {
          for (let t2 = t1 + 1; t2 < nTeams; t2++) {
            const g1 = Math.floor(t1 / 2);
            const g2 = Math.floor(t2 / 2);
            for (let i = 0; i < TEAM_SIZE; i++) {
              for (let j = 0; j < TEAM_SIZE; j++) {
                const before = pairScore(teams, g1) + (g1 === g2 ? 0 : pairScore(teams, g2));
                const a = groups[t1][i];
                groups[t1][i] = groups[t2][j];
                groups[t2][j] = a;
                const old1 = teams[t1];
                const old2 = teams[t2];
                teams[t1] = team(t1 + 1, groups[t1]);
                teams[t2] = team(t2 + 1, groups[t2]);
                const after = pairScore(teams, g1) + (g1 === g2 ? 0 : pairScore(teams, g2));
                if (after < before - 1e-9) {
                  improved = true;
                } else {
                  groups[t2][j] = groups[t1][i];
                  groups[t1][i] = a;
                  teams[t1] = old1;
                  teams[t2] = old2;
                }
              }
            }
          }
        }
      }
      found.set(keyOf(groups), scoreTeams(teams.map((t) => ({ ...t, slots: t.slots.map((s) => ({ ...s })) }))));
    }
  }
  return [...found.values()].sort((a, b) => a.score - b.score).slice(0, limit);
}

/** 지금까지 뽑은 수(팀장 제외)로 다음 차례 팀 번호(1부터)를 구한다. 다 뽑았으면 null */
export function draftTurn(nTeams: number, picksMade: number): { round: number; teamNo: number } | null {
  const total = nTeams * (TEAM_SIZE - 1);
  if (picksMade >= total) return null;
  const round = Math.floor(picksMade / nTeams);
  const idx = picksMade % nTeams;
  return { round: round + 1, teamNo: round % 2 === 0 ? idx + 1 : nTeams - idx };
}

/** 뽑기 순서 전체 (화면에 보여 줄 용도) */
export function draftOrder(nTeams: number) {
  const out: { pick: number; round: number; teamNo: number }[] = [];
  for (let k = 0; k < nTeams * (TEAM_SIZE - 1); k++) out.push({ pick: k + 1, ...draftTurn(nTeams, k)! });
  return out;
}

/** 토너먼트는 4·8팀 */
export const TOURNAMENT_CAPACITIES = [20, 40] as const;
export const capacitiesOf = (kind: string): readonly number[] => (kind === 'TOURNAMENT' ? TOURNAMENT_CAPACITIES : kind === 'PARTY' ? [5] : CAPACITIES);

/** 토너먼트 라운드 이름: 그 라운드 경기 수로 정한다 (1경기 결승, 2경기 4강, 4경기 8강) */
export function roundLabel(nTeams: number, round: number) {
  const games = nTeams / 2 ** round;
  return games <= 1 ? '결승' : `${games * 2}강`;
}
export const roundsOf = (nTeams: number) => Math.round(Math.log2(nTeams));
