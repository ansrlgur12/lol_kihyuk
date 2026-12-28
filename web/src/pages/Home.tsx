import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { useFetch } from '../hooks';
import { Card, Champ, Empty, ErrorBox, Loading, Stat, StatusBadge } from '../components/ui';
import { ago, dateTime, STATUS_LABEL, RATING, RATING_NOTE } from '../format';

export default function HomePage() {
  const { me } = useAuth();
  const { data, error, loading } = useFetch<any>('/info/dashboard');
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const r = data.riot;
  return (
    <div className="stack">
      <div>
        <h2>안녕하세요, {me?.nickname}님</h2>
        <div className="muted small">
          {RATING} {me?.mmr} · {RATING_NOTE}
        </div>
      </div>

      {data.myNext && (
        <Link to={`/matches/${data.myNext.id}`} className="match-card" style={{ background: 'linear-gradient(135deg, #5b5bf0, #7b6cff)', color: '#fff' }}>
          <div className="small" style={{ opacity: 0.85 }}>내 다음 내전</div>
          <div className="match-title">{data.myNext.title}</div>
          <div className="small" style={{ opacity: 0.9 }}>
            {dateTime(data.myNext.scheduledAt)} · {STATUS_LABEL[data.myNext.status]}
          </div>
        </Link>
      )}

      <div className="chips">
        <Stat label="활동 회원" value={data.memberCount} />
        <Stat label="치른 내전" value={data.totalMatches} />
        <Stat label="게임 중 클랜원" value={r.liveMembers?.length ?? '-'} />
        <Stat label="현재 패치" value={r.version || '-'} />
      </div>

      <div className="grid2">
        <Card title="다가오는 내전" right={<Link to="/matches">전체</Link>}>
          {data.upcoming.length ? (
            <div className="list">
              {data.upcoming.map((m: any) => (
                <Link key={m.id} to={`/matches/${m.id}`} className="item">
                  <div className="item-main">
                    <span className="item-title">{m.title}</span>
                    <span className="item-sub">{dateTime(m.scheduledAt)}</span>
                  </div>
                  <div className="item-end">
                    {m.status === 'OPEN' ? <b>{m.joined}/10</b> : <StatusBadge status={m.status} label={STATUS_LABEL[m.status]} />}
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <Empty>
              예정된 내전이 없어요. <Link to="/matches">내전 만들기</Link>
            </Empty>
          )}
        </Card>

        <Card title={`${RATING} 톱 5`} right={<Link to="/ranking">랭킹</Link>}>
          {data.top.length ? (
            <div className="list">
              {data.top.map((u: any) => (
                <Link key={u.id} to={`/members/${u.id}`} className="item">
                  <span className={`rank-num${u.rank <= 3 ? ' top' : ''}`}>{u.rank}</span>
                  <div className="item-main">
                    <span className="item-title">{u.nickname}</span>
                    <span className="item-sub">
                      {u.wins}승 {u.games - u.wins}패
                    </span>
                  </div>
                  <span className="mmr">{u.mmr}</span>
                </Link>
              ))}
            </div>
          ) : (
            <Empty>아직 최소 판수를 채운 회원이 없어요.</Empty>
          )}
        </Card>
      </div>

      {r.enabled && (
        <Card title={<>지금 게임 중 {r.liveMembers?.length > 0 && <span className="badge live">LIVE {r.liveMembers.length}</span>}</>}>
          {r.liveMembers?.length ? (
            <div className="list">
              {r.liveMembers.map((m: any) => (
                <Link key={m.userId} to={`/members/${m.userId}`} className="item">
                  <Champ c={m.champion} size={40} />
                  <div className="item-main">
                    <span className="item-title">{m.nickname}</span>
                    <span className="item-sub">
                      {m.queueName}
                      {m.champion?.name ? ` · ${m.champion.name}` : ''}
                    </span>
                  </div>
                  <span className="muted small">{m.startedAt ? ago(m.startedAt) : ''}</span>
                </Link>
              ))}
            </div>
          ) : (
            <Empty>지금 게임 중인 클랜원이 없어요.</Empty>
          )}
        </Card>
      )}

      <Card title="최근 내전 결과">
        {data.recent.length ? (
          <div className="list">
            {data.recent.map((m: any) => (
              <Link key={m.id} to={`/matches/${m.id}`} className="item">
                <div className="item-main">
                  <span className="item-title">{m.title}</span>
                  <span className="item-sub">{dateTime(m.scheduledAt)}</span>
                </div>
                <span className={m.winnerTeam === 'BLUE' ? 'blue' : 'red'}>{m.winnerTeam === 'BLUE' ? '블루 승' : '레드 승'}</span>
              </Link>
            ))}
          </div>
        ) : (
          <Empty>아직 끝난 내전이 없어요.</Empty>
        )}
      </Card>

      {r.enabled && (
        <div className="grid2">
          <Card title="이번 주 무료 챔피언">
            {r.freeChampions?.length ? (
              <div className="champ-grid">
                {r.freeChampions.map((c: any) => (
                  <div key={c.id} className="champ-cell">
                    <Champ c={c} size={48} />
                    <span className="tiny">{c.name}</span>
                  </div>
                ))}
              </div>
            ) : (
              <Empty>정보가 없어요.</Empty>
            )}
          </Card>
          <Card title="KR 서버 상태">
            {r.status ? (
              r.status.maintenances.length + r.status.incidents.length === 0 ? (
                <Empty>점검이나 장애 소식이 없어요.</Empty>
              ) : (
                <div className="list">
                  {[...r.status.maintenances.map((x: any) => ({ ...x, kind: '점검' })), ...r.status.incidents.map((x: any) => ({ ...x, kind: '장애' }))].map((x: any) => (
                    <div key={x.kind + x.id} className="item">
                      <span className="badge warn">{x.kind}</span>
                      <div className="item-main">
                        <span style={{ fontWeight: 700 }}>{x.title}</span>
                        {x.updates?.[0]?.text && <span className="item-sub">{x.updates[0].text}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              )
            ) : (
              <Empty>정보가 없어요.</Empty>
            )}
          </Card>
        </div>
      )}
      {r.errors?.length > 0 && <div className="muted tiny">라이엇 정보 일부를 못 가져왔어요: {r.errors.join(' / ')}</div>}
    </div>
  );
}
