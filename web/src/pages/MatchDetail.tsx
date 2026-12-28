import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { get, post, put } from '../api';
import { useAuth } from '../auth';
import { useToast } from '../toast';
import { useFetch } from '../hooks';
import BuildDetail from '../components/BuildDetail';
import { Bar, Card, Champ, Delta, Empty, ErrorBox, Icon, Loading, Pos, StatusBadge, TierBadge } from '../components/ui';
import { dateTime, duration, LANES, POSITION_LABEL, STATUS_LABEL, RATING, RATING_SHORT } from '../format';
import { PICK_LABEL } from './Matches';

interface Slot {
  userId: string;
  team: 'BLUE' | 'RED';
  position: string;
}
type Act = (fn: () => Promise<any>, ok?: string) => Promise<any>;

export default function MatchDetailPage() {
  const { id } = useParams();
  const { me } = useAuth();
  const toast = useToast();
  const { data: m, error, loading, reload, setData } = useFetch<any>(`/matches/${id}`);
  const [busy, setBusy] = useState(false);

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

  return (
    <div className="stack">
      <Link to="/matches" className="small">‹ 내전 목록</Link>
      <Card>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <StatusBadge status={m.status} label={STATUS_LABEL[m.status]} />
          <span className="muted small">{dateTime(m.scheduledAt)}</span>
        </div>
        <h2 style={{ margin: '8px 0 4px' }}>{m.title}</h2>
        <div className="meta">
          <span>만든 사람 {m.createdBy.nickname}</span>
          <span>{PICK_LABEL[m.pickType] || m.pickType}</span>
        </div>
        {m.memo && <p className="memo">{m.memo}</p>}
        {m.status === 'OPEN' && (
          <div className="fill-line" style={{ marginTop: 10 }}>
            <Bar value={m.joined.length} max={10} tone="primary" />
            <span>
              {m.joined.length}/10{m.waiting.length ? ` · 대기 ${m.waiting.length}` : ''}
            </span>
          </div>
        )}
        {(perm.canJoin || perm.canLeave) && (
          <div className="btn-row" style={{ marginTop: 12 }}>
            {perm.canJoin && (
              <button className="btn primary" disabled={busy} onClick={() => act(() => post(`/matches/${id}/join`), m.joined.length >= 10 ? '대기자로 신청했어요' : '참가 신청했어요')}>
                {m.joined.length >= 10 ? '대기 신청' : '참가 신청'}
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
        {perm.canManage && (m.status === 'OPEN' || m.status === 'LOCKED') && (
          <details style={{ marginTop: 8 }}>
            <summary>관리 메뉴</summary>
            <div className="btn-row" style={{ marginTop: 6 }}>
              {m.status === 'LOCKED' && (
                <button className="btn small" disabled={busy} onClick={() => confirm('팀 확정을 풀까요? 대회 코드도 다시 만들어야 해요.') && act(() => post(`/matches/${id}/unlock`), '팀 확정을 풀었어요')}>
                  팀 확정 풀기
                </button>
              )}
              <button className="btn small danger" disabled={busy} onClick={() => confirm('이 내전을 취소할까요?') && act(() => post(`/matches/${id}/cancel`), '내전을 취소했어요')}>
                내전 취소
              </button>
            </div>
          </details>
        )}
      </Card>

      {m.status === 'OPEN' && <OpenSection m={m} busy={busy} act={act} />}
      {m.status === 'LOCKED' && <LockedSection m={m} busy={busy} act={act} isAdmin={me?.role === 'ADMIN'} />}
      {m.status === 'COMPLETED' && <CompletedSection m={m} isAdmin={me?.role === 'ADMIN'} act={act} busy={busy} />}
    </div>
  );
}

function PlayerItem({ p, end }: { p: any; end?: React.ReactNode }) {
  return (
    <div className="item">
      <div className="item-main">
        <Link to={`/members/${p.userId}`} className="item-title" style={{ color: 'var(--text)' }}>
          {p.nickname}
        </Link>
        <span className="item-sub">
          <Pos p={p.mainPosition} /> <Pos p={p.subPosition} dim /> <TierBadge tier={p.soloTier} rank={p.soloRank} />
          {p.games < 10 && <span className="tiny">내전 {p.games}판</span>}
        </span>
      </div>
      <div className="item-end">
        <span className="mmr">{p.mmr}</span>
        {end}
      </div>
    </div>
  );
}

function OpenSection({ m, busy, act }: { m: any; busy: boolean; act: Act }) {
  const toast = useToast();
  const perm = m.permissions;
  const full = m.joined.length === 10;
  const savedSlots: Slot[] = m.joined.filter((p: any) => p.team && p.position).map((p: any) => ({ userId: p.userId, team: p.team, position: p.position }));
  const [slots, setSlots] = useState<Slot[] | null>(savedSlots.length === 10 ? savedSlots : null);
  const [proposals, setProposals] = useState<any[] | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const byId = useMemo(() => new Map<string, any>(m.joined.map((p: any) => [p.userId, p])), [m]);

  useEffect(() => {
    if (savedSlots.length !== 10) setSlots(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.joined.length]);

  function applyProposal(pr: any, i: number) {
    setSlots([
      ...pr.blue.map((s: any) => ({ userId: s.userId, team: 'BLUE' as const, position: s.position })),
      ...pr.red.map((s: any) => ({ userId: s.userId, team: 'RED' as const, position: s.position })),
    ]);
    setChosen(i);
    setSelected(null);
  }
  async function loadProposals() {
    const r = await act(() => get(`/matches/${m.id}/balance`).then((x) => ({ proposals: x })));
    if (r?.proposals) {
      setProposals(r.proposals);
      applyProposal(r.proposals[0], 0);
      toast.info('가장 균형 잡힌 조합을 골라 뒀어요');
    }
  }
  function clickSlot(userId: string) {
    if (!slots) return;
    if (!selected) return setSelected(userId);
    if (selected === userId) return setSelected(null);
    const a = slots.find((s) => s.userId === selected)!;
    const b = slots.find((s) => s.userId === userId)!;
    setSlots(slots.map((s) => (s.userId === a.userId ? { ...s, team: b.team, position: b.position } : s.userId === b.userId ? { ...s, team: a.team, position: a.position } : s)));
    setSelected(null);
    setChosen(null);
  }
  const sum = (t: string) => (slots || []).filter((s) => s.team === t).reduce((acc, s) => acc + (byId.get(s.userId)?.mmr || 0), 0);
  const penalty = (s: Slot) => {
    const p = byId.get(s.userId);
    if (!p || p.mainPosition === s.position || p.mainPosition === 'FILL') return 0;
    if (p.subPosition === s.position || p.subPosition === 'FILL') return 1;
    return 2;
  };

  return (
    <>
      <Card title={`참가자 ${m.joined.length}/10`}>
        {m.joined.length ? (
          <div className="list">
            {m.joined.map((p: any) => (
              <PlayerItem
                key={p.userId}
                p={p}
                end={perm.canManage && <button className="expand-btn" disabled={busy} onClick={() => confirm(`${p.nickname} 회원을 뺄까요?`) && act(() => post(`/matches/${m.id}/kick/${p.userId}`), '참가자에서 뺐어요')}>빼기</button>}
              />
            ))}
          </div>
        ) : (
          <Empty>아직 신청한 회원이 없어요.</Empty>
        )}
        {m.waiting.length > 0 && (
          <>
            <h4>대기자</h4>
            <div className="list">
              {m.waiting.map((p: any, i: number) => <PlayerItem key={p.userId} p={p} end={<span className="tiny muted">대기 {i + 1}번</span>} />)}
            </div>
          </>
        )}
      </Card>

      {perm.canManage && (
        <Card title="팀 나누기">
          {!full ? (
            <Empty>참가자가 10명이 되면 팀을 나눌 수 있어요.</Empty>
          ) : (
            <>
              <button className="btn soft block" disabled={busy} onClick={loadProposals}>
                <Icon name="refresh" size={16} /> {proposals ? '추천 다시 받기' : `${RATING}·포지션으로 팀 추천 받기`}
              </button>
              {proposals && (
                <div className="chips" style={{ marginTop: 10 }}>
                  {proposals.map((pr, i) => (
                    <button key={i} className={`proposal${chosen === i ? ' active' : ''}`} onClick={() => applyProposal(pr, i)}>
                      <b className="small">추천 {i + 1}</b>
                      <div className="tiny muted">
                        {RATING_SHORT} 차이 {pr.mmrDiff} · 포지션 벌점 {pr.bluePenalty + pr.redPenalty}
                      </div>
                    </button>
                  ))}
                </div>
              )}
              {slots && (
                <>
                  <p className="muted small">두 명을 차례로 누르면 자리를 맞바꿔요. 노란 줄은 부 포지션, 빨간 줄은 주·부 포지션이 아닌 자리예요.</p>
                  <div className="teams">
                    {(['BLUE', 'RED'] as const).map((team) => (
                      <div key={team} className={`team team-${team.toLowerCase()}`}>
                        <div className="team-head">
                          <span className="team-name">{team === 'BLUE' ? '블루' : '레드'}</span>
                          <span className="small">{RATING_SHORT} 합 <b>{sum(team)}</b></span>
                        </div>
                        {LANES.map((lane) => {
                          const s = slots.find((x) => x.team === team && x.position === lane);
                          const p = s && byId.get(s.userId);
                          if (!s || !p) return <div key={lane} className="slot empty">{POSITION_LABEL[lane]}</div>;
                          return (
                            <button key={lane} className={`slot ${selected === s.userId ? 'selected' : ''} pen-${penalty(s)}`} onClick={() => clickSlot(s.userId)}>
                              <span className="lane"><Pos p={lane} /></span>
                              <span className="grow col">
                                <b className="ellipsis small">{p.nickname}</b>
                                <span className="tiny muted">
                                  {POSITION_LABEL[p.mainPosition]} / {POSITION_LABEL[p.subPosition]}
                                </span>
                              </span>
                              <b className="small">{p.mmr}</b>
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                  <div className="balance-line">
                    {RATING_SHORT} 합 차이 <b>{Math.abs(sum('BLUE') - sum('RED'))}</b>
                  </div>
                  <div className="btn-row">
                    <button className="btn" disabled={busy} onClick={() => act(() => put(`/matches/${m.id}/teams`, { slots }), '팀을 저장했어요')}>
                      저장
                    </button>
                    <button
                      className="btn primary"
                      disabled={busy}
                      onClick={() => confirm(`이 팀으로 확정할까요? 지금 ${RATING}으로 계산하고 참가 신청이 마감돼요.`) && act(() => post(`/matches/${m.id}/lock`, { slots }), '팀을 확정했어요')}
                    >
                      팀 확정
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

  return (
    <>
      <Card title="확정된 팀">
        <TeamsView m={m} />
      </Card>
      <Card title="대회 코드">
        {t.mode === 'disabled' ? (
          <p className="muted small" style={{ margin: 0 }}>
            라이엇 운영 키 승인 전이라 대회 코드 없이 팀만 확정했어요. 경기는 평소처럼 사용자 설정 게임으로 하면 되고, 결과는 운영 키 승인 뒤 대회 코드로 가져와요.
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
          {!t.canFetchResults ? (
            <p className="muted small" style={{ margin: 0 }}>운영 키 승인 뒤에 열려요. 그때는 이 버튼 하나로 승패·챔피언·KDA를 가져와요.</p>
          ) : (
            <>
              <button className="btn primary block" disabled={busy} onClick={() => refresh()}>
                <Icon name="refresh" size={16} /> 결과 새로고침
              </button>
              {preview?.rows && (
                <>
                  <div className="balance-line">
                    {preview.winnerTeam ? <b className={preview.winnerTeam === 'BLUE' ? 'blue' : 'red'}>{preview.winnerTeam === 'BLUE' ? '블루 승리' : '레드 승리'}</b> : '승리 팀을 알 수 없어요'}
                  </div>
                  {preview.problems?.length > 0 && <div className="error">{preview.problems.join(' / ')}</div>}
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
                      onClick={() => confirm(`이 결과를 반영할까요? 10명의 ${RATING}과 전적이 바뀌어요.`) && act(() => post(`/admin/matches/${m.id}/result/apply`, { positions: fix }), '결과를 반영했어요')}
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
    if (!m.riotMatchId) return;
    get(`/matches/${m.id}/riot`).then(setRiot, (e) => setRiotErr(e.message));
  }, [m.id, m.riotMatchId]);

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
      {m.riotMatchId && (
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
        <span>{duration(r.durationSec)}</span>
        <span>패치 {String(r.gameVersion || '').split('.').slice(0, 2).join('.')}</span>
      </div>
      {r.teams.map((t: any) => (
        <div key={t.teamId} className={`team team-${t.side.toLowerCase()}`}>
          <div className="team-head">
            <span className="team-name">
              {t.side === 'BLUE' ? '블루' : '레드'} {t.win ? '승리' : '패배'}
            </span>
            {t.bans.length > 0 && (
              <span className="mini-icons">
                <span className="tiny muted">밴</span>
                {t.bans.map((b: any, i: number) => <Champ key={i} c={b} size={18} />)}
              </span>
            )}
          </div>
          <div className="objectives" style={{ marginBottom: 6 }}>
            <span>킬 <b>{t.objectives.champion}</b></span>
            <span>포탑 <b>{t.objectives.tower}</b></span>
            <span>드래곤 <b>{t.objectives.dragon}</b></span>
            <span>바론 <b>{t.objectives.baron}</b></span>
            <span>전령 <b>{t.objectives.herald}</b></span>
            <span>유충 <b>{t.objectives.horde}</b></span>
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
      <p className="muted tiny">회원 줄을 누르면 아이템 순서, 스킬트리, 룬을 볼 수 있어요.</p>
    </div>
  );
}
