import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { get, post, put } from '../api';
import { useToast } from '../toast';
import { Card, Empty, Icon, PlayerTags, Pos, TierBadge } from './ui';
import { LANES, POSITION_LABEL, RATING, RATING_SHORT, STATUS_LABEL } from '../format';
import { askConfirm, askText } from '../dialog';

export type Act = (fn: () => Promise<any>, ok?: string) => Promise<any>;
export interface Slot {
  userId: string;
  teamNo: number;
  position: string;
}

export const TEAM_MODE_LABEL: Record<string, string> = { AUTO: '자동 배정', RELAY: '릴레이 뽑기' };
export const teamSide = (no: number) => (no % 2 === 1 ? 'blue' : 'red');

/** 참가자 한 줄 */
export function PlayerItem({ p, end, badge }: { p: any; end?: React.ReactNode; badge?: React.ReactNode }) {
  return (
    <div className="item">
      <div className="item-main">
        <Link to={`/members/${p.userId}`} className="item-title" style={{ color: 'var(--text)' }}>
          {badge}
          {p.nickname}
        </Link>
        <span className="item-sub">
          <PlayerTags p={p} />
          {p.wins != null && <span className="tiny">{p.wins}승 {p.losses}패</span>}
        </span>
      </div>
      <div className="item-end">
        <span className="mmr">{p.mmr}</span>
        {end}
      </div>
    </div>
  );
}

const CaptainMark = ({ no }: { no?: number | null }) => <span className={`cap-mark ${no ? teamSide(no) : ''}`}>{no ? `${no}팀장` : '팀장'}</span>;

