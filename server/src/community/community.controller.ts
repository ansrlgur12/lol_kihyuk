import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, NotFoundException, Param, Patch, Post, Query, BadRequestException } from '@nestjs/common';
import type { User } from '@prisma/client';
import { IsOptional, IsString, Length, Matches } from 'class-validator';
import { CurrentUser } from '../common/auth';
import { profileIconUrl } from '../riot/ddragon.service';
import { cleanNoticeHtml } from '../notices/notices.controller';
import { PrismaService } from '../prisma/prisma.service';
import { adminLog } from '../common/admin-log';

export class PostDto {
  @IsString()
  @Length(1, 200, { message: '제목은 1~200자예요' })
  title: string;

  @IsString()
  @Length(1, 20000, { message: '내용이 너무 길어요' })
  body: string;
}

export class PostUpdateDto {
  @IsOptional()
  @IsString()
  @Length(1, 200, { message: '제목은 1~200자예요' })
  title?: string;

  @IsOptional()
  @IsString()
  @Length(1, 20000, { message: '내용이 너무 길어요' })
  body?: string;
}

export class CommentDto {
  @IsString()
  @Length(1, 1000, { message: '댓글은 1~1000자예요' })
  body: string;

  @IsOptional()
  @Matches(/^\d+$/)
  parentId?: string;
}

export class CommentUpdateDto {
  @IsString()
  @Length(1, 1000, { message: '댓글은 1~1000자예요' })
  body: string;
}

const big = (id: string, what = '글') => {
  if (!/^\d+$/.test(id)) throw new NotFoundException(`${what}을 찾을 수 없어요`);
  return BigInt(id);
};

// 운영 계정 JUYEOP#LOL(로그인 불가, DB로 글·댓글 작성)은 롤 아이콘 대신 'L' 이미지
const BOT_NICKNAME = 'JUYEOP#LOL';
const author = (u: any) =>
  u ? { id: u.id.toString(), nickname: u.nickname, profileIcon: u.nickname === BOT_NICKNAME ? '/bot-l.svg' : profileIconUrl(u.profileIconId) } : null;
const isEmpty = (html: string) => !html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
const authorSelect = { select: { id: true, nickname: true, profileIconId: true } };

/** 커뮤니티: 승인된 회원 누구나 글·댓글·대댓글. 수정·삭제는 작성자와 관리자만 */
@Controller('posts')
export class CommunityController {
  constructor(private readonly prisma: PrismaService) {}

  private can(user: User, authorId: bigint | null) {
    return user.role === 'ADMIN' || (authorId !== null && authorId === user.id);
  }

