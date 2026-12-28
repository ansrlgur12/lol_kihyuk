import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { del, get, patch, post, put, upload } from '../api';
import { useAuth } from '../auth';
import { useToast } from '../toast';
import { useFetch } from '../hooks';
import BuildDetail from '../components/BuildDetail';
import { Bar, Card, Champ, Delta, Empty, ErrorBox, Icon, Loading, Pos, StatusBadge, TierBadge } from '../components/ui';
import { dateTime, duration, partyLabel, startText, LANES, POSITION_LABEL, STATUS_LABEL, RATING, RATING_SHORT } from '../format';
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
        <Link to={tourney ? '/tournaments' : '/matches'} className="small">{tourney ? '‹ 토너먼트 목록' : '‹ 내전 목록'}</Link>
      )}
      <Card>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          {party && m.status === 'OPEN' && m.joined.length >= m.capacity ? <span className="badge">모집 완료</span> : <StatusBadge status={m.status} label={STATUS_LABEL[m.status]} />}
          <span className="muted small">{startText(m)}</span>
        </div>
        <h2 style={{ margin: '8px 0 4px' }}>{m.title}</h2>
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
              <button className="btn primary" disabled={busy} onClick={() => act(() => post(`/matches/${id}/join`), m.joined.length >= m.capacity ? '대기자로 신청했어요' : '참가 신청했어요')}>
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
      {!party && m.status === 'OPEN' && perm.canManage && m.teamMode === 'AUTO' && <AutoTeams m={m} busy={busy} act={act} />}
      {!party && m.status === 'OPEN' && perm.canManage && m.teamMode === 'RELAY' && <CaptainSetup m={m} busy={busy} act={act} />}
      {m.status === 'DRAFTING' && <DraftBoard m={m} busy={busy} act={act} myId={me?.id} />}
      {tourney && !m.parent && (m.status === 'LOCKED' || m.status === 'COMPLETED') && <Bracket m={m} />}
      {multi && !tourney && (m.status === 'LOCKED' || m.status === 'COMPLETED') && <GamesList m={m} />}
      {!party && !multi && m.status === 'LOCKED' && <LockedSection m={m} busy={busy} act={act} isAdmin={me?.role === 'ADMIN'} />}
      {!party && !multi && m.status === 'COMPLETED' && <CompletedSection m={m} isAdmin={me?.role === 'ADMIN'} act={act} busy={busy} />}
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
        const list = m.joined.filter((p: any) => p.team === team).sort((a: any, b: any) => LANES.indexOf(a.position) - LANES.indexOf(b.position));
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
              <div key={p.userId}>
                <div className="slot" onClick={() => showResult && m.riotMatchId && setOpen(open === p.userId ? null : p.userId)} style={{ cursor: showResult && m.riotMatchId ? 'pointer' : 'default' }}>
                  <span className="lane"><Pos p={p.position} /></span>
                  {showResult && <Champ c={p.champion} size={30} />}
                  <span className="grow col">
                    <Link to={`/members/${p.userId}`} className="ellipsis small" style={{ color: 'var(--text)', fontWeight: 700 }} onClick={(e) => e.stopPropagation()}>
                      {p.nickname}
                    </Link>
                    <span className="tiny muted">
                      {showResult && p.kills !== null ? `${p.kills}/${p.deaths}/${p.assists}` : `${POSITION_LABEL[p.mainPosition]} / ${POSITION_LABEL[p.subPosition]}`}
                      {showResult && m.riotMatchId ? ' · 자세히' : ''}
                    </span>
                  </span>
                  <span className="col" style={{ alignItems: 'flex-end' }}>
                    <b className="small">{p.mmr}</b>
                    {showResult && <Delta v={p.mmrDelta} />}
                  </span>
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
  const [preview, setPreview] = useState<any>(null);
  const [fix, setFix] = useState<Record<string, string>>({});
  const t = m.tournament;

  async function refresh(positions = fix) {
    const r = await act(() => post(`/admin/matches/${m.id}/result/preview`, { positions }).then((x) => ({ preview: x })));
    if (!r?.preview) return;
    setPreview(r.preview);
    if (!r.preview.rows) toast.info(r.preview.reason);
    else if (r.preview.problems?.length) toast.error(r.preview.problems.join(' / '));
    else toast.success('결과를 불러왔어요. 확인하고 반영해 주세요');
  }

  async function uploadReplay(f: File) {
    const r = await act(() => upload(`/admin/matches/${m.id}/result/replay`, f).then((x) => ({ preview: x })));
    if (!r?.preview) return;
    setFix({});
    setPreview(r.preview);
    if (r.preview.problems?.length) toast.error(r.preview.problems.join(' / '));
    else toast.success('리플레이를 읽었어요. 확인하고 반영해 주세요');
  }

  return (
    <>
      <Card title="확정된 팀">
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
          {(
            <>
              <label className={`btn primary block${busy ? ' disabled' : ''}`}>
                <Icon name="upload" size={16} /> 리플레이 파일 올리기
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
              {t.canFetchResults && (
                <button className="btn block" style={{ marginTop: 8 }} disabled={busy} onClick={() => refresh()}>
                  <Icon name="refresh" size={16} /> 대회 코드 결과 새로고침
                </button>
              )}
              {m.replayUploadedAt && !preview && (
                <button className="btn block" style={{ marginTop: 8 }} disabled={busy} onClick={() => refresh()}>
                  올린 리플레이 결과 보기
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
                            {r.kills !== null ? `${r.kills}/${r.deaths}/${r.assists}` : '-'} · 실제 {POSITION_LABEL[r.riotPosition] || '-'}
                          </span>
                        </div>
                        <select value={fix[r.userId] || r.position || ''} onChange={(e) => setFix({ ...fix, [r.userId]: e.target.value })}>
                          {LANES.map((l) => <option key={l} value={l}>{POSITION_LABEL[l]}</option>)}
                        </select>
                        <Delta v={r.delta} />
                      </div>
                    ))}
                  </div>
                  <p className="muted tiny">노란 줄은 배정한 포지션과 실제 경기 포지션이 달라요. 고쳤으면 다시 계산을 눌러 주세요.</p>
                  <div className="btn-row">
                    <button className="btn" disabled={busy} onClick={() => refresh(fix)}>다시 계산</button>
                    <button
                      className="btn primary"
                      disabled={busy || !preview.ready}
                      onClick={async () => await askConfirm(`이 결과를 반영할까요? ${preview.rows.length}명의 ${RATING}과 전적이 바뀌어요.`) && act(() => post(`/admin/matches/${m.id}/result/apply`, { positions: fix }), '결과를 반영했어요')}
                    >
                      결과 반영
                    </button>
                  </div>
                </>
              )}
            </>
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
      <Card title={<>결과 <span className={m.winnerTeam === 'BLUE' ? 'blue' : 'red'}>{m.winnerTeam === 'BLUE' ? '블루 승리' : '레드 승리'}</span></>}>
        <TeamsView m={m} showResult />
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
                  <button className="btn danger" disabled={busy || !reason} onClick={() => act(() => put(`/admin/matches/${m.id}/result`, { winnerTeam: winner, reason }), '결과를 고쳤어요')}>
                    수정 반영
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </Card>
      {(m.riotMatchId || m.replayUploadedAt) && (
        <Card title="경기 기록">
          {riotErr ? <ErrorBox error={riotErr} /> : !riot ? <Loading /> : !riot.available ? <Empty>{riot.reason}</Empty> : <RiotMatch r={riot} matchId={m.id} />}
        </Card>
      )}
    </>
  );
}

