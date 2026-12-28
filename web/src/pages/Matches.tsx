import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { post } from '../api';
import { useToast } from '../toast';
import { useFetch } from '../hooks';
import { Bar, Card, Empty, ErrorBox, Icon, Loading, StatusBadge } from '../components/ui';
import { dateTime, STATUS_LABEL, RATING_SHORT } from '../format';
import Hero from '../components/Hero';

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

function CreateForm({ onDone }: { onDone: () => void }) {
  const nav = useNavigate();
  const toast = useToast();
  const [f, setF] = useState({ title: '', scheduledAt: defaultTime(), memo: '', pickType: 'TOURNAMENT_DRAFT', capacity: 10, teamMode: 'AUTO' });
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await post('/matches', { ...f, scheduledAt: new Date(f.scheduledAt).toISOString() });
      toast.success('내전을 만들었어요');
      onDone();
      nav(`/matches/${r.id}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card title="새 내전">
      <form className="form" onSubmit={submit}>
        <label>
          제목
          <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="예: 12월 4주차 내전 1경기" required />
        </label>
        <div className="form-grid">
          <label>
            일시
            <input type="datetime-local" value={f.scheduledAt} onChange={(e) => setF({ ...f, scheduledAt: e.target.value })} required />
          </label>
          <label>
            픽 방식
            <select value={f.pickType} onChange={(e) => setF({ ...f, pickType: e.target.value })}>
              {Object.entries(PICK_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
        </div>
        <div className="field-label">인원</div>
        <div className="seg-choice">
          {[10, 20, 30].map((c) => (
            <button type="button" key={c} className={f.capacity === c ? 'on' : ''} onClick={() => setF({ ...f, capacity: c })}>
              <b>{c}명</b>
              <span>{c / 5}팀 · {c / 10}경기</span>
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
        <label>
          메모 (선택)
          <input value={f.memo} onChange={(e) => setF({ ...f, memo: e.target.value })} placeholder="예: 9시 디코 집합" />
        </label>
        <button className="btn primary block" disabled={busy}>
          내전 만들기
        </button>
      </form>
    </Card>
  );
}

export default function MatchesPage() {
  const [status, setStatus] = useState('');
  const { data, error, loading, reload } = useFetch<any[]>(`/matches${status ? `?status=${status}` : ''}`);
  const [open, setOpen] = useState(false);
  return (
    <div className="stack">
      <Hero champ="Darius" title="내전">
        <button className={`btn small ${open ? 'ghost' : 'gold'}`} onClick={() => setOpen(!open)}>
          {open ? '닫기' : <><Icon name="plus" size={16} /> 새 내전</>}
        </button>
      </Hero>
      {open && <CreateForm onDone={() => { setOpen(false); reload(); }} />}
      <div className="seg">
        {['', 'OPEN', 'LOCKED', 'COMPLETED', 'CANCELED'].map((s) => (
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
            <Link key={m.id} to={`/matches/${m.id}`} className="match-card">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <div className="row tight">
                  <StatusBadge status={m.status} label={STATUS_LABEL[m.status]} />
                  {m.resultReady && m.status === 'LOCKED' && <span className="badge warn">결과 도착</span>}
                </div>
                <span className="muted small">{dateTime(m.scheduledAt)}</span>
              </div>
              <div className="match-title">{m.title}</div>
              <div className="muted tiny" style={{ marginBottom: 4 }}>
                {m.capacity}명 · {m.teamMode === 'RELAY' ? '릴레이 뽑기' : '자동 배정'}
                {m.gamesTotal > 0 && ` · ${m.gamesTotal}경기 중 ${m.gamesDone}경기 끝`}
              </div>
              {m.status === 'OPEN' ? (
                <div className="fill-line">
                  <Bar value={m.joined} max={m.capacity} tone="primary" />
                  <span>
                    {m.joined}/{m.capacity}{m.waiting ? ` · 대기 ${m.waiting}` : ''}
                  </span>
                </div>
              ) : m.status === 'DRAFTING' ? (
                <div className="small"><span className="badge warn">팀 뽑는 중</span></div>
              ) : m.gamesTotal > 0 ? null : m.status === 'COMPLETED' ? (
                <div className="small">
                  <span className={m.winnerTeam === 'BLUE' ? 'blue' : 'red'}>{m.winnerTeam === 'BLUE' ? '블루 승리' : '레드 승리'}</span>
                  <span className="muted"> · {RATING_SHORT} 합 {m.blueMmrSum} : {m.redMmrSum}</span>
                </div>
              ) : m.status === 'LOCKED' ? (
                <div className="small muted">
                  {RATING_SHORT} 합 {m.blueMmrSum} : {m.redMmrSum}
                </div>
              ) : null}
              <div className="muted tiny" style={{ marginTop: 4 }}>만든 사람 <span className="pii">{m.createdBy}</span></div>
            </Link>
          ))}
        </div>
      ) : (
        <Empty>내전이 없어요.</Empty>
      )}
    </div>
  );
}
