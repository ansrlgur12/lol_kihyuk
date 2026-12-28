import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { post } from '../api';
import { useFetch } from '../hooks';
import { Card, ErrorBox, Loading } from '../components/ui';
import { dateTime, STATUS_LABEL } from '../format';

const PICK_LABEL: Record<string, string> = {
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
  const [f, setF] = useState({ title: '', scheduledAt: defaultTime(), memo: '', pickType: 'TOURNAMENT_DRAFT' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await post('/matches', { ...f, scheduledAt: new Date(f.scheduledAt).toISOString() });
      onDone();
      nav(`/matches/${r.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="form" onSubmit={submit}>
      <div className="grid2">
        <label>
          제목
          <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="예: 12월 4주차 내전 1경기" required />
        </label>
        <label>
          일시
          <input type="datetime-local" value={f.scheduledAt} onChange={(e) => setF({ ...f, scheduledAt: e.target.value })} required />
        </label>
      </div>
      <div className="grid2">
        <label>
          픽 방식 (대회 코드)
          <select value={f.pickType} onChange={(e) => setF({ ...f, pickType: e.target.value })}>
            {Object.entries(PICK_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <label>
          메모
          <input value={f.memo} onChange={(e) => setF({ ...f, memo: e.target.value })} placeholder="선택" />
        </label>
      </div>
      <ErrorBox error={error} />
      <button className="btn primary" disabled={busy}>내전 만들기</button>
    </form>
  );
}

export default function MatchesPage() {
  const [status, setStatus] = useState('');
  const { data, error, loading, reload } = useFetch<any[]>(`/matches${status ? `?status=${status}` : ''}`);
  const [open, setOpen] = useState(false);
  return (
    <div className="stack">
      <Card title="내전" right={<button className="btn primary small" onClick={() => setOpen(!open)}>{open ? '닫기' : '새 내전 만들기'}</button>}>
        {open && <CreateForm onDone={() => { setOpen(false); reload(); }} />}
        <div className="tabs">
          {['', 'OPEN', 'LOCKED', 'COMPLETED', 'CANCELED'].map((s) => (
            <button key={s} className={status === s ? 'tab active' : 'tab'} onClick={() => setStatus(s)}>
              {s ? STATUS_LABEL[s] : '전체'}
            </button>
          ))}
        </div>
        {loading && !data ? (
          <Loading />
        ) : error ? (
          <ErrorBox error={error} />
        ) : data?.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>일시</th>
                  <th>제목</th>
                  <th>상태</th>
                  <th>인원</th>
                  <th>MMR 합 (블루 : 레드)</th>
                  <th>결과</th>
                  <th>만든 사람</th>
                </tr>
              </thead>
              <tbody>
                {data.map((m) => (
                  <tr key={m.id}>
                    <td>{dateTime(m.scheduledAt)}</td>
                    <td>
                      <Link to={`/matches/${m.id}`}>
                        <b>{m.title}</b>
                      </Link>
                    </td>
                    <td>
                      <span className={`badge st-${m.status.toLowerCase()}`}>{STATUS_LABEL[m.status]}</span>
                      {m.resultReady && m.status === 'LOCKED' && <span className="badge warn">결과 도착</span>}
                    </td>
                    <td>
                      {m.joined}/10{m.waiting ? ` (+대기 ${m.waiting})` : ''}
                    </td>
                    <td>{m.blueMmrSum ? `${m.blueMmrSum} : ${m.redMmrSum}` : '-'}</td>
                    <td>{m.winnerTeam ? <span className={m.winnerTeam === 'BLUE' ? 'blue' : 'red'}>{m.winnerTeam === 'BLUE' ? '블루 승' : '레드 승'}</span> : '-'}</td>
                    <td className="muted">{m.createdBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="muted pad">내전이 없어요.</div>
        )}
      </Card>
    </div>
  );
}
