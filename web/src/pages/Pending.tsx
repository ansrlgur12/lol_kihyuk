import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { Loading, TierBadge } from '../components/ui';
import { POSITION_LABEL } from '../format';

export default function PendingPage() {
  const { me, loading, refresh, logout } = useAuth();
  if (loading) return <Loading />;
  if (!me) return <Navigate to="/login" replace />;
  if (me.status === 'ACTIVE') return <Navigate to="/" replace />;
  return (
    <div className="auth-box">
      {me.status === 'PENDING' && (
        <>
          <h1>승인 대기 중</h1>
          <p>관리자가 가입을 확인하고 있어요. 승인되면 바로 이용할 수 있어요.</p>
        </>
      )}
      {me.status === 'REJECTED' && (
        <>
          <h1>가입이 거절됐어요</h1>
          {me.rejectReason && <p>사유: {me.rejectReason}</p>}
          <p className="muted">궁금한 점은 클랜 관리자에게 물어봐 주세요.</p>
        </>
      )}
      {(me.status === 'SUSPENDED' || me.status === 'LEFT') && (
        <>
          <h1>이용할 수 없는 계정이에요</h1>
          {me.rejectReason && <p>사유: {me.rejectReason}</p>}
        </>
      )}
      <div className="note">
        <div>닉네임: {me.nickname}</div>
        <div>라이엇 ID: {me.riotId}</div>
        <div>
          솔로 랭크: <TierBadge tier={me.soloTier} rank={me.soloRank} status={me.tierStatus} />
        </div>
        <div>
          포지션: {POSITION_LABEL[me.mainPosition]} / {POSITION_LABEL[me.subPosition]}
        </div>
      </div>
      <div className="row">
        <button className="btn" onClick={refresh}>상태 다시 확인</button>
        <button className="btn ghost" onClick={logout}>로그아웃</button>
      </div>
    </div>
  );
}
