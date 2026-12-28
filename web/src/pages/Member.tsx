import { Link, useParams } from 'react-router-dom';
import { useFetch } from '../hooks';
import { Bar, Card, Champ, Delta, Empty, ErrorBox, Loading, MmrChart, Pos, Stat, TierBadge } from '../components/ui';
import { ago, dateOnly, dateTime, duration, POSITION_LABEL, STATUS_LABEL, tierText, winRate } from '../format';

export default function MemberPage() {
  const { id } = useParams();
  const { data, error, loading } = useFetch<any>(`/members/${id}`);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const { user: u, stats: s, mmrHistory, ranking } = data;
  return (
    <div className="stack">
      <Card>
        <div className="profile-head">
          <div>
            <h2>
              {u.nickname} {u.role === 'ADMIN' && <span className="badge">관리자</span>} {u.status !== 'ACTIVE' && <span className="badge">{STATUS_LABEL[u.status]}</span>}
            </h2>
            <div className="muted">{u.riotId}</div>
            <div className="row tight">
              <Pos p={u.mainPosition} /> <Pos p={u.subPosition} dim /> <TierBadge tier={u.soloTier} rank={u.soloRank} lp={u.soloLp} status={u.tierStatus} />
            </div>
          </div>
          <div className="stats-row">
            <Stat label="내전MMR" value={u.mmr} sub={ranking ? `${ranking}위` : '판수 부족'} />
            <Stat label="전적" value={`${s.wins}승 ${s.losses}패`} sub={`승률 ${s.winRate}%`} />
            <Stat label="평균 KDA" value={s.avgKda ? `${s.avgKda.kills}/${s.avgKda.deaths}/${s.avgKda.assists}` : '-'} sub="내전 기록" />
          </div>
        </div>
      </Card>

      <Card title="내전MMR 추이">
        <MmrChart points={mmrHistory} />
      </Card>

      <div className="grid2">
        <Card title="최근 내전 10경기">
          {s.recent.length ? (
            s.recent.map((r: any) => (
              <Link key={r.matchId} to={`/matches/${r.matchId}`} className="list-row">
                <span className={r.result === 'WIN' ? 'up' : 'down'}>{r.result === 'WIN' ? '승' : '패'}</span>
                <Champ c={r.champion} />
                <Pos p={r.position} />
                <span>{r.kills !== null ? `${r.kills}/${r.deaths}/${r.assists}` : ''}</span>
                <span className="muted small">{dateOnly(r.scheduledAt)}</span>
                <Delta v={r.mmrDelta} />
              </Link>
            ))
          ) : (
            <Empty>아직 치른 내전이 없어요.</Empty>
          )}
        </Card>
        <Card title="포지션별 승률">
          {s.positions.length ? (
            s.positions.map((p: any) => (
              <div key={p.position} className="list-row">
                <Pos p={p.position} />
                <span>
                  {p.wins}승 {p.games - p.wins}패
                </span>
                <span style={{ flex: 1 }}>
                  <Bar value={p.winRate} tone="gold" />
                </span>
                <b>{p.winRate}%</b>
              </div>
            ))
          ) : (
            <Empty>기록이 없어요.</Empty>
          )}
        </Card>
      </div>

      <div className="grid3">
        <Card title="내전에서 많이 한 챔피언">
          {s.champions.length ? (
            s.champions.map((c: any) => (
              <div key={c.championKey} className="list-row">
                <Champ c={c.champion} />
                <b>{c.champion?.name}</b>
                <span>{c.games}판 {winRate(c.wins, c.games)}%</span>
                <span className="muted small">KDA {c.d ? ((c.k + c.a) / c.d).toFixed(2) : 'Perfect'}</span>
              </div>
            ))
          ) : (
            <Empty>대회 코드로 결과를 가져오면 챔피언 기록이 쌓여요.</Empty>
          )}
        </Card>
        <Card title="함께하면 잘 이기는 팀원">
          {s.bestDuos.length ? (
            s.bestDuos.map((d: any) => (
              <Link key={d.userId} to={`/members/${d.userId}`} className="list-row">
                <b>{d.nickname}</b>
                <span>
                  {d.games}판 {winRate(d.wins, d.games)}%
                </span>
              </Link>
            ))
          ) : (
            <Empty>같은 팀으로 2판 이상 한 팀원이 생기면 보여요.</Empty>
          )}
        </Card>
        <Card title="만나면 어려운 상대">
          {s.toughestRivals.length ? (
            s.toughestRivals.map((d: any) => (
              <Link key={d.userId} to={`/members/${d.userId}`} className="list-row">
                <b>{d.nickname}</b>
                <span>
                  상대 전적 {d.wins}승 {d.games - d.wins}패
                </span>
              </Link>
            ))
          ) : (
            <Empty>상대로 2판 이상 만난 회원이 생기면 보여요.</Empty>
          )}
        </Card>
      </div>

      <RiotSection id={id!} />

      <Card title="내전MMR 기록">
        <div className="table-wrap">
          <table className="table compact">
            <thead>
              <tr>
                <th>날짜</th>
                <th>종류</th>
                <th>내용</th>
                <th>변동</th>
                <th>결과 점수</th>
              </tr>
            </thead>
            <tbody>
              {[...mmrHistory].reverse().map((h: any) => (
                <tr key={h.id}>
                  <td>{dateTime(h.at)}</td>
                  <td>{{ INITIAL: '초기', MATCH: '경기', MANUAL: '관리자 조정', REVERT: '결과 수정 되돌림', SEASON_RESET: '시즌 초기화' }[h.type as string]}</td>
                  <td>{h.matchId ? <Link to={`/matches/${h.matchId}`}>{h.matchTitle}</Link> : h.reason}</td>
                  <td>
                    <Delta v={h.delta} />
                  </td>
                  <td>{h.after}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function RiotSection({ id }: { id: string }) {
  const { data: r, error, loading } = useFetch<any>(`/members/${id}/riot`);
  if (loading && !r) return <Card title="라이엇 정보"><Loading text="라이엇 정보를 불러오는 중…" /></Card>;
  if (error) return <Card title="라이엇 정보"><ErrorBox error={error} /></Card>;
  if (!r.available) return <Card title="라이엇 정보"><Empty>{r.reason}</Empty></Card>;
  const rs = r.recentSummary;
  return (
    <>
      <Card title="라이엇 정보" right={<span className="muted small">라이엇 API · 몇 분 간격으로 갱신</span>}>
        <div className="riot-head">
          {r.summoner && <img className="icon" src={r.summoner.profileIcon} alt="" width={64} height={64} />}
          <div>
            <b>{r.account ? `${r.account.gameName}#${r.account.tagLine}` : ''}</b>
            {r.summoner && <div className="muted">레벨 {r.summoner.level}</div>}
            {r.masteryScore !== null && <div className="muted small">챔피언 숙련도 총점 {r.masteryScore}</div>}
          </div>
          <RankBox title="솔로 랭크" q={r.solo} />
          <RankBox title="자유 랭크" q={r.flex} />
        </div>
        {r.liveGame && (
          <div className="live">
            <span className="badge live-badge">게임 중</span> {r.liveGame.queueName} · <Champ c={r.liveGame.champion} size={22} /> {r.liveGame.champion?.name}
            {r.liveGame.startedAt ? ` · ${ago(r.liveGame.startedAt)} 시작` : ''}
          </div>
        )}
        {r.errors?.length > 0 && <div className="muted small">일부 정보를 못 가져왔어요: {r.errors.join(' / ')}</div>}
      </Card>

      <div className="grid2">
        <Card title="챔피언 숙련도 상위">
          {r.masteries.length ? (
            <div className="champ-grid">
              {r.masteries.map((m: any) => (
                <div key={m.champion?.id} className="champ-cell">
                  <Champ c={m.champion} size={48} />
                  <span className="small">{m.champion?.name}</span>
                  <span className="muted small">
                    Lv.{m.level} · {m.points.toLocaleString()}점
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <Empty>숙련도 정보가 없어요.</Empty>
          )}
        </Card>
        <Card title={`최근 ${rs.games}게임 요약`}>
          {rs.games ? (
            <>
              <div className="stats-row">
                <Stat label="승률" value={`${winRate(rs.wins, rs.games)}%`} sub={`${rs.wins}승 ${rs.games - rs.wins}패`} />
                <Stat label="평균 KDA" value={`${rs.avgKills}/${rs.avgDeaths}/${rs.avgAssists}`} />
                <Stat label="킬 관여" value={`${rs.avgKillParticipation}%`} />
              </div>
              <div className="row">
                {rs.topChampions.map((c: any) => (
                  <span key={c.champion?.id} className="row tight">
                    <Champ c={c.champion} /> {c.games}판 {winRate(c.wins, c.games)}%
                  </span>
                ))}
              </div>
              <div className="row small muted">
                {Object.entries(rs.positions).map(([p, n]) => (
                  <span key={p}>
                    {POSITION_LABEL[p]} {String(n)}
                  </span>
                ))}
              </div>
            </>
          ) : (
            <Empty>최근 경기가 없어요.</Empty>
          )}
        </Card>
      </div>

      <Card title="최근 경기 (라이엇 전체 큐)">
        {r.recentMatches.length ? (
          r.recentMatches.map((g: any) => (
            <div key={g.matchId} className={`game-row ${g.remake ? 'remake' : g.win ? 'win' : 'loss'}`}>
              <div className="col small">
                <b>{g.remake ? '다시하기' : g.win ? '승리' : '패배'}</b>
                <span>{g.queueName}</span>
                <span className="muted">{ago(g.gameStart)} · {duration(g.durationSec)}</span>
              </div>
              <Champ c={g.champion} size={40} />
              <div className="col small">
                {g.spells?.map((s: any, i: number) => <img key={i} src={s.image} alt={s.name} title={s.name} width={18} height={18} />)}
              </div>
              <div className="col">
                <b>
                  {g.kills}/{g.deaths}/{g.assists}
                </b>
                <span className="muted small">
                  KDA {g.kda ?? 'Perfect'} · 킬관여 {g.killParticipation}%
                </span>
              </div>
              <div className="col small">
                <span>CS {g.cs} ({g.csPerMin})</span>
                <span>피해 {g.damage?.toLocaleString()}</span>
                <span>시야 {g.visionScore}</span>
              </div>
              <div className="items">
                {g.items.map((src: string, i: number) => <img key={i} src={src} alt="" width={24} height={24} />)}
              </div>
              {g.multikill && <span className="badge warn">{g.multikill}</span>}
            </div>
          ))
        ) : (
          <Empty>최근 경기가 없어요.</Empty>
        )}
      </Card>
    </>
  );
}

function RankBox({ title, q }: { title: string; q: any }) {
  return (
    <div className="rank-box">
      <div className="muted small">{title}</div>
      {q ? (
        <>
          <b className={`tier-text tier-${q.tier.toLowerCase()}`}>{tierText(q.tier, q.rank, q.lp)}</b>
          <div className="small">
            {q.wins}승 {q.losses}패 ({q.winRate}%){q.hotStreak ? ' · 연승 중' : ''}
          </div>
        </>
      ) : (
        <b className="muted">언랭</b>
      )}
    </div>
  );
}