/** 참가자·대기자 목록 */
export function RosterCard({ m, busy, act }: { m: any; busy: boolean; act: Act }) {
  const perm = m.permissions;
  const canCancel = perm.canManage && m.status === 'OPEN' && !perm.cancelLocked;
  const cancel = async (p: any) => (await askConfirm(`${p.nickname} 회원의 신청을 취소할까요?`)) && act(() => post(`/matches/${m.id}/kick/${p.userId}`), '신청을 취소했어요');
  return (
    <Card title={`참가자 ${m.joined.length}/${m.capacity}`}>
      {m.joined.length ? (
        <div className="list m-cards">
          {m.joined.map((p: any) => (
            <PlayerItem
              key={p.userId}
              p={p}
              badge={p.isCaptain ? <CaptainMark no={p.teamNo} /> : null}
              end={
                canCancel ? (
                  <button className="expand-btn" disabled={busy} onClick={() => cancel(p)}>
                    취소
                  </button>
                ) : null
              }
            />
          ))}
        </div>
      ) : (
        <Empty>아직 신청한 회원이 없어요.</Empty>
      )}
      {m.waiting.length > 0 && (
        <>
          <h4>대기자</h4>
          <div className="list m-cards">
            {m.waiting.map((p: any, i: number) => (
              <PlayerItem
                key={p.userId}
                p={p}
                end={
                  <span className="row" style={{ alignItems: 'center', gap: 6 }}>
                    <span className="tiny muted">대기 {i + 1}번</span>
                    {canCancel && (
                      <button className="expand-btn" disabled={busy} onClick={() => cancel(p)}>
                        취소
                      </button>
                    )}
                  </span>
                }
              />
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

/** 여러 팀 편집기: 두 명을 차례로 누르면 팀·포지션을 맞바꾼다 */
export function TeamsEditor({ m, slots, onChange, readOnly }: { m: any; slots: Slot[]; onChange?: (s: Slot[]) => void; readOnly?: boolean }) {
  const [selected, setSelected] = useState<string | null>(null);
  const byId = useMemo(() => new Map<string, any>(m.joined.map((p: any) => [p.userId, p])), [m]);
  const n = m.teamCount;
  const sum = (t: number) => slots.filter((s) => s.teamNo === t).reduce((acc, s) => acc + (byId.get(s.userId)?.mmr || 0), 0);
  const penalty = (s: Slot) => {
    const p = byId.get(s.userId);
    if (!p || p.mainPosition === s.position || p.mainPosition === 'FILL') return 0;
    if (p.subPosition === s.position || p.subPosition === 'FILL') return 1;
    return 2;
  };
  function click(userId: string) {
    if (readOnly || !onChange) return;
    if (!selected) return setSelected(userId);
    if (selected === userId) return setSelected(null);
    const a = slots.find((s) => s.userId === selected)!;
    const b = slots.find((s) => s.userId === userId)!;
    onChange(slots.map((s) => (s.userId === a.userId ? { ...s, teamNo: b.teamNo, position: b.position } : s.userId === b.userId ? { ...s, teamNo: a.teamNo, position: a.position } : s)));
    setSelected(null);
  }
  const games = [...Array(n / 2)].map((_, g) => [g * 2 + 1, g * 2 + 2]);
  return (
    <div className="stack">
      {games.map(([a, b], gi) => (
        <div key={gi} className="game-block">
          {n > 2 && (
            <div className="game-head">
              <b>{gi + 1}경기</b>
              <span className="small muted">
                {RATING_SHORT} 차이 <b>{Math.abs(sum(a) - sum(b))}</b>
              </span>
            </div>
          )}
          <div className="teams">
            {[a, b].map((t) => (
              <div key={t} className={`team team-${teamSide(t)}`}>
                <div className="team-head">
                  <span className="team-name">
                    {t}팀 <span className="tiny">{t % 2 ? '블루' : '레드'}</span>
                  </span>
                  <span className="small">
                    {RATING_SHORT} 합 <b>{sum(t)}</b>
                  </span>
                </div>
                {LANES.map((lane) => {
                  const s = slots.find((x) => x.teamNo === t && x.position === lane);
                  const p = s && byId.get(s.userId);
                  if (!s || !p) return <div key={lane} className="slot empty">{POSITION_LABEL[lane]}</div>;
                  const Tag = readOnly ? 'div' : 'button';
                  return (
                    <Tag key={lane} className={`slot ${selected === s.userId ? 'selected' : ''} pen-${penalty(s)}`} onClick={() => click(s.userId)}>
                      <span className="lane"><Pos p={lane} /></span>
                      <span className="grow col">
                        <b className="ellipsis small">
                          {p.isCaptain && <CaptainMark no={t} />}
                          {p.nickname}
                        </b>
                        <span className="item-sub tiny">
                          <PlayerTags p={p} />
                        </span>
                      </span>
                      <b className="small">{p.mmr}</b>
                    </Tag>
                  );
                })}
              </div>
            ))}
          </div>
          {n === 2 && (
            <div className="balance-line">
              {RATING_SHORT} 합 차이 <b>{Math.abs(sum(a) - sum(b))}</b>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

const savedSlots = (m: any): Slot[] => m.joined.filter((p: any) => p.teamNo && p.position).map((p: any) => ({ userId: p.userId, teamNo: p.teamNo, position: p.position }));

/** 팀 편집 + 저장 + 확정 버튼 */
function EditAndLock({ m, busy, act, initial }: { m: any; busy: boolean; act: Act; initial: Slot[] }) {
  const [slots, setSlots] = useState<Slot[]>(initial);
  useEffect(() => setSlots(initial), [initial]);
  const games = m.teamCount / 2;
  return (
    <>
      <TeamsEditor m={m} slots={slots} onChange={setSlots} />
      <div className="btn-row">
        <button className="btn" disabled={busy} onClick={() => act(() => put(`/matches/${m.id}/teams`, { slots }), '팀을 저장했어요')}>
          저장
        </button>
        <button
          className="btn primary"
          disabled={busy}
          onClick={async () =>
            await askConfirm(games > 1 ? `이 팀으로 확정할까요? ${games}경기로 나뉘고 경기마다 대회 코드가 만들어져요.` : `이 팀으로 확정할까요? 지금 ${RATING}으로 계산해요.`) &&
            act(() => post(`/matches/${m.id}/lock`, { slots }), '팀을 확정했어요')
          }
        >
          팀 확정
        </button>
      </div>
    </>
  );
}

/** 자동 배정 (참가 신청 중, 방장) */
export function AutoTeams({ m, busy, act, page }: { m: any; busy: boolean; act: Act; page?: boolean }) {
  const toast = useToast();
  const nav = useNavigate();
  const full = m.joined.length === m.capacity;
  const saved = savedSlots(m);
  const [proposals, setProposals] = useState<any[] | null>(null);
  const [slots, setSlots] = useState<Slot[] | null>(saved.length === m.capacity ? saved : null);
  useEffect(() => {
    if (!full) {
      setSlots(null);
      setProposals(null);
    }
  }, [full]);
  const toSlots = (pr: any): Slot[] => pr.teams.flatMap((t: any) => t.slots.map((s: any) => ({ userId: s.userId, teamNo: t.no, position: s.position })));
  async function load() {
    const r = await act(() => get(`/matches/${m.id}/balance`).then((x) => ({ proposals: x })));
    if (r?.proposals?.length) {
      setProposals(r.proposals);
      setSlots(toSlots(r.proposals[0]));
      toast.info('팀을 나눴어요');
    }
  }
  // 팀 나누기 화면: 들어오면 바로 나눈다 (저장해 둔 팀이 있으면 그 팀을 보여 준다)
  useEffect(() => {
    if (page && full && !slots) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);
  if (!page) {
    return (
      <Card title="팀 나누기 · 자동 배정">
        {!full ? (
          <Empty>참가자가 {m.capacity}명이 되면 팀을 나눌 수 있어요.</Empty>
        ) : (
          <button className="btn soft block" onClick={() => nav(`/matches/${m.id}/teams`)}>
            <Icon name="refresh" size={16} /> 자동으로 팀 나누기
          </button>
        )}
      </Card>
    );
  }
  return (
    <Card title="팀 나누기 · 자동 배정">
      {!full ? (
        <Empty>참가자가 {m.capacity}명이 되면 팀을 나눌 수 있어요.</Empty>
      ) : (
        <div className="stack">
          <button className="btn soft block" disabled={busy} onClick={load}>
            <Icon name="refresh" size={16} /> {proposals ? '다시 나누기' : '자동으로 팀 나누기'}
          </button>
          {slots && <EditAndLock m={m} busy={busy} act={act} initial={slots} />}
        </div>
      )}
    </Card>
  );
}

/** 릴레이 뽑기 준비: 팀장 고르기 (참가 신청 중) */
export function CaptainSetup({ m, busy, act }: { m: any; busy: boolean; act: Act }) {
  const n = m.teamCount;
  const current: string[] = m.draft?.captains || [];
  const [picked, setPicked] = useState<string[]>(current);
  useEffect(() => setPicked(m.draft?.captains || []), [m.draft?.captains?.join(',')]);
  const full = m.joined.length === m.capacity;
  const changed = picked.join(',') !== current.join(',');
  function toggle(id: string) {
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= n ? p : [...p, id]));
  }
  return (
    <Card title="릴레이 뽑기 · 팀장 정하기" right={<span className="small muted">{picked.length}/{n}명</span>}>
      <div className="captain-grid">
        {m.joined.map((p: any) => {
          const idx = picked.indexOf(p.userId);
          return (
            <button key={p.userId} className={`captain-pick${idx >= 0 ? ' on' : ''}`} onClick={() => toggle(p.userId)} disabled={busy}>
              <b className="ellipsis small">{p.nickname}</b>
              <span className="item-sub tiny">
                <PlayerTags p={p} />
              </span>
              <span className="tiny muted">{p.mmr}</span>
            </button>
          );
        })}
      </div>
      <div className="btn-row" style={{ marginTop: 12 }}>
        <button className="btn" disabled={busy || picked.length !== n || !changed} onClick={() => act(() => post(`/matches/${m.id}/captains`, { userIds: picked }), '팀장을 정했어요')}>
          팀장 저장
        </button>
        <button
          className="btn primary"
          disabled={busy || !full || changed || current.length !== n}
          onClick={async () => await askConfirm('뽑기를 시작할까요? 시작하면 참가 신청이 닫혀요.') && act(() => post(`/matches/${m.id}/draft/start`), '뽑기를 시작했어요')}
        >
          뽑기 시작
        </button>
      </div>
      {!full && <p className="muted small" style={{ marginBottom: 0 }}>참가자가 {m.capacity}명이 되면 뽑기를 시작할 수 있어요.</p>}
    </Card>
  );
}

const APEX_TIERS = ['MASTER', 'GRANDMASTER', 'CHALLENGER'];
const apexLp = (tier: string | null, lp: number | null) => (tier && APEX_TIERS.includes(tier) ? lp : null);

function Tiers({ p }: { p: any }) {
  return (
    <span className="slot-tiers">
      <span className="muted">현재</span> <TierBadge tier={p.soloTier} rank={p.soloRank} lp={apexLp(p.soloTier, p.soloLp)} />
      <span className="muted">최고</span> {p.peakTier ? <TierBadge tier={p.peakTier} rank={p.peakRank} lp={p.peakLp} /> : <span className="muted">-</span>}
    </span>
  );
}

const POS_GROUPS = ['TOP', 'JUNGLE', 'MID', 'ADC', 'SUPPORT', 'FILL'];

/** 릴레이 뽑기 화면. PC(디스코드 화면 공유)에서 팀 현황과 남은 멤버가 한눈에 보이게 */
export function DraftBoard({ m, busy, act, myId }: { m: any; busy: boolean; act: Act; myId?: string }) {
  const d = m.draft;
  const n = m.teamCount;
  const perm = m.permissions;
  const pool = m.joined.filter((p: any) => !p.teamNo).sort((a: any, b: any) => b.mmr - a.mmr);
  const teams = [...Array(n)].map((_, i) => m.joined.filter((p: any) => p.teamNo === i + 1).sort((a: any, b: any) => (a.pickNo ?? 0) - (b.pickNo ?? 0)));
  const pick = (p: any) => act(() => post(`/matches/${m.id}/draft/pick/${p.userId}`), `${p.nickname}님을 ${d.turn.teamNo}팀으로 뽑았어요`);

  return (
    <div className="draft-wide">
      {perm.canManage && !d.done && d.picksMade === 0 && (
        <div className="board-tools">
          <button className="btn shuffle-btn" disabled={busy} onClick={() => act(() => post(`/matches/${m.id}/captains/shuffle`), '팀장 위치를 섞었어요')}>
            팀장 위치 랜덤
          </button>
        </div>
      )}
      {!d.done ? (
        <div className="turn-banner">
          <div className="turn-main">
            <div className="small">
              {d.turn.round}라운드 · {d.picksMade + 1}/{d.total}번째
            </div>
            <b className="turn-who">
              {d.turn.teamNo}팀 · {d.turn.pickerNickname}님 차례
            </b>
          </div>
        </div>
      ) : (
        <div className="turn-banner done">
          <b className="turn-who">뽑기가 끝났어요</b>
        </div>
      )}

      <section className="board-teams" style={{ ['--cols' as any]: n }}>
        {teams.map((list, i) => {
          const no = i + 1;
          const sum = list.reduce((s: number, p: any) => s + p.mmr, 0);
          return (
            <div key={no} className={`board-team${d.turn?.teamNo === no ? ' active' : ''}`}>
              <div className="board-team-head">
                <b>{no}팀</b>
                <span>
                  {RATING_SHORT} {sum}
                  {list.length > 0 && <em> · 평균 {Math.round(sum / list.length)}</em>}
                </span>
              </div>
              {list.map((p: any) => (
                <div key={p.userId} className={`board-slot${d.turn?.pickerUserId === p.userId ? ' picking' : ''}`}>
                  <span className="slot-body">
                    <b className="ellipsis">{p.nickname}</b>
                    <span className="slot-meta">
                      <Pos p={p.mainPosition} /> <Pos p={p.subPosition} dim />
                    </span>
                    <Tiers p={p} />
                  </span>
                  <span className="slot-mmr">{p.mmr}</span>
                </div>
              ))}
              {[...Array(5 - list.length)].map((_, k) => (
                <div key={k} className="board-slot empty" />
              ))}
            </div>
          );
        })}
      </section>

      {!d.done && (
        <section className="board-pool">
          <div className="board-pool-head">
            <b>남은 멤버 {pool.length}명</b>
            {perm.canManage && (
              <span className="btn-row">
                <button className="btn small" disabled={busy || d.picksMade === 0} onClick={() => act(() => post(`/matches/${m.id}/draft/undo`), '마지막 뽑기를 되돌렸어요')}>
                  한 번 되돌리기
                </button>
                <button className="btn small danger" disabled={busy} onClick={async () => await askConfirm('뽑기를 처음부터 다시 할까요? 팀장은 그대로 남아요.') && act(() => post(`/matches/${m.id}/draft/reset`), '뽑기를 처음으로 돌렸어요')}>
                  처음부터
                </button>
              </span>
            )}
          </div>
          <div className="pool-groups">
            {POS_GROUPS.map((pos) => {
              const list = pool.filter((p: any) => p.mainPosition === pos);
              return (
                <div key={pos} className="pool-group">
                  <div className="pool-group-head">
                    {POSITION_LABEL[pos]} <span>{list.length}</span>
                  </div>
                  {list.map((p: any) => (
                    <button key={p.userId} className={`pool-card${d.canPick ? ' can' : ''}`} disabled={!d.canPick || busy} onClick={() => pick(p)}>
                      <span className="pool-body">
                        <b className="ellipsis">{p.nickname}</b>
                        <span className="slot-meta">
                          <Pos p={p.mainPosition} /> <Pos p={p.subPosition} dim />
                        </span>
                        <Tiers p={p} />
                      </span>
                      <span className="pool-mmr">{p.mmr}</span>
                    </button>
                  ))}
                  {!list.length && <div className="pool-empty">-</div>}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {d.done && perm.canManage && (
        <Card title="포지션 정리 후 확정">
          <EditAndLock m={m} busy={busy} act={act} initial={savedSlots(m)} />
        </Card>
      )}
      {d.done && !perm.canManage && (
        <Card title="뽑힌 팀">
          <TeamsEditor m={m} slots={savedSlots(m)} readOnly />
        </Card>
      )}
    </div>
  );
}

/** 20·30명 방의 경기 목록 */
export function GamesList({ m }: { m: any }) {
  return (
    <Card title={`경기 ${m.games.length}판`}>
      <div className="list">
        {m.games.map((g: any) => (
          <Link key={g.id} to={`/matches/${g.id}`} className="item">
            <span className="game-no">{g.gameNo}</span>
            <div className="item-main">
              <span className="item-title">
                <span className="blue">{g.teams[0]}팀</span> vs <span className="red">{g.teams[1]}팀</span>
              </span>
              <span className="item-sub">
                {RATING_SHORT} 합 {g.blueMmrSum} : {g.redMmrSum}
                {g.resultReady && g.status === 'LOCKED' && <span className="badge warn">결과 도착</span>}
              </span>
            </div>
            <div className="item-end">
              {g.status === 'COMPLETED' ? (
                <b className={g.winnerTeam === 'BLUE' ? 'blue' : 'red'}>{g.winnerTeam === 'BLUE' ? `${g.teams[0]}팀 승` : `${g.teams[1]}팀 승`}</b>
              ) : (
                <span className="small muted">{STATUS_LABEL[g.status]}</span>
              )}
              <span className="tiny muted">자세히 ›</span>
            </div>
          </Link>
        ))}
      </div>
    </Card>
  );
}

/** 토너먼트 대진표 (PC 기준). 이긴 팀이 오른쪽 라운드로 올라간다 */
export function Bracket({ m }: { m: any }) {
  const n = m.teamCount;
  const rounds: string[] = m.rounds || [];
  const gameAt = (r: number, k: number) => m.games.find((g: any) => g.round === r && g.gameNo === k);
  const winnerOf = (r: number, k: number): number | null => gameAt(r, k)?.winnerTeamNo ?? null;
  const sideTeams = (r: number, k: number): [number | null, number | null] => {
    const g = gameAt(r, k);
    if (g) return [g.teams[0], g.teams[1]];
    if (r === 1) return [k * 2 - 1, k * 2];
    return [winnerOf(r - 1, k * 2 - 1), winnerOf(r - 1, k * 2)];
  };
  const members = (no: number) => m.joined.filter((p: any) => p.teamNo === no).sort((a: any, b: any) => Number(b.isCaptain) - Number(a.isCaptain));
  const champion = winnerOf(rounds.length, 1);

  const TeamLine = ({ no, g }: { no: number | null; g: any }) => {
    if (!no) return <div className="br-team empty">-</div>;
    const won = g?.winnerTeamNo === no;
    const lost = !!g?.winnerTeamNo && !won;
    return (
      <div className={`br-team${won ? ' won' : ''}${lost ? ' lost' : ''}`}>
        <b>{no}팀</b>
        <span className="br-names ellipsis">{members(no).map((p: any) => p.nickname.split('#')[0]).join(', ')}</span>
        {won && <span className="br-win">승</span>}
      </div>
    );
  };

  return (
    <div className="bracket-wide">
      <div className="bracket" style={{ ['--rounds' as any]: rounds.length + 1 }}>
        {rounds.map((label, ri) => {
          const r = ri + 1;
          const count = n / 2 ** r;
          return (
            <div key={r} className="br-col">
              <div className="br-head">{label}</div>
              <div className="br-games">
                {[...Array(count)].map((_, ki) => {
                  const k = ki + 1;
                  const g = gameAt(r, k);
                  const [a, b] = sideTeams(r, k);
                  const body = (
                    <>
                      <TeamLine no={a} g={g} />
                      <TeamLine no={b} g={g} />
                      <div className="br-foot">
                        {g ? (g.status === 'COMPLETED' ? '경기 끝' : g.resultReady ? '결과 도착' : STATUS_LABEL[g.status]) : '대기'}
                        {g && <span> · 자세히 ›</span>}
                      </div>
                    </>
                  );
                  return g ? (
                    <Link key={k} to={`/matches/${g.id}`} className="br-game">
                      {body}
                    </Link>
                  ) : (
                    <div key={k} className="br-game pending">
                      {body}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
        <div className="br-col">
          <div className="br-head">우승</div>
          <div className="br-games">
            <div className={`br-champ${champion ? ' on' : ''}`}>
              <Icon name="trophy" size={28} />
              <b>{champion ? `${champion}팀` : '-'}</b>
              {champion && <span className="br-names">{members(champion).map((p: any) => p.nickname.split('#')[0]).join(', ')}</span>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
