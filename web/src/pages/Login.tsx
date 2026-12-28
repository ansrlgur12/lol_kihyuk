import { useState, type FormEvent } from 'react';
import { AuthBackdrop } from '../components/Hero';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { post } from '../api';
import { useAuth } from '../auth';
import { useToast } from '../toast';
import { Brand } from '../components/ui';

export default function LoginPage() {
  const { setMe } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const loc = useLocation() as any;
  const [loginId, setLoginId] = useState(() => localStorage.getItem('savedLoginId') || '');
  const [password, setPassword] = useState('');
  const [saveId, setSaveId] = useState(() => !!localStorage.getItem('savedLoginId'));
  const [remember, setRemember] = useState(() => localStorage.getItem('autoLogin') === '1');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await post('/auth/login', { loginId, password, remember });
      if (saveId) localStorage.setItem('savedLoginId', loginId);
      else localStorage.removeItem('savedLoginId');
      if (remember) localStorage.setItem('autoLogin', '1');
      else localStorage.removeItem('autoLogin');
      setMe(r.user);
      nav(r.user.status === 'ACTIVE' ? loc.state?.from || '/' : '/pending', { replace: true });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <AuthBackdrop champ="Ahri" />
      <div className="auth-hero">
        <Brand />
      </div>
      <div className="card">
        <form onSubmit={submit} className="form">
          <label>
            로그인 아이디
            <input value={loginId} onChange={(e) => setLoginId(e.target.value)} autoComplete="username" autoCapitalize="none" required />
          </label>
          <label>
            비밀번호
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </label>
          <div className="login-opts">
            <label className="check">
              <input type="checkbox" checked={saveId} onChange={(e) => setSaveId(e.target.checked)} />
              아이디 저장
            </label>
            <label className="check">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              자동 로그인
            </label>
          </div>
          <button className="btn primary block" disabled={busy}>
            {busy ? '로그인 중…' : '로그인'}
          </button>
        </form>
      </div>
      <p className="center muted small" style={{ marginTop: 16 }}>
        처음이신가요? <Link to="/signup">가입 신청하기</Link> · <Link to="/about">사이트 소개</Link>
      </p>
    </div>
  );
}
