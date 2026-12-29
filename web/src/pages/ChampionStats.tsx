import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useFetch } from '../hooks';
import { Card, Champ, Empty, ErrorBox, Loading } from '../components/ui';
import Hero from '../components/Hero';

const LANE_TABS: [string, string][] = [
  ['ALL', '전체'],
  ['TOP', '탑'],
  ['JUNGLE', '정글'],
  ['MID', '미드'],
  ['ADC', '원딜'],
  ['SUPPORT', '서폿'],
];

type SortKey = 'games' | 'winRate' | 'kda';
const SORTS: [SortKey, string][] = [
  ['games', '판수'],
  ['winRate', '승률'],
  ['kda', 'KDA'],
];

/** 클랜 챔피언 통계: 협곡 내전 기준, 전체·라인별 */
export default function ChampionStatsPage() {
  const [lane, setLane] = useState('ALL');
  const [sort, setSort] = useState<SortKey>('games');
  const { data, error, loading } = useFetch<any>(`/info/champion-stats?lane=${lane}`);
  const rows = useMemo(() => {
    const list = [...(data?.champions || [])];
    const val = (c: any) => (sort === 'kda' ? (c.kda ?? 99) : c[sort]);
    return list.sort((a, b) => val(b) - val(a) || b.games - a.games);
  }, [data, sort]);
  return (
    <div className="stack">
      <Hero champ="Ezreal" title="챔피언 통계" sub={data ? `협곡 내전 ${data.matches}경기` : undefined} />
      <div className="seg">
        {LANE_TABS.map(([k, label]) => (
          <button key={k} className={lane === k ? 'active' : ''} onClick={() => setLane(k)}>
            {label}
          </button>
        ))}
      </div>
      {loading && !data ? (
        <Loading />
      ) : error ? (
        <ErrorBox error={error} />
      ) : (
        <Card>
          {rows.length ? (
            <div className="cs-table">
              <div className="cs-row cs-head">
                <span className="cs-rank">#</span>
                <span className="cs-name">챔피언</span>
                {SORTS.map(([k, label]) => (
                  <button key={k} type="button" className={`cs-col cs-${k}${sort === k ? ' on' : ''}`} onClick={() => setSort(k)}>
                    {label}
                  </button>
                ))}
                <span className="cs-col cs-pick pc-only">픽률</span>
                <span className="cs-top pc-only">많이 한 멤버</span>
              </div>
              {rows.map((c: any, i: number) => (
                <div key={c.champion?.id || i} className="cs-row">
                  <span className="cs-rank">{i + 1}</span>
                  <span className="cs-name">
                    <Champ c={c.champion} size={34} />
                    <span className="cs-name-text">
                      <b className="ellipsis">{c.champion?.name}</b>
                      {c.top && <span className="tiny muted ellipsis m-only">{c.top.nickname} {c.top.games}판</span>}
                    </span>
                  </span>
                  <span className="cs-col cs-games">{c.games}</span>
                  <span className="cs-col cs-winRate">
                    <b className={c.winRate >= 60 ? 'cs-hot' : ''}>{c.winRate}%</b>
                    <span className="cs-bar pc-only"><i style={{ width: `${Math.min(100, c.winRate)}%` }} /></span>
                  </span>
                  <span className="cs-col cs-kda">
                    <b>{c.kda === null ? 'Perfect' : c.kda.toFixed(2)}</b>
                    <span className="tiny muted pc-only">{c.avg.k}/{c.avg.d}/{c.avg.a}</span>
                  </span>
                  <span className="cs-col cs-pick pc-only">{c.pickRate}%</span>
                  <span className="cs-top pc-only">
                    {c.top ? (
                      <Link to={`/members/${c.top.id}`} className="ellipsis">
                        {c.top.nickname} <span className="muted">{c.top.games}판</span>
                      </Link>
                    ) : (
                      <span className="muted">-</span>
                    )}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <Empty>아직 기록이 없어요.</Empty>
          )}
        </Card>
      )}
    </div>
  );
}
