import { useState } from 'react';
import { Link } from 'react-router-dom';
import { post } from '../api';
import { useAuth } from '../auth';
import { useToast } from '../toast';
import { useFetch } from '../hooks';
import { Card, Empty, ErrorBox, Loading, PlayerTags, Pos, TierBadge } from '../components/ui';
import { dateOnly, dateTime, STATUS_LABEL, RATING, RATING_SHORT, tierPoints } from '../format';
import TierSelect, { APEX, peakPayload, type PeakValue } from '../components/TierSelect';
import { askConfirm, askText } from '../dialog';

type Tab = 'pending' | 'members' | 'riotid' | 'peak' | 'system';

export default function AdminPage() {
  const [tab, setTab] = useState<Tab>('pending');
  const summary = useFetch<any>('/admin/summary');
  const s = summary.data;
  return (
    <div className="stack">
      <h2 style={{ margin: 0 }}>관리자</h2>
      <div className="seg admin-tabs">
        <button className={tab === 'pending' ? 'active' : ''} onClick={() => setTab('pending')}>
          가입 승인{s?.pending ? <span className="count">{s.pending}</span> : null}
        </button>
        <button className={tab === 'members' ? 'active' : ''} onClick={() => setTab('members')}>
          회원 관리
        </button>
        <button className={tab === 'riotid' ? 'active' : ''} onClick={() => setTab('riotid')}>
          라이엇 ID 변경{s?.nicknameRequests ? <span className="count">{s.nicknameRequests}</span> : null}
        </button>
        <button className={tab === 'peak' ? 'active' : ''} onClick={() => setTab('peak')}>
          최고 티어 변경{s?.peakRequests ? <span className="count">{s.peakRequests}</span> : null}
        </button>
        <button className={tab === 'system' ? 'active' : ''} onClick={() => setTab('system')}>
          연동 상태
        </button>
      </div>
      {tab === 'pending' && <Pending onChange={() => { summary.reload(); window.dispatchEvent(new Event('admin-requests-changed')); }} />}
      {tab === 'members' && <Members />}
      {tab === 'riotid' && <RiotIdRequests onChange={() => { summary.reload(); window.dispatchEvent(new Event('admin-requests-changed')); }} />}
      {tab === 'peak' && <PeakRequests onChange={() => { summary.reload(); window.dispatchEvent(new Event('admin-requests-changed')); }} />}
      {tab === 'system' && <System s={s} reload={summary.reload} />}
    </div>
  );
}

