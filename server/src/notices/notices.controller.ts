import { Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import type { User } from '@prisma/client';
import { IsBoolean, IsIn, IsOptional, IsString, Length } from 'class-validator';
import { AdminOnly, CurrentUser, Public } from '../common/auth';
import sanitizeHtml from 'sanitize-html';
import { PrismaService } from '../prisma/prisma.service';
import { adminLog } from '../common/admin-log';
import { DiscordService } from '../discord/discord.service';

/** 편집기에서 쓰는 서식만 남기고 나머지(스크립트, 이벤트 속성 등)는 지운다 */
export function cleanNoticeHtml(html: string) {
  return sanitizeHtml(html, {
    allowedTags: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'hr', 'span', 'a'],
    allowedAttributes: { span: ['style'], a: ['href', 'target', 'rel'] },
    allowedStyles: {
      span: {
        color: [/^#[0-9a-f]{3,8}$/i, /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i],
        'font-size': [/^\d{1,2}px$/],
      },
    },
    allowedSchemes: ['http', 'https'],
    transformTags: { a: sanitizeHtml.simpleTransform('a', { target: '_blank', rel: 'noopener noreferrer' }) },
  });
}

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

  @IsOptional()
  @IsIn(['NOTICE', 'PATCH'])
  category?: 'NOTICE' | 'PATCH';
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

  @IsOptional()
  @IsIn(['NOTICE', 'PATCH'])
  category?: 'NOTICE' | 'PATCH';
}

const big = (id: string) => {
  if (!/^\d+$/.test(id)) throw new NotFoundException('공지를 찾을 수 없어요');
  return BigInt(id);
};

const row = (n: any) => ({
  id: n.id.toString(),
  title: n.title,
  pinned: n.pinned,
  category: n.category,
  views: n.views,
  author: n.author?.nickname ?? null,
  createdAt: n.createdAt,
  updatedAt: n.updatedAt,
});

/** 공지사항: 읽기는 누구나(가입 전·승인 대기 포함), 쓰기·수정·삭제·고정은 관리자만 */
@Controller('notices')
export class NoticesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly discord: DiscordService,
  ) {}

  @Public()
  @Get()
  async list(@Query('limit') limit?: string, @Query('category') category?: string) {
    const take = Math.min(Math.max(Number(limit) || 100, 1), 100);
    const list = await this.prisma.notice.findMany({
      where: category === 'NOTICE' || category === 'PATCH' ? { category } : undefined,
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
    const n = await this.prisma.notice.create({ data: { title: dto.title.trim(), body: cleanNoticeHtml(dto.body), pinned: !!dto.pinned, category: dto.category ?? 'NOTICE', authorId: user.id } });
    await adminLog(this.prisma, user, '공지 작성', `${n.title}${n.pinned ? ' · 상단 고정' : ''}`);
    this.discord.noticeChanged(n.id);
    return { id: n.id.toString() };
  }

  @AdminOnly()
  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: NoticeUpdateDto, @CurrentUser() user: User) {
    const data: any = {};
    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.body !== undefined) data.body = cleanNoticeHtml(dto.body);
    if (dto.pinned !== undefined) data.pinned = dto.pinned;
    if (dto.category !== undefined) data.category = dto.category;
    const n = await this.prisma.notice.update({ where: { id: big(id) }, data }).catch(() => null);
    if (!n) throw new NotFoundException('공지를 찾을 수 없어요');
    const what = [dto.title !== undefined && '제목', dto.body !== undefined && '내용', dto.pinned !== undefined && (dto.pinned ? '상단 고정' : '고정 해제'), dto.category !== undefined && (dto.category === 'PATCH' ? '패치노트' : '공지')].filter(Boolean).join('·');
    await adminLog(this.prisma, user, '공지 수정', `${n.title}${what ? ` · ${what}` : ''}`);
    if (dto.title !== undefined || dto.body !== undefined || dto.category !== undefined) this.discord.noticeChanged(n.id);
    return { ok: true };
  }

  @AdminOnly()
  @Delete(':id')
  @HttpCode(200)
  async remove(@Param('id') id: string, @CurrentUser() user: User) {
    const n = await this.prisma.notice.delete({ where: { id: big(id) } }).catch(() => {
      throw new NotFoundException('공지를 찾을 수 없어요');
    });
    await adminLog(this.prisma, user, '공지 삭제', n.title);
    this.discord.noticeDeleted(n.discordMessageId);
    return { ok: true };
  }
}
