import { Link } from 'react-router-dom';
import { useFetch } from '../hooks';
import { Card, ErrorBox, Loading, Pos, TierBadge } from '../components/ui';

function Table({ rows, ranked }: { rows: any[]; ranked: boolean }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>순위</th>
            <th>닉네임</th>
            <th>내전MMR</th>
            <th>전적</th>
            <th>승률</th>
            <th>연속</th>
            <th>포지션</th>
            <th>솔로 랭크</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((u) => (
            <tr key={u.id}>
              <td className="rank">{ranked ? u.rank : '-'}</td>
              <td>
                <Link to={`/members/${u.id}`}>
                  <b>{u.nickname}</b>
                </Link>
                <div className="muted small">{u.riotId}</div>
              </td>
              <td>
                <b>{u.mmr}</b>
              </td>
              <td>
                {u.wins}승 {u.losses}패
              </td>
              <td>{u.games ? `${u.winRate}%` : '-'}</td>
              <td>{u.streak > 1 ? <span className="up">{u.streak}연승</span> : u.streak < -1 ? <span className="down">{-u.streak}연패</span> : '-'}</td>
              <td>
                <Pos p={u.mainPosition} /> <Pos p={u.subPosition} dim />
              </td>
              <td>
                <TierBadge tier={u.soloTier} rank={u.soloRank} status={u.tierStatus} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function RankingPage() {
  const { data, error, loading } = useFetch<any>('/ranking');
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  return (
    <div className="stack">
      <Card title="내전MMR 랭킹" right={<span className="muted small">{data.minGames}판 이상 치른 회원만 순위에 들어가요</span>}>
        {data.ranked.length ? <Table rows={data.ranked} ranked /> : <div className="muted pad">아직 순위에 든 회원이 없어요.</div>}
      </Card>
      {data.provisional.length > 0 && (
        <Card title={`판수 부족 (${data.minGames}판 미만)`}>
          <Table rows={data.provisional} ranked={false} />
        </Card>
      )}
    </div>
  );
}
