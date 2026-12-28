/**
 * 로그인하지 않은 방문자에게 흐리게 보여 주는 예시 데이터.
 * 실제 회원 정보가 아니고, 화면 구성만 보여 주기 위한 가짜 값이다.
 */
import { createContext } from 'react';

type Demo = Record<string, unknown>;
export const DemoContext = createContext<((path: string) => unknown) | null>(null);

const P = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT'];
const RAW: [string, string, string | null, string | null, number, number, number, number][] = [
  // 라이엇 ID, 주 포지션, 티어, 단계, 레이팅, 판수, 승, 연승(-는 연패)
  ['새벽감성정글#KR1', 'JUNGLE', 'EMERALD', 'II', 1342, 24, 16, 3],
  ['미드는내꺼#KR2', 'MID', 'DIAMOND', 'IV', 1318, 22, 14, 2],
  ['원딜장인#0420', 'ADC', 'EMERALD', 'IV', 1287, 26, 15, -2],
  ['탑솔로몬#KR1', 'TOP', 'PLATINUM', 'I', 1256, 20, 12, 1],
  ['서폿은사랑#KR1', 'SUPPORT', 'PLATINUM', 'II', 1231, 25, 14, 2],
  ['갱킹요정#KR3', 'JUNGLE', 'PLATINUM', 'III', 1198, 18, 10, 0],
  ['라인전최강#KR1', 'TOP', 'GOLD', 'I', 1174, 21, 11, -1],
  ['한타의신#7777', 'MID', 'GOLD', 'II', 1150, 19, 9, 1],
  ['노데스원딜#KR1', 'ADC', 'GOLD', 'III', 1126, 17, 8, -3],
  ['와드박는사람#KR1', 'SUPPORT', 'SILVER', 'I', 1102, 16, 7, 0],
  ['오늘도패배#KR5', 'TOP', 'SILVER', 'II', 1071, 14, 6, -2],
  ['칼바람전문가#KR1', 'MID', null, null, 1045, 12, 5, 1],
  ['신입클랜원#KR1', 'JUNGLE', 'GOLD', 'IV', 1100, 3, 2, 2],
  ['주말만해요#KR1', 'SUPPORT', 'SILVER', 'III', 1000, 2, 1, -1],
];

const members = RAW.map(([riotId, main, tier, rank, mmr, games, wins, streak], i) => {
  const sub = P[(P.indexOf(main) + 2) % 5];
  return {
    id: -(i + 1),
    nickname: riotId,
    riotId,
    mainPosition: main,
    subPosition: sub,
    soloTier: tier,
    soloRank: rank,
    tierStatus: tier ? 'RANKED' : 'UNRANKED',
    mmr,
    games,
    wins,
    losses: games - wins,
    winRate: games ? Math.round((wins / games) * 100) : 0,
    streak,
  };
});

const ranked = members
  .filter((u) => u.games >= 5)
  .sort((a, b) => b.mmr - a.mmr)
  .map((u, i) => ({ ...u, rank: i + 1 }));
const provisional = members.filter((u) => u.games < 5);

const day = 24 * 3600_000;
const at = (d: number, h: number) => {
  const t = new Date(Date.now() + d * day);
  t.setHours(h, 0, 0, 0);
  return t.toISOString();
};

const base = { capacity: 10, teamMode: 'AUTO', gamesTotal: 0, gamesDone: 0 };
const matches = [
  { ...base, id: -1, title: '목요일 정기 내전', status: 'OPEN', scheduledAt: at(1, 21), joined: 17, waiting: 0, capacity: 20, teamMode: 'RELAY', createdBy: '새벽감성정글#KR1' },
  { ...base, id: -2, title: '주말 내전 1경기', status: 'OPEN', scheduledAt: at(4, 20), joined: 10, waiting: 3, createdBy: '미드는내꺼#KR2' },
  { ...base, id: -3, title: '화요일 정기 내전 2경기', status: 'LOCKED', scheduledAt: at(0, 22), blueMmrSum: 5937, redMmrSum: 5941, createdBy: '탑솔로몬#KR1' },
  { ...base, id: -4, title: '화요일 정기 내전 1경기', status: 'COMPLETED', scheduledAt: at(-1, 21), winnerTeam: 'BLUE', blueMmrSum: 5980, redMmrSum: 5972, createdBy: '탑솔로몬#KR1' },
  { ...base, id: -5, title: '일요일 내전 3경기', status: 'COMPLETED', scheduledAt: at(-3, 23), winnerTeam: 'RED', blueMmrSum: 5911, redMmrSum: 5925, createdBy: '서폿은사랑#KR1' },
  { ...base, id: -6, title: '일요일 내전 2경기', status: 'COMPLETED', scheduledAt: at(-3, 22), winnerTeam: 'BLUE', blueMmrSum: 5950, redMmrSum: 5946, createdBy: '서폿은사랑#KR1' },
  { ...base, id: -7, title: '토요일 번개 내전', status: 'CANCELED', scheduledAt: at(-4, 20), createdBy: '갱킹요정#KR3' },
];

const DATA: Demo = {
  '/info/dashboard': {
    demoName: '방문자',
    demoMmr: 1000,
    memberCount: members.length,
    totalMatches: 58,
    myNext: null,
    upcoming: matches.filter((m) => m.status === 'OPEN' || m.status === 'LOCKED'),
    top: ranked.slice(0, 5),
    recent: matches.filter((m) => m.status === 'COMPLETED'),
    riot: { enabled: false, liveMembers: [], version: '' },
  },
  '/ranking': { minGames: 5, ranked, provisional },
  '/members': members,
};

const tournaments = [
  { id: -11, title: '연말 클랜 토너먼트', status: 'OPEN', scheduledAt: at(5, 20), joined: 32, waiting: 0, capacity: 40, teamCount: 8, teamMode: 'RELAY', kind: 'TOURNAMENT', gamesTotal: 7, gamesDone: 0, createdBy: '새벽감성정글#KR1' },
  { id: -12, title: '12월 4팀 토너먼트', status: 'COMPLETED', scheduledAt: at(-6, 21), joined: 20, waiting: 0, capacity: 20, teamCount: 4, teamMode: 'AUTO', kind: 'TOURNAMENT', gamesTotal: 3, gamesDone: 3, createdBy: '미드는내꺼#KR2' },
];

export function demoData(path: string): unknown {
  const [p, q] = path.split('?');
  if (p === '/matches') {
    const sp = new URLSearchParams(q);
    const status = sp.get('status');
    if (sp.get('kind') === 'TOURNAMENT') return tournaments.filter((m) => !status || m.status === status);
    return status ? matches.filter((m) => m.status === status) : matches;
  }
  return DATA[p] ?? null;
}
