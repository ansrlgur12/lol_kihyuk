import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useFetch } from '../hooks';
import { Card, Empty, ErrorBox, Loading, PlayerTags, Pos, TierBadge } from '../components/ui';
import Hero from '../components/Hero';

export default function MembersPage() {
  const { data, error, loading } = useFetch<any[]>('/members');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'joined' | 'winRate' | 'rating'>('joined');
  const [asc, setAsc] = useState(true);
  const [page, setPage] = useState(1);
  const mq = '(max-width: 759px)';
  const [mobile, setMobile] = useState(() => window.matchMedia(mq).matches);
  useEffect(() => {
    const m = window.matchMedia(mq);
    const on = () => setMobile(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  useEffect(() => setPage(1), [q, sort, asc, mobile]);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const norm = (v: string) => (v || '').replace(/\s+/g, '').toLowerCase();
  const nq = norm(q);
  const rate = (u: any) => (u.games ? u.wins / u.games : -1);
  const key = (u: any) => (sort === 'winRate' ? rate(u) : sort === 'rating' ? u.mmr : new Date(u.createdAt).getTime());
  const list = (data || [])
    .filter((u) => !nq || norm(u.riotId).includes(nq) || norm(u.nickname).includes(nq))
    .sort((x, y) =>
      // 승률 정렬에서 판수 없는 사람은 어느 쪽이든 맨 아래
      sort === 'winRate' && !x.games !== !y.games
        ? (x.games ? -1 : 1)
        : (asc ? 1 : -1) * (key(x) - key(y) || (sort === 'winRate' ? x.games - y.games : 0)),
    );
  const per = mobile ? 10 : 20;
  const pages = Math.max(1, Math.ceil(list.length / per));
  const cur = Math.min(page, pages);
  const shown = list.slice((cur - 1) * per, cur * per);
  const pick = (k: typeof sort) => {
    if (k === sort) setAsc(!asc);
    else {
      setSort(k);
      setAsc(k === 'joined');
    }
  };
  return (
    <div className="stack">
      <Hero champ="Lux" title="멤버" sub={`클랜원 ${data?.length ?? 0}명`} />
      <input className="search" placeholder="라이엇 ID로 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="seg">
        {(
          [
            ['joined', '가입일순'],
            ['winRate', '승률'],
            ['rating', '레이팅'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} className={sort === k ? 'active' : ''} onClick={() => pick(k)}>
            {label}
            {sort === k ? (asc ? ' ▲' : ' ▼') : ''}
          </button>
        ))}
      </div>
      <Card>
        {list.length ? (
          <div className="member-grid m-cards">
            {shown.map((u) => (
              <Link key={u.id} to={`/members/${u.id}`} className="item">
                {u.profileIcon ? (
                  <img className="avatar pii" src={u.profileIcon} alt="" loading="lazy" style={{ width: 40, height: 40, borderRadius: 12 }} />
                ) : (
                  <div className="avatar pii" style={{ width: 40, height: 40, fontSize: 16, borderRadius: 12 }}>{u.nickname.slice(0, 1)}</div>
                )}
                <div className="item-main">
                  <span className="item-title pii">{u.nickname}</span>
                  <span className="item-sub pii">
                    <PlayerTags p={u} />
                  </span>
                </div>
                <div className="item-end pii">
                  <span className="mmr">{u.mmr}</span>
                  <span className="muted tiny">
                    {u.wins}승 {u.losses}패
                    {u.games > 0 && (
                      <>
                        {' '}
                        <span className={u.wins / u.games > 0.6 ? 'red' : ''}>{Math.round((u.wins / u.games) * 100)}%</span>
                      </>
                    )}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <Empty>찾는 회원이 없어요.</Empty>
        )}
        <div className="pager">
          {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
            <button key={n} className={n === cur ? 'active' : ''} onClick={() => setPage(n)}>
              {n}
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}