function RiotMatch({ r, matchId }: { r: any; matchId: string }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="stack">
      <div className="meta">
        {r.durationSec ? <span>{duration(r.durationSec)}</span> : null}
        <span>패치 {String(r.gameVersion || '').split('.').slice(0, 2).join('.')}</span>
      </div>
      {r.teams.map((t: any) => (
        <div key={t.teamId} className={`team team-${t.side.toLowerCase()}`}>
          <div className="team-head">
            <span className="team-name">
              {t.side === 'BLUE' ? '블루' : '레드'} {t.win ? '승리' : '패배'}
            </span>
            {t.bans?.length > 0 && (
              <span className="mini-icons">
                <span className="tiny muted">밴</span>
                {t.bans.map((b: any, i: number) => <Champ key={i} c={b} size={18} />)}
              </span>
            )}
          </div>
          <div className="objectives" style={{ marginBottom: 6 }}>
            {(
              [
                ['킬', t.objectives.champion],
                ['포탑', t.objectives.tower],
                ['드래곤', t.objectives.dragon],
                ['바론', t.objectives.baron],
                ['전령', t.objectives.herald],
                ['유충', t.objectives.horde],
              ] as [string, number | null][]
            )
              .filter(([, v]) => v !== null && v !== undefined)
              .map(([k, v]) => (
                <span key={k}>
                  {k} <b>{v}</b>
                </span>
              ))}
          </div>
          {r.players
            .filter((p: any) => p.teamId === t.teamId)
            .map((p: any, i: number) => (
              <div key={i}>
                <div className="slot" style={{ cursor: p.memberId ? 'pointer' : 'default' }} onClick={() => p.memberId && setOpen(open === p.memberId ? null : p.memberId)}>
                  <Champ c={p.champion} size={34} />
                  <span className="grow col">
                    <b className="small ellipsis">{p.nickname || p.riotId}</b>
                    <span className="tiny muted">
                      {p.kills}/{p.deaths}/{p.assists} · CS {p.cs} · 피해 {p.damage?.toLocaleString()}
                      {p.damagePerMin != null && <> · 분당 {p.damagePerMin.toLocaleString()}</>}
                    </span>
                    <Bar value={p.damageShare} tone={t.side === 'BLUE' ? 'blue' : 'red'} />
                  </span>
                  <div className="items" style={{ maxWidth: 96, justifyContent: 'flex-end' }}>
                    {p.items?.slice(0, 6).map((src: string, j: number) => <img key={j} src={src} alt="" width={15} height={15} />)}
                  </div>
                </div>
                {open === p.memberId && p.memberId && <BuildDetail matchId={matchId} userId={p.memberId} />}
              </div>
            ))}
        </div>
      ))}
      <p className="muted tiny">{r.source === 'REPLAY' ? '회원 줄을 누르면 룬과 상세 기록을 볼 수 있어요.' : '회원 줄을 누르면 아이템 순서, 스킬트리, 룬을 볼 수 있어요.'}</p>
    </div>
  );
}
