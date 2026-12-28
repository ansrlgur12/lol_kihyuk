import { useState } from 'react';
import { Link } from 'react-router-dom';
import { post } from '../api';
import { useAuth } from '../auth';
import { useFetch } from '../hooks';
import { Card, Empty, ErrorBox, Loading, Pos, TierBadge } from '../components/ui';
import { dateOnly, dateTime, STATUS_LABEL } from '../format';

type Tab = 'pending' | 'members' | 'nicknames' | 'system';

export default function AdminPage() {
  const [tab, setTab] = useState<Tab>('pending');
  const summary = useFetch<any>('/admin/summary');
  const s = summary.data;
  return (
    <div className="stack">
      <div className="tabs">
        <button className={tab === 'pending' ? 'tab active' : 'tab'} onClick={() => setTab('pending')}>
          가입 승인 {s?.pending ? <span className="count">{s.pending}</span> : null}
        </button>
        <button className={tab === 'members' ? 'tab active' : 'tab'} onClick={() => setTab('members')}>
          회원 관리
        </button>
        <button className={tab === 'nicknames' ? 'tab active' : 'tab'} onClick={() => setTab('nicknames')}>
          닉네임 변경 {s?.nicknameRequests ? <span className="count">{s.nicknameRequests}</span> : null}
        </button>
        <button className={tab === 'system' ? 'tab active' : 'tab'} onClick={() => setTab('system')}>
          라이엇 연동 상태
        </button>
      </div>
      {tab === 'pending' && <Pending onChange={summary.reload} />}
      {tab === 'members' && <Members />}
      {tab === 'nicknames' && <Nicknames onChange={summary.reload} />}
      {tab === 'system' && <System s={s} reload={summary.reload} />}
    </div>
  );
}

function useAction(reload: () => void) {
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<any>, ok: string) {
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const r = await fn();
      setMsg(r?.message || ok);
      reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return { msg, err, busy, run };
}

