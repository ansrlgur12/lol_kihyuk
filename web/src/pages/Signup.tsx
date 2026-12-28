import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { post } from '../api';
import { useAuth } from '../auth';
import { ErrorBox, TierBadge } from '../components/ui';
import { POSITION_LABEL, POSITIONS } from '../format';

export default function SignupPage() {
  const { setMe } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ loginId: '', password: '', password2: '', nickname: '', riotId: '', mainPosition: 'MID', subPosition: 'FILL' });
  const [lookup, setLookup] = useState<any>(null);
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: any) => setF({ ...f, [k]: e.target.value });

  async function check() {
    if (!f.riotId.includes('#')) {
      setLookup({ error: '닉네임#태그 형식으로 적어 주세요' });
      return;
    }
    setLooking(true);
    try {
      setLookup(await post('/auth/riot-lookup', { riotId: f.riotId }));
    } catch (e) {
      setLookup({ error: (e as Error).message });
    } finally {
      setLooking(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (f.password !== f.password2) return setError('비밀번호가 서로 달라요');
    setBusy(true);
    try {
      const r = await post('/auth/signup', f);
      setMe(r.user);
      nav('/pending', { replace: true });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-box wide">
      <h1>가입 신청</h1>
      <p className="muted">신청하면 관리자가 확인하고 승인해요. 라이엇 ID로 솔로 랭크 티어를 조회해 초기 내전MMR을 정해요.</p>
      <form onSubmit={submit} className="form">
        <div className="grid2">
          <label>
            아이디
            <input value={f.loginId} onChange={set('loginId')} placeholder="영문·숫자 4~20자" autoComplete="username" required />
          </label>
          <label>
            사이트 닉네임
            <input value={f.nickname} onChange={set('nickname')} placeholder="2~16자" required />
          </label>
          <label>
            비밀번호
            <input type="password" value={f.password} onChange={set('password')} placeholder="8자 이상" autoComplete="new-password" required />
          </label>
          <label>
            비밀번호 확인
            <input type="password" value={f.password2} onChange={set('password2')} autoComplete="new-password" required />
          </label>
        </div>
        <label>
          라이엇 ID
          <div className="row">
            <input value={f.riotId} onChange={(e) => { set('riotId')(e); setLookup(null); }} placeholder="닉네임#KR1" required />
            <button type="button" className="btn" onClick={check} disabled={looking}>
              {looking ? '조회 중…' : '티어 조회'}
            </button>
          </div>
        </label>
        {lookup && (
          <div className="note">
            {lookup.error && !lookup.tierStatus ? (
              <span className="down">{lookup.error}</span>
            ) : lookup.exists === false ? (
              <span className="down">라이엇 ID를 찾을 수 없어요.</span>
            ) : (
              <>
                <b>{lookup.riotId}</b> · 솔로 랭크 <TierBadge tier={lookup.tier} rank={lookup.rank} lp={lookup.lp} status={lookup.tierStatus} /> · 초기 내전MMR{' '}
                <b>{lookup.initialMmr}</b>
                {lookup.tierStatus === 'FAILED' && <div className="muted small">{lookup.error} 가입은 할 수 있고, 관리자가 승인할 때 다시 조회해요.</div>}
                {lookup.tierStatus === 'UNRANKED' && <div className="muted small">언랭은 기본 1000점이에요. 관리자가 승인할 때 조정할 수 있어요.</div>}
              </>
            )}
          </div>
        )}
        <div className="grid2">
          <label>
            주 포지션
            <select value={f.mainPosition} onChange={set('mainPosition')}>
              {POSITIONS.map((p) => <option key={p} value={p}>{POSITION_LABEL[p]}</option>)}
            </select>
          </label>
          <label>
            부 포지션
            <select value={f.subPosition} onChange={set('subPosition')}>
              {POSITIONS.map((p) => <option key={p} value={p}>{POSITION_LABEL[p]}</option>)}
            </select>
          </label>
        </div>
        <ErrorBox error={error} />
        <button className="btn primary" disabled={busy}>
          {busy ? '신청 중…' : '가입 신청'}
        </button>
      </form>
      <p className="center">
        이미 계정이 있으면 <Link to="/login">로그인</Link>
      </p>
    </div>
  );
}
