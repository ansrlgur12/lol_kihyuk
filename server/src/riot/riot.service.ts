import { Injectable, Logger } from '@nestjs/common';
import { config } from '../common/config';
import { initialMmrFromTier } from '../domain/mmr';
import { riotTeamPositionToLane } from '../domain/positions';
import { RiotApiClient, RiotApiError, RiotKeyMissingError } from './riot-api.client';
import { RiotCacheService } from './riot-cache.service';
import { DdragonService } from './ddragon.service';

export interface RiotAccount {
  puuid: string;
  gameName: string;
  tagLine: string;
}

export interface LeagueEntry {
  queueType: string;
  tier: string;
  rank: string;
  leaguePoints: number;
  wins: number;
  losses: number;
  hotStreak?: boolean;
  veteran?: boolean;
  freshBlood?: boolean;
  inactive?: boolean;
  miniSeries?: { progress: string; target: number; wins: number; losses: number };
}

export interface TierLookup {
  /** false면 그 라이엇 ID가 없다(404). 조회 실패면 null */
  exists: boolean | null;
  account: RiotAccount | null;
  tierStatus: 'RANKED' | 'UNRANKED' | 'FAILED';
  tier: string | null;
  rank: string | null;
  lp: number | null;
  wins: number | null;
  losses: number | null;
  initialMmr: number;
  error?: string;
}

const MIN = 60;
const HOUR = 3600;
const DAY = 86400;

/** 라이엇 공식 API를 화면에 쓰기 좋은 모양으로 감싼다. 모든 응답은 riot_cache에 저장한다. */
@Injectable()
export class RiotService {
  private readonly log = new Logger('Riot');
  constructor(
    private readonly api: RiotApiClient,
    private readonly cache: RiotCacheService,
    private readonly dd: DdragonService,
  ) {}

  get enabled() {
    return this.api.enabled;
  }
  private get platform() {
    return config.riot.platform;
  }
  private get region() {
    return config.riot.region;
  }

  // ---------- account-v1 (asia) ----------
  accountByRiotId(gameName: string, tagLine: string): Promise<RiotAccount | null> {
    const key = `account:riotid:${gameName.toLowerCase()}#${tagLine.toLowerCase()}`;
    return this.cache.remember(key, HOUR, () =>
      this.api.request<RiotAccount>(
        this.region,
        `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`,
        { nullOn404: true },
      ),
    );
  }

  accountByPuuid(puuid: string): Promise<RiotAccount | null> {
    return this.cache.remember(`account:puuid:${puuid}`, 6 * HOUR, () =>
      this.api.request<RiotAccount>(this.region, `/riot/account/v1/accounts/by-puuid/${puuid}`, { nullOn404: true }),
    );
  }

  // ---------- league-v4 (kr) ----------
  leagueEntries(puuid: string, fresh = false): Promise<LeagueEntry[] | null> {
    const key = `league:${puuid}`;
    const run = () => this.api.request<LeagueEntry[]>(this.platform, `/lol/league/v4/entries/by-puuid/${puuid}`);
    if (fresh) {
      return run().then(async (v) => {
        await this.cache.write(key, v, 10 * MIN);
        return v;
      });
    }
    return this.cache.remember(key, 10 * MIN, run);
  }

  /**
   * 가입·승인 화면용 티어 조회.
   * account-v1로 puuid를 얻고 league-v4에서 RANKED_SOLO_5x5 항목을 찾는다.
   */
  async lookupTier(gameName: string, tagLine: string, fresh = false): Promise<TierLookup> {
    const failed = (error: string, exists: boolean | null = null, account: RiotAccount | null = null): TierLookup => ({
      exists,
      account,
      tierStatus: 'FAILED',
      tier: null,
      rank: null,
      lp: null,
      wins: null,
      losses: null,
      initialMmr: initialMmrFromTier(null, null),
      error,
    });
    if (!this.enabled) return failed('라이엇 API 키가 설정되지 않아 티어를 조회하지 못했어요');
    let account: RiotAccount | null;
    try {
      if (fresh) await this.cache.invalidate(`account:riotid:${gameName.toLowerCase()}#${tagLine.toLowerCase()}`);
      account = await this.accountByRiotId(gameName, tagLine);
    } catch (e) {
      return failed(this.describe(e));
    }
    if (!account) return failed('라이엇 ID를 찾을 수 없어요', false);
    try {
      const entries = (await this.leagueEntries(account.puuid, fresh)) || [];
      const solo = entries.find((e) => e.queueType === 'RANKED_SOLO_5x5');
      if (!solo) {
        return { exists: true, account, tierStatus: 'UNRANKED', tier: null, rank: null, lp: null, wins: null, losses: null, initialMmr: initialMmrFromTier(null, null) };
      }
      return {
        exists: true,
        account,
        tierStatus: 'RANKED',
        tier: solo.tier,
        rank: solo.rank,
        lp: solo.leaguePoints,
        wins: solo.wins,
        losses: solo.losses,
        initialMmr: initialMmrFromTier(solo.tier, solo.rank),
      };
    } catch (e) {
      return failed(this.describe(e), true, account);
    }
  }

