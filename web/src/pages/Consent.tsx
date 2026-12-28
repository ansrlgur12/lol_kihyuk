import { useState } from 'react';
import { AuthBackdrop } from '../components/Hero';
import { post } from '../api';
import { useAuth } from '../auth';
import { useToast } from '../toast';
import { Brand } from '../components/ui';
import ConsentChecks, { allAgreed, type Agreements } from '../components/ConsentChecks';

/** 동의 기록이 없거나 약관이 바뀐 회원이 로그인하면 보는 화면 */
export default function ConsentPage() {
  const { setMe, logout } = useAuth();
  const toast = useToast();
  const [a, setA] = useState<Agreements>({ agreeTerms: false, agreePrivacy: false, agreeRecords: false });
  const [busy, setBusy] = useState(false);
  return (
    <div className="auth">
      <AuthBackdrop champ="Lux" />
      <div className="auth-hero">
        <Brand />
        <p>계속 이용하려면 아래 내용에 동의해 주세요</p>
      </div>
      <div className="card stack">
        <ConsentChecks value={a} onChange={setA} />
        <button
          className="btn primary block"
          disabled={busy || !allAgreed(a)}
          onClick={async () => {
            setBusy(true);
            try {
              const r = await post('/auth/consent', a);
              setMe(r.user);
              toast.success('동의했어요');
            } catch (e) {
              toast.error((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          동의하고 계속하기
        </button>
        <button className="btn ghost block" onClick={logout}>로그아웃</button>
      </div>
    </div>
  );
}
