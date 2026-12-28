import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFetch } from '../hooks';
import { Card, Empty, ErrorBox, Loading, Pos, TierBadge } from '../components/ui';
import Hero from '../components/Hero';

export default function MembersPage() {
  const { data, error, loading } = useFetch<any[]>('/members');
  const [q, setQ] = useState('');
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const list = (data || []).filter((u) => !q || u.nickname.includes(q) || u.riotId.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="stack">
      <Hero champ="Lux" title="회원" sub={`클랜원 ${data?.length ?? 0}명`} />
      <input className="search" placeholder="닉네임이나 라이엇 ID로 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
      <Card>
        {list.length ? (
          <div className="member-grid">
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
                    <Pos p={u.mainPosition} /> <Pos p={u.subPosition} dim /> <TierBadge tier={u.soloTier} rank={u.soloRank} status={u.tierStatus} />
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