  describe(e: unknown): string {
    if (e instanceof RiotKeyMissingError) return e.message;
    if (e instanceof RiotApiError) {
      if (e.status === 401 || e.status === 403) return '라이엇 API 키가 만료됐거나 권한이 없어요';
      if (e.status === 429) return '라이엇 API 호출 제한에 걸렸어요. 잠시 뒤 다시 조회해 주세요';
      return `라이엇 서버 오류 (${e.status || '연결 실패'})`;
    }
    return (e as Error)?.message || '알 수 없는 오류';
  }

  // ---------- summoner-v4 ----------
  summoner(puuid: string) {
    return this.cache.remember<{ profileIconId: number; summonerLevel: number; revisionDate: number }>(
      `summoner:${puuid}`,
      HOUR,
      () => this.api.request(this.platform, `/lol/summoner/v4/summoners/by-puuid/${puuid}`, { nullOn404: true }),
    );
  }

  // ---------- champion-mastery-v4 ----------
  topMasteries(puuid: string, count = 6) {
    return this.cache.remember<any[]>(`mastery:top:${puuid}:${count}`, 6 * HOUR, () =>
      this.api.request(this.platform, `/lol/champion-mastery/v4/champion-masteries/by-puuid/${puuid}/top`, { query: { count } }),
    );
  }
  masteryScore(puuid: string) {
    return this.cache.remember<number>(`mastery:score:${puuid}`, 6 * HOUR, () =>
      this.api.request(this.platform, `/lol/champion-mastery/v4/scores/by-puuid/${puuid}`),
    );
  }

  // ---------- match-v5 (asia) ----------
  matchIds(puuid: string, count: number, queue?: number) {
    return this.cache.remember<string[]>(`matchids:${puuid}:${count}:${queue ?? 'all'}`, 10 * MIN, () =>
      this.api.request(this.region, `/lol/match/v5/matches/by-puuid/${puuid}/ids`, { query: { start: 0, count, queue } }),
    );
  }
  match(matchId: string) {
    // 끝난 경기 기록은 바뀌지 않으니 오래 둔다. 아직 없으면(404) 잠깐만 기억한다.
    return this.cache.remember<any>(`match:${matchId}`, 30 * DAY, () =>
      this.api.request(this.region, `/lol/match/v5/matches/${matchId}`, { nullOn404: true }),
      60,
    );
  }

  // ---------- spectator-v5 ----------
  activeGame(puuid: string, ttlSec = 2 * MIN) {
    return this.cache.remember<any>(`spectator:${puuid}`, ttlSec, () =>
      this.api.request(this.platform, `/lol/spectator/v5/active-games/by-summoner/${puuid}`, { nullOn404: true }),
      ttlSec,
    );
  }

  // ---------- champion-v3, lol-status-v4 ----------
  rotation() {
    return this.cache.remember<{ freeChampionIds: number[]; freeChampionIdsForNewPlayers: number[]; maxNewPlayerLevel: number }>(
      'rotation',
      HOUR,
      () => this.api.request(this.platform, '/lol/platform/v3/champion-rotations'),
    );
  }
  platformStatus() {
    return this.cache.remember<any>('status', 5 * MIN, () => this.api.request(this.platform, '/lol/status/v4/platform-data'));
  }

  // ---------- 화면용 조합 ----------

