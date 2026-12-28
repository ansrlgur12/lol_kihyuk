import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { useFetch } from '../hooks';
import { Card, Champ, Empty, ErrorBox, Loading, Stat, StatusBadge } from '../components/ui';
import { ago, dateTime, partyLabel, startText, STATUS_LABEL, RATING, RATING_NOTE } from '../format';
import Hero, { champOfDay } from '../components/Hero';
import { HomeNotices } from './Notices';

/** 게임 중인 클랜원을 같은 게임·같은 팀끼리 묶는다 (듀오·3~5인) */
function liveGroups(list: any[]) {
  const map = new Map<string, any[]>();
  for (const m of list) {
    const key = m.gameId ? `${m.gameId}-${m.teamId ?? ''}` : `solo-${m.userId}`;
    map.set(key, [...(map.get(key) || []), m]);
  }
  const games = new Map<string, number>();
  for (const k of map.keys()) if (!k.startsWith('solo-')) games.set(k.split('-')[0], (games.get(k.split('-')[0]) || 0) + 1);
  return [...map.entries()]
    .map(([key, members]) => ({ key, members, versus: !key.startsWith('solo-') && (games.get(key.split('-')[0]) || 0) > 1 }))
    .sort((a, b) => b.members.length - a.members.length);
}

export default function HomePage() {
  const { me } = useAuth();
  const { data, error, loading } = useFetch<any>('/info/dashboard');
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const r = data.riot;
  return (
    <div className="stack">
      <Hero
        champ={champOfDay()}
        kicker="JUYEOP.LOL"
        title={<>안녕하세요,<br /><span className="pii">{me?.nickname ?? data.demoName}</span>님</>}
        sub={<span className="pii">{RATING} {me?.mmr ?? data.demoMmr}</span>}
      />
      <p className="muted tiny" style={{ margin: '-4px 2px 0' }}>{RATING_NOTE}</p>

      {data.myNext && (
        <Link to={`/matches/${data.myNext.id}`} className="next-card">
          <div className="label">내 다음 내전</div>
          <div className="match-title">{data.myNext.title}</div>
          <div className="small">
            {startText(data.myNext)} · {STATUS_LABEL[data.myNext.status]}
          </div>
        </Link>
      )}

      <HomeNotices />

      <Card title="인원 모집" right={<Link to="/matches">만들기</Link>}>
        {data.parties?.length ? (
          <div className="list">
            {data.parties.map((m: any) => (
              <Link key={m.id} to={`/matches/${m.id}`} className="item">
                <div className="item-main">
                  <span className="item-title">{m.title}</span>
                  <span className="item-sub">{partyLabel(m.mapType)} · {startText(m)}</span>
                </div>
                <div className="item-end">{m.joined >= m.capacity ? <span className="badge">모집 완료</span> : <b>{m.joined}/{m.capacity}</b>}</div>
              </Link>
            ))}
          </div>
        ) : (
          <Empty>
            모집 중인 방이 없어요. <Link to="/matches">방 만들기</Link>
          </Empty>
        )}
      </Card>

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
                    <span className="item-sub">{startText(m)}</span>
                  </div>
                  <div className="item-end">
                    {m.status === 'OPEN' ? <b>{m.joined}/{m.capacity ?? 10}</b> : <StatusBadge status={m.status} label={STATUS_LABEL[m.status]} />}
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

        <Card title={`${RATING} TOP 5`} right={<Link to="/ranking">랭킹</Link>}>
          {data.top.length ? (
            <div className="list">
              {data.top.map((u: any) => (
                <Link key={u.id} to={`/members/${u.id}`} className="item">
                  <span className={`rank-num${u.rank <= 3 ? ' top' : ''}`}>{u.rank}</span>
                  <div className="item-main">
                    <span className="item-title pii">{u.nickname}</span>
                    <span className="item-sub pii">
                      {u.wins}승 {u.games - u.wins}패
                    </span>
                  </div>
                  <span className="mmr pii">{u.mmr}</span>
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
              {liveGroups(r.liveMembers).map((g) => (
                <div key={g.key} className={g.members.length > 1 ? 'live-group' : ''}>
                  {g.members.length > 1 && (
                    <div className="live-group-head">
                      <b>{g.members.length === 2 ? '듀오' : `${g.members.length}인`}</b>
                      <span className="muted small">같이 게임 중{g.versus ? ' · 같은 게임 상대 팀에도 클랜원' : ''}</span>
                    </div>
                  )}
                  {g.members.map((m: any) => (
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

      {r.errors?.length > 0 && <div className="muted tiny">라이엇 정보 일부를 못 가져왔어요: {r.errors.join(' / ')}</div>}
    </div>
  );
}
