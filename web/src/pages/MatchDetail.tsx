import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { del, get, patch, post, put, upload } from '../api';
import { useAuth } from '../auth';
import { useToast } from '../toast';
import { useFetch } from '../hooks';
import BuildDetail from '../components/BuildDetail';
import Scoreboard from '../components/Scoreboard';
import { Bar, Card, Champ, Delta, Empty, ErrorBox, Icon, Loading, Pos, StatusBadge, TierBadge } from '../components/ui';
import { dateTime, duration, kdaText, partyLabel, startText, LANES, POSITION_LABEL, STATUS_LABEL, RATING, RATING_SHORT } from '../format';
import { MAP_LABEL, PICK_LABEL, StartField } from './Matches';
import { AutoTeams, Bracket, CaptainSetup, DraftBoard, GamesList, RosterCard, TEAM_MODE_LABEL, type Act } from '../components/TeamForming';
import { askConfirm, askText } from '../dialog';

export default function MatchDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { me } = useAuth();
  const toast = useToast();
  const { data: m, error, loading, reload, setData } = useFetch<any>(`/matches/${id}`);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);

  // 릴레이 뽑기 중에는 다른 사람이 뽑은 결과가 바로 보이게 3초마다 새로 불러온다
  useEffect(() => {
    if (m?.status !== 'DRAFTING') return;
    const t = setInterval(() => {
      if (!document.hidden && !busy) get(`/matches/${id}`).then(setData, () => {});
    }, 3000);
    return () => clearInterval(t);
  }, [m?.status, id, busy, setData]);

  const act: Act = async (fn, ok) => {
    setBusy(true);
    try {
      const r = await fn();
      if (r && r.id && r.status) setData(r);
      else await reload();
      if (r?.codeError) toast.error(`팀은 확정했지만 대회 코드를 만들지 못했어요: ${r.codeError}`);
      else if (ok) toast.success(ok);
      return r;
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (loading && !m) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  if (!m) return null;
  const perm = m.permissions;
  const tourney = m.kind === 'TOURNAMENT';
  const multi = !m.parent && (tourney || m.capacity > 10);
  const party = m.kind === 'PARTY';
  const noun = party ? '모집' : '내전';

  return (
    <div className="stack">
      {m.parent ? (
        <Link to={`${tourney ? '/tournaments' : '/matches'}/${m.parent.id}`} className="small">‹ {m.parent.title}</Link>
      ) : (
        <Link to={tourney ? '/tournaments' : '/matches'} className="small">{tourney ? '‹ 토너먼트 목록' : '‹ 모집 목록'}</Link>
      )}
      <Card>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          {party && m.status === 'OPEN' && m.joined.length >= m.capacity ? <span className="badge">모집 완료</span> : <StatusBadge status={m.status} label={party && m.status === 'COMPLETED' ? '종료' : STATUS_LABEL[m.status]} />}
          <span className="muted small">{startText(m)}</span>
        </div>
        <h2 style={{ margin: '8px 0 4px' }}>{m.status === 'COMPLETED' ? m.displayTitle || m.title : m.title}</h2>
        {party ? (
          <div className="meta">
            <span>만든 사람 {m.createdBy.nickname}</span>
            <span>{partyLabel(m.mapType)}</span>
          </div>
        ) : (
        <div className="meta">
          <span>만든 사람 {m.createdBy.nickname}</span>
          {!m.parent && <span>{tourney ? `토너먼트 ${m.teamCount}팀 · ${m.capacity}명` : `${m.capacity}명 · ${m.teamCount}팀`}</span>}
          <span>{MAP_LABEL[m.mapType] || '협곡'}</span>
          {!m.parent && <span>{TEAM_MODE_LABEL[m.teamMode]}</span>}
          <span>{PICK_LABEL[m.pickType] || m.pickType}</span>
        </div>
        )}
        {m.memo && <p className="memo">{m.memo}</p>}
        {m.status === 'OPEN' && (
          <div className="fill-line" style={{ marginTop: 10 }}>
            <Bar value={m.joined.length} max={m.capacity} tone="primary" />
            <span>
              {m.joined.length}/{m.capacity}{m.waiting.length ? ` · 대기 ${m.waiting.length}` : ''}
            </span>
          </div>
        )}
        {(perm.canJoin || perm.canLeave) && (
          <div className="btn-row" style={{ marginTop: 12 }}>
            {perm.canJoin && (
              <button
                className="btn primary"
                disabled={busy}
                onClick={async () => {
                  // 시작 시간이 정해진 방은 30분 전부터 취소가 안 되므로 신청 전에 확인
                  if (!m.startWhenFull && !(await askConfirm('30분전 취소는 불가능합니다. 등록하시겠어요?'))) return;
                  act(() => post(`/matches/${id}/join`), m.joined.length >= m.capacity ? '대기자로 신청했어요' : '참가 신청했어요');
                }}
              >
                {m.joined.length >= m.capacity ? '대기 신청' : '참가 신청'}
              </button>
            )}
            {perm.canLeave && (
              <button className="btn" disabled={busy} onClick={() => act(() => post(`/matches/${id}/leave`), '신청을 취소했어요')}>
                {m.me?.entryStatus === 'WAITING' ? '대기 취소' : '참가 취소'}
              </button>
            )}
          </div>
        )}
        {m.me?.entryStatus === 'WAITING' && <p className="muted small">대기자예요. 참가자가 취소하면 순서대로 들어가요.</p>}
        {perm.canManage && !m.parent && ['OPEN', 'DRAFTING', 'LOCKED'].includes(m.status) && (
          <details style={{ marginTop: 8 }}>
            <summary>관리 메뉴</summary>
            <div className="btn-row" style={{ marginTop: 6 }}>
              <button className="btn small" onClick={() => setEditing(!editing)}>
                {editing ? '설정 닫기' : '방 설정'}
              </button>
              {m.status === 'LOCKED' && (
                <button className="btn small" disabled={busy} onClick={async () => await askConfirm('팀 확정을 풀까요? 대회 코드도 다시 만들어야 해요.') && act(() => post(`/matches/${id}/unlock`), '팀 확정을 풀었어요')}>
                  팀 확정 풀기
                </button>
              )}
              {party && m.status === 'OPEN' && (
                <button className="btn small" disabled={busy} onClick={async () => await askConfirm('이 모집을 종료할까요?') && act(() => post(`/matches/${id}/finish`), '모집을 종료했어요')}>
                  종료
                </button>
              )}
              <button className="btn small danger" disabled={busy} onClick={async () => await askConfirm(`이 ${noun}을 취소할까요?`) && act(() => post(`/matches/${id}/cancel`), `${noun}을 취소했어요`)}>
                {noun} 취소
              </button>
            </div>
          </details>
        )}
        {perm.canDelete && (
          <div className="btn-row" style={{ marginTop: 8 }}>
            <button
              className="btn small danger"
              disabled={busy}
              onClick={async () => {
                const done = m.status === 'COMPLETED' || m.games?.some((g: any) => g.status === 'COMPLETED');
                if (!await askConfirm(done ? `이 내전을 삭제할까요? 이 내전으로 바뀐 ${RATING}과 승패도 되돌려요.` : `이 ${noun}을 삭제할까요?`)) return;
                setBusy(true);
                try {
                  await del(`/matches/${id}`);
                  toast.success('삭제했어요');
                  navigate(m.kind === 'TOURNAMENT' ? '/tournaments' : '/matches');
                } catch (e) {
                  toast.error((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {noun} 삭제
            </button>
          </div>
        )}
      </Card>

      {editing && perm.canManage && <SettingsCard m={m} busy={busy} act={act} onDone={() => setEditing(false)} />}

      {m.status === 'OPEN' && <RosterCard m={m} busy={busy} act={act} />}
      {m.status === 'OPEN' && !m.parent && me?.role === 'ADMIN' && <AddMemberCard m={m} busy={busy} act={act} />}
      {!party && m.status === 'OPEN' && perm.canManage && m.teamMode === 'AUTO' && <AutoTeams m={m} busy={busy} act={act} />}
      {!party && m.status === 'OPEN' && perm.canManage && m.teamMode === 'RELAY' && <CaptainSetup m={m} busy={busy} act={act} />}
      {m.status === 'DRAFTING' && <DraftBoard m={m} busy={busy} act={act} myId={me?.id} />}
      {tourney && !m.parent && (m.status === 'LOCKED' || m.status === 'COMPLETED') && <Bracket m={m} />}
      {multi && !tourney && (m.status === 'LOCKED' || m.status === 'COMPLETED') && <GamesList m={m} />}
      {!party && !multi && m.status === 'LOCKED' && !m.seriesChild && <LockedSection m={m} busy={busy} act={act} isAdmin={me?.role === 'ADMIN'} />}
      {!party && !multi && m.status === 'COMPLETED' && <CompletedSection m={m} isAdmin={me?.role === 'ADMIN'} act={act} busy={busy} />}
    </div>
  );
}

/** 관리자: 멤버를 검색해 방에 바로 넣기 */
function AddMemberCard({ m, busy, act }: { m: any; busy: boolean; act: Act }) {
  const [q, setQ] = useState('');
  const [members, setMembers] = useState<any[] | null>(null);
  const norm = (v: string) => (v || '').replace(/\s+/g, '').toLowerCase();
  const nq = norm(q);
  const inRoom = new Set([...m.joined, ...m.waiting].map((p: any) => String(p.userId)));
  const found = nq && members ? members.filter((u) => !inRoom.has(String(u.id)) && norm(u.riotId || u.nickname).includes(nq)).slice(0, 8) : [];
  return (
    <Card title="멤버 추가">
      <input
        className="search"
        placeholder="라이엇 ID로 찾기"
        value={q}
        onFocus={() => !members && get('/members').then(setMembers, () => setMembers([]))}
        onChange={(e) => setQ(e.target.value)}
      />
      {found.length > 0 && (
        <div className="list" style={{ marginTop: 8 }}>
          {found.map((u) => (
            <div key={u.id} className="item add-row">
              {u.profileIcon ? <img className="avatar" src={u.profileIcon} alt="" style={{ width: 32, height: 32, borderRadius: 10 }} /> : <div className="avatar" style={{ width: 32, height: 32, borderRadius: 10, fontSize: 13 }}>{u.nickname.slice(0, 1)}</div>}
              <div className="item-main">
                <span className="item-title ellipsis">{u.nickname}</span>
              </div>
              <button
                className="btn small primary"
                disabled={busy}
                onClick={() => act(() => post(`/admin/matches/${m.id}/members`, { userId: String(u.id) }), m.joined.length >= m.capacity ? `${u.nickname}님을 대기자로 넣었어요` : `${u.nickname}님을 넣었어요`)}
              >
                추가
              </button>
            </div>
          ))}
        </div>
      )}
      {nq && members && !found.length && <p className="muted small" style={{ margin: '8px 0 0' }}>찾는 멤버가 없어요.</p>}
    </Card>
  );
}

/** 자동 배정 팀 나누기 화면 (방에서 '자동으로 팀 나누기'를 누르면 이리로 온다) */
export function AutoTeamsPage() {
  const { id } = useParams();
  const toast = useToast();
  const navigate = useNavigate();
  const { data: m, error, loading, reload, setData } = useFetch<any>(`/matches/${id}`);
  const [busy, setBusy] = useState(false);
  const act: Act = async (fn, ok) => {
    setBusy(true);
    try {
      const r = await fn();
      if (r && r.id && r.status) setData(r);
      else if (!r || (!r.proposals && !r.preview)) await reload();
      if (r?.codeError) toast.error(`팀은 확정했지만 대회 코드를 만들지 못했어요: ${r.codeError}`);
      else if (ok) toast.success(ok);
      return r;
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  // 팀을 확정하면 방 화면으로 돌아간다
  useEffect(() => {
    if (m && m.status !== 'OPEN') navigate(`/matches/${id}`, { replace: true });
  }, [m?.status, id, navigate]);
  if (loading && !m) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  if (!m) return null;
  return (
    <div className="stack">
      <Link to={`/matches/${m.id}`} className="small">‹ {m.title}</Link>
      <AutoTeams m={m} busy={busy} act={act} page />
    </div>
  );
}

function toLocalInput(v: string) {
  const d = new Date(v);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 방 설정 (방장·관리자). 인원·방식·픽 방식은 참가 신청 중에만 */
function SettingsCard({ m, busy, act, onDone }: { m: any; busy: boolean; act: Act; onDone: () => void }) {
  const party = m.kind === 'PARTY';
  const [f, setF] = useState({ title: m.title, scheduledAt: toLocalInput(m.scheduledAt), startWhenFull: !!m.startWhenFull, memo: m.memo || '', capacity: m.capacity, teamMode: m.teamMode, pickType: m.pickType, mapType: m.mapType || 'SUMMONERS_RIFT' });
  const open = m.status === 'OPEN';
  async function save() {
    const body: any = { title: f.title, startWhenFull: f.startWhenFull, memo: f.memo };
    if (!f.startWhenFull) body.scheduledAt = new Date(f.scheduledAt).toISOString();
    if (party) {
      if (open) body.mapType = f.mapType;
    } else if (open) Object.assign(body, { capacity: Number(f.capacity), teamMode: f.teamMode, pickType: f.pickType, mapType: f.mapType });
    const structural = open && (Number(f.capacity) !== m.capacity || f.teamMode !== m.teamMode);
    if (structural && !await askConfirm('인원이나 팀 방식을 바꾸면 짜 둔 팀과 팀장이 지워져요. 바꿀까요?')) return;
    const r = await act(() => patch(`/matches/${m.id}`, body), '방 설정을 바꿨어요');
    if (r) onDone();
  }
  return (
    <Card title="방 설정">
      <div className="form">
        <label>
          제목
          <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </label>
        {party ? (
          <div className="form-grid">
            <StartField value={f.scheduledAt} asap={f.startWhenFull} onChange={(v) => setF({ ...f, ...v })} />
            <label>
              종류
              <select value={f.mapType} disabled={!open} onChange={(e) => setF({ ...f, mapType: e.target.value })}>
                <option value="SUMMONERS_RIFT">자유랭크 5인</option>
                <option value="HOWLING_ABYSS">칼바람 5인</option>
              </select>
            </label>
          </div>
        ) : (
        <div className="form-grid">
          <StartField value={f.scheduledAt} asap={f.startWhenFull} onChange={(v) => setF({ ...f, ...v })} />
          <label>
            인원
            <select value={f.capacity} disabled={!open} onChange={(e) => setF({ ...f, capacity: Number(e.target.value) })}>
              {(m.kind === 'TOURNAMENT' ? [20, 40] : [10, 20, 30]).map((c) => (
                <option key={c} value={c}>
                  {c}명 · {c / 5}팀
                </option>
              ))}
            </select>
          </label>
          <label>
            팀 나누기
            <select value={f.teamMode} disabled={!open} onChange={(e) => setF({ ...f, teamMode: e.target.value })}>
              <option value="AUTO">자동 배정</option>
              <option value="RELAY">릴레이 뽑기</option>
            </select>
          </label>
          <label>
            맵
            <select value={f.mapType} disabled={!open} onChange={(e) => setF({ ...f, mapType: e.target.value })}>
              {Object.entries(MAP_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label>
            픽 방식
            <select value={f.pickType} disabled={!open} onChange={(e) => setF({ ...f, pickType: e.target.value })}>
              {Object.entries(PICK_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
        )}
        <label>
          메모
          <input value={f.memo} onChange={(e) => setF({ ...f, memo: e.target.value })} />
        </label>
        <button className="btn primary block" disabled={busy} onClick={save}>
          저장
        </button>
      </div>
    </Card>
  );
}

function TeamsView({ m, showResult }: { m: any; showResult?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="teams">
      {(['BLUE', 'RED'] as const).map((team) => {
        const guests = showResult ? (m.guests || []).filter((g: any) => g.team === team).map((g: any) => ({ ...g, guest: true, userId: `guest-${g.riotId}`, nickname: g.riotId })) : [];
        const list = [...m.joined.filter((p: any) => p.team === team), ...guests].sort((a: any, b: any) => LANES.indexOf(a.position) - LANES.indexOf(b.position));
        const won = m.winnerTeam === team;
        return (
          <div key={team} className={`team team-${team.toLowerCase()}`}>
            <div className="team-head">
              <span className="team-name">
                {team === 'BLUE' ? '블루' : '레드'} {showResult && (won ? '승리' : '패배')}
              </span>
              <span className="small">{RATING_SHORT} 합 <b>{team === 'BLUE' ? m.blueMmrSum : m.redMmrSum}</b></span>
            </div>
            {list.map((p: any) => (
              <div key={p.userId} className="team-row">
                <div className="slot" onClick={() => !p.guest && showResult && m.riotMatchId && setOpen(open === p.userId ? null : p.userId)} style={{ cursor: showResult && m.riotMatchId ? 'pointer' : 'default' }}>
                  <span className="lane"><Pos p={p.position} /></span>
                  {showResult && <Champ c={p.champion} size={30} />}
                  <span className="grow col">
                    {p.guest ? (
                      <span className="ellipsis small" style={{ fontWeight: 700 }}>{p.nickname}</span>
                    ) : (
                      <Link to={`/members/${p.userId}`} className="ellipsis small" style={{ color: 'var(--text)', fontWeight: 700 }} onClick={(e) => e.stopPropagation()}>
                        {p.nickname}
                      </Link>
                    )}
                    <span className="tiny muted">
                      {showResult && p.kills !== null ? kdaText(p.kills, p.deaths, p.assists) : `${POSITION_LABEL[p.mainPosition]} / ${POSITION_LABEL[p.subPosition]}`}
                      {showResult && m.riotMatchId ? ' · 자세히' : ''}
                    </span>
                  </span>
                  {p.guest ? (
                    <span className="badge">게스트</span>
                  ) : (
                    <span className="col" style={{ alignItems: 'flex-end' }}>
                      <b className="small">{p.mmr}</b>
                      {showResult && <Delta v={p.mmrDelta} />}
                    </span>
                  )}
                </div>
                {open === p.userId && <BuildDetail matchId={m.id} userId={p.userId} />}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function LockedSection({ m, busy, act, isAdmin }: { m: any; busy: boolean; act: Act; isAdmin: boolean }) {
  const toast = useToast();
  const t = m.tournament;
  // 3판 2선: 10명 내전은 1·2·3경기 리플레이를 따로 넣고 한 번에 반영한다 (1경기 = 이 방)
  const series = !m.seriesChild && m.kind === 'SCRIM' && m.capacity <= 10;
  const [tab, setTab] = useState(1);
  const [previews, setPreviews] = useState<Record<number, any>>({});
  const [fixes, setFixes] = useState<Record<number, Record<string, string>>>({});
  const staged = (n: number) => (n === 1 ? !!m.replayUploadedAt : !!m.games?.some((g: any) => g.gameNo === n && g.status === 'LOCKED' && g.replay));
  const stagedGames = [1, 2, 3].filter((n) => n === 1 || staged(n));
  const fix = fixes[tab] || {};
  const preview = previews[tab];

  // 올려 둔 경기 미리 보기를 조용히 불러온다
  useEffect(() => {
    if (!isAdmin) return;
    for (const n of [1, 2, 3]) {
      if (!staged(n)) continue;
      post(`/admin/matches/${m.id}/result/preview`, { game: n }).then((x) => setPreviews((p) => ({ ...p, [n]: x })), () => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.id, m.replayUploadedAt, m.games?.map((g: any) => `${g.id}:${g.replay}`).join(',')]);

  async function refresh(n = tab, positions = fixes[n] || {}) {
    const r = await act(() => post(`/admin/matches/${m.id}/result/preview`, { positions, game: n }).then((x) => ({ preview: x })));
    if (!r?.preview) return;
    setPreviews((p) => ({ ...p, [n]: r.preview }));
    if (!r.preview.rows) toast.info(r.preview.reason);
    else if (r.preview.problems?.length) toast.error(r.preview.problems.join(' / '));
    else toast.success('결과를 불러왔어요. 확인하고 반영해 주세요');
  }

  async function uploadReplay(f: File, n = tab) {
    const r = await act(() => upload(`/admin/matches/${m.id}/result/replay`, f, { game: String(n) }).then((x) => ({ preview: x })));
    if (!r?.preview) return;
    setFixes((p) => ({ ...p, [n]: {} }));
    setPreviews((p) => ({ ...p, [n]: r.preview }));
    if (r.preview.problems?.length) toast.error(r.preview.problems.join(' / '));
    else toast.success('리플레이를 읽었어요. 확인하고 반영해 주세요');
  }

  async function removeGame(n: number) {
    if (!(await askConfirm(`${n}경기 리플레이를 뺄까요?`))) return;
    const r = await act(() => post(`/admin/matches/${m.id}/result/replay/remove`, { game: n }), `${n}경기 리플레이를 뺐어요`);
    if (r) setPreviews((p) => ({ ...p, [n]: undefined }));
  }

  const allReady = stagedGames.every((n) => previews[n]?.ready);
  const applyAll = async () => {
    const count = stagedGames.length;
    const msg = count > 1 ? `${count}경기 결과를 반영할까요? 경기마다 ${RATING}과 전적이 바뀌어요.` : `이 결과를 반영할까요? ${previews[1]?.rows?.length ?? 0}명의 ${RATING}과 전적이 바뀌어요.`;
    if (!(await askConfirm(msg))) return;
    const games: Record<string, Record<string, string>> = {};
    for (const n of stagedGames) if (n > 1) games[String(n)] = fixes[n] || {};
    await act(() => post(`/admin/matches/${m.id}/result/apply`, { positions: fixes[1] || {}, games }), '결과를 반영했어요');
  };

  return (
    <>
      <Card
        title="확정된 팀"
        right={
          m.permissions.canManage && (
            <button className="btn small" disabled={busy} onClick={async () => (await askConfirm('팀은 그대로 두고 블루·레드 진영만 바꿀까요?')) && act(() => post(`/matches/${m.id}/swap-sides`), '블루·레드를 바꿨어요')}>
              진영 바꾸기
            </button>
          )
        }
      >
        <TeamsView m={m} />
      </Card>
      <Card title="대회 코드">
        {t.mode === 'disabled' ? (
          <p className="muted small" style={{ margin: 0 }}>
            라이엇 운영 키 승인 전이라 대회 코드 없이 팀만 확정했어요. 경기는 평소처럼 사용자 설정 게임으로 하면 되고, 결과는 리플레이 파일로 올려요.
          </p>
        ) : m.tournamentCode ? (
          <>
            <div className="code-box">
              <code>{m.tournamentCode}</code>
              {m.tournamentCode !== '참가자에게만 보여요' && (
                <button
                  className="btn small soft"
                  onClick={() => navigator.clipboard.writeText(m.tournamentCode).then(() => toast.success('대회 코드를 복사했어요'), () => toast.error('복사하지 못했어요. 길게 눌러 복사해 주세요'))}
                >
                  <Icon name="copy" size={15} /> 복사
                </button>
              )}
            </div>
            <p className="muted small">
              롤 클라이언트 → 플레이 → 토너먼트 코드 입력에 넣으면 참가자 10명만 들어가는 방이 열려요.
              {t.mode === 'stub' && ' (지금은 시험용 코드라 실제 방은 열리지 않아요)'}
            </p>
          </>
        ) : (
          <p className="muted small">아직 대회 코드가 없어요.</p>
        )}
        {m.permissions.canManage && t.canIssueCodes && (
          <button className="btn small" disabled={busy} onClick={() => act(() => post(`/matches/${m.id}/code`), '대회 코드를 새로 만들었어요')}>
            {m.tournamentCode ? '코드 다시 만들기' : '코드 만들기'}
          </button>
        )}
        {m.resultReadyAt && <div className="notice" style={{ marginTop: 8 }}>경기 종료 알림이 왔어요 ({dateTime(m.resultReadyAt)}). 관리자가 결과를 불러오면 돼요.</div>}
      </Card>

      {isAdmin && (
        <Card title="결과 불러오기">
          {series && (
            <div className="seg" style={{ marginBottom: 10 }}>
              {[1, 2, 3].map((n) => (
                <button key={n} className={tab === n ? 'active' : ''} onClick={() => setTab(n)}>
                  {n}경기
                </button>
              ))}
            </div>
          )}
          <label className={`btn primary block${busy ? ' disabled' : ''}`}>
            <Icon name="upload" size={16} /> {series ? `${tab}경기 ` : ''}리플레이 파일 올리기
            <input
              type="file"
              accept=".rofl"
              hidden
              disabled={busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) uploadReplay(f);
              }}
            />
          </label>
          {tab === 1 && t.canFetchResults && (
            <button className="btn block" style={{ marginTop: 8 }} disabled={busy} onClick={() => refresh(1)}>
              <Icon name="refresh" size={16} /> 대회 코드 결과 새로고침
            </button>
          )}
          {tab > 1 && staged(tab) && (
            <button className="btn block" style={{ marginTop: 8 }} disabled={busy} onClick={() => removeGame(tab)}>
              {tab}경기 리플레이 빼기
            </button>
          )}
          {preview?.rows && (
            <>
              <div className="balance-line">
                {preview.winnerTeam ? <b className={preview.winnerTeam === 'BLUE' ? 'blue' : 'red'}>{preview.winnerTeam === 'BLUE' ? '블루 승리' : '레드 승리'}</b> : '승리 팀을 알 수 없어요'}
              </div>
              {preview.problems?.length > 0 && <div className="error">{preview.problems.join(' / ')}</div>}
              {preview.notices?.length > 0 && <div className="notice">{preview.notices.join(' / ')}</div>}
              <div>
                {preview.rows.map((r: any) => (
                  <div key={r.userId} className={`pv-row${r.positionMismatch ? ' warn' : ''}`}>
                    <Champ c={r.champion} size={34} />
                    <div className="grow col">
                      <b className={`small ellipsis ${r.team === 'BLUE' ? 'blue' : 'red'}`}>{r.nickname}</b>
                      <span className="tiny muted">
                        {kdaText(r.kills, r.deaths, r.assists)} · 실제 {POSITION_LABEL[r.riotPosition] || '-'}
                      </span>
                    </div>
                    <select value={fix[r.userId] || r.position || ''} onChange={(e) => setFixes((p) => ({ ...p, [tab]: { ...fix, [r.userId]: e.target.value } }))}>
                      {LANES.map((l) => <option key={l} value={l}>{POSITION_LABEL[l]}</option>)}
                    </select>
                    <Delta v={r.delta} />
                  </div>
                ))}
              </div>
              <p className="muted tiny">노란 줄은 배정한 포지션과 실제 경기 포지션이 달라요. 수정했으면 다시 계산을 눌러 주세요.</p>
              <div className="btn-row">
                <button className="btn" disabled={busy} onClick={() => refresh(tab, fix)}>다시 계산</button>
              </div>
            </>
          )}
          {previews[1]?.rows && (
            <button className="btn primary block" style={{ marginTop: 10 }} disabled={busy || !allReady} onClick={applyAll}>
              {series && stagedGames.length > 1 ? `${stagedGames.length}경기 결과 반영` : '결과 반영'}
            </button>
          )}
        </Card>
      )}
    </>
  );
}

function CompletedSection({ m, isAdmin, act, busy }: { m: any; isAdmin: boolean; act: Act; busy: boolean }) {
  const [riot, setRiot] = useState<any>(null);
  const [riotErr, setRiotErr] = useState<string | null>(null);
  const [edit, setEdit] = useState(false);
  const [winner, setWinner] = useState(m.winnerTeam);
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!m.riotMatchId && !m.replayUploadedAt) return;
    get(`/matches/${m.id}/riot`).then(setRiot, (e) => setRiotErr(e.message));
  }, [m.id, m.riotMatchId, m.replayUploadedAt]);

  return (
    <>
      {m.series?.length > 1 && (
        <div className="seg">
          {m.series.map((g: any) => (
            <Link key={g.id} to={`/matches/${g.id}`} className={g.id === m.id ? 'active' : ''}>
              {g.gameNo}경기
            </Link>
          ))}
        </div>
      )}
      <Card title={<>결과 <span className={m.winnerTeam === 'BLUE' ? 'blue' : 'red'}>{m.winnerTeam === 'BLUE' ? '블루 승리' : '레드 승리'}</span></>}>
        {riot?.available ? <Scoreboard r={riot} m={m} /> : (m.riotMatchId || m.replayUploadedAt) && !riot && !riotErr ? <Loading /> : <TeamsView m={m} showResult />}
        {isAdmin && (
          <div style={{ marginTop: 10 }}>
            {!edit ? (
              <button className="expand-btn" onClick={() => setEdit(true)}>결과 수정 (관리자)</button>
            ) : (
              <div className="form">
                <select value={winner} onChange={(e) => setWinner(e.target.value)}>
                  <option value="BLUE">블루 승리</option>
                  <option value="RED">레드 승리</option>
                </select>
                <input placeholder="수정 사유 (필수)" value={reason} onChange={(e) => setReason(e.target.value)} />
                <div className="btn-row">
                  <button className="btn" onClick={() => setEdit(false)}>취소</button>
                  <button className="btn danger" disabled={busy || !reason} onClick={() => act(() => put(`/admin/matches/${m.id}/result`, { winnerTeam: winner, reason }), '결과를 수정했어요')}>
                    수정 반영
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

    </>
  );
}

