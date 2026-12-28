import { useState } from 'react';
import { Link } from 'react-router-dom';
import { patch, post } from '../api';
import { useAuth } from '../auth';
import { useFetch } from '../hooks';
import { Card, ErrorBox, Loading } from '../components/ui';
import { POSITION_LABEL, POSITIONS } from '../format';

export default function MyPage() {
  const { refresh } = useAuth();
  const { data, error, loading, reload } = useFetch<any>('/members/me');
  const [pos, setPos] = useState<{ mainPosition: string; subPosition: string } | null>(null);
  const [nick, setNick] = useState('');
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function run(fn: () => Promise<any>, ok: string) {
    setMsg(null);
    setErr(null);
    try {
      await fn();
      setMsg(ok);
      await reload();
      await refresh();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const u = data.user;
  const cur = pos || { mainPosition: u.mainPosition, subPosition: u.subPosition };
  return (
    <div className="stack">
      {msg && <div className="ok">{msg}</div>}
      <ErrorBox error={err} />
      <Card title="내 정보" right={<Link to={`/members/${u.id}`}>내 전적 보기</Link>}>
        <div className="meta">
          <span>아이디 {u.loginId}</span>
          <span>닉네임 {u.nickname}</span>
          <span>라이엇 ID {u.riotId}</span>
          <span>내전MMR {u.mmr}</span>
        </div>
      </Card>
      <div className="grid2">
        <Card title="포지션 (바로 바뀌어요)">
          <div className="form">
            <div className="grid2">
              <label>
                주 포지션
                <select value={cur.mainPosition} onChange={(e) => setPos({ ...cur, mainPosition: e.target.value })}>
                  {POSITIONS.map((p) => <option key={p} value={p}>{POSITION_LABEL[p]}</option>)}
                </select>
              </label>
              <label>
                부 포지션
                <select value={cur.subPosition} onChange={(e) => setPos({ ...cur, subPosition: e.target.value })}>
                  {POSITIONS.map((p) => <option key={p} value={p}>{POSITION_LABEL[p]}</option>)}
                </select>
              </label>
            </div>
            <p className="muted small">이미 확정된 내전은 확정할 때의 포지션으로 점수를 계산해요.</p>
            <button className="btn primary" onClick={() => run(() => patch('/members/me/positions', cur), '포지션을 바꿨어요')}>
              저장
            </button>
          </div>
        </Card>
        <Card title="닉네임 변경 (관리자 승인 후 반영)">
          {data.nicknameRequest ? (
            <p>
              <b>{data.nicknameRequest.newNickname}</b>(으)로 바꾸는 신청이 관리자 확인을 기다리고 있어요.
            </p>
          ) : (
            <div className="form">
              <label>
                새 닉네임
                <input value={nick} onChange={(e) => setNick(e.target.value)} placeholder="2~16자" />
              </label>
              <button className="btn primary" disabled={!nick} onClick={() => run(() => post('/members/me/nickname-request', { newNickname: nick }), '닉네임 변경을 신청했어요')}>
                변경 신청
              </button>
            </div>
          )}
          {data.lastNicknameDecision && (
            <p className="muted small">
              지난 신청({data.lastNicknameDecision.newNickname}): {data.lastNicknameDecision.status === 'APPROVED' ? '승인' : `거절${data.lastNicknameDecision.rejectReason ? ` (${data.lastNicknameDecision.rejectReason})` : ''}`}
            </p>
          )}
        </Card>
      </div>
      <Card title="비밀번호 변경">
        <div className="form grid2">
          <label>
            지금 비밀번호
            <input type="password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} autoComplete="current-password" />
          </label>
          <label>
            새 비밀번호
            <input type="password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} autoComplete="new-password" placeholder="8자 이상" />
          </label>
        </div>
        <button className="btn" onClick={() => run(() => post('/auth/password', pw).then(() => setPw({ currentPassword: '', newPassword: '' })), '비밀번호를 바꿨어요')}>
          비밀번호 바꾸기
        </button>
      </Card>
    </div>
  );
}
