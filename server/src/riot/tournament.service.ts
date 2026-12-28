import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { config } from '../common/config';
import { PrismaService } from '../prisma/prisma.service';
import { RiotApiClient } from './riot-api.client';

/**
 * 라이엇 대회 API (tournament-v5, 운영 키 전용) / tournament-stub-v5 (개발 키로 시험).
 * RIOT_TOURNAMENT_MODE
 *   - disabled   : 대회 코드 없이 팀 확정만. 결과 입력은 열리지 않음(운영 키 승인 대기)
 *   - stub       : 개발 키로 가짜 코드 발급 흐름만 시험 (실제 경기 기록은 오지 않음)
 *   - production : 운영 키로 실제 코드 발급, 결과 불러오기
 */
export interface TournamentGame {
  startTime: number;
  winningTeam: { puuid: string }[];
  losingTeam: { puuid: string }[];
  shortCode: string;
  metaData: string;
  gameId: number;
  gameName: string;
  gameType: string;
  gameMap: number;
  gameMode: string;
  region: string;
}

export const PICK_TYPES = ['TOURNAMENT_DRAFT', 'DRAFT_MODE', 'BLIND_PICK', 'ALL_RANDOM'] as const;

@Injectable()
export class TournamentService {
  private readonly log = new Logger('Tournament');
  constructor(private readonly api: RiotApiClient, private readonly prisma: PrismaService) {}

  get mode() {
    return config.riot.tournamentMode;
  }
  get canIssueCodes() {
    return this.mode !== 'disabled' && this.api.enabled;
  }
  get canFetchResults() {
    return this.mode === 'production' && this.api.enabled;
  }

  private get base() {
    return this.mode === 'production' ? '/lol/tournament/v5' : '/lol/tournament-stub/v5';
  }

  private async setting(key: string): Promise<string | null> {
    return (await this.prisma.appSetting.findUnique({ where: { key } }))?.value ?? null;
  }
  private async saveSetting(key: string, value: string) {
    await this.prisma.appSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
  }

  /** 공급자 등록은 처음 한 번만 한다. */
  private async providerId(): Promise<number> {
    const key = `tournament.${this.mode}.providerId`;
    const saved = await this.setting(key);
    if (saved) return Number(saved);
    const id = await this.api.request<number>(config.riot.tournamentHost, `${this.base}/providers`, {
      method: 'POST',
      body: { region: config.riot.tournamentRegion, url: config.riot.tournamentCallbackUrl },
    });
    if (typeof id !== 'number') throw new Error('공급자 등록 응답이 올바르지 않아요');
    await this.saveSetting(key, String(id));
    this.log.log(`대회 공급자 등록: ${id}`);
    return id;
  }

  /** 정책상 대회는 첫 경기 일주일 안쪽에 만들어야 해서, 내전 날짜마다 하나씩 만든다. */
  async tournamentIdFor(date: Date): Promise<number> {
    const day = new Date(date.getTime() + 9 * 3600_000).toISOString().slice(0, 10); // KST 날짜
    const key = `tournament.${this.mode}.${day}`;
    const saved = await this.setting(key);
    if (saved) return Number(saved);
    const providerId = await this.providerId();
    const id = await this.api.request<number>(config.riot.tournamentHost, `${this.base}/tournaments`, {
      method: 'POST',
      body: { providerId, name: `clan-scrim-${day}` },
    });
    if (typeof id !== 'number') throw new Error('대회 생성 응답이 올바르지 않아요');
    await this.saveSetting(key, String(id));
    return id;
  }

  /** 참가자 10명의 puuid만 들어올 수 있는 5:5 소환사의 협곡 코드 1개 발급 */
  async createCode(params: { matchId: string; scheduledAt: Date; puuids: string[]; pickType: string; mapType?: string }) {
    if (!this.canIssueCodes) throw new BadRequestException('대회 코드 발급이 꺼져 있어요 (운영 키 승인 대기)');
    if (params.puuids.length !== 10) throw new BadRequestException('참가자 10명 모두 라이엇 계정이 연결돼 있어야 코드를 만들 수 있어요');
    const tournamentId = await this.tournamentIdFor(params.scheduledAt);
    const codes = await this.api.request<string[]>(config.riot.tournamentHost, `${this.base}/codes`, {
      method: 'POST',
      query: { count: 1, tournamentId },
      body: {
        allowedParticipants: params.puuids,
        enoughPlayers: true,
        mapType: params.mapType === 'HOWLING_ABYSS' ? 'HOWLING_ABYSS' : 'SUMMONERS_RIFT',
        pickType: (PICK_TYPES as readonly string[]).includes(params.pickType) ? params.pickType : 'TOURNAMENT_DRAFT',
        spectatorType: 'LOBBYONLY',
        teamSize: 5,
        metadata: JSON.stringify({ matchId: params.matchId }),
      },
    });
    if (!codes?.length) throw new Error('대회 코드 응답이 비어 있어요');
    return { tournamentId, code: codes[0] };
  }

  /** 대회 코드로 치른 경기 결과 (운영 키 전용). 아직 끝난 경기가 없으면 빈 배열. */
  async gamesByCode(code: string): Promise<TournamentGame[]> {
    if (!this.canFetchResults) throw new BadRequestException('결과 불러오기는 운영 키 승인 뒤에 열려요');
    const games = await this.api.request<TournamentGame[]>(
      config.riot.tournamentHost,
      `/lol/tournament/v5/games/by-code/${encodeURIComponent(code)}`,
      { nullOn404: true },
    );
    return games || [];
  }
}
