import type { User } from '@prisma/client';

/** 화면에 보내도 되는 회원 정보만 고른다 (비밀번호 해시 제외). */
export function publicUser(u: User) {
  return {
    id: u.id.toString(),
    nickname: u.nickname,
    riotId: `${u.riotGameName}#${u.riotTagLine}`,
    riotGameName: u.riotGameName,
    riotTagLine: u.riotTagLine,
    hasPuuid: !!u.riotPuuid,
    mainPosition: u.mainPosition,
    subPosition: u.subPosition,
    soloTier: u.soloTier,
    soloRank: u.soloRank,
    soloLp: u.soloLp,
    tierStatus: u.tierStatus,
    tierCheckedAt: u.tierCheckedAt,
    status: u.status,
    role: u.role,
    mmr: u.mmr,
    games: u.games,
    wins: u.wins,
    losses: u.losses,
    createdAt: u.createdAt,
  };
}

export function selfUser(u: User) {
  return { ...publicUser(u), loginId: u.loginId, rejectReason: u.rejectReason };
}

export function parseRiotId(input: string): { gameName: string; tagLine: string } | null {
  const s = (input || '').trim();
  const idx = s.lastIndexOf('#');
  if (idx <= 0 || idx === s.length - 1) return null;
  const gameName = s.slice(0, idx).trim();
  const tagLine = s.slice(idx + 1).trim();
  if (gameName.length < 3 || gameName.length > 16 || tagLine.length < 2 || tagLine.length > 5) return null;
  return { gameName, tagLine };
}
