import { BadRequestException, Body, Controller, Get, NotFoundException, Param, Patch, Post } from '@nestjs/common';
import { IsIn, IsString, Matches } from 'class-validator';
import type { Position, User } from '@prisma/client';
import { CurrentUser } from '../common/auth';
import { config } from '../common/config';
import { publicUser, selfUser } from '../common/serialize';
import { POSITIONS } from '../domain/positions';
import { PrismaService } from '../prisma/prisma.service';
import { RiotService } from '../riot/riot.service';
import { StatsService } from './stats.service';

class PositionsDto {
  @IsIn(POSITIONS)
  mainPosition: string;
  @IsIn(POSITIONS)
  subPosition: string;
}

class NicknameRequestDto {
  @IsString()
  @Matches(/^[\p{L}\p{N}_ ]{2,16}$/u, { message: '닉네임은 2~16자, 글자·숫자·밑줄·띄어쓰기만 돼요' })
  newNickname: string;
}

@Controller()
export class MembersController {
  constructor(private readonly prisma: PrismaService, private readonly riot: RiotService, private readonly stats: StatsService) {}

  @Get('ranking')
  async ranking() {
    const users = await this.prisma.user.findMany({ where: { status: 'ACTIVE' }, orderBy: [{ mmr: 'desc' }, { wins: 'desc' }, { id: 'asc' }] });
    const qualified = users.filter((u) => u.games >= config.rankingMinGames);
    const rest = users.filter((u) => u.games < config.rankingMinGames);
    const streaks = await this.stats.streaks(users.map((u) => u.id));
    const row = (u: User, rank: number | null) => ({
      rank,
      ...publicUser(u),
      winRate: u.games ? Math.round((u.wins / u.games) * 100) : 0,
      streak: streaks.get(u.id.toString()) ?? 0,
    });
    return {
      minGames: config.rankingMinGames,
      ranked: qualified.map((u, i) => row(u, i + 1)),
      provisional: rest.map((u) => row(u, null)),
    };
  }

  @Get('members')
  async list() {
    const users = await this.prisma.user.findMany({ where: { status: 'ACTIVE' }, orderBy: { nickname: 'asc' } });
    return users.map(publicUser);
  }

  @Get('members/me')
  async me(@CurrentUser() user: User) {
    const pending = await this.prisma.nicknameRequest.findFirst({ where: { userId: user.id, status: 'PENDING' } });
    const last = await this.prisma.nicknameRequest.findFirst({ where: { userId: user.id, status: { not: 'PENDING' } }, orderBy: { reviewedAt: 'desc' } });
    return {
      user: selfUser(user),
      nicknameRequest: pending ? { id: pending.id.toString(), newNickname: pending.newNickname, createdAt: pending.createdAt } : null,
      lastNicknameDecision: last ? { newNickname: last.newNickname, status: last.status, rejectReason: last.rejectReason, reviewedAt: last.reviewedAt } : null,
    };
  }

  @Patch('members/me/positions')
  async positions(@CurrentUser() user: User, @Body() dto: PositionsDto) {
    if (dto.mainPosition === dto.subPosition && dto.mainPosition !== 'FILL') throw new BadRequestException('주 포지션과 부 포지션을 다르게 골라 주세요');
    const u = await this.prisma.user.update({
      where: { id: user.id },
      data: { mainPosition: dto.mainPosition as Position, subPosition: dto.subPosition as Position },
    });
    return selfUser(u);
  }

  @Post('members/me/nickname-request')
  async requestNickname(@CurrentUser() user: User, @Body() dto: NicknameRequestDto) {
    const nick = dto.newNickname.trim();
    if (nick === user.nickname) throw new BadRequestException('지금 닉네임과 같아요');
    if (await this.prisma.user.findFirst({ where: { nickname: nick } })) throw new BadRequestException('이미 쓰는 닉네임이에요');
    if (await this.prisma.nicknameRequest.findFirst({ where: { userId: user.id, status: 'PENDING' } })) {
      throw new BadRequestException('처리 중인 닉네임 변경 신청이 있어요');
    }
    const r = await this.prisma.nicknameRequest.create({ data: { userId: user.id, oldNickname: user.nickname, newNickname: nick } });
    return { id: r.id.toString(), newNickname: r.newNickname };
  }

  @Get('members/:id')
  async profile(@Param('id') id: string) {
    const u = await this.prisma.user.findUnique({ where: { id: BigInt(id) } });
    if (!u || u.status === 'PENDING' || u.status === 'REJECTED') throw new NotFoundException('회원을 찾을 수 없어요');
    const [stats, history, rank] = await Promise.all([
      this.stats.memberStats(u.id),
      this.prisma.mmrHistory.findMany({ where: { userId: u.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: { match: { select: { title: true } } } }),
      u.status === 'ACTIVE' && u.games >= config.rankingMinGames
        ? this.prisma.user.count({ where: { status: 'ACTIVE', games: { gte: config.rankingMinGames }, mmr: { gt: u.mmr } } })
        : Promise.resolve(null),
    ]);
    return {
      user: publicUser(u),
      ranking: rank === null ? null : rank + 1,
      stats,
      mmrHistory: history.map((h) => ({
        id: h.id.toString(),
        type: h.type,
        matchId: h.matchId?.toString() ?? null,
        matchTitle: h.match?.title ?? null,
        before: h.mmrBefore,
        after: h.mmrAfter,
        delta: h.delta,
        reason: h.reason,
        at: h.createdAt,
      })),
    };
  }

  /** 라이엇 API로 가져온 회원 정보 (레벨, 솔로·자유 랭크, 숙련도, 최근 경기, 지금 게임 중) */
  @Get('members/:id/riot')
  async riotProfile(@Param('id') id: string) {
    const u = await this.prisma.user.findUnique({ where: { id: BigInt(id) } });
    if (!u || u.status === 'PENDING' || u.status === 'REJECTED') throw new NotFoundException('회원을 찾을 수 없어요');
    if (!this.riot.enabled) return { available: false, reason: '라이엇 API 키가 설정되지 않았어요' };
    if (!u.riotPuuid) return { available: false, reason: '라이엇 계정이 아직 연결되지 않았어요. 관리자가 티어를 다시 조회하면 연결돼요' };
    return { available: true, ...(await this.riot.memberProfile(u.riotPuuid)) };
  }
}
