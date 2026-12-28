import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { post } from '../api';
import { useAuth } from '../auth';
import { ErrorBox } from '../components/ui';

export default function LoginPage() {
  const { setMe } = useAuth();
  const nav = useNavigate();
  const loc = useLocation() as any;
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await post('/auth/login', { loginId, password });
      setMe(r.user);
      nav(r.user.status === 'ACTIVE' ? loc.state?.from || '/' : '/pending', { replace: true });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-box">
      <h1>클랜 내전</h1>
      <p className="muted">승인된 클랜원만 이용할 수 있어요.</p>
      <form onSubmit={submit} className="form">
        <label>
          아이디
          <input value={loginId} onChange={(e) => setLoginId(e.target.value)} autoComplete="username" required />
        </label>
        <label>
          비밀번호
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </label>
        <ErrorBox error={error} />
        <button className="btn primary" disabled={busy}>
          {busy ? '로그인 중…' : '로그인'}
        </button>
      </form>
      <p className="center">
        처음이면 <Link to="/signup">가입 신청</Link>
      </p>
    </div>
  );
}
