import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { get, post, put } from '../api';
import { useAuth } from '../auth';
import { useFetch } from '../hooks';
import { Bar, Card, Champ, Delta, ErrorBox, Loading, Pos, TierBadge } from '../components/ui';
import { dateTime, duration, LANES, POSITION_LABEL, STATUS_LABEL } from '../format';

interface Slot {
  userId: string;
  team: 'BLUE' | 'RED';
  position: string;
}

const PICK_LABEL: Record<string, string> = {
  TOURNAMENT_DRAFT: '토너먼트 드래프트',
  DRAFT_MODE: '드래프트',
  BLIND_PICK: '블라인드 픽',
  ALL_RANDOM: '무작위',
};

export default function MatchDetailPage() {
  const { id } = useParams();
  const { me } = useAuth();
  const { data: m, error, loading, reload, setData } = useFetch<any>(`/matches/${id}`);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(fn: () => Promise<any>, ok?: string) {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const r = await fn();
      if (r && r.id && r.status) setData(r);
      else await reload();
      if (r?.codeError) setErr(`팀은 확정했지만 대회 코드를 만들지 못했어요: ${r.codeError}`);
      else if (ok) setMsg(ok);
      return r;
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (loading && !m) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  if (!m) return null;
  const perm = m.permissions;

  return (
    <div className="stack">
      <Card
        title={
          <>
            {m.title} <span className={`badge st-${m.status.toLowerCase()}`}>{STATUS_LABEL[m.status]}</span>
          </>
        }
        right={<Link to="/matches">목록</Link>}
      >
        <div className="meta">
          <span>{dateTime(m.scheduledAt)}</span>
          <span>만든 사람 {m.createdBy.nickname}</span>
          <span>픽 방식 {PICK_LABEL[m.pickType] || m.pickType}</span>
          <span>
            참가 {m.joined.length}/10{m.waiting.length ? ` · 대기 ${m.waiting.length}` : ''}
          </span>
        </div>
        {m.memo && <p className="memo">{m.memo}</p>}
        <div className="row">
          {perm.canJoin && (
            <button className="btn primary" disabled={busy} onClick={() => act(() => post(`/matches/${id}/join`), '참가 신청했어요')}>
              참가 신청
            </button>
          )}
          {perm.canLeave && (
            <button className="btn" disabled={busy} onClick={() => act(() => post(`/matches/${id}/leave`), '신청을 취소했어요')}>
              {m.me?.entryStatus === 'WAITING' ? '대기 취소' : '참가 취소'}
            </button>
          )}
          {m.me?.entryStatus === 'WAITING' && <span className="muted">대기자예요. 참가자가 취소하면 순서대로 들어가요.</span>}
          {perm.canManage && m.status === 'LOCKED' && (
            <button className="btn" disabled={busy} onClick={() => confirm('팀 확정을 풀까요? 대회 코드도 다시 만들어야 해요.') && act(() => post(`/matches/${id}/unlock`), '팀 확정을 풀었어요')}>
              팀 확정 풀기
            </button>
          )}
          {perm.canManage && (m.status === 'OPEN' || m.status === 'LOCKED') && (
            <button className="btn danger" disabled={busy} onClick={() => confirm('이 내전을 취소할까요?') && act(() => post(`/matches/${id}/cancel`), '내전을 취소했어요')}>
              내전 취소
            </button>
          )}
        </div>
        {msg && <div className="ok">{msg}</div>}
        <ErrorBox error={err} />
      </Card>

      {m.status === 'OPEN' && <OpenSection m={m} busy={busy} act={act} />}
      {m.status === 'LOCKED' && <LockedSection m={m} busy={busy} act={act} isAdmin={me?.role === 'ADMIN'} />}
      {m.status === 'COMPLETED' && <CompletedSection m={m} isAdmin={me?.role === 'ADMIN'} act={act} busy={busy} />}
    </div>
  );
}

function PlayerLine({ p, extra }: { p: any; extra?: React.ReactNode }) {
  return (
    <div className="player-line">
      <Link to={`/members/${p.userId}`}>
        <b>{p.nickname}</b>
      </Link>
      <span className="muted small">{p.riotId}</span>
      <span>
        <Pos p={p.mainPosition} /> <Pos p={p.subPosition} dim />
      </span>
      <span>
        MMR <b>{p.mmr}</b>
        {p.games < 10 && <span className="muted small" title="내전 10판 미만이라 점수를 덜 믿어요"> ({p.games}판)</span>}
      </span>
      <TierBadge tier={p.soloTier} rank={p.soloRank} />
      {extra}
    </div>
  );
}

function OpenSection({ m, busy, act }: { m: any; busy: boolean; act: (fn: () => Promise<any>, ok?: string) => Promise<any> }) {
  const perm = m.permissions;
  const full = m.joined.length === 10;
  const savedSlots: Slot[] = m.joined.filter((p: any) => p.team && p.position).map((p: any) => ({ userId: p.userId, team: p.team, position: p.position }));
  const [slots, setSlots] = useState<Slot[] | null>(savedSlots.length === 10 ? savedSlots : null);
  const [proposals, setProposals] = useState<any[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const byId = useMemo(() => new Map<string, any>(m.joined.map((p: any) => [p.userId, p])), [m]);

  useEffect(() => {
    if (savedSlots.length !== 10) setSlots(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m.joined.length]);

  async function loadProposals() {
    const r = await act(() => get(`/matches/${m.id}/balance`).then((x) => ({ proposals: x })));
    if (r?.proposals) {
      setProposals(r.proposals);
      useProposal(r.proposals[0]);
    }
  }
  function useProposal(pr: any) {
    setSlots([
      ...pr.blue.map((s: any) => ({ userId: s.userId, team: 'BLUE' as const, position: s.position })),
      ...pr.red.map((s: any) => ({ userId: s.userId, team: 'RED' as const, position: s.position })),
    ]);
    setSelected(null);
  }
  function clickSlot(userId: string) {
    if (!slots) return;
    if (!selected) return setSelected(userId);
    if (selected === userId) return setSelected(null);
    const a = slots.find((s) => s.userId === selected)!;
    const b = slots.find((s) => s.userId === userId)!;
    setSlots(slots.map((s) => (s.userId === a.userId ? { ...s, team: b.team, position: b.position } : s.userId === b.userId ? { ...s, team: a.team, position: a.position } : s)));
    setSelected(null);
  }
  const sum = (t: string) => (slots || []).filter((s) => s.team === t).reduce((acc, s) => acc + (byId.get(s.userId)?.mmr || 0), 0);
  const penalty = (s: Slot) => {
    const p = byId.get(s.userId);
    if (!p) return 0;
    if (p.mainPosition === s.position) return 0;
    if (p.subPosition === s.position) return 1;
    if (p.mainPosition === 'FILL' || p.subPosition === 'FILL') return 1;
    return 2;
  };

  return (
    <>
      <Card title={`참가자 ${m.joined.length}/10`}>
        {m.joined.length ? (
          m.joined.map((p: any) => (
            <PlayerLine
              key={p.userId}
              p={p}
              extra={perm.canManage && <button className="btn ghost small" disabled={busy} onClick={() => confirm(`${p.nickname} 회원을 뺄까요?`) && act(() => post(`/matches/${m.id}/kick/${p.userId}`), '뺐어요')}>빼기</button>}
            />
          ))
        ) : (
          <div className="muted pad">아직 신청한 회원이 없어요.</div>
        )}
        {m.waiting.length > 0 && (
          <>
            <h4>대기자</h4>
            {m.waiting.map((p: any, i: number) => (
              <PlayerLine key={p.userId} p={p} extra={<span className="muted small">대기 {i + 1}번</span>} />
            ))}
          </>
        )}
      </Card>

      {perm.canManage && (
        <Card title="팀 나누기" right={<span className="muted small">내전MMR 합과 포지션을 함께 반영해요</span>}>
          {!full ? (
            <div className="muted pad">참가자가 10명이 되면 팀을 나눌 수 있어요.</div>
          ) : (
            <>
              <div className="row">
                <button className="btn" disabled={busy} onClick={loadProposals}>
                  {proposals ? '추천 다시 받기' : '팀 추천 받기'}
                </button>
                {proposals?.map((pr, i) => (
                  <button key={i} className="btn ghost small" onClick={() => useProposal(pr)}>
                    추천 {i + 1}: 차이 {pr.mmrDiff}, 포지션 벌점 {pr.bluePenalty + pr.redPenalty}
                  </button>
                ))}
              </div>
              {slots && (
                <>
                  <p className="muted small">선수 두 명을 차례로 누르면 자리를 맞바꿔요. 빨간 표시는 주·부 포지션이 아닌 자리예요.</p>
                  <div className="teams">
                    {(['BLUE', 'RED'] as const).map((team) => (
                      <div key={team} className={`team team-${team.toLowerCase()}`}>
                        <div className="team-head">
                          <b>{team === 'BLUE' ? '블루' : '레드'}</b>
                          <span>MMR 합 {sum(team)}</span>
                        </div>
                        {LANES.map((lane) => {
                          const s = slots.find((x) => x.team === team && x.position === lane);
                          const p = s && byId.get(s.userId);
                          if (!s || !p) return <div key={lane} className="slot empty">{POSITION_LABEL[lane]}</div>;
                          const pen = penalty(s);
                          return (
                            <button key={lane} className={`slot ${selected === s.userId ? 'selected' : ''} pen-${pen}`} onClick={() => clickSlot(s.userId)}>
                              <Pos p={lane} />
                              <b>{p.nickname}</b>
                              <span className="muted small">
                                {POSITION_LABEL[p.mainPosition]}/{POSITION_LABEL[p.subPosition]}
                              </span>
                              <span>{p.mmr}</span>
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                  <div className="balance-line">
                    MMR 합 차이 <b>{Math.abs(sum('BLUE') - sum('RED'))}</b>
                  </div>
                  <div className="row">
                    <button className="btn" disabled={busy} onClick={() => act(() => put(`/matches/${m.id}/teams`, { slots }), '팀을 저장했어요')}>
                      저장
                    </button>
                    <button
                      className="btn primary"
                      disabled={busy}
                      onClick={() =>
                        confirm('이 팀으로 확정할까요? 확정 시점의 내전MMR로 계산하고, 참가 신청이 마감돼요.') &&
                        act(() => post(`/matches/${m.id}/lock`, { slots }), '팀을 확정했어요')
                      }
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
  return (
    <div className="teams">
      {(['BLUE', 'RED'] as const).map((team) => {
        const list = m.joined.filter((p: any) => p.team === team).sort((a: any, b: any) => LANES.indexOf(a.position) - LANES.indexOf(b.position));
        const won = m.winnerTeam === team;
        return (
          <div key={team} className={`team team-${team.toLowerCase()}`}>
            <div className="team-head">
              <b>
                {team === 'BLUE' ? '블루' : '레드'} {showResult && (won ? <span className="up">승리</span> : <span className="down">패배</span>)}
              </b>
              <span>MMR 합 {team === 'BLUE' ? m.blueMmrSum : m.redMmrSum}</span>
            </div>
            {list.map((p: any) => (
              <div key={p.userId} className="slot static">
                <Pos p={p.position} />
                {showResult && <Champ c={p.champion} size={26} />}
                <Link to={`/members/${p.userId}`}>
                  <b>{p.nickname}</b>
                </Link>
                <span className="muted small">
                  {showResult && p.kills !== null ? `${p.kills}/${p.deaths}/${p.assists}` : `${POSITION_LABEL[p.mainPosition]}/${POSITION_LABEL[p.subPosition]}`}
                </span>
                <span>{p.mmr}</span>
                {showResult && <Delta v={p.mmrDelta} />}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function LockedSection({ m, busy, act, isAdmin }: { m: any; busy: boolean; act: (fn: () => Promise<any>, ok?: string) => Promise<any>; isAdmin: boolean }) {
  const [preview, setPreview] = useState<any>(null);
  const [fix, setFix] = useState<Record<string, string>>({});
  const [copied, setCopied] = useState(false);
  const t = m.tournament;

  async function refresh(positions = fix) {
    const r = await act(() => post(`/admin/matches/${m.id}/result/preview`, { positions }).then((x) => ({ preview: x })));
    if (r?.preview) setPreview(r.preview);
  }

  return (
    <>
      <Card title="확정된 팀">
        <TeamsView m={m} />
      </Card>
      <Card title="대회 코드">
        {t.mode === 'disabled' ? (
          <p className="muted">
            라이엇 운영 키 승인 전이라 대회 코드 없이 팀만 확정했어요. 경기는 평소처럼 사용자 설정 게임으로 하고, 승인되면 대회 코드로 결과를 자동으로 가져와요.
            그전에는 결과를 따로 입력하지 않고 기다려요.
          </p>
        ) : m.tournamentCode ? (
          <>
            <div className="code-box">
              <code>{m.tournamentCode}</code>
              {m.tournamentCode !== '참가자에게만 보여요' && (
                <button
                  className="btn small"
                  onClick={() => {
                    navigator.clipboard.writeText(m.tournamentCode);
                    setCopied(true);
                  }}
                >
                  {copied ? '복사했어요' : '복사'}
                </button>
              )}
            </div>
            <p className="muted small">
              롤 클라이언트에서 플레이 → 사용자 설정 게임 옆 토너먼트 코드 입력 칸에 넣으면 참가자 10명만 들어갈 수 있는 방이 열려요.
              {t.mode === 'stub' && ' (지금은 시험용 코드라 실제 방은 열리지 않아요)'}
            </p>
          </>
        ) : (
          <p className="muted">아직 대회 코드가 없어요.</p>
        )}
        {m.permissions.canManage && t.canIssueCodes && (
          <button className="btn small" disabled={busy} onClick={() => act(() => post(`/matches/${m.id}/code`), '대회 코드를 새로 만들었어요')}>
            {m.tournamentCode ? '코드 다시 만들기' : '코드 만들기'}
          </button>
        )}
        {m.resultReadyAt && <div className="ok">라이엇에서 경기 종료 알림이 왔어요 ({dateTime(m.resultReadyAt)}). 관리자가 결과를 불러오면 돼요.</div>}
      </Card>

      {isAdmin && (
        <Card title="결과 불러오기 (관리자)">
          {!t.canFetchResults ? (
            <p className="muted">운영 키 승인 전이라 결과 불러오기가 꺼져 있어요. 승인되면 이 버튼 하나로 승패·챔피언·KDA를 가져와요.</p>
          ) : (
            <>
              <button className="btn primary" disabled={busy} onClick={() => refresh()}>
                결과 새로고침
              </button>
              {preview && !preview.rows && <p className="muted">{preview.reason}</p>}
              {preview?.rows && (
                <>
                  {preview.problems?.length > 0 && <ErrorBox error={preview.problems.join(' / ')} />}
                  <p>
                    {preview.winnerTeam ? (
                      <b className={preview.winnerTeam === 'BLUE' ? 'blue' : 'red'}>{preview.winnerTeam === 'BLUE' ? '블루 승리' : '레드 승리'}</b>
                    ) : (
                      '승리 팀을 알 수 없어요'
                    )}{' '}
                    · 라이엇 경기 {preview.riotMatchId} {preview.matchDetailLoaded ? '' : '(경기 상세는 아직 못 가져왔어요)'}
                  </p>
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>팀</th>
                          <th>회원</th>
                          <th>챔피언</th>
                          <th>KDA</th>
                          <th>배정</th>
                          <th>실제</th>
                          <th>반영할 포지션</th>
                          <th>결과</th>
                          <th>변동</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.rows.map((r: any) => (
                          <tr key={r.userId} className={r.positionMismatch ? 'warn-row' : ''}>
                            <td className={r.team === 'BLUE' ? 'blue' : 'red'}>{r.team === 'BLUE' ? '블루' : '레드'}</td>
                            <td>{r.nickname}</td>
                            <td>
                              <Champ c={r.champion} /> {r.champion?.name}
                            </td>
                            <td>{r.kills !== null ? `${r.kills}/${r.deaths}/${r.assists}` : '-'}</td>
                            <td><Pos p={r.assignedPosition} /></td>
                            <td><Pos p={r.riotPosition} /></td>
                            <td>
                              <select value={fix[r.userId] || r.position || ''} onChange={(e) => setFix({ ...fix, [r.userId]: e.target.value })}>
                                {LANES.map((l) => <option key={l} value={l}>{POSITION_LABEL[l]}</option>)}
                              </select>
                            </td>
                            <td>{r.result === 'WIN' ? <span className="up">승</span> : <span className="down">패</span>}</td>
                            <td><Delta v={r.delta} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="muted small">노란 줄은 배정한 포지션과 실제 경기 포지션이 달라요. 고친 뒤 변동 다시 계산을 누르면 점수가 바뀌어요.</p>
                  <div className="row">
                    <button className="btn" disabled={busy} onClick={() => refresh(fix)}>변동 다시 계산</button>
                    <button
                      className="btn primary"
                      disabled={busy || !preview.ready}
                      onClick={() => confirm('이 결과를 반영할까요? 10명의 내전MMR과 전적이 바뀌어요.') && act(() => post(`/admin/matches/${m.id}/result/apply`, { positions: fix }), '결과를 반영했어요')}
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

function CompletedSection({ m, isAdmin, act, busy }: { m: any; isAdmin: boolean; act: (fn: () => Promise<any>, ok?: string) => Promise<any>; busy: boolean }) {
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
      <Card title={`결과: ${m.winnerTeam === 'BLUE' ? '블루' : '레드'} 승리`} right={<span className="muted small">{dateTime(m.completedAt)} 반영</span>}>
        <TeamsView m={m} showResult />
        {isAdmin && (
          <div className="admin-edit">
            {!edit ? (
              <button className="btn ghost small" onClick={() => setEdit(true)}>결과 수정 (관리자)</button>
            ) : (
              <div className="row">
                <select value={winner} onChange={(e) => setWinner(e.target.value)}>
                  <option value="BLUE">블루 승리</option>
                  <option value="RED">레드 승리</option>
                </select>
                <input placeholder="수정 사유 (필수)" value={reason} onChange={(e) => setReason(e.target.value)} />
                <button
                  className="btn danger small"
                  disabled={busy || !reason}
                  onClick={() => act(() => put(`/admin/matches/${m.id}/result`, { winnerTeam: winner, reason }), '결과를 고쳤어요. 이 경기 변동을 되돌리고 다시 계산했어요')}
                >
                  수정 반영
                </button>
                <button className="btn ghost small" onClick={() => setEdit(false)}>취소</button>
              </div>
            )}
          </div>
        )}
      </Card>
      {m.riotMatchId && (
        <Card title="라이엇 경기 기록" right={<span className="muted small">match-v5 {m.riotMatchId}</span>}>
          {riotErr ? <ErrorBox error={riotErr} /> : !riot ? <Loading /> : !riot.available ? <div className="muted pad">{riot.reason}</div> : <RiotMatch r={riot} />}
        </Card>
      )}
    </>
  );
}

function RiotMatch({ r }: { r: any }) {
  return (
    <div className="stack">
      <div className="meta">
        <span>{r.queueName}</span>
        <span>{duration(r.durationSec)}</span>
        <span>패치 {String(r.gameVersion || '').split('.').slice(0, 2).join('.')}</span>
      </div>
      {r.teams.map((t: any) => (
        <div key={t.teamId} className={`riot-team team-${t.side.toLowerCase()}`}>
          <div className="team-head">
            <b>
              {t.side === 'BLUE' ? '블루' : '레드'} {t.win ? <span className="up">승리</span> : <span className="down">패배</span>}
            </b>
            <span className="small">
              킬 {t.objectives.champion} · 포탑 {t.objectives.tower} · 드래곤 {t.objectives.dragon} · 바론 {t.objectives.baron} · 전령 {t.objectives.herald} · 공허 유충 {t.objectives.horde}
            </span>
            {t.bans.length > 0 && (
              <span className="bans">
                밴 {t.bans.map((b: any, i: number) => <Champ key={i} c={b} size={20} />)}
              </span>
            )}
          </div>
          <div className="table-wrap">
            <table className="table compact">
              <thead>
                <tr>
                  <th>플레이어</th>
                  <th>KDA</th>
                  <th>피해량</th>
                  <th>CS</th>
                  <th>골드</th>
                  <th>시야</th>
                  <th>아이템</th>
                </tr>
              </thead>
              <tbody>
                {r.players
                  .filter((p: any) => p.teamId === t.teamId)
                  .map((p: any, i: number) => (
                    <tr key={i}>
                      <td>
                        <div className="row tight">
                          <Champ c={p.champion} size={30} />
                          <div className="col">
                            {p.memberId ? <Link to={`/members/${p.memberId}`}><b>{p.nickname}</b></Link> : <b>{p.riotId}</b>}
                            <span className="row tight">
                              {p.spells?.map((s: any, j: number) => <img key={j} src={s.image} alt={s.name} title={s.name} width={16} height={16} />)}
                              {p.keystone && <img src={p.keystone.image} alt={p.keystone.name} title={p.keystone.name} width={16} height={16} />}
                              <Pos p={p.position} />
                            </span>
                          </div>
                        </div>
                      </td>
                      <td>
                        {p.kills}/{p.deaths}/{p.assists}
                        <div className="muted small">
                          {p.kda ?? 'Perfect'} · 킬관여 {p.killParticipation}%{p.multikill ? ` · ${p.multikill}` : ''}
                        </div>
                      </td>
                      <td style={{ minWidth: 110 }}>
                        {p.damage?.toLocaleString()}
                        <Bar value={p.damageShare} tone={t.side === 'BLUE' ? 'blue' : 'red'} />
                      </td>
                      <td>
                        {p.cs} <span className="muted small">({p.csPerMin})</span>
                      </td>
                      <td>{p.gold?.toLocaleString()}</td>
                      <td>
                        {p.visionScore} <span className="muted small">와드 {p.wardsPlaced}/{p.wardsKilled}</span>
                      </td>
                      <td>
                        <div className="items">
                          {p.items?.map((src: string, j: number) => <img key={j} src={src} alt="" width={22} height={22} />)}
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}