/** 버튼 동작 결과를 토스트로. 티어 조회처럼 서버가 실패 이유를 돌려주면 그 이유를 보여 준다. */
function useAction(reload: () => void) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<any>, ok: string) {
    setBusy(true);
    try {
      const r = await fn();
      if (r?.exists === false) toast.error(r.message || '라이엇 ID를 찾을 수 없어요');
      else if (r?.tierStatus === 'FAILED') toast.error(`티어를 조회하지 못했어요: ${r.error || '알 수 없는 오류'}`);
      else if (r?.message) toast.info(r.message);
      else toast.success(ok);
      reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return { busy, run };
}

function tierDone(r: any) {
  if (!r) return '티어를 다시 조회했어요';
  if (r.tierStatus === 'UNRANKED') return '다시 조회했어요: 언랭이에요';
  if (r.tierStatus === 'RANKED') return `다시 조회했어요: ${r.tier} ${r.rank ?? ''} · 초기 점수 ${r.user?.mmr ?? r.initialMmr}`;
  return '티어를 다시 조회했어요';
}

/** 관리자가 회원의 최고 티어를 고친다. 처음 점수 차이만큼 내전레이팅도 서버에서 같이 옮긴다 */
function PeakEdit({ u, onDone }: { u: any; onDone: () => void }) {
  const toast = useToast();
  const [v, setV] = useState<PeakValue>({ tier: u.peakTier || 'NONE', rank: u.peakRank || 'IV', lp: u.peakLp != null ? String(u.peakLp) : '' });
  const [busy, setBusy] = useState(false);
  return (
    <div className="peak-edit">
      <TierSelect value={v} onChange={setV} />
      <button
        className="btn small primary"
        disabled={busy || !v.tier || (APEX.includes(v.tier) && !v.lp)}
        onClick={async () => {
          setBusy(true);
          try {
            const r = await post(`/admin/users/${u.id}/peak-tier`, peakPayload(v));
            toast.success(r.mmrDelta ? `최고 티어를 고쳤어요 (${RATING} ${r.mmrDelta > 0 ? '+' : ''}${r.mmrDelta})` : '최고 티어를 고쳤어요');
            onDone();
          } catch (e) {
            toast.error((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        저장
      </button>
    </div>
  );
}

function Pending({ onChange }: { onChange: () => void }) {
  const toast = useToast();
  const { data, error, loading, reload } = useFetch<any[]>('/admin/users?status=PENDING');
  const [mmr, setMmr] = useState<Record<string, string>>({});
  const [peakOpen, setPeakOpen] = useState<string | null>(null);
  const a = useAction(() => {
    reload();
    onChange();
  });
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  return (
    <div>
      {!data?.length ? (
        <Card>
          <Empty>승인을 기다리는 회원이 없어요.</Empty>
        </Card>
      ) : (
        data.map((u) => (
          <div key={u.id} className="card" style={{ marginBottom: 10 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <b style={{ wordBreak: 'break-all' }}>{u.nickname}</b>
              <span className="muted tiny">{dateOnly(u.createdAt)} 신청</span>
            </div>
            <div className="row tight" style={{ margin: '6px 0' }}>
              <span className="muted small">아이디 {u.loginId}</span>
              <Pos p={u.mainPosition} /> <Pos p={u.subPosition} dim />
              <span className="small">현재</span>
              <TierBadge tier={u.soloTier} rank={u.soloRank} lp={u.soloLp} status={u.tierStatus} />
              <span className="small">· 최고</span>
              {u.peakTier ? <TierBadge tier={u.peakTier} rank={u.peakRank} lp={u.peakLp} /> : <span className="small muted">기록 없음</span>}
              {!u.hasPuuid && <span className="badge warn">계정 미연결</span>}
              <button className="expand-btn" style={{ padding: 0 }} onClick={() => setPeakOpen(peakOpen === u.id ? null : u.id)}>
                최고 티어 수정
              </button>
            </div>
            {peakOpen === u.id && (
              <PeakEdit
                u={u}
                onDone={() => {
                  setPeakOpen(null);
                  const { [u.id]: _, ...rest } = mmr;
                  setMmr(rest);
                  reload();
                }}
              />
            )}
            <div className="field-row" style={{ alignItems: 'center' }}>
              <span className="small muted" style={{ flex: 'none' }}>초기 {RATING}</span>
              <input className="num" type="number" inputMode="numeric" value={mmr[u.id] ?? u.mmr} onChange={(e) => setMmr({ ...mmr, [u.id]: e.target.value })} />
              <button
                className="btn small"
                disabled={a.busy}
                onClick={async () => {
                  try {
                    const r = await post(`/admin/users/${u.id}/recheck-tier`);
                    if (r?.exists === false) toast.error(r.message || '라이엇 ID를 찾을 수 없어요');
                    else if (r?.tierStatus === 'FAILED') toast.error(`티어를 조회하지 못했어요: ${r.error || '알 수 없는 오류'}`);
                    else if (r?.message) toast.info(r.message);
                    else toast.success(tierDone(r));
                    setMmr({ ...mmr, [u.id]: String(r?.user?.mmr ?? r?.initialMmr ?? u.mmr) });
                    reload();
                  } catch (e) {
                    toast.error((e as Error).message);
                  }
                }}
              >
                티어 다시 조회
              </button>
            </div>
            <div className="row tight" style={{ marginTop: 4 }}>
              <span className="muted tiny">현재 티어 기준 {u.mmr}점{u.tierStatus !== 'RANKED' ? ' (언랭·조회 실패는 1000점)' : ''}</span>
              {u.peakInitialMmr !== null && u.peakInitialMmr !== undefined && (
                <button className="expand-btn" style={{ padding: 0 }} onClick={() => setMmr({ ...mmr, [u.id]: String(u.peakInitialMmr) })}>
                  · 최고 티어 기준 {u.peakInitialMmr}점 적용
                </button>
              )}
            </div>
            <div className="btn-row" style={{ marginTop: 10 }}>
              <button
                className="btn danger"
                disabled={a.busy}
                onClick={async () => {
                  const reason = await askText('거절 사유를 적어 주세요');
                  if (reason) a.run(() => post(`/admin/users/${u.id}/reject`, { reason }), '거절했어요');
                }}
              >
                거절
              </button>
              <button
                className="btn primary"
                disabled={a.busy}
                onClick={() => a.run(() => post(`/admin/users/${u.id}/approve`, { initialMmr: Number(mmr[u.id] ?? u.mmr) }), `${u.nickname} 회원을 승인했어요`)}
              >
                승인
              </button>
            </div>
          </div>
        ))
      )}
      <p className="muted tiny">남의 라이엇 ID를 적었는지는 사이트가 확인하지 못해요. 승인 전에 클랜 채팅 등으로 본인인지 확인해 주세요.</p>
    </div>
  );
}

function Members() {
  const { me } = useAuth();
  const [status, setStatus] = useState('ACTIVE');
  const [q, setQ] = useState('');
  const { data, error, loading, reload } = useFetch<any[]>(`/admin/users${status ? `?status=${status}` : ''}`);
  const a = useAction(reload);
  const [open, setOpen] = useState<string | null>(null);
  const [peakOpen, setPeakOpen] = useState<string | null>(null);
  const [sort, setSort] = useState<'recent' | 'rating' | 'tier'>('rating');
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const tierScore = (u: any) => (u.soloTier ? tierPoints(u.soloTier, u.soloRank, u.soloLp) : -1);
  const list = [...(data || [])]
    .filter((u) => !q || u.nickname.toLowerCase().includes(q.toLowerCase()) || u.loginId.includes(q))
    .sort((x, y) =>
      sort === 'recent'
        ? new Date(y.createdAt).getTime() - new Date(x.createdAt).getTime()
        : sort === 'tier'
          ? tierScore(y) - tierScore(x) || y.mmr - x.mmr
          : y.mmr - x.mmr,
    );
  return (
    <div className="stack">
      <div className="seg">
        {['ACTIVE', 'SUSPENDED', 'REJECTED', 'LEFT', ''].map((s) => (
          <button key={s} className={status === s ? 'active' : ''} onClick={() => setStatus(s)}>
            {s ? STATUS_LABEL[s] : '전체'}
          </button>
        ))}
      </div>
      <div className="seg">
        {(
          [
            ['recent', '최신순'],
            ['rating', '레이팅순'],
            ['tier', '티어순'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} className={sort === k ? 'active' : ''} onClick={() => setSort(k)}>
            {label}
          </button>
        ))}
      </div>
      <input placeholder="라이엇 ID나 아이디로 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
      <Card>
        {!list.length ? (
          <Empty>회원이 없어요.</Empty>
        ) : (
          <div className="list">
            {list.map((u) => (
              <div key={u.id}>
                <div className="item" onClick={() => setOpen(open === u.id ? null : u.id)} style={{ cursor: 'pointer' }}>
                  <div className="item-main">
                    <span className="item-title">
                      {u.nickname} {u.role === 'ADMIN' && <span className="badge primary">관리자</span>}
                    </span>
                    <span className="item-sub">
                      {u.loginId} · {STATUS_LABEL[u.status]} · 최근 {u.lastPlayedAt ? dateOnly(u.lastPlayedAt) : '-'}
                      <PlayerTags p={u} />
                    </span>
                  </div>
                  <div className="item-end">
                    <span className="mmr">{u.mmr}</span>
                    <span className="muted tiny">
                      {u.wins}승 {u.losses}패
                    </span>
                  </div>
                </div>
                {open === u.id && (
                  <div className="info-box" style={{ marginBottom: 10 }}>
                    {u.rejectReason && <div className="small muted" style={{ marginBottom: 6 }}>사유: {u.rejectReason}</div>}
                    <div className="btn-row">
                      <Link to={`/members/${u.id}`} className="btn small">프로필</Link>
                      <button className="btn small" disabled={a.busy} onClick={() => a.run(() => post(`/admin/users/${u.id}/recheck-tier`), '티어를 다시 조회했어요')}>
                        티어 조회
                      </button>
                      <button
                        className="btn small"
                        disabled={a.busy}
                        onClick={async () => {
                          const d = await askText('더하거나 뺄 점수 (예: 20, -15)');
                          if (!d) return;
                          const reason = await askText('조정 사유 (필수)');
                          if (reason) a.run(() => post(`/admin/users/${u.id}/mmr-adjust`, { delta: Number(d), reason }), `${RATING}을 조정했어요`);
                        }}
                      >
                        {RATING_SHORT} 조정
                      </button>
                      <button className="btn small" disabled={a.busy} onClick={() => setPeakOpen(peakOpen === u.id ? null : u.id)}>
                        최고 티어 수정
                      </button>
                      {u.status === 'ACTIVE' && u.id !== me?.id && (
                        <button className="btn small" disabled={a.busy} onClick={() => a.run(() => post(`/admin/users/${u.id}/role`, { role: u.role === 'ADMIN' ? 'MEMBER' : 'ADMIN' }), '권한을 바꿨어요')}>
                          {u.role === 'ADMIN' ? '관리자 해제' : '관리자 지정'}
                        </button>
                      )}
                      {u.status === 'ACTIVE' && u.id !== me?.id && (
                        <button
                          className="btn small danger"
                          disabled={a.busy}
                          onClick={async () => {
                            const reason = await askText('정지 사유');
                            if (reason) a.run(() => post(`/admin/users/${u.id}/suspend`, { reason }), '정지했어요');
                          }}
                        >
                          정지
                        </button>
                      )}
                      {(u.status === 'SUSPENDED' || u.status === 'LEFT') && (
                        <button className="btn small primary" disabled={a.busy} onClick={() => a.run(() => post(`/admin/users/${u.id}/restore`), '복구했어요')}>
                          복구
                        </button>
                      )}
                    </div>
                    {peakOpen === u.id && (
                      <PeakEdit
                        u={u}
                        onDone={() => {
                          setPeakOpen(null);
                          reload();
                        }}
                      />
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function RiotIdRequests({ onChange }: { onChange: () => void }) {
  const { data, error, loading, reload } = useFetch<any[]>('/admin/nickname-requests');
  const a = useAction(() => {
    reload();
    onChange();
  });
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  return (
    <Card title="라이엇 ID 변경 신청">
      <p className="muted tiny" style={{ marginTop: 0 }}>
        롤에서 라이엇 ID를 바꾼 회원의 신청이에요. 회원이 직접 신청하거나, 매일 새벽 정기 확인에서 바뀐 걸 발견하면 자동으로 올라와요. 같은 라이엇 계정인지는 신청할 때 확인했어요.
      </p>
      {!data?.length ? (
        <Empty>처리할 신청이 없어요.</Empty>
      ) : (
        <div className="list">
          {data.map((r) => (
            <div key={r.id} className="item" style={{ flexWrap: 'wrap' }}>
              <div className="item-main">
                <span className="small muted">{r.oldNickname}</span>
                <span className="item-title">→ {r.newNickname}</span>
                <span className="item-sub">{dateTime(r.createdAt)}</span>
              </div>
              <div className="row tight">
                <button
                  className="btn small danger"
                  disabled={a.busy}
                  onClick={async () => {
                    const reason = await askText('거절 사유');
                    if (reason) a.run(() => post(`/admin/nickname-requests/${r.id}/reject`, { reason }), '거절했어요');
                  }}
                >
                  거절
                </button>
                <button className="btn small primary" disabled={a.busy} onClick={() => a.run(() => post(`/admin/nickname-requests/${r.id}/approve`), '라이엇 ID를 바꿨어요')}>
                  승인
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function PeakRequests({ onChange }: { onChange: () => void }) {
  const { data, error, loading, reload } = useFetch<any[]>('/admin/peak-requests');
  const a = useAction(() => {
    reload();
    onChange();
  });
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const tier = (t: any) => (t.peakTier ? <TierBadge tier={t.peakTier} rank={t.peakRank} lp={t.peakLp} /> : <span className="small muted">기록 없음</span>);
  return (
    <Card title="최고 티어 변경 신청">
      {!data?.length ? (
        <Empty>처리할 신청이 없어요.</Empty>
      ) : (
        <div className="list">
          {data.map((r) => (
            <div key={r.id} className="item" style={{ flexWrap: 'wrap' }}>
              <div className="item-main">
                <span className="item-title">{r.user.nickname}</span>
                <span className="item-sub row tight">
                  {tier(r.old)} → {tier(r.next)}
                </span>
                <span className="item-sub">
                  {RATING} {r.mmrDelta > 0 ? '+' : ''}{r.mmrDelta} · {dateTime(r.createdAt)}
                </span>
              </div>
              <div className="row tight">
                <button
                  className="btn small danger"
                  disabled={a.busy}
                  onClick={async () => {
                    const reason = await askText('거절 사유');
                    if (reason) a.run(() => post(`/admin/peak-requests/${r.id}/reject`, { reason }), '거절했어요');
                  }}
                >
                  거절
                </button>
                <button className="btn small primary" disabled={a.busy} onClick={() => a.run(() => post(`/admin/peak-requests/${r.id}/approve`), '최고 티어를 바꿨어요')}>
                  승인
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function System({ s, reload }: { s: any; reload: () => void }) {
  if (!s) return <Loading />;
  const r = s.riot;
  const modeText: Record<string, string> = {
    disabled: '꺼짐 (운영 키 승인 대기)',
    stub: '시험 모드 (가짜 코드)',
    production: '운영 (실제 코드·결과)',
  };
  return (
    <Card title="라이엇 연동 상태" right={<button className="btn small" onClick={reload}>새로고침</button>}>
      <div className="kv">
        <span className="muted">API 키</span>
        <b className={r.keyConfigured ? 'up' : 'down'}>{r.keyConfigured ? '설정됨' : '없음'}</b>
        <span className="muted">대회 코드</span>
        <b>{modeText[r.tournamentMode] || r.tournamentMode}</b>
        <span className="muted">결과 대기 내전</span>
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
      <p className="muted tiny">개발 키는 24시간마다 꺼져요. 키를 바꾸면 서버 .env를 고치고 재시작해 주세요.</p>
    </Card>
  );
}
