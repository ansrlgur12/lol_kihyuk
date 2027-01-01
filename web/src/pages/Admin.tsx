import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { post, upload } from '../api';
import { useAuth } from '../auth';
import { useToast } from '../toast';
import { useFetch } from '../hooks';
import { Card, Champ, Delta, Empty, ErrorBox, Icon, Loading, PlayerTags, Pos, TierBadge } from '../components/ui';
import { dateOnly, dateTime, kdaText, POSITION_LABEL, POSITIONS, SUB_POSITIONS, STATUS_LABEL, RATING, RATING_SHORT, tierPoints } from '../format';
import TierSelect, { APEX, peakPayload, type PeakValue } from '../components/TierSelect';
import { askConfirm, askText } from '../dialog';

type Tab = 'pending' | 'members' | 'riotid' | 'peak' | 'history' | 'system' | 'logs';

export default function AdminPage() {
  // 알림을 누르면 /admin?tab=pending·riotid·peak 로 와서 그 탭을 연다
  const [sp] = useSearchParams();
  const fromUrl = (t: string | null): Tab => (['pending', 'members', 'riotid', 'peak', 'history', 'system', 'logs'].includes(t || '') ? (t as Tab) : 'pending');
  const [tab, setTab] = useState<Tab>(() => fromUrl(sp.get('tab')));
  useEffect(() => {
    if (sp.get('tab')) setTab(fromUrl(sp.get('tab')));
  }, [sp]);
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
        <button className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>
          지난 경기 등록
        </button>
        <button className={tab === 'system' ? 'active' : ''} onClick={() => setTab('system')}>
          연동 상태
        </button>
        <button className={tab === 'logs' ? 'active' : ''} onClick={() => setTab('logs')}>
          활동 로그
        </button>
      </div>
      {tab === 'pending' && <Pending onChange={() => { summary.reload(); window.dispatchEvent(new Event('admin-requests-changed')); }} />}
      {tab === 'members' && <Members />}
      {tab === 'riotid' && <RiotIdRequests onChange={() => { summary.reload(); window.dispatchEvent(new Event('admin-requests-changed')); }} />}
      {tab === 'peak' && <PeakRequests onChange={() => { summary.reload(); window.dispatchEvent(new Event('admin-requests-changed')); }} />}
      {tab === 'history' && <HistoryImport />}
      {tab === 'system' && <System s={s} reload={summary.reload} />}
      {tab === 'logs' && <ActivityLogs />}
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
            toast.success(r.mmrDelta ? `최고 티어를 수정했어요 (${RATING} ${r.mmrDelta > 0 ? '+' : ''}${r.mmrDelta})` : '최고 티어를 수정했어요');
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

function PosEdit({ u, onDone }: { u: any; onDone: () => void }) {
  const toast = useToast();
  const [main, setMain] = useState(u.mainPosition);
  const [sub, setSub] = useState(u.subPosition);
  const [busy, setBusy] = useState(false);
  return (
    <div className="peak-edit pos-edit">
      <select value={main} onChange={(e) => setMain(e.target.value)}>
        {POSITIONS.map((p) => <option key={p} value={p}>{POSITION_LABEL[p]}</option>)}
      </select>
      <select value={sub} onChange={(e) => setSub(e.target.value)}>
        {SUB_POSITIONS.map((p) => <option key={p} value={p}>{POSITION_LABEL[p]}</option>)}
      </select>
      <button
        className="btn small primary"
        disabled={busy || (main === u.mainPosition && sub === u.subPosition)}
        onClick={async () => {
          setBusy(true);
          try {
            await post(`/admin/users/${u.id}/positions`, { mainPosition: main, subPosition: sub });
            toast.success('포지션을 바꿨어요');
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
              <span className="muted tiny">현재 티어 기준 {u.mmr}점{u.tierStatus !== 'RANKED' ? ' (언랭·조회 실패는 500점)' : ''}</span>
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
                disabled={a.busy || !(Number(mmr[u.id] ?? u.mmr) > 0)}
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
  const [posOpen, setPosOpen] = useState<string | null>(null);
  const [sort, setSort] = useState<'joined' | 'rating' | 'tier' | 'winRate' | 'played'>('rating');
  const [asc, setAsc] = useState(false);
  const pick = (k: typeof sort) => {
    if (k === sort) setAsc(!asc);
    else {
      setSort(k);
      setAsc(false);
    }
  };
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const tierScore = (u: any) => (u.soloTier ? tierPoints(u.soloTier, u.soloRank, u.soloLp) : -1);
  const rate = (u: any) => (u.games ? u.wins / u.games : -1);
  const time = (v: string | null) => (v ? new Date(v).getTime() : 0);
  const key = (u: any) =>
    sort === 'joined' ? time(u.createdAt) : sort === 'tier' ? tierScore(u) : sort === 'winRate' ? rate(u) : sort === 'played' ? time(u.lastPlayedAt) : u.mmr;
  const list = [...(data || [])]
    .filter((u) => !q || u.nickname.toLowerCase().includes(q.toLowerCase()) || u.loginId.includes(q))
    .sort((x, y) => {
      // 승률·최근 경기 정렬에서 기록 없는 회원은 어느 쪽이든 맨 아래
      if (sort === 'winRate' && !x.games !== !y.games) return x.games ? -1 : 1;
      if (sort === 'played' && !x.lastPlayedAt !== !y.lastPlayedAt) return x.lastPlayedAt ? -1 : 1;
      return (asc ? 1 : -1) * (key(x) - key(y)) || y.mmr - x.mmr;
    });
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
            ['joined', '가입일순'],
            ['rating', '레이팅'],
            ['tier', '티어'],
            ['winRate', '승률'],
            ['played', '최근 경기'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} className={sort === k ? 'active' : ''} onClick={() => pick(k)}>
            {label}
            {sort === k ? (asc ? ' ▲' : ' ▼') : ''}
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
                      {u.loginId} · {STATUS_LABEL[u.status]} · 가입 {dateOnly(u.createdAt)} · 최근 {u.lastPlayedAt ? dateOnly(u.lastPlayedAt) : '-'}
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
                      <button className="btn small" disabled={a.busy} onClick={() => setPosOpen(posOpen === u.id ? null : u.id)}>
                        포지션 변경
                      </button>
                      <button
                        className="btn small"
                        disabled={a.busy}
                        onClick={async () => {
                          const pw = await askText(`${u.nickname} 회원의 임시 비밀번호 (8자 이상)`);
                          if (pw) a.run(() => post(`/admin/users/${u.id}/password-reset`, { password: pw }), '비밀번호를 초기화했어요');
                        }}
                      >
                        비밀번호 초기화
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
                    {posOpen === u.id && (
                      <PosEdit
                        u={u}
                        onDone={() => {
                          setPosOpen(null);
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

function nowLocal() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 사이트 전 지난 경기: 내전 방 없이 리플레이 파일만으로 기록 등록 */
function HistoryImport() {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [f, setF] = useState({ title: '', playedAt: nowLocal(), mapType: 'SUMMONERS_RIFT', rating: true });
  const [pv, setPv] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const fields = (apply: boolean) => ({
    title: f.title,
    playedAt: new Date(f.playedAt).toISOString(),
    mapType: f.mapType,
    rating: String(f.rating),
    apply: String(apply),
  });
  async function run(apply: boolean, fl = file) {
    if (!fl) return;
    setBusy(true);
    try {
      const r = await upload('/admin/matches/history/replay', fl, fields(apply));
      if (apply) {
        toast.success('지난 경기를 등록했어요');
        setDone(r.id);
        setPv(null);
        setFile(null);
      } else {
        setPv(r);
        if (r.problems?.length) toast.error(r.problems.join(' / '));
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const set = (v: Partial<typeof f>) => {
    setF({ ...f, ...v });
    setPv(null);
  };
  return (
    <Card title="지난 경기 등록">
      <div className="form">
        <label className={`btn primary block${busy ? ' disabled' : ''}`}>
          <Icon name="upload" size={16} /> {file ? file.name : '리플레이 파일 고르기'}
          <input
            type="file"
            accept=".rofl"
            hidden
            disabled={busy}
            onChange={(e) => {
              const fl = e.target.files?.[0] || null;
              e.target.value = '';
              setFile(fl);
              setPv(null);
              setDone(null);
            }}
          />
        </label>
        <div className="form-grid">
          <label>
            제목
            <input value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="예: 11월 내전 1경기" />
          </label>
          <label>
            경기 일시
            <input type="datetime-local" value={f.playedAt} onChange={(e) => set({ playedAt: e.target.value })} />
          </label>
        </div>
        <div className="field-label">맵</div>
        <div className="seg-choice">
          {[
            ['SUMMONERS_RIFT', '협곡', '소환사의 협곡'],
            ['HOWLING_ABYSS', '칼바람', '칼바람 나락'],
          ].map(([k, label, sub]) => (
            <button type="button" key={k} className={f.mapType === k ? 'on' : ''} onClick={() => set({ mapType: k })}>
              <b>{label}</b>
              <span>{sub}</span>
            </button>
          ))}
        </div>
        {f.mapType === 'SUMMONERS_RIFT' && (
          <label className="check">
            <input type="checkbox" checked={f.rating} onChange={(e) => set({ rating: e.target.checked })} />
            {RATING} 반영
          </label>
        )}
        <button className="btn block" disabled={busy || !file} onClick={() => run(false)}>
          미리 보기
        </button>
        {done && (
          <Link to={`/matches/${done}`} className="btn block">
            등록한 경기 보기
          </Link>
        )}
      </div>
      {pv && (
        <>
          <div className="balance-line">
            {pv.winnerTeam ? <b className={pv.winnerTeam === 'BLUE' ? 'blue' : 'red'}>{pv.winnerTeam === 'BLUE' ? '블루 승리' : '레드 승리'}</b> : '승리 팀을 알 수 없어요'}
          </div>
          {pv.problems?.length > 0 && <div className="error">{pv.problems.join(' / ')}</div>}
          <div>
            {pv.rows.map((r: any) => (
              <div key={r.userId} className="pv-row">
                <Champ c={r.champion} size={34} />
                <div className="grow col">
                  <b className={`small ellipsis ${r.team === 'BLUE' ? 'blue' : 'red'}`}>{r.nickname}</b>
                  <span className="tiny muted">
                    {kdaText(r.kills, r.deaths, r.assists)} · {POSITION_LABEL[r.position] || '-'} · {r.result === 'WIN' ? '승' : '패'}
                  </span>
                </div>
                <Delta v={r.delta} />
              </div>
            ))}
            {pv.guests.map((g: any) => (
              <div key={g.riotId} className="pv-row">
                <Champ c={g.champion} size={34} />
                <div className="grow col">
                  <b className={`small ellipsis ${g.team === 'BLUE' ? 'blue' : 'red'}`}>{g.riotId}</b>
                  <span className="tiny muted">
                    {kdaText(g.kills, g.deaths, g.assists)} · {POSITION_LABEL[g.position] || '-'} · {g.win ? '승' : '패'}
                  </span>
                </div>
                <span className="badge">게스트</span>
              </div>
            ))}
          </div>
          <button
            className="btn primary block"
            style={{ marginTop: 10 }}
            disabled={busy || !pv.ready}
            onClick={async () => await askConfirm(pv.rated ? `이 경기를 등록할까요? 회원 ${pv.rows.length}명의 ${RATING}과 전적이 바뀌어요.` : `이 경기를 등록할까요? 회원 ${pv.rows.length}명의 전적이 바뀌어요.`) && run(true)}
          >
            등록
          </button>
        </>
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
      <p className="muted tiny">개발 키는 24시간마다 꺼져요. 키를 바꾸면 서버 .env를 수정하고 재시작해 주세요.</p>
    </Card>
  );
}

/** 관리자 활동 로그: 누가·무엇을·어떻게 했는지 최신순 */
function ActivityLogs() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const { data, error, loading } = useFetch<any>(`/admin/logs?page=${page}${action ? `&action=${encodeURIComponent(action)}` : ''}`);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  return (
    <Card
      title={`활동 로그 ${data?.total ?? 0}건`}
      right={
        <select className="log-filter" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>
          <option value="">전체</option>
          {(data?.actions || []).map((a: string) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
      }
    >
      {data?.items?.length ? (
        <div className="log-list">
          {data.items.map((r: any) => (
            <div key={r.id} className="log-row">
              <span className="log-at muted">{dateTime(r.at)}</span>
              <Link to={`/members/${r.actorId}`} className="log-actor pii ellipsis">{r.actor}</Link>
              <span className="log-action">{r.action}</span>
              <span className="log-detail">{r.detail}</span>
            </div>
          ))}
        </div>
      ) : (
        <Empty>아직 기록이 없어요.</Empty>
      )}
      {data?.pages > 1 && (
        <div className="pager">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)}>‹</button>
          <button className="active">{page} / {data.pages}</button>
          <button disabled={page >= data.pages} onClick={() => setPage(page + 1)}>›</button>
        </div>
      )}
    </Card>
  );
}
