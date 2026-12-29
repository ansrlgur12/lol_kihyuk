import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { del, patch, post } from '../api';
import { useFetch } from '../hooks';
import { useToast } from '../toast';
import { Card, Empty, ErrorBox, Icon, Loading } from '../components/ui';
import { dateOnly, dateTime } from '../format';
import Hero from '../components/Hero';
import RichEditor from '../components/RichEditor';
import { askConfirm, askText } from '../dialog';

/** 좋아요 버튼: 누를 때마다 켜고 끔, 화면은 바로 바꾸고 서버 결과로 맞춤 */
type Reaction = { liked: boolean; disliked: boolean; likes: number; dislikes: number };
/** 좋아요·싫어요: 같은 걸 다시 누르면 취소, 다른 걸 누르면 바뀜. 화면은 바로 바꾸고 서버 결과로 맞춤 */
function Reactions({ base, init, small }: { base: string; init: Reaction; small?: boolean }) {
  const toast = useToast();
  const [s, setS] = useState<Reaction>({ liked: !!init.liked, disliked: !!init.disliked, likes: init.likes || 0, dislikes: init.dislikes || 0 });
  const [busy, setBusy] = useState(false);
  const press = async (kind: 'like' | 'dislike') => {
    if (busy) return;
    const prev = s;
    const next = { ...s };
    if (kind === 'like') {
      if (s.liked) { next.liked = false; next.likes--; }
      else { next.liked = true; next.likes++; if (s.disliked) { next.disliked = false; next.dislikes--; } }
    } else {
      if (s.disliked) { next.disliked = false; next.dislikes--; }
      else { next.disliked = true; next.dislikes++; if (s.liked) { next.liked = false; next.likes--; } }
    }
    setS(next);
    setBusy(true);
    try {
      setS(await post<Reaction>(`${base}/${kind}`));
    } catch (e) {
      setS(prev);
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const size = small ? 14 : 18;
  return (
    <>
      <button type="button" className={`like-btn${small ? ' small' : ''}${s.liked ? ' on' : ''}`} onClick={() => press('like')} aria-pressed={s.liked} aria-label="좋아요">
        <Icon name="heart" size={size} />
        <span>{small ? (s.likes > 0 ? s.likes : '좋아요') : `좋아요 ${s.likes}`}</span>
      </button>
      <button type="button" className={`like-btn dislike${small ? ' small' : ''}${s.disliked ? ' on' : ''}`} onClick={() => press('dislike')} aria-pressed={s.disliked} aria-label="싫어요">
        <Icon name="thumbdown" size={size} />
        <span>{small ? (s.dislikes > 0 ? s.dislikes : '싫어요') : `싫어요 ${s.dislikes}`}</span>
      </button>
    </>
  );
}

function Author({ a }: { a: any }) {
  if (!a) return <span className="post-author muted"><span className="post-author-noimg" />탈퇴한 회원</span>;
  return (
    <Link to={`/members/${a.id}`} className="post-author">
      {a.profileIcon ? <img src={a.profileIcon} alt="" width={28} height={28} /> : <span className="post-author-noimg" />}
      <span className="pii">{a.nickname}</span>
    </Link>
  );
}

/** 글 쓰기·고치기 */
function PostForm({ initial, onSaved, onCancel }: { initial?: any; onSaved: (id: string) => void; onCancel: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ title: initial?.title ?? '', body: initial?.body ?? '' });
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!f.body.replace(/<[^>]*>/g, '').trim()) return toast.error('내용을 적어 주세요');
    setBusy(true);
    try {
      if (initial) {
        await patch(`/posts/${initial.id}`, f);
        toast.success('글을 수정했어요');
        onSaved(initial.id);
      } else {
        const r = await post('/posts', f);
        toast.success('글을 올렸어요');
        onSaved(r.id);
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title={initial ? '글 수정하기' : '새 글'}>
      <form className="form" onSubmit={submit}>
        <label>
          제목
          <input value={f.title} maxLength={200} onChange={(e) => setF({ ...f, title: e.target.value })} required />
        </label>
        <div>
          <div className="field-label">내용</div>
          <RichEditor value={f.body} onChange={(body) => setF({ ...f, body })} />
        </div>
        <div className="btn-row">
          <button className="btn primary" disabled={busy}>
            {initial ? '저장' : '올리기'}
          </button>
          <button type="button" className="btn" onClick={onCancel}>
            취소
          </button>
        </div>
      </form>
    </Card>
  );
}

export function CommunityPage() {
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const page = Math.max(1, Number(sp.get('page')) || 1);
  const q = sp.get('q') || '';
  const [search, setSearch] = useState(q);
  const { data, error, loading } = useFetch<any>(`/posts?page=${page}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
  const [writing, setWriting] = useState(false);
  return (
    <div className="stack">
      <Hero champ="Lux" title="커뮤니티">
        <button className={`btn small ${writing ? 'ghost' : 'gold'}`} onClick={() => setWriting(!writing)}>
          {writing ? '닫기' : <><Icon name="plus" size={16} /> 글쓰기</>}
        </button>
      </Hero>
      {writing && <PostForm onSaved={(id) => nav(`/community/${id}`)} onCancel={() => setWriting(false)} />}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setSp(search.trim() ? { q: search.trim() } : {});
        }}
      >
        <input placeholder="제목으로 찾기" value={search} onChange={(e) => setSearch(e.target.value)} />
      </form>
      {loading && !data ? (
        <Loading />
      ) : error ? (
        <ErrorBox error={error} />
      ) : (
        <Card>
          {data?.posts?.length ? (
            <div className="notice-list">
              {data.posts.map((p: any) => (
                <Link key={p.id} to={`/community/${p.id}`} className="post-row2">
                  {p.author?.profileIcon ? <img className="post-avatar" src={p.author.profileIcon} alt="" /> : <span className="post-avatar noimg" />}
                  <span className="post-main">
                    <span className="post-title ellipsis">
                      {p.title}
                      {p.comments > 0 && <span className="post-count"> [{p.comments}]</span>}
                    </span>
                    <span className="post-by">
                      <b className="pii ellipsis">{p.author?.nickname ?? '탈퇴한 회원'}</b>
                    </span>
                  </span>
                  <span className="post-meta muted">
                    <span>{dateOnly(p.createdAt)}</span>
                    <span>조회 {p.views} · ❤️ {p.likes ?? 0} · 👎 {p.dislikes ?? 0}</span>
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <Empty>{q ? '찾는 글이 없어요.' : '아직 글이 없어요.'}</Empty>
          )}
          {data?.pages >= 1 && (
            <div className="pager">
              {Array.from({ length: data.pages }, (_, i) => i + 1).map((n) => (
                <button key={n} className={n === page ? 'active' : ''} onClick={() => setSp({ ...(q ? { q } : {}), page: String(n) })}>
                  {n}
                </button>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

function CommentBox({ placeholder, initial = '', onSubmit, onCancel, busy }: { placeholder: string; initial?: string; onSubmit: (body: string) => Promise<boolean>; onCancel?: () => void; busy: boolean }) {
  const [v, setV] = useState(initial);
  return (
    <form
      className="comment-box"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!v.trim()) return;
        if (await onSubmit(v.trim())) setV('');
      }}
    >
      <textarea value={v} maxLength={1000} rows={2} placeholder={placeholder} onChange={(e) => setV(e.target.value)} />
      <div className="btn-row">
        {onCancel && (
          <button type="button" className="btn small" onClick={onCancel}>
            취소
          </button>
        )}
        <button className="btn small primary" disabled={busy || !v.trim()}>
          {initial ? '저장' : '등록'}
        </button>
      </div>
    </form>
  );
}

function Comment({ c, postId, reply, busy, run, top }: { c: any; postId: string; reply?: boolean; busy: boolean; run: (fn: () => Promise<any>, msg: string) => Promise<boolean>; top: any }) {
  const [mode, setMode] = useState<'' | 'edit' | 'reply'>('');
  return (
    <div className={`comment${reply ? ' reply' : ''}`}>
      {c.deleted ? (
        <div className="comment-body muted">삭제된 댓글이에요.</div>
      ) : mode === 'edit' ? (
        <CommentBox placeholder="댓글 수정하기" initial={c.body} busy={busy} onCancel={() => setMode('')} onSubmit={(body) => run(() => patch(`/comments/${c.id}`, { body }), '댓글을 수정했어요').then((ok) => (ok && setMode(''), ok))} />
      ) : (
        <>
          <div className="comment-head">
            <Author a={c.author} />
            <span className="tiny muted">
              {dateTime(c.createdAt)}
              {c.edited ? ' · 수정됨' : ''}
            </span>
          </div>
          <div className="comment-body">{c.body}</div>
          <div className="comment-actions">
            <Reactions key={c.id} base={`/comments/${c.id}`} init={c} small />
            <button type="button" onClick={() => setMode(mode === 'reply' ? '' : 'reply')}>답글</button>
            {c.canEdit && <button type="button" onClick={() => setMode('edit')}>수정</button>}
            {c.canEdit && (
              <button type="button" onClick={async () => await askConfirm('이 댓글을 지울까요?') && run(() => del(`/comments/${c.id}`), '댓글을 지웠어요')}>
                삭제
              </button>
            )}
          </div>
        </>
      )}
      {mode === 'reply' && (
        <CommentBox
          placeholder="답글 달기"
          busy={busy}
          onCancel={() => setMode('')}
          onSubmit={(body) => run(() => post(`/posts/${postId}/comments`, { body, parentId: top.id }), '답글을 달았어요').then((ok) => (ok && setMode(''), ok))}
        />
      )}
    </div>
  );
}

export function PostDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const { data: p, error, loading, reload } = useFetch<any>(`/posts/${id}`);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  if (loading && !p) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  if (!p) return null;
  const run = async (fn: () => Promise<any>, msg: string, after?: () => void) => {
    setBusy(true);
    try {
      await fn();
      toast.success(msg);
      after ? after() : await reload();
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="stack">
      <Link to="/community" className="small">‹ 커뮤니티</Link>
      {editing ? (
        <PostForm initial={p} onSaved={() => { setEditing(false); reload(); }} onCancel={() => setEditing(false)} />
      ) : (
        <Card>
          <div className="notice-head">
            <h2>{p.title}</h2>
            <div className="post-writer">
              {p.author?.profileIcon ? <img className="post-avatar" src={p.author.profileIcon} alt="" /> : <span className="post-avatar noimg" />}
              <span className="post-main">
                {p.author ? (
                  <Link to={`/members/${p.author.id}`} className="post-writer-name pii ellipsis">{p.author.nickname}</Link>
                ) : (
                  <b className="post-writer-name muted">탈퇴한 회원</b>
                )}
                <span className="small muted">{dateTime(p.createdAt)} · 조회 {p.views}</span>
              </span>
            </div>
          </div>
          <div className="notice-body rich" dangerouslySetInnerHTML={{ __html: p.body }} />
          <div className="post-like-row">
            <Reactions key={p.id} base={`/posts/${p.id}`} init={p} />
          </div>
          {p.canEdit && (
            <div className="btn-row notice-actions">
              <button className="btn small" onClick={() => setEditing(true)}>수정</button>
              <button className="btn small danger" onClick={async () => await askConfirm('이 글을 지울까요? 댓글도 함께 지워져요.') && run(() => del(`/posts/${p.id}`), '글을 지웠어요', () => nav('/community'))}>
                삭제
              </button>
            </div>
          )}
        </Card>
      )}
      <Card title={`댓글 ${p.commentCount}`}>
        <CommentBox placeholder="댓글 달기" busy={busy} onSubmit={(body) => run(() => post(`/posts/${p.id}/comments`, { body }), '댓글을 달았어요')} />
        {p.comments.length ? (
          <div className="comments">
            {p.comments.map((c: any) => (
              <div key={c.id}>
                <Comment c={c} postId={p.id} busy={busy} run={run} top={c} />
                {c.replies.map((r: any) => (
                  <Comment key={r.id} c={r} postId={p.id} reply busy={busy} run={run} top={c} />
                ))}
              </div>
            ))}
          </div>
        ) : null}
      </Card>
    </div>
  );
}
