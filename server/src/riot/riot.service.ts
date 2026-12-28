import { Injectable, Logger } from '@nestjs/common';
import { config } from '../common/config';
import { initialMmrFromTier } from '../domain/mmr';
import { riotTeamPositionToLane } from '../domain/positions';
import type { ReplayInfo, ReplayPlayer } from '../domain/replay';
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
        initialMmr: initialMmrFromTier(solo.tier, solo.rank, solo.leaguePoints),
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

  /** 경기 타임라인 (아이템 구매 순서, 스킬 찍은 순서). 끝난 경기라 오래 캐시한다. */
  timeline(matchId: string) {
    return this.cache.remember<any>(`timeline:${matchId}`, 30 * DAY, () =>
      this.api.request(this.region, `/lol/match/v5/matches/${matchId}/timeline`, { nullOn404: true }),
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
      slots: items.map((x) => x || null),
      level: p.champLevel,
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
      gold: info.participants.filter((x: any) => x.teamId === t.teamId).reduce((a: number, x: any) => a + (x.goldEarned || 0), 0),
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

  /**
   * 한 참가자의 빌드 상세: 아이템 구매 순서(분 단위), 스킬 찍은 순서, 룬 전체, 스펠, 주요 수치.
   * match-v5 경기 기록 + 타임라인(ITEM_PURCHASED, ITEM_UNDO, SKILL_LEVEL_UP 이벤트)으로 만든다.
   */
  async buildFor(match: any, timeline: any, puuid: string) {
    const info = match?.info;
    const p = info?.participants?.find((x: any) => x.puuid === puuid);
    if (!info || !p) return null;
    const [champ, items, runes, spells] = await Promise.all([this.dd.champion(p.championName), this.dd.items(), this.dd.runes(), this.dd.summonerSpells()]);
    const champSpells = await this.dd.championSpells(champ?.id || p.championName);
    const item = (id: number | string) => {
      const it = items.get(String(id));
      return it ? { id: String(id), name: it.name, image: it.image } : { id: String(id), name: String(id), image: '' };
    };

    // 타임라인의 participantId(1~10)
    const pid: number | undefined =
      timeline?.info?.participants?.find((x: any) => x.puuid === puuid)?.participantId ?? p.participantId;
    const purchases: { t: number; id: number }[] = [];
    const skills: { t: number; slot: number }[] = [];
    for (const f of timeline?.info?.frames || []) {
      for (const e of f.events || []) {
        if (e.participantId !== pid) continue;
        if (e.type === 'ITEM_PURCHASED') purchases.push({ t: e.timestamp, id: e.itemId });
        else if (e.type === 'ITEM_UNDO' && e.beforeId) {
          // 되돌린 구매는 지운다
          for (let i = purchases.length - 1; i >= 0; i--) {
            if (purchases[i].id === e.beforeId) {
              purchases.splice(i, 1);
              break;
            }
          }
        } else if (e.type === 'SKILL_LEVEL_UP' && (e.levelUpType || 'NORMAL') === 'NORMAL') skills.push({ t: e.timestamp, slot: e.skillSlot });
      }
    }

    const byMinute = new Map<number, ReturnType<typeof item>[]>();
    for (const b of purchases) {
      const m = Math.floor(b.t / 60000);
      byMinute.set(m, [...(byMinute.get(m) || []), item(b.id)]);
    }
    const isCore = (id: number) => {
      const it = items.get(String(id));
      return !!it && !(it.into && it.into.length) && (it.gold ?? 0) >= 2200 && !(it.tags || []).includes('Consumable') && !(it.tags || []).includes('Trinket');
    };
    const isBoots = (id: number) => {
      const it = items.get(String(id));
      return !!it && (it.tags || []).includes('Boots') && !(it.into && it.into.length) && (it.gold ?? 0) >= 900;
    };
    const seen = new Set<number>();
    const coreItems: (ReturnType<typeof item> & { minute: number })[] = [];
    for (const b of purchases) {
      if ((isCore(b.id) || isBoots(b.id)) && !seen.has(b.id)) {
        seen.add(b.id);
        coreItems.push({ ...item(b.id), minute: Math.floor(b.t / 60000) });
      }
    }

    const keys = ['Q', 'W', 'E', 'R'];
    const skillOrder = skills.map((s, i) => ({ level: i + 1, key: keys[s.slot - 1] || '?' }));
    // 먼저 5레벨(마스터)을 찍은 스킬 순서
    const counts: Record<string, number> = { Q: 0, W: 0, E: 0 };
    const maxedAt: Record<string, number> = {};
    skillOrder.forEach((s, i) => {
      if (s.key in counts) {
        counts[s.key]++;
        if (counts[s.key] === 5 && maxedAt[s.key] === undefined) maxedAt[s.key] = i;
      }
    });
    const skillMaxOrder = ['Q', 'W', 'E'].sort((a, b) => (maxedAt[a] ?? 99 + (5 - counts[a])) - (maxedAt[b] ?? 99 + (5 - counts[b])));

    const style = (s: any) =>
      s
        ? {
            style: runes.get(String(s.style)) || null,
            perks: (s.selections || []).map((x: any) => runes.get(String(x.perk)) || { id: String(x.perk), name: String(x.perk), image: '' }),
          }
        : null;
    const SHARDS: Record<number, string> = {
      5008: '적응형 능력치',
      5005: '공격 속도',
      5007: '스킬 가속',
      5002: '방어력',
      5003: '마법 저항력',
      5001: '체력 (성장)',
      5010: '이동 속도',
      5011: '체력',
      5013: '강인함·둔화 저항',
    };
    const sp = p.perks?.statPerks || {};
    const durationSec = info.gameDuration > 100000 ? Math.round(info.gameDuration / 1000) : info.gameDuration;
    const cs = (p.totalMinionsKilled || 0) + (p.neutralMinionsKilled || 0);

    return {
      champion: champ,
      championSpells: champSpells,
      position: riotTeamPositionToLane(p.teamPosition),
      win: !!p.win,
      level: p.champLevel,
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      cs,
      csPerMin: durationSec ? +(cs / (durationSec / 60)).toFixed(1) : 0,
      gold: p.goldEarned,
      damage: p.totalDamageDealtToChampions,
      damageTaken: p.totalDamageTaken,
      visionScore: p.visionScore,
      durationSec,
      spells: [spells.get(String(p.summoner1Id)), spells.get(String(p.summoner2Id))].filter(Boolean),
      finalItems: [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5, p.item6].filter((x: number) => x).map(item),
      coreItems,
      itemTimeline: [...byMinute.entries()].map(([minute, list]) => ({ minute, items: list })),
      skillOrder,
      skillMaxOrder,
      runes: {
        primary: style(p.perks?.styles?.[0]),
        secondary: style(p.perks?.styles?.[1]),
        shards: [sp.offense, sp.flex, sp.defense].filter(Boolean).map((id: number) => SHARDS[id] || String(id)),
      },
      timelineLoaded: !!timeline,
    };
  }

  /** 리플레이(.rofl) 경기 기록을 match-v5 화면과 같은 모양으로 */
  async describeReplay(info: ReplayInfo) {
    const durationSec = info.gameLength ? Math.round(info.gameLength / 1000) : null;
    const [items, spellMap, runeMap] = await Promise.all([this.dd.items(), this.dd.summonerSpells(), this.dd.runes()]);
    const st = (p: ReplayPlayer, k: string) => p.stats?.[k] ?? null;
    const players = await Promise.all(
      info.players.map(async (p) => {
        const damage = st(p, 'TOTAL_DAMAGE_DEALT_TO_CHAMPIONS');
        const cs = (st(p, 'MINIONS_KILLED') ?? 0) + (st(p, 'NEUTRAL_MINIONS_KILLED') ?? 0);
        return {
          puuid: p.puuid,
          riotId: p.gameName ? `${p.gameName}#${p.tagLine ?? ''}` : p.name,
          gameName: p.gameName,
          tagLine: p.tagLine,
          teamId: p.team,
          win: p.win,
          champion: p.champion ? await this.dd.champion(p.champion) : null,
          position: riotTeamPositionToLane(p.position),
          kills: p.kills,
          deaths: p.deaths,
          assists: p.assists,
          level: st(p, 'LEVEL'),
          cs,
          gold: st(p, 'GOLD_EARNED'),
          damage,
          damagePerMin: damage !== null && durationSec ? Math.round(damage / (durationSec / 60)) : null,
          damageTaken: st(p, 'TOTAL_DAMAGE_TAKEN'),
          visionScore: st(p, 'VISION_SCORE'),
          wardsPlaced: st(p, 'WARD_PLACED'),
          wardsKilled: st(p, 'WARD_KILLED'),
          controlWards: st(p, 'VISION_WARDS_BOUGHT_IN_GAME'),
          csPerMin: durationSec ? +(cs / (durationSec / 60)).toFixed(1) : null,
          spells: [st(p, 'SUMMONER_SPELL_1') ?? st(p, 'SUMMONER1_ID'), st(p, 'SUMMONER_SPELL_2') ?? st(p, 'SUMMONER2_ID')]
            .map((id) => (id ? spellMap.get(String(id)) || null : null))
            .filter(Boolean),
          keystone: st(p, 'PERK0') ? runeMap.get(String(st(p, 'PERK0'))) || null : null,
          subStyle: st(p, 'PERK_SUB_STYLE') ? runeMap.get(String(st(p, 'PERK_SUB_STYLE'))) || null : null,
          slots: ['ITEM0', 'ITEM1', 'ITEM2', 'ITEM3', 'ITEM4', 'ITEM5', 'ITEM6'].map((k) => {
            const id = st(p, k);
            return id ? items.get(String(id))?.image || null : null;
          }),
          items: ['ITEM0', 'ITEM1', 'ITEM2', 'ITEM3', 'ITEM4', 'ITEM5', 'ITEM6']
            .map((k) => st(p, k))
            .filter((id): id is number => !!id)
            .map((id) => items.get(String(id))?.image || null)
            .filter(Boolean),
        };
      }),
    );
    const maxDamage = Math.max(1, ...players.map((p) => p.damage || 0));
    const sum = (team: number, k: string) => {
      const v = info.players.filter((p) => p.team === team).map((p) => st(p, k));
      return v.every((x) => x === null) ? null : v.reduce((a: number, b) => a + (b ?? 0), 0);
    };
    const teams = [100, 200].map((teamId) => ({
      teamId,
      side: teamId === 100 ? 'BLUE' : 'RED',
      win: info.players.some((p) => p.team === teamId && p.win),
      bans: [],
      objectives: {
        champion: info.players.filter((p) => p.team === teamId).reduce((a, p) => a + (p.kills ?? 0), 0),
        tower: sum(teamId, 'TURRETS_KILLED'),
        dragon: sum(teamId, 'DRAGON_KILLS'),
        baron: sum(teamId, 'BARON_KILLS'),
        inhibitor: sum(teamId, 'BARRACKS_KILLED'),
        herald: null,
        horde: null,
      },
      gold: sum(teamId, 'GOLD_EARNED'),
    }));
    return {
      source: 'REPLAY',
      durationSec,
      gameVersion: info.gameVersion,
      teams,
      players: players.map((p) => ({ ...p, damageShare: Math.round(((p.damage || 0) / maxDamage) * 100) })),
    };
  }

  /** 리플레이 기록으로 만든 한 사람의 빌드 (최종 아이템·룬·수치. 구매 순서·스킬트리는 없음) */
  async buildFromReplay(info: ReplayInfo, p: ReplayPlayer) {
    const [champ, items, runes, spells] = await Promise.all([p.champion ? this.dd.champion(p.champion) : null, this.dd.items(), this.dd.runes(), this.dd.summonerSpells()]);
    const st = (k: string) => p.stats?.[k] ?? null;
    const item = (id: number) => {
      const it = items.get(String(id));
      return it ? { id: String(id), name: it.name, image: it.image } : { id: String(id), name: String(id), image: '' };
    };
    const rune = (id: number | null) => (id ? runes.get(String(id)) || { id: String(id), name: String(id), image: '' } : null);
    const SHARDS: Record<number, string> = {
      5008: '적응형 능력치',
      5005: '공격 속도',
      5007: '스킬 가속',
      5002: '방어력',
      5003: '마법 저항력',
      5001: '체력 (성장)',
      5010: '이동 속도',
      5011: '체력',
      5013: '강인함·둔화 저항',
    };
    const durationSec = info.gameLength ? Math.round(info.gameLength / 1000) : null;
    const cs = (st('MINIONS_KILLED') ?? 0) + (st('NEUTRAL_MINIONS_KILLED') ?? 0);
    const damage = st('TOTAL_DAMAGE_DEALT_TO_CHAMPIONS');
    const perks = ['PERK0', 'PERK1', 'PERK2', 'PERK3', 'PERK4', 'PERK5'].map((k) => st(k));
    const spellIds = [st('SUMMONER_SPELL_1') ?? st('SUMMONER1_ID'), st('SUMMONER_SPELL_2') ?? st('SUMMONER2_ID')];
    return {
      source: 'REPLAY',
      champion: champ,
      championSpells: null,
      position: riotTeamPositionToLane(p.position),
      win: p.win,
      level: st('LEVEL'),
      kills: p.kills,
      deaths: p.deaths,
      assists: p.assists,
      cs,
      csPerMin: durationSec ? +(cs / (durationSec / 60)).toFixed(1) : 0,
      gold: st('GOLD_EARNED'),
      damage,
      damagePerMin: damage !== null && durationSec ? Math.round(damage / (durationSec / 60)) : null,
      physicalDamage: st('PHYSICAL_DAMAGE_DEALT_TO_CHAMPIONS'),
      magicDamage: st('MAGIC_DAMAGE_DEALT_TO_CHAMPIONS'),
      trueDamage: st('TRUE_DAMAGE_DEALT_TO_CHAMPIONS'),
      damageTaken: st('TOTAL_DAMAGE_TAKEN'),
      visionScore: st('VISION_SCORE'),
      durationSec,
      spells: spellIds.filter((x): x is number => !!x).map((id) => spells.get(String(id))).filter(Boolean),
      finalItems: ['ITEM0', 'ITEM1', 'ITEM2', 'ITEM3', 'ITEM4', 'ITEM5', 'ITEM6'].map((k) => st(k)).filter((x): x is number => !!x).map(item),
      coreItems: [],
      itemTimeline: [],
      skillOrder: [],
      skillMaxOrder: [],
      runes: perks.some(Boolean)
        ? {
            primary: { style: rune(st('PERK_PRIMARY_STYLE')), perks: perks.slice(0, 4).filter(Boolean).map((id) => rune(id)) },
            secondary: { style: rune(st('PERK_SUB_STYLE')), perks: perks.slice(4, 6).filter(Boolean).map((id) => rune(id)) },
            shards: ['STAT_PERK_0', 'STAT_PERK_1', 'STAT_PERK_2'].map((k) => st(k)).filter((x): x is number => !!x).map((id) => SHARDS[id] || String(id)),
          }
        : null,
      timelineLoaded: false,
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
