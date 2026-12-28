import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { post } from '../api';
import { useAuth } from '../auth';
import { useToast } from '../toast';
import { Brand, TierBadge } from '../components/ui';
import { POSITION_LABEL, POSITIONS, RATING } from '../format';
import ConsentChecks, { allAgreed, type Agreements } from '../components/ConsentChecks';

export default function SignupPage() {
  const { setMe } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [f, setF] = useState({ loginId: '', password: '', password2: '', riotId: '', mainPosition: 'MID', subPosition: 'FILL' });
  const [lookup, setLookup] = useState<any>(null);
  const [looking, setLooking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState<Agreements>({ agreeTerms: false, agreePrivacy: false, agreeRecords: false });
  const set = (k: keyof typeof f) => (e: any) => setF({ ...f, [k]: e.target.value });

  async function check() {
    if (!f.riotId.includes('#')) return toast.error('라이엇 ID는 닉네임#태그 형식으로 적어 주세요');
    setLooking(true);
    try {
      const r = await post('/auth/riot-lookup', { riotId: f.riotId });
      setLookup(r);
      if (r.exists === false) toast.error('라이엇 ID를 찾을 수 없어요');
      else if (r.tierStatus === 'FAILED') toast.error(r.error || '티어를 조회하지 못했어요');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLooking(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (f.password !== f.password2) return toast.error('비밀번호가 서로 달라요');
    if (!allAgreed(agree)) return toast.error('필수 항목에 모두 동의해 주세요');
    setBusy(true);
    try {
      const r = await post('/auth/signup', { ...f, ...agree });
      setMe(r.user);
      toast.success('가입 신청을 보냈어요');
      nav('/pending', { replace: true });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth wide">
      <div className="auth-hero">
        <Brand />
        <p>사이트에서는 라이엇 ID로 표시돼요. 관리자가 승인하면 이용할 수 있어요</p>
      </div>
      <div className="card">
        <form onSubmit={submit} className="form">
          <label>
            라이엇 ID
            <div className="field-row">
              <input value={f.riotId} onChange={(e) => { set('riotId')(e); setLookup(null); }} placeholder="닉네임#KR1" autoCapitalize="none" required />
              <button type="button" className="btn soft" onClick={check} disabled={looking}>
                {looking ? '조회 중' : '티어 조회'}
              </button>
            </div>
          </label>
          {lookup && lookup.exists !== false && (
            <div className="info-box">
              <div className="row">
                <b>{lookup.riotId}</b>
                <TierBadge tier={lookup.tier} rank={lookup.rank} lp={lookup.lp} status={lookup.tierStatus} />
              </div>
              <div className="small muted">
                초기 {RATING} <b style={{ color: 'var(--text)' }}>{lookup.initialMmr}</b>
                {lookup.tierStatus === 'UNRANKED' && ' · 언랭은 기본 1000점, 관리자가 조정할 수 있어요'}
                {lookup.tierStatus === 'FAILED' && ' · 가입은 할 수 있고, 관리자가 승인할 때 다시 조회해요'}
              </div>
            </div>
          )}
          <div className="form-grid">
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
            <label>
              아이디
              <input value={f.loginId} onChange={set('loginId')} placeholder="영문·숫자 4~20자" autoComplete="username" autoCapitalize="none" required />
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
          <ConsentChecks value={agree} onChange={setAgree} />
          <button className="btn primary block" disabled={busy || !allAgreed(agree)}>
            {busy ? '신청 중…' : '가입 신청'}
          </button>
        </form>
      </div>
      <p className="center muted small" style={{ marginTop: 16 }}>
        이미 계정이 있나요? <Link to="/login">로그인</Link>
      </p>
    </div>
  );
}
