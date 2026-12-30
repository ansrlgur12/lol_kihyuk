import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { del, get, patch, post } from '../api';
import { useAuth } from '../auth';
import { useFetch } from '../hooks';
import { useToast } from '../toast';
import { Card, Empty, ErrorBox, Icon, Loading } from '../components/ui';
import { dateOnly, dateTime } from '../format';
import Hero from '../components/Hero';
import RichEditor, { plainToHtml } from '../components/RichEditor';
import { askConfirm, askText } from '../dialog';

const CATEGORIES: ['NOTICE' | 'PATCH', string][] = [
  ['NOTICE', '공지'],
  ['PATCH', '패치노트'],
];

function NoticeRow({ n }: { n: any }) {
  return (
    <Link to={`/notices/${n.id}`} className={`notice-row${n.pinned ? ' pinned' : ''}`}>
      {n.pinned && <span className="badge gold">고정</span>}
      <span className="notice-title ellipsis">{n.title}</span>
      <span className="notice-meta">
        {dateOnly(n.createdAt)} · 조회 {n.views}
      </span>
    </Link>
  );
}

/** 공지 쓰기·고치기 (관리자) */
function NoticeForm({ initial, defaultCategory, onSaved, onCancel }: { initial?: any; defaultCategory?: 'NOTICE' | 'PATCH'; onSaved: (id: string) => void; onCancel: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ title: initial?.title ?? '', body: initial?.body ?? '', pinned: !!initial?.pinned, category: (initial?.category ?? defaultCategory ?? 'NOTICE') as 'NOTICE' | 'PATCH' });
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!f.body.replace(/<[^>]*>/g, '').trim()) return toast.error('내용을 적어 주세요');
    setBusy(true);
    try {
      if (initial) {
        await patch(`/notices/${initial.id}`, f);
        toast.success('공지를 수정했어요');
        onSaved(initial.id);
      } else {
        const r = await post('/notices', f);
        toast.success('공지를 올렸어요');
        onSaved(r.id);
      }
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title={initial ? '공지 수정하기' : '새 공지'}>
      <form className="form" onSubmit={submit}>
        <div>
          <div className="field-label">분류</div>
          <div className="seg">
            {CATEGORIES.map(([k, label]) => (
              <button type="button" key={k} className={f.category === k ? 'active' : ''} onClick={() => setF({ ...f, category: k })}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <label>
          제목
          <input value={f.title} maxLength={200} onChange={(e) => setF({ ...f, title: e.target.value })} required />
        </label>
        <div>
          <div className="field-label">내용</div>
          <RichEditor value={f.body} onChange={(body) => setF({ ...f, body })} />
        </div>
        <label className="check">
          <input type="checkbox" checked={f.pinned} onChange={(e) => setF({ ...f, pinned: e.target.checked })} />
          상단에 고정
        </label>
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

export function NoticesPage() {
  const { me } = useAuth();
  const nav = useNavigate();
  const isAdmin = me?.role === 'ADMIN';
  const [params, setParams] = useSearchParams();
  const category = params.get('tab') === 'patch' ? 'PATCH' : 'NOTICE';
  const { data, error, loading } = useFetch<any[]>(`/notices?category=${category}`);
  const [writing, setWriting] = useState(false);
  return (
    <div className="stack">
      <Hero champ="Ezreal" title="공지사항">
        {isAdmin && (
          <button className={`btn small ${writing ? 'ghost' : 'gold'}`} onClick={() => setWriting(!writing)}>
            {writing ? '닫기' : <><Icon name="plus" size={16} /> 새 공지</>}
          </button>
        )}
      </Hero>
      {writing && isAdmin && <NoticeForm defaultCategory={category} onSaved={(id) => nav(`/notices/${id}`)} onCancel={() => setWriting(false)} />}
      <div className="seg">
        {CATEGORIES.map(([k, label]) => (
          <button key={k} className={category === k ? 'active' : ''} onClick={() => setParams(k === 'PATCH' ? { tab: 'patch' } : {}, { replace: true })}>
            {label}
          </button>
        ))}
      </div>
      {loading && !data ? (
        <Loading />
      ) : error ? (
        <ErrorBox error={error} />
      ) : (
        <Card>{data?.length ? <div className="notice-list">{data.map((n) => <NoticeRow key={n.id} n={n} />)}</div> : <Empty>{category === 'PATCH' ? '패치노트가 없어요.' : '공지가 없어요.'}</Empty>}</Card>
      )}
    </div>
  );
}

export function NoticeDetailPage() {
  const { id } = useParams();
  const { me } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const isAdmin = me?.role === 'ADMIN';
  const { data: n, error, loading, reload } = useFetch<any>(`/notices/${id}`);
  const [editing, setEditing] = useState(false);
  if (loading && !n) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  if (!n) return null;
  const run = async (fn: () => Promise<any>, msg: string, after?: () => void) => {
    try {
      await fn();
      toast.success(msg);
      after ? after() : reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <div className="stack">
      <Link to={n?.category === 'PATCH' ? '/notices?tab=patch' : '/notices'} className="small">‹ {n?.category === 'PATCH' ? '패치노트 목록' : '공지 목록'}</Link>
      {editing ? (
        <NoticeForm initial={n} onSaved={() => { setEditing(false); reload(); }} onCancel={() => setEditing(false)} />
      ) : (
        <Card>
          <div className="notice-head">
            {n.pinned && <span className="badge gold">고정</span>}
            <h2>{n.title}</h2>
            <div className="notice-meta">
              {n.author ? `${n.author} · ` : ''}
              {dateTime(n.createdAt)} · 조회 {n.views}
            </div>
          </div>
          <div className="notice-body rich" dangerouslySetInnerHTML={{ __html: plainToHtml(n.body) }} />
          {isAdmin && (
            <div className="btn-row notice-actions">
              <button className="btn small" onClick={() => setEditing(true)}>수정하기</button>
              <button className="btn small" onClick={() => run(() => patch(`/notices/${n.id}`, { pinned: !n.pinned }), n.pinned ? '고정을 풀었어요' : '상단에 고정했어요')}>
                {n.pinned ? '고정 풀기' : '상단 고정'}
              </button>
              <button className="btn small danger" onClick={async () => await askConfirm('이 공지를 지울까요?') && run(() => del(`/notices/${n.id}`), '공지를 지웠어요', () => nav('/notices'))}>
                삭제
              </button>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

/** 홈 화면의 공지 카드: 고정 글 먼저, 최대 3개. 로그인 전에도 실제 공지를 보여 준다 */
export function HomeNotices() {
  const [list, setList] = useState<any[] | null>(null);
  useEffect(() => {
    get('/notices?limit=3&category=NOTICE').then(setList).catch(() => setList([]));
  }, []);
  if (!list?.length) return null;
  return (
    <Card title="공지사항" right={<Link to="/notices">전체</Link>} className="home-notices">
      <div className="notice-list" data-public>
        {list.map((n) => <NoticeRow key={n.id} n={n} />)}
      </div>
    </Card>
  );
}
