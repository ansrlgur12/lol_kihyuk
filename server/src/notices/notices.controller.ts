import { Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import type { User } from '@prisma/client';
import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';
import { AdminOnly, CurrentUser, Public } from '../common/auth';
import { PrismaService } from '../prisma/prisma.service';

export class NoticeDto {
  @IsString()
  @Length(1, 200)
  title: string;

  @IsString()
  @Length(1, 20000)
  body: string;

  @IsOptional()
  @IsBoolean()
  pinned?: boolean;
}

export class NoticeUpdateDto {
  @IsOptional()
  @IsString()
  @Length(1, 200)
  title?: string;

  @IsOptional()
  @IsString()
  @Length(1, 20000)
  body?: string;

  @IsOptional()
  @IsBoolean()
  pinned?: boolean;
}

const big = (id: string) => {
  if (!/^\d+$/.test(id)) throw new NotFoundException('공지를 찾을 수 없어요');
  return BigInt(id);
};

const row = (n: any) => ({
  id: n.id.toString(),
  title: n.title,
  pinned: n.pinned,
  views: n.views,
  author: n.author?.nickname ?? null,
  createdAt: n.createdAt,
  updatedAt: n.updatedAt,
});

/** 공지사항: 읽기는 누구나(가입 전·승인 대기 포함), 쓰기·수정·삭제·고정은 관리자만 */
@Controller('notices')
export class NoticesController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  async list(@Query('limit') limit?: string) {
    const take = Math.min(Math.max(Number(limit) || 100, 1), 100);
    const list = await this.prisma.notice.findMany({
      orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
      take,
      include: { author: { select: { nickname: true } } },
    });
    return list.map(row);
  }

  @Public()
  @Get(':id')
  async get(@Param('id') id: string) {
    const n = await this.prisma.notice
      .update({ where: { id: big(id) }, data: { views: { increment: 1 } }, include: { author: { select: { nickname: true } } } })
      .catch(() => null);
    if (!n) throw new NotFoundException('공지를 찾을 수 없어요');
    return { ...row(n), body: n.body };
  }

  @AdminOnly()
  @Post()
  async create(@Body() dto: NoticeDto, @CurrentUser() user: User) {
    const n = await this.prisma.notice.create({ data: { title: dto.title.trim(), body: dto.body, pinned: !!dto.pinned, authorId: user.id } });
    return { id: n.id.toString() };
  }

  @AdminOnly()
  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: NoticeUpdateDto) {
    const data: any = {};
    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.body !== undefined) data.body = dto.body;
    if (dto.pinned !== undefined) data.pinned = dto.pinned;
    const n = await this.prisma.notice.update({ where: { id: big(id) }, data }).catch(() => null);
    if (!n) throw new NotFoundException('공지를 찾을 수 없어요');
    return { ok: true };
  }

  @AdminOnly()
  @Delete(':id')
  @HttpCode(200)
  async remove(@Param('id') id: string) {
    await this.prisma.notice.delete({ where: { id: big(id) } }).catch(() => {
      throw new NotFoundException('공지를 찾을 수 없어요');
    });
    return { ok: true };
  }
}