function Pending({ onChange }: { onChange: () => void }) {
  const { data, error, loading, reload } = useFetch<any[]>('/admin/users?status=PENDING');
  const [mmr, setMmr] = useState<Record<string, string>>({});
  const a = useAction(() => {
    reload();
    onChange();
  });
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  return (
    <Card title="가입 승인 대기">
      {a.msg && <div className="ok">{a.msg}</div>}
      <ErrorBox error={a.err} />
      {!data?.length ? (
        <Empty>승인을 기다리는 회원이 없어요.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>신청일</th>
                <th>닉네임 / 아이디</th>
                <th>라이엇 ID</th>
                <th>포지션</th>
                <th>솔로 랭크</th>
                <th>초기 내전MMR</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data.map((u) => (
                <tr key={u.id}>
                  <td>{dateOnly(u.createdAt)}</td>
                  <td>
                    <b>{u.nickname}</b>
                    <div className="muted small">{u.loginId}</div>
                  </td>
                  <td>
                    {u.riotId}
                    {!u.hasPuuid && <div className="down small">라이엇 계정 미연결</div>}
                  </td>
                  <td>
                    <Pos p={u.mainPosition} /> <Pos p={u.subPosition} dim />
                  </td>
                  <td>
                    <TierBadge tier={u.soloTier} rank={u.soloRank} lp={u.soloLp} status={u.tierStatus} />
                    <div>
                      <button className="btn ghost small" disabled={a.busy} onClick={() => a.run(() => post(`/admin/users/${u.id}/recheck-tier`), '티어를 다시 조회했어요')}>
                        다시 조회
                      </button>
                    </div>
                  </td>
                  <td>
                    <input className="num" type="number" value={mmr[u.id] ?? u.mmr} onChange={(e) => setMmr({ ...mmr, [u.id]: e.target.value })} />
                    {u.tierStatus !== 'RANKED' && <div className="muted small">언랭·조회 실패 기본 1000</div>}
                  </td>
                  <td>
                    <div className="row tight">
                      <button
                        className="btn primary small"
                        disabled={a.busy}
                        onClick={() => a.run(() => post(`/admin/users/${u.id}/approve`, { initialMmr: Number(mmr[u.id] ?? u.mmr) }), `${u.nickname} 회원을 승인했어요`)}
                      >
                        승인
                      </button>
                      <button
                        className="btn danger small"
                        disabled={a.busy}
                        onClick={() => {
                          const reason = prompt('거절 사유를 적어 주세요');
                          if (reason) a.run(() => post(`/admin/users/${u.id}/reject`, { reason }), '거절했어요');
                        }}
                      >
                        거절
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted small">같은 사람이 남의 라이엇 ID를 적었는지는 사이트가 확인하지 못해요. 승인 전에 클랜 채팅 등으로 본인인지 확인해 주세요.</p>
    </Card>
  );
}

function Members() {
  const { me } = useAuth();
  const [status, setStatus] = useState('ACTIVE');
  const { data, error, loading, reload } = useFetch<any[]>(`/admin/users${status ? `?status=${status}` : ''}`);
  const a = useAction(reload);
  const [sort, setSort] = useState<'mmr' | 'recent' | 'name'>('mmr');
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const list = [...(data || [])].sort((x, y) =>
    sort === 'mmr' ? y.mmr - x.mmr : sort === 'name' ? x.nickname.localeCompare(y.nickname, 'ko') : new Date(y.lastPlayedAt || 0).getTime() - new Date(x.lastPlayedAt || 0).getTime(),
  );
  return (
    <Card
      title="회원 관리"
      right={
        <div className="row tight">
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">전체</option>
            {['ACTIVE', 'PENDING', 'SUSPENDED', 'REJECTED', 'LEFT'].map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value as any)}>
            <option value="mmr">MMR순</option>
            <option value="recent">최근 참가순</option>
            <option value="name">이름순</option>
          </select>
        </div>
      }
    >
      {a.msg && <div className="ok">{a.msg}</div>}
      <ErrorBox error={a.err} />
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>회원</th>
              <th>상태</th>
              <th>내전MMR</th>
              <th>전적</th>
              <th>최근 참가</th>
              <th>솔로 랭크</th>
              <th>관리</th>
            </tr>
          </thead>
          <tbody>
            {list.map((u) => (
              <tr key={u.id}>
                <td>
                  <Link to={`/members/${u.id}`}>
                    <b>{u.nickname}</b>
                  </Link>{' '}
                  {u.role === 'ADMIN' && <span className="badge">관리자</span>}
                  <div className="muted small">
                    {u.loginId} · {u.riotId}
                  </div>
                </td>
                <td>
                  {STATUS_LABEL[u.status]}
                  {u.rejectReason && <div className="muted small">{u.rejectReason}</div>}
                </td>
                <td>{u.mmr}</td>
                <td>
                  {u.wins}승 {u.losses}패
                </td>
                <td>{u.lastPlayedAt ? dateOnly(u.lastPlayedAt) : '-'}</td>
                <td>
                  <TierBadge tier={u.soloTier} rank={u.soloRank} status={u.tierStatus} />
                </td>
                <td>
                  <div className="row tight wrap">
                    <button className="btn ghost small" disabled={a.busy} onClick={() => a.run(() => post(`/admin/users/${u.id}/recheck-tier`), '티어를 다시 조회했어요')}>
                      티어 조회
                    </button>
                    <button
                      className="btn ghost small"
                      disabled={a.busy}
                      onClick={() => {
                        const d = prompt('더하거나 뺄 점수 (예: 20, -15)');
                        if (!d) return;
                        const reason = prompt('조정 사유 (필수)');
                        if (reason) a.run(() => post(`/admin/users/${u.id}/mmr-adjust`, { delta: Number(d), reason }), '내전MMR을 조정했어요');
                      }}
                    >
                      MMR 조정
                    </button>
                    {u.status === 'ACTIVE' && u.id !== me?.id && (
                      <button
                        className="btn ghost small"
                        disabled={a.busy}
                        onClick={() => a.run(() => post(`/admin/users/${u.id}/role`, { role: u.role === 'ADMIN' ? 'MEMBER' : 'ADMIN' }), '권한을 바꿨어요')}
                      >
                        {u.role === 'ADMIN' ? '관리자 해제' : '관리자 지정'}
                      </button>
                    )}
                    {u.status === 'ACTIVE' && u.id !== me?.id && (
                      <button
                        className="btn danger small"
                        disabled={a.busy}
                        onClick={() => {
                          const reason = prompt('정지 사유');
                          if (reason) a.run(() => post(`/admin/users/${u.id}/suspend`, { reason }), '정지했어요');
                        }}
                      >
                        정지
                      </button>
                    )}
                    {(u.status === 'SUSPENDED' || u.status === 'LEFT') && (
                      <button className="btn small" disabled={a.busy} onClick={() => a.run(() => post(`/admin/users/${u.id}/restore`), '복구했어요')}>
                        복구
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Nicknames({ onChange }: { onChange: () => void }) {
  const { data, error, loading, reload } = useFetch<any[]>('/admin/nickname-requests');
  const a = useAction(() => {
    reload();
    onChange();
  });
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  return (
    <Card title="닉네임 변경 신청">
      {a.msg && <div className="ok">{a.msg}</div>}
      <ErrorBox error={a.err} />
      {!data?.length ? (
        <Empty>처리할 신청이 없어요.</Empty>
      ) : (
        data.map((r) => (
          <div key={r.id} className="list-row">
            <span className="muted small">{dateTime(r.createdAt)}</span>
            <b>{r.currentNickname}</b>
            <span>→</span>
            <b>{r.newNickname}</b>
            <button className="btn primary small" disabled={a.busy} onClick={() => a.run(() => post(`/admin/nickname-requests/${r.id}/approve`), '승인했어요')}>
              승인
            </button>
            <button
              className="btn danger small"
              disabled={a.busy}
              onClick={() => {
                const reason = prompt('거절 사유');
                if (reason) a.run(() => post(`/admin/nickname-requests/${r.id}/reject`, { reason }), '거절했어요');
              }}
            >
              거절
            </button>
          </div>
        ))
      )}
    </Card>
  );
}

function System({ s, reload }: { s: any; reload: () => void }) {
  if (!s) return <Loading />;
  const r = s.riot;
  const modeText: Record<string, string> = {
    disabled: '꺼짐 (운영 키 승인 대기, 팀 확정만)',
    stub: '시험 모드 (개발 키로 가짜 코드 발급)',
    production: '운영 (실제 대회 코드와 결과 불러오기)',
  };
  return (
    <Card title="라이엇 연동 상태" right={<button className="btn ghost small" onClick={reload}>새로고침</button>}>
      <div className="kv">
        <span>API 키</span>
        <b className={r.keyConfigured ? 'up' : 'down'}>{r.keyConfigured ? '설정됨' : '없음 (서버 .env의 RIOT_API_KEY)'}</b>
        <span>플랫폼</span>
        <b>{r.platform}</b>
        <span>대회 코드</span>
        <b>{modeText[r.tournamentMode] || r.tournamentMode}</b>
        <span>결과 대기 중인 내전</span>
        <b>{s.lockedMatches}건</b>
      </div>
      <h4>호출 제한 사용량</h4>
      {r.limiter.length ? (
        r.limiter.map((l: any) => (
          <div key={l.route} className="small">
            {l.route}: {l.windows.map((w: any) => `${w.seconds}초 ${w.used}/${w.limit}`).join(', ')}
          </div>
        ))
      ) : (
        <div className="muted small">서버가 켜진 뒤 아직 라이엇 API를 부르지 않았어요.</div>
      )}
      <p className="muted small">개발 키는 24시간마다 꺼져요. 키를 바꾸면 서버의 .env를 고치고 재시작해 주세요.</p>
    </Card>
  );
}
