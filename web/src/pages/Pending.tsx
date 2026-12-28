import { Navigate } from 'react-router-dom';
import { AuthBackdrop } from '../components/Hero';
import { useAuth } from '../auth';
import { useToast } from '../toast';
import { Brand, Loading, Pos, TierBadge } from '../components/ui';

export default function PendingPage() {
  const { me, loading, refresh, logout } = useAuth();
  const toast = useToast();
  if (loading) return <Loading />;
  if (!me) return <Navigate to="/login" replace />;
  if (me.status === 'ACTIVE') return <Navigate to="/" replace />;
  const title =
    me.status === 'PENDING' ? '승인 대기 중이에요' : me.status === 'REJECTED' ? '가입이 거절됐어요' : '이용할 수 없는 계정이에요';
  return (
    <div className="auth">
      <AuthBackdrop champ="Thresh" />
      <div className="auth-hero">
        <Brand />
      </div>
      <div className="card stack">
        <div>
          <h2>{title}</h2>
          {me.status === 'PENDING' && <p className="muted">관리자가 가입을 확인하고 있어요. 승인되면 바로 이용할 수 있어요.</p>}
          {me.rejectReason && <p>사유: {me.rejectReason}</p>}
        </div>
        <div className="info-box">
          <div className="row"><b>{me.nickname}</b><span className="muted small">{me.riotId}</span></div>
          <div className="row" style={{ marginTop: 6 }}>
            <Pos p={me.mainPosition} /> <Pos p={me.subPosition} dim /> <TierBadge tier={me.soloTier} rank={me.soloRank} status={me.tierStatus} />
          </div>
        </div>
        <div className="btn-row">
          <button className="btn primary" onClick={async () => { await refresh(); toast.info('상태를 다시 확인했어요'); }}>상태 다시 확인</button>
          <button className="btn" onClick={logout}>로그아웃</button>
        </div>
      </div>
    </div>
  );
}
