import { Link } from 'react-router-dom';
import { RATING, RATING_NOTE } from '../format';
import { useFetch } from '../hooks';
import { Card, Empty, ErrorBox, Loading, Pos, TierBadge } from '../components/ui';
import Hero from '../components/Hero';

const APEX = ['MASTER', 'GRANDMASTER', 'CHALLENGER'];
const apexLp = (tier: string | null, lp: number | null) => (tier && APEX.includes(tier) ? lp : null);

function Row({ u, ranked }: { u: any; ranked: boolean }) {
  return (
    <Link to={`/members/${u.id}`} className="item">
      <span className={`rank-num${ranked && u.rank <= 3 ? ' top' : ''}`}>{ranked ? u.rank : '-'}</span>
      <div className="item-main">
        <span className="item-title pii">{u.nickname}</span>
        <span className="item-sub pii">
          <Pos p={u.mainPosition} />
          <Pos p={u.subPosition} dim />
          <span className="muted">현</span>
          <TierBadge tier={u.soloTier} rank={u.soloRank} lp={apexLp(u.soloTier, u.soloLp)} status={u.tierStatus} />
          <span className="muted">최고</span>
          {u.peakTier ? <TierBadge tier={u.peakTier} rank={u.peakRank} lp={apexLp(u.peakTier, u.peakLp)} /> : <span className="muted">-</span>}
          {u.streak > 1 && <span className="up">{u.streak}연승</span>}
          {u.streak < -1 && <span className="down">{-u.streak}연패</span>}
        </span>
      </div>
      <div className="item-end pii">
        <span className="mmr">{u.mmr}</span>
        <span className="muted tiny">
          {u.wins}승 {u.losses}패{u.games ? ` · ${u.winRate}%` : ''}
        </span>
      </div>
    </Link>
  );
}

export default function RankingPage() {
  const { data, error, loading } = useFetch<any>('/ranking');
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const top3 = data.ranked.slice(0, 3);
  return (
    <div className="stack">
      <Hero champ="Garen" title={`${RATING} 랭킹`} sub={`${data.minGames}판 이상 치른 회원만 순위에 들어가요`} />
      <p className="muted tiny" style={{ margin: '-4px 2px 0' }}>{RATING_NOTE}</p>
      {top3.length === 3 && (
        <div className="podium">
          {[1, 0, 2].map((i) => (
            <Link key={top3[i].id} to={`/members/${top3[i].id}`} className={`p${i + 1}`}>
              <span className={`medal m${i + 1}`}>{i + 1}</span>
              <b className="pii">{top3[i].nickname}</b>
              <span className="mmr pii">{top3[i].mmr}</span>
              <span className="muted tiny pii">{top3[i].winRate}%</span>
            </Link>
          ))}
        </div>
      )}
      <Card>
        {data.ranked.length ? (
          <div className="list">
            {data.ranked.map((u: any) => <Row key={u.id} u={u} ranked />)}
          </div>
        ) : (
          <Empty>아직 순위에 든 회원이 없어요.</Empty>
        )}
      </Card>
      {data.provisional.length > 0 && (
        <Card title={`판수 부족 (${data.minGames}판 미만)`}>
          <div className="list">
            {data.provisional.map((u: any) => <Row key={u.id} u={u} ranked={false} />)}
          </div>
        </Card>
      )}
    </div>
  );
}
