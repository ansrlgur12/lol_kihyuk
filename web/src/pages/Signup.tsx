import { useState, type FormEvent } from 'react';
import { AuthBackdrop } from '../components/Hero';
import { Link, useNavigate } from 'react-router-dom';
import { post } from '../api';
import { useAuth } from '../auth';
import { useToast } from '../toast';
import { Brand, TierBadge } from '../components/ui';
import InfoTip from '../components/InfoTip';
import TierSelect, { APEX, peakPayload } from '../components/TierSelect';
import ConsentChecks, { allAgreed, type Agreements } from '../components/ConsentChecks';
import { POSITION_LABEL, POSITIONS, SUB_POSITIONS, RATING, SITE_NAME, startRating } from '../format';

export default function SignupPage() {
  const { setMe } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [f, setF] = useState({ loginId: '', password: '', password2: '', riotId: '', mainPosition: 'MID', subPosition: 'FILL' });
  const [peak, setPeak] = useState({ tier: '', rank: 'IV', lp: '' });
  const [account, setAccount] = useState<any>(null); // 아이디 인증 결과
  const [picked, setPicked] = useState(false); // 결과 계정을 눌러 선택했는지
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState<Agreements>({ agreeTerms: false, agreePrivacy: false, agreeRecords: false });
  const set = (k: keyof typeof f) => (e: any) => setF({ ...f, [k]: e.target.value });

  async function verify() {
    setVerifyMsg(null);
    setAccount(null);
    setPicked(false);
    if (!f.riotId.includes('#')) return setVerifyMsg('라이엇 ID는 닉네임#태그 형식으로 적어 주세요. 예: 쭈엽#KR1');
    setVerifying(true);
    try {
      const r = await post('/auth/riot-lookup', { riotId: f.riotId });
      if (r.exists === false) setVerifyMsg('이 라이엇 ID를 찾지 못했어요. 닉네임과 태그를 다시 확인해 주세요.');
      else {
        setAccount(r);
        if (r.tierStatus === 'FAILED') toast.error(r.error || '현재 티어를 조회하지 못했어요');
      }
    } catch (e) {
      setVerifyMsg((e as Error).message);
    } finally {
      setVerifying(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!picked) return toast.error('아이디 인증 후 나온 계정을 눌러 선택해 주세요');
    if (!peak.tier) return toast.error('최고 티어를 골라 주세요');
    if (APEX.includes(peak.tier) && !peak.lp) return toast.error('최고 점수(LP)를 적어 주세요');
    if (f.password !== f.password2) return toast.error('비밀번호가 서로 달라요');
    if (!allAgreed(agree)) return toast.error('필수 항목에 모두 동의해 주세요');
    setBusy(true);
    try {
      const r = await post('/auth/signup', { ...f, riotId: account.riotId, ...peakPayload(peak), ...agree });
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
      <AuthBackdrop champ="Jinx" />
      <div className="auth-hero">
        <Brand />
        <p>사이트에서는 라이엇 ID로 표시돼요. 관리자가 승인하면 이용할 수 있어요</p>
      </div>
      <div className="card">
        <form onSubmit={submit} className="form">
          <div className="section-label">1. 라이엇 계정</div>
          <label>
            라이엇 ID
            <div className="field-row">
              <input
                value={f.riotId}
                onChange={(e) => {
                  set('riotId')(e);
                  setAccount(null);
                  setPicked(false);
                  setVerifyMsg(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    verify();
                  }
                }}
                placeholder="닉네임#KR1"
                autoCapitalize="none"
                required
              />
              <button type="button" className="btn soft" onClick={verify} disabled={verifying || !f.riotId}>
                {verifying ? '인증 중' : '아이디 인증'}
              </button>
            </div>
          </label>
          {verifyMsg && <div className="verify-msg">{verifyMsg}</div>}
          {account && (
            <div className="stack" style={{ gap: 6 }}>
              <button type="button" className={`account-pick${picked ? ' selected' : ''}`} onClick={() => setPicked(!picked)} aria-pressed={picked}>
                {account.profileIcon ? <img src={account.profileIcon} alt="" /> : <span className="avatar">{account.riotId.slice(0, 1)}</span>}
                <span className="col grow">
                  <b className="ellipsis">{account.riotId}</b>
                  <span className="small muted">
                    {account.level ? `Lv.${account.level} · ` : ''}현재 <TierBadge tier={account.tier} rank={account.rank} lp={account.lp} status={account.tierStatus} />
                  </span>
                  <span className="pick-hint">{picked ? '이 계정으로 가입해요' : '내 계정이 맞으면 눌러서 선택해 주세요'}</span>
                </span>
                <span className="pick-mark">
                  {picked && (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m5 12 5 5 9-10" />
                    </svg>
                  )}
                </span>
              </button>
              <span className="field-help">
                현재 티어는 자동으로 조회돼요. 처음 {RATING}은 {startRating(account, peak)}점으로 신청되고, 관리자가 승인하면서 조정할 수 있어요.
              </span>
            </div>
          )}

          <label>
            <span className="label-row">
              최고 티어 (직전 3시즌)
              <InfoTip title="최고 티어">
                최근 3시즌 동안 솔로 랭크에서 찍었던 <b>가장 높은 티어</b>를 골라 주세요. 지난 시즌 티어는 라이엇 API로 조회할 수 없어서 직접 입력해요. 관리자가 팀 밸런스를 맞출 때 참고해요.
              </InfoTip>
            </span>
            <TierSelect value={peak} onChange={setPeak} />
          </label>

          <div className="section-label">2. 포지션</div>
          <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <label>
              주 포지션
              <select value={f.mainPosition} onChange={set('mainPosition')}>
                {POSITIONS.map((p) => <option key={p} value={p}>{POSITION_LABEL[p]}</option>)}
              </select>
            </label>
            <label>
              부 포지션
              <select value={f.subPosition} onChange={set('subPosition')}>
                {SUB_POSITIONS.map((p) => <option key={p} value={p}>{POSITION_LABEL[p]}</option>)}
              </select>
            </label>
          </div>

          <div className="section-label">3. {SITE_NAME} 로그인 정보</div>
          <label>
            <span className="label-row">
              로그인 아이디
              <InfoTip title="로그인 아이디">
                {SITE_NAME}에 로그인할 때만 쓰는 <b>이 사이트 전용 아이디</b>예요. 라이엇 계정 아이디가 아니니, 새로 만들어 주세요. 영문·숫자·밑줄 4~20자예요.
              </InfoTip>
            </span>
            <input value={f.loginId} onChange={set('loginId')} placeholder="영문·숫자 4~20자" autoComplete="username" autoCapitalize="none" required />
          </label>
          <div className="form-grid">
            <label>
              <span className="label-row">
                비밀번호
                <InfoTip title="비밀번호">
                  {SITE_NAME}에 로그인할 때만 쓰는 <b>이 사이트 전용 비밀번호</b>예요. 8자 이상으로 정해 주세요.
                </InfoTip>
              </span>
              <input type="password" value={f.password} onChange={set('password')} placeholder="8자 이상" autoComplete="new-password" required />
            </label>
            <label>
              비밀번호 확인
              <input type="password" value={f.password2} onChange={set('password2')} autoComplete="new-password" required />
            </label>
          </div>

          <ConsentChecks value={agree} onChange={setAgree} />
          <button className="btn primary block" disabled={busy || !picked || !peak.tier || !allAgreed(agree)}>
            {busy ? '신청 중…' : '가입 신청'}
          </button>
          {!picked && <span className="field-help center">라이엇 아이디 인증 후 계정을 선택하면 신청할 수 있어요</span>}
        </form>
      </div>
      <p className="center muted small" style={{ marginTop: 16 }}>
        이미 계정이 있나요? <Link to="/login">로그인</Link>
      </p>
    </div>
  );
}
