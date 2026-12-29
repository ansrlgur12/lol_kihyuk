import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFetch } from '../hooks';
import { Card, Empty, ErrorBox, Loading, PlayerTags, Pos, TierBadge } from '../components/ui';
import Hero from '../components/Hero';

export default function MembersPage() {
  const { data, error, loading } = useFetch<any[]>('/members');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'joined' | 'winRate' | 'rating'>('joined');
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const norm = (v: string) => (v || '').replace(/\s+/g, '').toLowerCase();
  const nq = norm(q);
  const rate = (u: any) => (u.games ? u.wins / u.games : -1);
  const list = (data || [])
    .filter((u) => !nq || norm(u.riotId).includes(nq) || norm(u.nickname).includes(nq))
    .sort((x, y) =>
      sort === 'winRate'
        ? rate(y) - rate(x) || y.games - x.games || y.mmr - x.mmr
        : sort === 'rating'
          ? y.mmr - x.mmr
          : new Date(x.createdAt).getTime() - new Date(y.createdAt).getTime(),
    );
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
          <button key={k} className={sort === k ? 'active' : ''} onClick={() => setSort(k)}>
            {label}
          </button>
        ))}
      </div>
      <Card>
        {list.length ? (
          <div className="member-grid m-cards">
            {list.map((u) => (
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
                  </span>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <Empty>찾는 회원이 없어요.</Empty>
        )}
      </Card>
    </div>
  );
}
