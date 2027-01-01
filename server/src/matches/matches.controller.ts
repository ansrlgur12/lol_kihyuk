import { Body, Controller, Delete, Get, HttpCode, Logger, Param, Patch, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { User } from '@prisma/client';
import { AdminOnly, CurrentUser, Public } from '../common/auth';
import { ApplyResultDto, CaptainsDto, CreateMatchDto, EditResultDto, TeamsDto, UpdateMatchDto } from './matches.dto';
import { MatchesService } from './matches.service';
import { ResultsService } from './results.service';
import { PrismaService } from '../prisma/prisma.service';
import { adminLog } from '../common/admin-log';

@Controller('matches')
export class MatchesController {
  constructor(private readonly matches: MatchesService) {}

  @Get()
  list(@Query('status') status?: string, @Query('kind') kind?: string) {
    return this.matches.list(status, kind);
  }

  @Post()
  create(@Body() dto: CreateMatchDto, @CurrentUser() user: User) {
    return this.matches.create(dto, user);
  }

  /** 전적: 끝난 경기(결과가 있는 한 경기 단위) 목록 */
  @Get('results')
  results(@Query('page') page?: string, @Query('map') map?: string) {
    return this.matches.results(Math.max(1, parseInt(page || '1', 10) || 1), map);
  }

  @Get(':id')
  detail(@Param('id') id: string, @CurrentUser() user: User) {
    return this.matches.detail(id, user);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateMatchDto, @CurrentUser() user: User) {
    return this.matches.update(id, dto, user);
  }

  @Post(':id/captains')
  @HttpCode(200)
  captains(@Param('id') id: string, @Body() dto: CaptainsDto, @CurrentUser() user: User) {
    return this.matches.setCaptains(id, dto.userIds, user);
  }

  @Post(':id/draft/start')
  @HttpCode(200)
  startDraft(@Param('id') id: string, @CurrentUser() user: User) {
    return this.matches.startDraft(id, user);
  }

  @Post(':id/draft/pick/:userId')
  @HttpCode(200)
  pick(@Param('id') id: string, @Param('userId') userId: string, @CurrentUser() user: User) {
    return this.matches.pick(id, userId, user);
  }

  @Post(':id/draft/undo')
  @HttpCode(200)
  undoPick(@Param('id') id: string, @CurrentUser() user: User) {
    return this.matches.undoPick(id, user);
  }

  @Post(':id/captains/shuffle')
  @HttpCode(200)
  shuffleCaptains(@Param('id') id: string, @CurrentUser() user: User) {
    return this.matches.shuffleCaptains(id, user);
  }

  @Post(':id/draft/reset')
  @HttpCode(200)
  resetDraft(@Param('id') id: string, @CurrentUser() user: User) {
    return this.matches.resetDraft(id, user);
  }

  @Get(':id/riot')
  riot(@Param('id') id: string) {
    return this.matches.riotDetail(id);
  }

  @Get(':id/build/:userId')
  build(@Param('id') id: string, @Param('userId') userId: string) {
    return this.matches.build(id, userId);
  }

  @Post(':id/join')
  @HttpCode(200)
  join(@Param('id') id: string, @CurrentUser() user: User) {
    return this.matches.join(id, user);
  }

  @Post(':id/leave')
  @HttpCode(200)
  leave(@Param('id') id: string, @CurrentUser() user: User) {
    return this.matches.leave(id, user);
  }

  @Post(':id/kick/:userId')
  @HttpCode(200)
  kick(@Param('id') id: string, @Param('userId') userId: string, @CurrentUser() user: User) {
    return this.matches.kick(id, userId, user);
  }

  @Get(':id/balance')
  balance(@Param('id') id: string, @CurrentUser() user: User) {
    return this.matches.balance(id, user);
  }

  @Put(':id/teams')
  saveTeams(@Param('id') id: string, @Body() dto: TeamsDto, @CurrentUser() user: User) {
    return this.matches.saveTeams(id, dto.slots, user);
  }

  @Post(':id/lock')
  @HttpCode(200)
  lock(@Param('id') id: string, @Body() dto: Partial<TeamsDto>, @CurrentUser() user: User) {
    return this.matches.lock(id, dto?.slots, user);
  }

  @Post(':id/unlock')
  @HttpCode(200)
  unlock(@Param('id') id: string, @CurrentUser() user: User) {
    return this.matches.unlock(id, user);
  }

  @Post(':id/code')
  @HttpCode(200)
  code(@Param('id') id: string, @CurrentUser() user: User) {
    return this.matches.reissueCode(id, user);
  }

  @Post(':id/swap-sides')
  @HttpCode(200)
  swapSides(@Param('id') id: string, @CurrentUser() user: User) {
    return this.matches.swapSides(id, user);
  }

  @Post(':id/finish')
  @HttpCode(200)
  finish(@Param('id') id: string, @CurrentUser() user: User) {
    return this.matches.finish(id, user);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@Param('id') id: string, @CurrentUser() user: User) {
    return this.matches.cancel(id, user);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @CurrentUser() user: User) {
    return this.matches.remove(id, user);
  }
}

@AdminOnly()
@Controller('admin/matches')
export class AdminResultsController {
  constructor(private readonly results: ResultsService, private readonly prisma: PrismaService, private readonly matches: MatchesService) {}

  /** 모집 중인 방에 멤버를 직접 넣는다 (신청 안 한 멤버도) */
  @Post(':id/members')
  @HttpCode(200)
  async addMember(@Param('id') id: string, @Body() body: Record<string, string>, @CurrentUser() admin: User) {
    const r = await this.matches.addMember(id, String(body?.userId || ''));
    await adminLog(this.prisma, admin, '멤버 추가', `${await this.matchName(id)} · ${r.nickname}${r.entryStatus === 'WAITING' ? ' (대기)' : ''}`);
    return r;
  }

  /** 활동 로그에 남길 경기 이름 (방 제목 + 몇 번째 경기) */
  private async matchName(id: string | bigint) {
    const m = await this.prisma.match
      .findUnique({ where: { id: BigInt(id) }, select: { title: true, round: true, gameNo: true, parent: { select: { title: true } } } })
      .catch(() => null);
    if (!m) return `경기 ${id}`;
    if (!m.parent) return m.title;
    return `${m.parent.title} · ${m.round ? `${m.round}라운드 ` : ''}${m.gameNo ? `${m.gameNo}경기` : m.title}`;
  }

  /** 사이트 전 지난 경기: 리플레이만으로 완료된 내전을 만든다. apply=true가 아니면 미리 보기만 */
  @Post('history/replay')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 150 * 1024 * 1024, files: 1 } }))
  async history(@UploadedFile() file: { buffer: Buffer } | undefined, @Body() body: Record<string, string>, @CurrentUser() admin: User) {
    const r: any = await this.results.importHistory(file?.buffer, body || {}, admin);
    if (body?.apply === 'true' && r?.id) {
      await adminLog(this.prisma, admin, '지난 경기 등록', `${await this.matchName(r.id)} · 레이팅 반영 ${body.rating === 'false' || body.mapType === 'HOWLING_ABYSS' ? '안 함' : '함'}`);
    }
    return r;
  }

  /** 결과 불러오기 (새로고침 버튼): 라이엇에서 가져와 미리 보여 준다. 아직 반영하지 않는다. */
  @Post(':id/result/preview')
  @HttpCode(200)
  preview(@Param('id') id: string, @Body() dto: ApplyResultDto) {
    return this.results.preview(id, dto?.positions, dto?.game || 1);
  }

  /** 리플레이 파일(.rofl)로 결과 불러오기 (운영 키 없이). 미리 보기만 돌려준다. */
  @Post(':id/result/replay')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 150 * 1024 * 1024, files: 1 } }))
  replay(@Param('id') id: string, @UploadedFile() file: { buffer: Buffer } | undefined, @Body() body: Record<string, string>) {
    const game = Number(body?.game) || 1;
    return this.results.uploadReplay(id, file?.buffer, undefined, game >= 1 && game <= 3 ? Math.floor(game) : 1);
  }

  /** 3판 2선: 올려 둔 2·3경기 리플레이 빼기 (반영 전) */
  @Post(':id/result/replay/remove')
  @HttpCode(200)
  removeGame(@Param('id') id: string, @Body() dto: ApplyResultDto) {
    return this.results.removeSeriesGame(id, dto?.game || 0);
  }

  @Post(':id/result/apply')
  @HttpCode(200)
  async apply(@Param('id') id: string, @Body() dto: ApplyResultDto, @CurrentUser() admin: User) {
    const r = await this.results.apply(id, dto?.positions, admin, dto?.games);
    const w = await this.prisma.match.findUnique({ where: { id: BigInt(id) }, select: { winnerTeam: true } }).catch(() => null);
    await adminLog(this.prisma, admin, '결과 반영', `${await this.matchName(id)}${w?.winnerTeam ? ` · ${w.winnerTeam === 'BLUE' ? '블루' : '레드'} 승리` : ''}`);
    return r;
  }

  @Put(':id/result')
  async edit(@Param('id') id: string, @Body() dto: EditResultDto, @CurrentUser() admin: User) {
    const r = await this.results.edit(id, dto.winnerTeam, dto.positions, dto.reason, admin);
    await adminLog(this.prisma, admin, '결과 수정', `${await this.matchName(id)} · ${dto.winnerTeam === 'BLUE' ? '블루' : '레드'} 승리로 · 사유: ${dto.reason}`);
    return r;
  }
}

/** 라이엇 대회 서버가 경기 종료를 알려 주는 주소 (RIOT_TOURNAMENT_CALLBACK_URL) */
@Controller('riot')
export class TournamentCallbackController {
  private readonly log = new Logger('TournamentCallback');
  constructor(private readonly matches: MatchesService) {}

  @Public()
  @Post('tournament-callback')
  @HttpCode(200)
  async callback(@Body() body: any) {
    // 콜백 내용은 믿지 않고, 어느 코드인지만 본다. 실제 결과는 관리자가 라이엇 API로 다시 가져온다.
    const code = typeof body?.shortCode === 'string' ? body.shortCode.slice(0, 100) : null;
    if (code) {
      const n = await this.matches.markResultReady(code);
      this.log.log(`경기 종료 알림 ${code} → ${n}건`);
    }
    return { ok: true };
  }
}
