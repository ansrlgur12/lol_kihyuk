import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useFetch } from '../hooks';
import BuildDetail from '../components/BuildDetail';
import { Bar, Card, Champ, Delta, Empty, ErrorBox, Loading, MmrChart, Pos, Stat, TierBadge } from '../components/ui';
import Hero, { champOfDay } from '../components/Hero';
import { ago, dateOnly, dateTime, kdaText, STATUS_LABEL, tierText, winRate, RATING, RATING_NOTE } from '../format';

export default function MemberPage() {
  const { id } = useParams();
  const { data, error, loading } = useFetch<any>(`/members/${id}`);
  const riot = useFetch<any>(`/members/${id}/riot`);
  const [open, setOpen] = useState<string | null>(null);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const { user: u, stats: s, mmrHistory, ranking } = data;
  const r = riot.data;
  return (
    <div className="stack">
      <Hero
        champ={r?.masteries?.[0]?.champion?.id || champOfDay()}
        icon={r?.summoner?.profileIcon ? <img className="avatar" src={r.summoner.profileIcon} alt="" /> : <div className="avatar">{u.nickname.slice(0, 1)}</div>}
        title={u.nickname}
        sub={
          <>
            <Pos p={u.mainPosition} /> <Pos p={u.subPosition} dim />
            {u.role === 'ADMIN' && <span className="badge">관리자</span>}
            {u.status !== 'ACTIVE' && <span className="badge">{STATUS_LABEL[u.status]}</span>}
            {r?.summoner && <span className="muted tiny">Lv.{r.summoner.level}</span>}
            {u.peakTier && (
              <span className="badge">
                <span>최고</span>
                <TierBadge tier={u.peakTier} rank={u.peakRank} lp={u.peakLp} />
              </span>
            )}
          </>
        }
      />
      <Card>
        {r?.liveGame && (
          <div className="live-strip">
            <span className="badge live">게임 중</span>
            <Champ c={r.liveGame.champion} size={24} />
            <span>
              {r.liveGame.queueName}
              {r.liveGame.champion?.name ? ` · ${r.liveGame.champion.name}` : ''}
              {r.liveGame.startedAt ? ` · ${ago(r.liveGame.startedAt)} 시작` : ''}
            </span>
          </div>
        )}
        <div className="stat-grid">
          <Stat label={RATING} value={u.mmr} sub={ranking ? `${ranking}위` : '판수 부족'} />
          <Stat label="내전 전적" value={`${s.wins}승 ${s.losses}패`} sub={`승률 ${s.winRate}%`} />
          <Stat
            label="평균 KDA"
            value={s.avgKda ? (Number(s.avgKda.deaths) ? `${((Number(s.avgKda.kills) + Number(s.avgKda.assists)) / Number(s.avgKda.deaths)).toFixed(2)}:1` : 'Perfect') : '-'}
            sub={s.avgKda ? `${s.avgKda.kills}/${s.avgKda.deaths}/${s.avgKda.assists}` : undefined}
          />
        </div>
        <p className="muted tiny" style={{ margin: '6px 0 0' }}>{RATING_NOTE}</p>
        {r?.available && (
          <div className="rank-boxes" style={{ marginTop: 8 }}>
            <RankBox title="솔로 랭크" q={r.solo} />
            <RankBox title="자유 랭크" q={r.flex} />
          </div>
        )}
        {r && !r.available && <p className="muted tiny">{r.reason}</p>}
      </Card>

      {s.performance && <PerformanceCard p={s.performance} />}

      <Card title="최근 10경기" right={<span className="muted tiny">내전 기록</span>}>
        {s.recent.length ? (
          <div>
            {s.recent.map((g: any) => (
              <div key={g.matchId}>
                <Link to={`/matches/${g.matchId}`} className={`game ${g.result === 'WIN' ? 'win' : 'loss'}`}>
                  <Champ c={g.champion} size={42} />
                  <div className="game-mid">
                    <div className="row tight">
                      <b className={g.result === 'WIN' ? 'blue' : 'red'}>{g.result === 'WIN' ? '승리' : '패배'}</b>
                      <Pos p={g.position} />
                      {g.kills !== null && <b className="small">{kdaText(g.kills, g.deaths, g.assists)}</b>}
                    </div>
                    <span className="tiny muted ellipsis">
                      {g.title} · {dateOnly(g.scheduledAt)}
                    </span>
                  </div>
                  <div className="col" style={{ alignItems: 'flex-end', gap: 2 }}>
                    <Delta v={g.mmrDelta} />
                    {g.hasDetail && (
                      <button className="expand-btn" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(open === g.matchId ? null : g.matchId); }}>
                        {open === g.matchId ? '접기' : '자세히'}
                      </button>
                    )}
                  </div>
                </Link>
                {open === g.matchId && <BuildDetail matchId={g.matchId} userId={u.id} />}
              </div>
            ))}
            <p className="muted tiny">빌드·스킬트리는 대회 코드로 결과를 가져온 경기에서 볼 수 있어요.</p>
          </div>
        ) : (
          <Empty>아직 치른 내전이 없어요.</Empty>
        )}
      </Card>

      <Card title={`${RATING} 추이`}>
        <MmrChart points={mmrHistory} />
      </Card>

      <div className="grid2">
        <Card title="포지션별 승률">
          {s.positions.length ? (
            <div className="list">
              {s.positions.map((p: any) => (
                <div key={p.position} className="item">
                  <Pos p={p.position} />
                  <span className="grow">
                    <Bar value={p.winRate} tone="primary" />
                  </span>
                  <span className="small" style={{ width: 92, textAlign: 'right' }}>
                    <b>{p.winRate}%</b> <span className="muted">{p.wins}승 {p.games - p.wins}패</span>
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <Empty>기록이 없어요.</Empty>
          )}
        </Card>
        <Card title="내전에서 많이 한 챔피언">
          {s.champions.length ? (
            <div className="list">
              {s.champions.map((c: any) => (
                <div key={c.championKey} className="item">
                  <Champ c={c.champion} size={34} />
                  <div className="item-main">
                    <span className="item-title">{c.champion?.name}</span>
                    <span className="item-sub">KDA {c.d ? ((c.k + c.a) / c.d).toFixed(2) : 'Perfect'}</span>
                  </div>
                  <div className="item-end">
                    <b>{winRate(c.wins, c.games)}%</b>
                    <span className="muted tiny">{c.games}판</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Empty>대회 코드로 결과를 가져오면 챔피언 기록이 쌓여요.</Empty>
          )}
        </Card>
      </div>

      <div className="grid2">
        <Card title="같이 하면 잘 이기는 팀원">
          {s.bestDuos.length ? (
            <div className="list">
              {s.bestDuos.map((d: any) => (
                <Link key={d.userId} to={`/members/${d.userId}`} className="item">
                  <span className="item-main item-title">{d.nickname}</span>
                  <span className="small">
                    <b>{winRate(d.wins, d.games)}%</b> <span className="muted">{d.games}판</span>
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <Empty>같은 팀으로 2판 이상 한 팀원이 생기면 보여요.</Empty>
          )}
        </Card>
        <Card title="만나면 어려운 상대">
          {s.toughestRivals.length ? (
            <div className="list">
              {s.toughestRivals.map((d: any) => (
                <Link key={d.userId} to={`/members/${d.userId}`} className="item">
                  <span className="item-main item-title">{d.nickname}</span>
                  <span className="small">
                    {d.wins}승 {d.games - d.wins}패
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <Empty>상대로 2판 이상 만난 회원이 생기면 보여요.</Empty>
          )}
        </Card>
      </div>

      {r?.available && r.masteries?.length > 0 && (
        <Card title="챔피언 숙련도" right={r.masteryScore ? <span className="muted tiny">총점 {r.masteryScore}</span> : null}>
          <div className="champ-grid">
            {r.masteries.map((m: any) => (
              <div key={m.champion?.id} className="champ-cell">
                <Champ c={m.champion} size={48} />
                <span className="tiny">{m.champion?.name}</span>
                <span className="muted tiny">
                  Lv.{m.level} · {Math.round(m.points / 1000)}k
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card title={`${RATING} 기록`}>
        <div className="list">
          {[...mmrHistory].reverse().slice(0, 30).map((h: any) => (
            <div key={h.id} className="item">
              <div className="item-main">
                <span className="small" style={{ fontWeight: 600 }}>
                  {h.matchId ? <Link to={`/matches/${h.matchId}`}>{h.matchTitle}</Link> : h.reason}
                </span>
                <span className="item-sub">
                  {{ INITIAL: '초기', MATCH: '경기', MANUAL: '관리자 조정', REVERT: '결과 수정 되돌림', SEASON_RESET: '시즌 초기화' }[h.type as string]} · {dateTime(h.at)}
                </span>
              </div>
              <div className="item-end">
                <Delta v={h.delta} />
                <span className="muted tiny">{h.after}</span>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function RankBox({ title, q }: { title: string; q: any }) {
  return (
    <div className="rank-box">
      <div className="muted tiny">{title}</div>
      {q ? (
        <>
          <b className={`tier tier-${q.tier.toLowerCase()}`}>{tierText(q.tier, q.rank, q.lp)}</b>
          <div className="tiny muted">
            {q.wins}승 {q.losses}패 · {q.winRate}%
          </div>
        </>
      ) : (
        <b className="muted">언랭</b>
      )}
    </div>
  );
}

function PerfTiles({ d, lastLabel, lastValue }: { d: any; lastLabel: string; lastValue: number }) {
  const v = (x: any, f?: (n: number) => string) => (x === null || x === undefined ? '-' : f ? f(x) : String(x));
  const tiles: [string, string][] = [
    [v(d.winRate, (n) => `${n}%`), '승률'],
    [d.perfect ? 'Perfect' : v(d.kda, (n) => n.toFixed(2)), '평균 KDA'],
    [v(d.avgDamage, (n) => n.toLocaleString()), '평균 피해량'],
    [v(d.dpm, (n) => n.toLocaleString()), 'DPM'],
    [v(d.csPerMin, (n) => n.toFixed(2)), 'CS/분'],
    [v(d.avgCs, (n) => n.toFixed(1)), '평균 CS'],
    [v(d.avgDeaths, (n) => n.toFixed(1)), '평균 데스'],
    [String(lastValue), lastLabel],
  ];
  return (
    <div className="perf-grid">
      {tiles.map(([val, label]) => (
        <div key={label} className="perf-tile">
          <b>{val}</b>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}

function PerformanceCard({ p }: { p: any }) {
  const [tab, setTab] = useState<'recent20' | 'days30' | 'all'>('recent20');
  const d = p[tab];
  return (
    <Card title="전적">
      <div className="seg" style={{ marginBottom: 10 }}>
        {(
          [
            ['recent20', '최근 20경기'],
            ['days30', '최근 30일'],
            ['all', '전체 저장 전적'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      <PerfTiles d={d} lastLabel="분석 경기" lastValue={d.analyzed} />
      <h4 className="perf-sub">전체 누적 기록</h4>
      <PerfTiles d={p.all} lastLabel="전체 경기" lastValue={p.all.games} />
    </Card>
  );
}
