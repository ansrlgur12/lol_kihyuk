import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFetch } from '../hooks';
import { Card, ErrorBox, Loading, Pos, TierBadge } from '../components/ui';

export default function MembersPage() {
  const { data, error, loading } = useFetch<any[]>('/members');
  const [q, setQ] = useState('');
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const list = (data || []).filter((u) => !q || u.nickname.includes(q) || u.riotId.toLowerCase().includes(q.toLowerCase()));
  return (
    <Card title={`회원 ${data?.length ?? 0}명`} right={<input className="search" placeholder="닉네임·라이엇 ID 검색" value={q} onChange={(e) => setQ(e.target.value)} />}>
      <div className="member-grid">
        {list.map((u) => (
          <Link key={u.id} to={`/members/${u.id}`} className="member-card">
            <b>{u.nickname}</b>
            <span className="muted small">{u.riotId}</span>
            <span>
              <Pos p={u.mainPosition} /> <Pos p={u.subPosition} dim />
            </span>
            <span>
              내전MMR <b>{u.mmr}</b> · {u.wins}승 {u.losses}패
            </span>
            <TierBadge tier={u.soloTier} rank={u.soloRank} status={u.tierStatus} />
          </Link>
        ))}
      </div>
    </Card>
  );
}