  @Get()
  async list(@Query('page') page?: string, @Query('q') q?: string) {
    const take = 20;
    const p = Math.max(1, Math.floor(Number(page) || 1));
    const where = q?.trim() ? { title: { contains: q.trim() } } : {};
    const [total, list] = await Promise.all([
      this.prisma.post.count({ where }),
      this.prisma.post.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (p - 1) * take,
        take,
        include: { author: authorSelect, _count: { select: { comments: { where: { deletedAt: null } }, likes: true } } },
      }),
    ]);
    return {
      page: p,
      pages: Math.max(1, Math.ceil(total / take)),
      total,
      posts: list.map((x) => ({
        id: x.id.toString(),
        title: x.title,
        views: x.views,
        comments: x._count.comments,
        likes: x._count.likes,
        author: author(x.author),
        createdAt: x.createdAt,
        updatedAt: x.updatedAt,
      })),
    };
  }

  @Get(':id')
  async get(@Param('id') id: string, @CurrentUser() user: User) {
    const x = await this.prisma.post
      .update({ where: { id: big(id) }, data: { views: { increment: 1 } }, include: { author: authorSelect, _count: { select: { likes: true } }, likes: { where: { userId: user.id }, select: { userId: true } } } })
      .catch(() => null);
    if (!x) throw new NotFoundException('글을 찾을 수 없어요');
    const comments = await this.prisma.postComment.findMany({
      where: { postId: x.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: { author: authorSelect, _count: { select: { likes: true } }, likes: { where: { userId: user.id }, select: { userId: true } } },
    });
    const view = (c: (typeof comments)[number]) => ({
      id: c.id.toString(),
      parentId: c.parentId?.toString() ?? null,
      body: c.deletedAt ? null : c.body,
      deleted: !!c.deletedAt,
      author: c.deletedAt ? null : author(c.author),
      createdAt: c.createdAt,
      edited: !c.deletedAt && c.updatedAt.getTime() - c.createdAt.getTime() > 1000,
      canEdit: !c.deletedAt && this.can(user, c.authorId),
      likes: c.deletedAt ? 0 : c._count.likes,
      liked: !c.deletedAt && c.likes.length > 0,
    });
    const top = comments.filter((c) => !c.parentId);
    return {
      id: x.id.toString(),
      title: x.title,
      body: x.body,
      views: x.views,
      author: author(x.author),
      createdAt: x.createdAt,
      updatedAt: x.updatedAt,
      canEdit: this.can(user, x.authorId),
      likes: x._count.likes,
      liked: x.likes.length > 0,
      comments: top.map((c) => ({ ...view(c), replies: comments.filter((r) => r.parentId === c.id).map(view) })),
      commentCount: comments.filter((c) => !c.deletedAt).length,
    };
  }

  @Post()
  async create(@Body() dto: PostDto, @CurrentUser() user: User) {
    const body = cleanNoticeHtml(dto.body);
    if (isEmpty(body)) throw new BadRequestException('내용을 적어 주세요');
    const x = await this.prisma.post.create({ data: { title: dto.title.trim(), body, authorId: user.id } });
    return { id: x.id.toString() };
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: PostUpdateDto, @CurrentUser() user: User) {
    const x = await this.prisma.post.findUnique({ where: { id: big(id) } });
    if (!x) throw new NotFoundException('글을 찾을 수 없어요');
    if (!this.can(user, x.authorId)) throw new ForbiddenException('작성자나 관리자만 고칠 수 있어요');
    const data: any = {};
    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.body !== undefined) {
      data.body = cleanNoticeHtml(dto.body);
      if (isEmpty(data.body)) throw new BadRequestException('내용을 적어 주세요');
    }
    await this.prisma.post.update({ where: { id: x.id }, data });
    return { ok: true };
  }

  @Delete(':id')
  @HttpCode(200)
  async remove(@Param('id') id: string, @CurrentUser() user: User) {
    const x = await this.prisma.post.findUnique({ where: { id: big(id) } });
    if (!x) throw new NotFoundException('글을 찾을 수 없어요');
    if (!this.can(user, x.authorId)) throw new ForbiddenException('작성자나 관리자만 지울 수 있어요');
    await this.prisma.$transaction([
      this.prisma.postComment.deleteMany({ where: { postId: x.id, parentId: { not: null } } }),
      this.prisma.postComment.deleteMany({ where: { postId: x.id } }),
      this.prisma.post.delete({ where: { id: x.id } }),
    ]);
    // 관리자가 남의 글을 지우면 활동 로그에 남긴다
    if (user.role === 'ADMIN' && x.authorId !== user.id) {
      const a = x.authorId ? await this.prisma.user.findUnique({ where: { id: x.authorId }, select: { nickname: true } }) : null;
      await adminLog(this.prisma, user, '커뮤니티 글 삭제', `${a?.nickname ?? '탈퇴한 회원'}의 글 "${x.title}"`);
    }
    return { ok: true };
  }

  /** 좋아요 누르기·취소 (누를 때마다 바뀜) */
  @Post(':id/like')
  @HttpCode(200)
  async like(@Param('id') id: string, @CurrentUser() user: User) {
    const post = await this.prisma.post.findUnique({ where: { id: big(id) } });
    if (!post) throw new NotFoundException('글을 찾을 수 없어요');
    const key = { postId_userId: { postId: post.id, userId: user.id } };
    const had = await this.prisma.postLike.findUnique({ where: key });
    if (had) await this.prisma.postLike.delete({ where: key }).catch(() => undefined);
    else await this.prisma.postLike.create({ data: { postId: post.id, userId: user.id } }).catch(() => undefined);
    const likes = await this.prisma.postLike.count({ where: { postId: post.id } });
    return { liked: !had, likes };
  }

  @Post(':id/comments')
  async comment(@Param('id') id: string, @Body() dto: CommentDto, @CurrentUser() user: User) {
    const post = await this.prisma.post.findUnique({ where: { id: big(id) } });
    if (!post) throw new NotFoundException('글을 찾을 수 없어요');
    let parentId: bigint | null = null;
    if (dto.parentId) {
      const parent = await this.prisma.postComment.findUnique({ where: { id: BigInt(dto.parentId) } });
      if (!parent || parent.postId !== post.id) throw new NotFoundException('댓글을 찾을 수 없어요');
      // 대댓글에 단 답글은 같은 댓글 아래로 모은다 (한 단계)
      parentId = parent.parentId ?? parent.id;
    }
    const body = dto.body.trim();
    if (!body) throw new BadRequestException('댓글을 적어 주세요');
    const c = await this.prisma.postComment.create({ data: { postId: post.id, parentId, authorId: user.id, body } });
    return { id: c.id.toString() };
  }
}

