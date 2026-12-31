import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { del, post } from '../api';
import { useToast } from '../toast';
import { useFetch } from '../hooks';
import { useAuth } from '../auth';
import { Bar, Card, Empty, ErrorBox, Icon, Loading, StatusBadge } from '../components/ui';
import { partyLabel, startText, STATUS_LABEL, RATING, RATING_SHORT } from '../format';
import Hero from '../components/Hero';
import { askConfirm, askText } from '../dialog';

export const MAP_LABEL: Record<string, string> = { SUMMONERS_RIFT: '협곡', HOWLING_ABYSS: '칼바람' };

export const PICK_LABEL: Record<string, string> = {
  TOURNAMENT_DRAFT: '토너먼트 드래프트',
  DRAFT_MODE: '드래프트',
  BLIND_PICK: '블라인드 픽',
  ALL_RANDOM: '무작위',
};

function defaultTime() {
  const d = new Date(Date.now() + 24 * 3600_000);
  d.setHours(21, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 시작 일시 + 모바시(모이면 바로 시작) */
export function StartField({ value, asap, onChange }: { value: string; asap: boolean; onChange: (v: { scheduledAt?: string; startWhenFull?: boolean }) => void }) {
  return (
    <label>
      시작 일시
      <div className="start-field">
        {asap ? (
          <div className="start-asap">모바시</div>
        ) : (
          <input type="datetime-local" value={value} onChange={(e) => onChange({ scheduledAt: e.target.value })} required />
        )}
        <button type="button" className={`btn small${asap ? ' gold' : ''}`} onClick={() => onChange({ startWhenFull: !asap })}>
          모바시
        </button>
      </div>
    </label>
  );
}

const ROOM_TYPES = [
  ['SCRIM', '내전', '10·20·30명'],
  ['FLEX', '자유랭크', '5인'],
  ['ARAM', '칼바람', '5인'],
] as const;

function CreateForm({ onDone, kind }: { onDone: () => void; kind: string }) {
  const tourney = kind === 'TOURNAMENT';
  const nav = useNavigate();
  const toast = useToast();
  const [type, setType] = useState<'SCRIM' | 'FLEX' | 'ARAM'>('SCRIM');
  const party = !tourney && type !== 'SCRIM';
  const noun = tourney ? '토너먼트' : party ? '모집' : '내전';
  const [f, setF] = useState({ title: '', scheduledAt: defaultTime(), startWhenFull: false, discordNotify: true, memo: '', pickType: 'TOURNAMENT_DRAFT', capacity: tourney ? 20 : 10, teamMode: 'AUTO', mapType: 'SUMMONERS_RIFT' });
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const body: any = party
        ? { title: f.title, memo: f.memo, kind: 'PARTY', mapType: type === 'ARAM' ? 'HOWLING_ABYSS' : 'SUMMONERS_RIFT', startWhenFull: f.startWhenFull, discordNotify: f.discordNotify }
        : { ...f, kind };
      if (!f.startWhenFull) body.scheduledAt = new Date(f.scheduledAt).toISOString();
      else delete body.scheduledAt;
      const r = await post('/matches', body);
      toast.success(tourney ? '토너먼트를 만들었어요' : party ? '모집을 만들었어요' : '내전을 만들었어요');
      onDone();
      nav(`${tourney ? '/tournaments' : '/matches'}/${r.id}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title={tourney ? '새 토너먼트' : '새 방'}>
      <form className="form" onSubmit={submit}>
        {!tourney && (
          <>
            <div className="field-label">종류</div>
            <div className="seg-choice">
              {ROOM_TYPES.map(([k, label, sub]) => (
                <button type="button" key={k} className={type === k ? 'on' : ''} onClick={() => setType(k)}>
                  <b>{label}</b>
                  <span>{sub}</span>
                </button>
              ))}
            </div>
          </>
        )}
        <label>
          제목
          <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={tourney ? '예: 12월 클랜 토너먼트' : type === 'FLEX' ? '예: 자랭 5인 구해요' : type === 'ARAM' ? '예: 칼바람 5인 구해요' : '예: 12월 4주차 내전 1경기'} required />
        </label>
        {party ? (
          <StartField value={f.scheduledAt} asap={f.startWhenFull} onChange={(v) => setF({ ...f, ...v })} />
        ) : (
        <div className="form-grid">
          <StartField value={f.scheduledAt} asap={f.startWhenFull} onChange={(v) => setF({ ...f, ...v })} />
          <label>
            픽 방식
            <select value={f.pickType} onChange={(e) => setF({ ...f, pickType: e.target.value })}>
              {Object.entries(PICK_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
        )}
        {!party && (
        <>
        <div className="field-label">{tourney ? '팀 수' : '인원'}</div>
        <div className="seg-choice">
          {(tourney ? [20, 40] : [10, 20, 30]).map((c) => (
            <button type="button" key={c} className={f.capacity === c ? 'on' : ''} onClick={() => setF({ ...f, capacity: c })}>
              <b>{tourney ? `${c / 5}팀` : `${c}명`}</b>
              <span>{tourney ? `${c}명 · ${c / 5 - 1}경기` : `${c / 5}팀 · ${c / 10}경기`}</span>
            </button>
          ))}
        </div>
        <div className="field-label">맵</div>
        <div className="seg-choice">
          {[
            ['SUMMONERS_RIFT', '협곡', '소환사의 협곡'],
            ['HOWLING_ABYSS', '칼바람', '칼바람 나락'],
          ].map(([k, label, sub]) => (
            <button
              type="button"
              key={k}
              className={f.mapType === k ? 'on' : ''}
              onClick={() => setF({ ...f, mapType: k, pickType: k === 'HOWLING_ABYSS' ? 'ALL_RANDOM' : f.pickType === 'ALL_RANDOM' ? 'TOURNAMENT_DRAFT' : f.pickType })}
            >
              <b>{label}</b>
              <span>{sub}</span>
            </button>
          ))}
        </div>
        <div className="field-label">팀 나누기</div>
        <div className="seg-choice">
          {[
            ['AUTO', '자동 배정', '레이팅·티어·포지션'],
            ['RELAY', '릴레이 뽑기', '팀장부터 한 명씩'],
          ].map(([k, label, sub]) => (
            <button type="button" key={k} className={f.teamMode === k ? 'on' : ''} onClick={() => setF({ ...f, teamMode: k })}>
              <b>{label}</b>
              <span>{sub}</span>
            </button>
          ))}
        </div>
        </>
        )}
        <label>
          메모 (선택)
          <input value={f.memo} onChange={(e) => setF({ ...f, memo: e.target.value })} placeholder="예: 9시 디코 집합" />
        </label>
        {!tourney && (
          <label className="check">
            <input type="checkbox" checked={f.discordNotify} onChange={(e) => setF({ ...f, discordNotify: e.target.checked })} />
            디스코드 알림
          </label>
        )}
        <button className="btn primary block" disabled={busy}>
          {noun} 만들기
        </button>
      </form>
    </Card>
  );
}

export default function MatchesPage({ kind = 'SCRIM' }: { kind?: 'SCRIM' | 'TOURNAMENT' }) {
  const tourney = kind === 'TOURNAMENT';
  const noun = tourney ? '토너먼트' : '내전';
  const base = tourney ? '/tournaments' : '/matches';
  const { me } = useAuth();
  const toast = useToast();
  const canCreate = !tourney || me?.role === 'ADMIN';
  const [status, setStatus] = useState(tourney ? '' : 'OPEN');
  const { data, error, loading, reload } = useFetch<any[]>(`/matches?kind=${kind}${status ? `&status=${status}` : ''}`);
  const [open, setOpen] = useState(false);
  return (
    <div className="stack">
      <Hero champ={tourney ? 'Kaisa' : 'Darius'} title={tourney ? '토너먼트' : '모집'}>
        {canCreate && (
          <button className={`btn small ${open ? 'ghost' : 'gold'}`} onClick={() => setOpen(!open)}>
            {open ? '닫기' : <><Icon name="plus" size={16} /> {tourney ? '새 토너먼트' : '새 방'}</>}
          </button>
        )}
      </Hero>
      {open && canCreate && <CreateForm kind={kind} onDone={() => { setOpen(false); reload(); }} />}
      <div className="seg">
        {(tourney ? ['', 'OPEN', 'LOCKED', 'COMPLETED', 'CANCELED'] : ['OPEN', '', 'LOCKED', 'COMPLETED', 'CANCELED']).map((s) => (
          <button key={s} className={status === s ? 'active' : ''} onClick={() => setStatus(s)}>
            {s ? STATUS_LABEL[s] : '전체'}
          </button>
        ))}
      </div>
      {loading && !data ? (
        <Loading />
      ) : error ? (
        <ErrorBox error={error} />
      ) : data?.length ? (
        <div>
          {data.map((m) => (
            <Link key={m.id} to={`${base}/${m.id}`} className="match-card">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div className="row tight">
                  {m.kind === 'PARTY' && m.status === 'OPEN' && m.joined >= m.capacity ? <span className="badge">모집 완료</span> : <StatusBadge status={m.status} label={m.kind === 'PARTY' && m.status === 'COMPLETED' ? '종료' : STATUS_LABEL[m.status]} />}
                  {m.kind === 'PARTY' && <span className="badge primary">{partyLabel(m.mapType)}</span>}
                  {m.resultReady && m.status === 'LOCKED' && <span className="badge warn">결과 도착</span>}
                </div>
                <span className="muted small">{startText(m)}</span>
              </div>
              <div className="match-title">{m.title}</div>
              {m.kind !== 'PARTY' && <div className="muted tiny" style={{ marginBottom: 4 }}>
                {MAP_LABEL[m.mapType] || '협곡'} · {tourney ? `${m.teamCount}팀 · ${m.capacity}명` : `${m.capacity}명`} · {m.teamMode === 'RELAY' ? '릴레이 뽑기' : '자동 배정'}
                {m.gamesTotal > 0 && ` · ${m.gamesTotal}경기 중 ${m.gamesDone}경기 끝`}
              </div>}
              {m.status === 'OPEN' ? (
                <div className="fill-line">
                  <Bar value={m.joined} max={m.capacity} tone="primary" />
                  <span>
                    {m.joined}/{m.capacity}{m.waiting ? ` · 대기 ${m.waiting}` : ''}
                  </span>
                </div>
              ) : m.status === 'DRAFTING' ? (
                <div className="small"><span className="badge warn">팀 뽑는 중</span></div>
              ) : m.gamesTotal > 0 || m.kind === 'PARTY' ? null : m.status === 'COMPLETED' ? (
                <div className="small">
                  <span className={m.winnerTeam === 'BLUE' ? 'blue' : 'red'}>{m.winnerTeam === 'BLUE' ? '블루 승리' : '레드 승리'}</span>
                  <span className="muted"> · {RATING_SHORT} 합 {m.blueMmrSum} : {m.redMmrSum}</span>
                </div>
              ) : m.status === 'LOCKED' ? (
                <div className="small muted">
                  {RATING_SHORT} 합 {m.blueMmrSum} : {m.redMmrSum}
                </div>
              ) : null}
              <div className="row" style={{ justifyContent: 'space-between', marginTop: 4 }}>
                <span className="muted tiny">만든 사람 <span className="pii">{m.createdBy}</span></span>
                {(me?.role === 'ADMIN' || (me?.id === m.createdById && !m.hasResult)) && (
                  <button
                    className="btn small danger"
                    onClick={async (e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (!await askConfirm(m.hasResult ? `"${m.title}"을(를) 삭제할까요? 이 ${noun}으로 바뀐 ${RATING}과 승패도 되돌려요.` : `"${m.title}"을(를) 삭제할까요?`)) return;
                      try {
                        await del(`/matches/${m.id}`);
                        toast.success('삭제했어요');
                        reload();
                      } catch (err) {
                        toast.error((err as Error).message);
                      }
                    }}
                  >
                    삭제
                  </button>
                )}
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <Empty>{tourney ? '토너먼트가 없어요.' : '방이 없어요.'}</Empty>
      )}
    </div>
  );
}