  /** match-v5 경기 하나를 한 사람 기준으로 요약 */
  async summarizeMatchFor(match: any, puuid: string) {
    const info = match?.info;
    const p = info?.participants?.find((x: any) => x.puuid === puuid);
    if (!info || !p) return null;
    const [champ, spells, runes] = await Promise.all([this.dd.champion(p.championName), this.dd.summonerSpells(), this.dd.runes()]);
    const items = await Promise.all(
      [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5, p.item6].map((id: number) => this.dd.itemImage(id)),
    );
    const teamKills = info.participants.filter((x: any) => x.teamId === p.teamId).reduce((s: number, x: any) => s + (x.kills || 0), 0);
    const keystone = p.perks?.styles?.[0]?.selections?.[0]?.perk;
    const subStyle = p.perks?.styles?.[1]?.style;
    const durationSec = info.gameDuration > 100000 ? Math.round(info.gameDuration / 1000) : info.gameDuration;
    return {
      matchId: match.metadata?.matchId,
      queueId: info.queueId,
      queueName: this.dd.queueName(info.queueId),
      gameStart: info.gameStartTimestamp || info.gameCreation,
      durationSec,
      remake: !!p.gameEndedInEarlySurrender,
      win: !!p.win,
      champion: champ,
      championLevel: p.champLevel,
      position: riotTeamPositionToLane(p.teamPosition),
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      kda: p.deaths ? +((p.kills + p.assists) / p.deaths).toFixed(2) : null,
      killParticipation: teamKills ? Math.round(((p.kills + p.assists) / teamKills) * 100) : 0,
      cs: (p.totalMinionsKilled || 0) + (p.neutralMinionsKilled || 0),
      csPerMin: durationSec ? +(((p.totalMinionsKilled || 0) + (p.neutralMinionsKilled || 0)) / (durationSec / 60)).toFixed(1) : 0,
      gold: p.goldEarned,
      damage: p.totalDamageDealtToChampions,
      visionScore: p.visionScore,
      items: items.filter(Boolean),
      spells: [spells.get(String(p.summoner1Id)), spells.get(String(p.summoner2Id))].filter(Boolean),
      keystone: keystone ? runes.get(String(keystone)) || null : null,
      subStyle: subStyle ? runes.get(String(subStyle)) || null : null,
      multikill: p.pentaKills ? '펜타킬' : p.quadraKills ? '쿼드라킬' : p.tripleKills ? '트리플킬' : p.doubleKills ? '더블킬' : null,
    };
  }

  /** match-v5 경기 전체를 화면용으로 (10명 전원, 팀 목표) */
  async describeMatch(match: any) {
    const info = match?.info;
    if (!info) return null;
    const durationSec = info.gameDuration > 100000 ? Math.round(info.gameDuration / 1000) : info.gameDuration;
    const players = await Promise.all(
      info.participants.map(async (p: any) => ({
        puuid: p.puuid,
        riotId: p.riotIdGameName ? `${p.riotIdGameName}#${p.riotIdTagline}` : p.summonerName,
        teamId: p.teamId,
        ...(await this.summarizeMatchFor(match, p.puuid)),
        damageTaken: p.totalDamageTaken,
        wardsPlaced: p.wardsPlaced,
        wardsKilled: p.wardsKilled,
        controlWards: p.visionWardsBoughtInGame,
        turretKills: p.turretKills,
        firstBlood: !!p.firstBloodKill,
      })),
    );
    const maxDamage = Math.max(1, ...players.map((p: any) => p.damage || 0));
    const teams = (info.teams || []).map((t: any) => ({
      teamId: t.teamId,
      side: t.teamId === 100 ? 'BLUE' : 'RED',
      win: !!t.win,
      bans: t.bans?.map((b: any) => b.championId).filter((id: number) => id > 0) || [],
      objectives: {
        baron: t.objectives?.baron?.kills ?? 0,
        dragon: t.objectives?.dragon?.kills ?? 0,
        herald: t.objectives?.riftHerald?.kills ?? 0,
        horde: t.objectives?.horde?.kills ?? 0,
        tower: t.objectives?.tower?.kills ?? 0,
        inhibitor: t.objectives?.inhibitor?.kills ?? 0,
        champion: t.objectives?.champion?.kills ?? 0,
      },
    }));
    for (const t of teams) {
      t.bans = await Promise.all(t.bans.map((id: number) => this.dd.champion(id)));
    }
    return {
      matchId: match.metadata?.matchId,
      queueName: this.dd.queueName(info.queueId),
      gameStart: info.gameStartTimestamp || info.gameCreation,
      durationSec,
      gameVersion: info.gameVersion,
      teams,
      players: players.map((p: any) => ({ ...p, damageShare: Math.round(((p.damage || 0) / maxDamage) * 100) })),
    };
  }

