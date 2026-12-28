import { Link } from 'react-router-dom';
import { useFetch } from '../hooks';
import { Card, Champ, Empty, ErrorBox, Loading, Stat } from '../components/ui';
import { ago, dateTime, STATUS_LABEL } from '../format';

export default function HomePage() {
  const { data, error, loading } = useFetch<any>('/info/dashboard');
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const r = data.riot;
  return (
    <div className="stack">
      <div className="stats-row">
        <Stat label="활동 회원" value={data.memberCount} />
        <Stat label="치른 내전" value={data.totalMatches} />
        <Stat label="현재 패치" value={r.version || '-'} sub="Data Dragon" />
        <Stat label="게임 중인 클랜원" value={r.liveMembers?.length ?? '-'} sub={r.enabled ? '5분마다 확인' : '라이엇 키 없음'} />
      </div>

      {data.myNext && (
        <Card title="내 다음 내전">
          <Link to={`/matches/${data.myNext.id}`} className="list-row">
            <b>{data.myNext.title}</b>
            <span>{dateTime(data.myNext.scheduledAt)}</span>
            <span className={`badge st-${data.myNext.status.toLowerCase()}`}>{STATUS_LABEL[data.myNext.status]}</span>
          </Link>
        </Card>
      )}

      <div className="grid2">
        <Card title="다가오는 내전" right={<Link to="/matches">전체 보기</Link>}>
          {data.upcoming.length ? (
            data.upcoming.map((m: any) => (
              <Link key={m.id} to={`/matches/${m.id}`} className="list-row">
                <b>{m.title}</b>
                <span className="muted">{dateTime(m.scheduledAt)}</span>
                <span>{m.status === 'OPEN' ? `${m.joined}/10명` : STATUS_LABEL[m.status]}</span>
              </Link>
            ))
          ) : (
            <Empty>예정된 내전이 없어요. 내전 메뉴에서 만들 수 있어요.</Empty>
          )}
        </Card>
        <Card title="내전MMR 상위 5명" right={<Link to="/ranking">랭킹</Link>}>
          {data.top.length ? (
            data.top.map((u: any) => (
              <Link key={u.id} to={`/members/${u.id}`} className="list-row">
                <span className="rank">{u.rank}</span>
                <b>{u.nickname}</b>
                <span>{u.mmr}</span>
                <span className="muted small">
                  {u.wins}승 {u.games - u.wins}패
                </span>
              </Link>
            ))
          ) : (
            <Empty>아직 최소 판수를 채운 회원이 없어요.</Empty>
          )}
        </Card>
      </div>

      <div className="grid2">
        <Card title="지금 게임 중인 클랜원">
          {!r.enabled ? (
            <Empty>라이엇 API 키를 설정하면 보여요.</Empty>
          ) : r.liveMembers?.length ? (
            r.liveMembers.map((m: any) => (
              <Link key={m.userId} to={`/members/${m.userId}`} className="list-row">
                <Champ c={m.champion} />
                <b>{m.nickname}</b>
                <span className="muted">{m.queueName}</span>
                <span className="muted small">{m.startedAt ? `${ago(m.startedAt)} 시작` : ''}</span>
              </Link>
            ))
          ) : (
            <Empty>지금 게임 중인 클랜원이 없어요.</Empty>
          )}
        </Card>
        <Card title="최근 내전 결과">
          {data.recent.length ? (
            data.recent.map((m: any) => (
              <Link key={m.id} to={`/matches/${m.id}`} className="list-row">
                <b>{m.title}</b>
                <span className="muted">{dateTime(m.scheduledAt)}</span>
                <span className={m.winnerTeam === 'BLUE' ? 'blue' : 'red'}>{m.winnerTeam === 'BLUE' ? '블루 승' : '레드 승'}</span>
              </Link>
            ))
          ) : (
            <Empty>아직 완료된 내전이 없어요.</Empty>
          )}
        </Card>
      </div>

      {r.enabled && (
        <div className="grid2">
          <Card title="이번 주 무료 챔피언" right={<span className="muted small">라이엇 champion-v3</span>}>
            {r.freeChampions?.length ? (
              <div className="champ-grid">
                {r.freeChampions.map((c: any) => (
                  <div key={c.id} className="champ-cell">
                    <Champ c={c} size={44} />
                    <span className="small">{c.name}</span>
                  </div>
                ))}
              </div>
            ) : (
              <Empty>정보가 없어요.</Empty>
            )}
          </Card>
          <Card title={`서버 상태${r.status?.name ? ` (${r.status.name})` : ''}`} right={<span className="muted small">라이엇 lol-status-v4</span>}>
            {r.status ? (
              r.status.maintenances.length + r.status.incidents.length === 0 ? (
                <Empty>점검이나 장애 소식이 없어요.</Empty>
              ) : (
                [...r.status.maintenances.map((x: any) => ({ ...x, kind: '점검' })), ...r.status.incidents.map((x: any) => ({ ...x, kind: '장애' }))].map((x: any) => (
                  <div key={x.kind + x.id} className="status-item">
                    <span className="badge warn">{x.kind}</span> <b>{x.title}</b>
                    {x.updates?.[0]?.text && <div className="muted small">{x.updates[0].text}</div>}
                  </div>
                ))
              )
            ) : (
              <Empty>정보가 없어요.</Empty>
            )}
          </Card>
        </div>
      )}
      {r.errors?.length > 0 && <div className="muted small">라이엇 정보 일부를 못 가져왔어요: {r.errors.join(' / ')}</div>}
    </div>
  );
}
