import { Fragment, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useFetch } from '../hooks';
import { Card, Champ, Empty, ErrorBox, Loading } from '../components/ui';
import Hero from '../components/Hero';

/** 올해면 "12. 28.", 아니면 "25. 12. 28." */
function shortDate(v: string) {
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  const md = `${d.getMonth() + 1}. ${d.getDate()}.`;
  return d.getFullYear() === new Date().getFullYear() ? md : `${String(d.getFullYear()).slice(2)}. ${md}`;
}

/** 챔피언을 누르면 펼쳐지는 목록: 누가 언제 했는지, 승패, KDA (누르면 그 경기) */
function ChampPlays({ champ, lane }: { champ: string; lane: string }) {
  const { data, error, loading } = useFetch<any>(`/info/champion-stats/plays?champion=${encodeURIComponent(champ)}&lane=${lane}`);
  if (loading && !data) return <div className="cs-plays"><Loading /></div>;
  if (error) return <div className="cs-plays"><ErrorBox error={error} /></div>;
  return (
    <div className="cs-plays">
      {(data?.plays || []).map((p: any, i: number) => (
        <Link key={i} to={`/matches/${p.matchId}`} className="cs-play">
          <span className={`cs-res ${p.win ? 'win' : 'lose'}`}>{p.win ? '승' : '패'}</span>
          <span className="cs-play-name ellipsis">
            {p.name}
            {p.guest && <span className="badge mb-guest">게스트</span>}
          </span>
          <span className="cs-play-kda">{p.k ?? '-'} / {p.d ?? '-'} / {p.a ?? '-'}</span>
          <b className="cs-play-ratio">{p.k == null ? '-' : !p.d ? 'Perfect' : ((p.k + (p.a || 0)) / p.d).toFixed(2)}</b>
          <span className="cs-play-date muted">{shortDate(p.at)}</span>
        </Link>
      ))}
    </div>
  );
}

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
  const [open, setOpen] = useState<string | null>(null);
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
          <button key={k} className={lane === k ? 'active' : ''} onClick={() => { setLane(k); setOpen(null); }}>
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
              </div>
              {rows.map((c: any, i: number) => (
                <Fragment key={c.championKey}>
                  <div
                    className={`cs-row cs-click${open === c.championKey ? ' open' : ''}`}
                    role="button"
                    tabIndex={0}
                    aria-expanded={open === c.championKey}
                    onClick={() => setOpen(open === c.championKey ? null : c.championKey)}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setOpen(open === c.championKey ? null : c.championKey))}
                  >
                    <span className="cs-rank">{i + 1}</span>
                    <span className="cs-name">
                      <Champ c={c.champion} size={34} />
                      <b className="ellipsis">{c.champion?.name}</b>
                      <span className="cs-chev" aria-hidden />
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
                  </div>
                  {open === c.championKey && <ChampPlays champ={c.championKey} lane={lane} />}
                </Fragment>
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