  /** 회원 한 명의 라이엇 정보 묶음 (프로필 화면) */
  async memberProfile(puuid: string) {
    const result: any = { ok: true, errors: [] as string[] };
    const safe = async <T>(label: string, fn: () => Promise<T>): Promise<T | null> => {
      try {
        return await fn();
      } catch (e) {
        result.errors.push(`${label}: ${this.describe(e)}`);
        return null;
      }
    };
    const [account, summoner, league, masteries, score, live] = await Promise.all([
      safe('라이엇 계정', () => this.accountByPuuid(puuid)),
      safe('소환사', () => this.summoner(puuid)),
      safe('랭크', () => this.leagueEntries(puuid)),
      safe('숙련도', () => this.topMasteries(puuid, 6)),
      safe('숙련도 점수', () => this.masteryScore(puuid)),
      safe('관전', () => this.activeGame(puuid)),
    ]);
    result.account = account;
    result.summoner = summoner
      ? { level: summoner.summonerLevel, profileIconId: summoner.profileIconId, profileIcon: await this.dd.profileIcon(summoner.profileIconId) }
      : null;
    const toRank = (e?: LeagueEntry) =>
      e
        ? {
            tier: e.tier,
            rank: e.rank,
            lp: e.leaguePoints,
            wins: e.wins,
            losses: e.losses,
            winRate: e.wins + e.losses ? Math.round((e.wins / (e.wins + e.losses)) * 100) : 0,
            hotStreak: !!e.hotStreak,
            veteran: !!e.veteran,
            freshBlood: !!e.freshBlood,
            inactive: !!e.inactive,
          }
        : null;
    result.solo = toRank(league?.find((e) => e.queueType === 'RANKED_SOLO_5x5'));
    result.flex = toRank(league?.find((e) => e.queueType === 'RANKED_FLEX_SR'));
    result.masteryScore = score;
    result.masteries = masteries
      ? await Promise.all(
          masteries.map(async (m: any) => ({
            champion: await this.dd.champion(m.championId),
            level: m.championLevel,
            points: m.championPoints,
            lastPlayTime: m.lastPlayTime,
          })),
        )
      : [];
    result.liveGame = live ? await this.describeLiveGame(live, puuid) : null;

    // 최근 경기 (match-v5): 목록 1회 + 경기마다 1회. 경기 상세는 오래 캐시된다.
    const ids = await safe('최근 경기 목록', () => this.matchIds(puuid, config.riot.recentMatchCount));
    const recent: any[] = [];
    for (const id of ids || []) {
      const m = await safe('경기 상세', () => this.match(id));
      const s = m ? await this.summarizeMatchFor(m, puuid) : null;
      if (s) recent.push(s);
    }
    result.recentMatches = recent;
    const counted = recent.filter((r) => !r.remake);
    const champCount = new Map<string, { champion: any; games: number; wins: number; k: number; d: number; a: number }>();
    for (const r of counted) {
      const k = r.champion?.id || '?';
      const c = champCount.get(k) || { champion: r.champion, games: 0, wins: 0, k: 0, d: 0, a: 0 };
      c.games++;
      if (r.win) c.wins++;
      c.k += r.kills;
      c.d += r.deaths;
      c.a += r.assists;
      champCount.set(k, c);
    }
    const posCount: Record<string, number> = {};
    for (const r of counted) if (r.position) posCount[r.position] = (posCount[r.position] || 0) + 1;
    result.recentSummary = {
      games: counted.length,
      wins: counted.filter((r) => r.win).length,
      avgKills: counted.length ? +(counted.reduce((s, r) => s + r.kills, 0) / counted.length).toFixed(1) : 0,
      avgDeaths: counted.length ? +(counted.reduce((s, r) => s + r.deaths, 0) / counted.length).toFixed(1) : 0,
      avgAssists: counted.length ? +(counted.reduce((s, r) => s + r.assists, 0) / counted.length).toFixed(1) : 0,
      avgKillParticipation: counted.length ? Math.round(counted.reduce((s, r) => s + r.killParticipation, 0) / counted.length) : 0,
      topChampions: [...champCount.values()].sort((a, b) => b.games - a.games).slice(0, 3),
      positions: posCount,
    };
    result.ok = result.errors.length === 0;
    return result;
  }

  async describeLiveGame(g: any, puuid?: string) {
    if (!g) return null;
    const me = puuid ? g.participants?.find((p: any) => p.puuid === puuid) : null;
    return {
      gameId: g.gameId,
      queueName: this.dd.queueName(g.gameQueueConfigId),
      gameMode: g.gameMode,
      startedAt: g.gameStartTime || null,
      lengthSec: g.gameLength,
      champion: me ? await this.dd.champion(me.championId) : null,
      teamId: me?.teamId ?? null,
      participants: g.participants
        ? await Promise.all(
            g.participants.map(async (p: any) => ({
              riotId: p.riotId || p.summonerName || '',
              teamId: p.teamId,
              champion: await this.dd.champion(p.championId),
              isMe: !!puuid && p.puuid === puuid,
            })),
          )
        : [],
    };
  }

  /** 서버 상태(점검·장애)를 한국어 제목으로 */
  async statusSummary() {
    const s = await this.platformStatus();
    if (!s) return null;
    const pick = (arr: any[]) =>
      (arr || []).map((x: any) => ({
        id: x.id,
        severity: x.incident_severity || x.maintenance_status || null,
        title:
          x.titles?.find((t: any) => t.locale === 'ko_KR')?.content || x.titles?.find((t: any) => t.locale === 'en_US')?.content || '',
        updates: (x.updates || []).slice(0, 2).map((u: any) => ({
          at: u.updated_at || u.created_at,
          text:
            u.translations?.find((t: any) => t.locale === 'ko_KR')?.content ||
            u.translations?.find((t: any) => t.locale === 'en_US')?.content ||
            '',
        })),
      }));
    return { name: s.name, maintenances: pick(s.maintenances), incidents: pick(s.incidents) };
  }
}