@Controller('comments')
export class CommentsController {
  constructor(private readonly prisma: PrismaService) {}

  private async mine(id: string, user: User) {
    const c = await this.prisma.postComment.findUnique({ where: { id: big(id, '댓글') }, include: { _count: { select: { replies: true } } } });
    if (!c || c.deletedAt) throw new NotFoundException('댓글을 찾을 수 없어요');
    if (!(user.role === 'ADMIN' || (c.authorId !== null && c.authorId === user.id))) throw new ForbiddenException('작성자나 관리자만 할 수 있어요');
    return c;
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: CommentUpdateDto, @CurrentUser() user: User) {
    const c = await this.mine(id, user);
    const body = dto.body.trim();
    if (!body) throw new BadRequestException('댓글을 적어 주세요');
    await this.prisma.postComment.update({ where: { id: c.id }, data: { body } });
    return { ok: true };
  }

  /** 댓글·대댓글 좋아요 누르기·취소 */
  @Post(':id/like')
  @HttpCode(200)
  async like(@Param('id') id: string, @CurrentUser() user: User) {
    const c = await this.prisma.postComment.findUnique({ where: { id: big(id, '댓글') } });
    if (!c || c.deletedAt) throw new NotFoundException('댓글을 찾을 수 없어요');
    const key = { commentId_userId: { commentId: c.id, userId: user.id } };
    const had = await this.prisma.commentLike.findUnique({ where: key });
    if (had) await this.prisma.commentLike.delete({ where: key }).catch(() => undefined);
    else await this.prisma.commentLike.create({ data: { commentId: c.id, userId: user.id } }).catch(() => undefined);
    const likes = await this.prisma.commentLike.count({ where: { commentId: c.id } });
    return { liked: !had, likes };
  }

  /** 답글이 달린 댓글은 "삭제된 댓글"로 남기고, 아니면 지운다 */
  @Delete(':id')
  @HttpCode(200)
  async remove(@Param('id') id: string, @CurrentUser() user: User) {
    const c = await this.mine(id, user);
    // 관리자가 남의 댓글을 지우면 활동 로그에 남긴다
    if (user.role === 'ADMIN' && c.authorId !== user.id) {
      const [a, post] = await Promise.all([
        c.authorId ? this.prisma.user.findUnique({ where: { id: c.authorId }, select: { nickname: true } }) : null,
        this.prisma.post.findUnique({ where: { id: c.postId }, select: { title: true } }),
      ]);
      await adminLog(this.prisma, user, '커뮤니티 댓글 삭제', `${a?.nickname ?? '탈퇴한 회원'}의 댓글 "${c.body.slice(0, 60)}" (글 "${post?.title ?? ''}")`);
    }
    if (c._count.replies > 0) {
      await this.prisma.postComment.update({ where: { id: c.id }, data: { deletedAt: new Date(), body: '' } });
      await this.prisma.commentLike.deleteMany({ where: { commentId: c.id } });
    } else {
      await this.prisma.postComment.delete({ where: { id: c.id } });
      // 지운 답글이 마지막이었고 부모가 이미 삭제 표시면 부모도 정리
      if (c.parentId) {
        const p = await this.prisma.postComment.findUnique({ where: { id: c.parentId }, include: { _count: { select: { replies: true } } } });
        if (p?.deletedAt && p._count.replies === 0) await this.prisma.postComment.delete({ where: { id: p.id } });
      }
    }
    return { ok: true };
  }
}
