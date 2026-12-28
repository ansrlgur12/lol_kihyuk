import { profileIconUrl } from '../riot/ddragon.service';
import type { User } from '@prisma/client';
import { CONSENT_VERSION } from './config';

/** 화면에 보내도 되는 회원 정보만 고른다 (비밀번호 해시 제외). */
export function publicUser(u: User) {
  return {
    id: u.id.toString(),
    // 사이트 이름은 라이엇 ID(닉네임#태그)로 통일한다
    nickname: riotIdOf(u),
    riotId: `${u.riotGameName}#${u.riotTagLine}`,
    riotGameName: u.riotGameName,
    riotTagLine: u.riotTagLine,
    hasPuuid: !!u.riotPuuid,
    mainPosition: u.mainPosition,
    subPosition: u.subPosition,
    soloTier: u.soloTier,
    soloRank: u.soloRank,
    soloLp: u.soloLp,
    peakTier: u.peakTier,
    peakRank: u.peakRank,
    peakLp: u.peakLp,
    profileIcon: profileIconUrl(u.profileIconId),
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

export function riotIdOf(u: Pick<User, 'riotGameName' | 'riotTagLine'>) {
  return `${u.riotGameName}#${u.riotTagLine}`;
}

export function selfUser(u: User) {
  return { ...publicUser(u), loginId: u.loginId, rejectReason: u.rejectReason, needsConsent: u.consentVersion !== CONSENT_VERSION };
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
