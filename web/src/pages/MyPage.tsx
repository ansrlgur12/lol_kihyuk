import { useState } from 'react';
import Hero from '../components/Hero';
import { Link } from 'react-router-dom';
import { patch, post } from '../api';
import { useAuth } from '../auth';
import { useToast } from '../toast';
import { useFetch } from '../hooks';
import { Card, ErrorBox, Loading, TierBadge } from '../components/ui';
import InfoTip from '../components/InfoTip';
import TierSelect, { APEX, peakPayload, type PeakValue } from '../components/TierSelect';
import { POSITION_LABEL, POSITIONS, SUB_POSITIONS, RATING } from '../format';
import { askConfirm, askText } from '../dialog';

export default function MyPage() {
  const { refresh, logout } = useAuth();
  const toast = useToast();
  const { data, error, loading, reload } = useFetch<any>('/members/me');
  const [pos, setPos] = useState<{ mainPosition: string; subPosition: string } | null>(null);
  const [riotId, setRiotId] = useState('');
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [busy, setBusy] = useState(false);
  const [leavePw, setLeavePw] = useState('');
  const [peak, setPeak] = useState<PeakValue | null>(null);

  async function run(fn: () => Promise<any>, ok: string) {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      await reload();
      await refresh();
      return true;
    } catch (e) {
      toast.error((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const u = data.user;
  const cur = pos || { mainPosition: u.mainPosition, subPosition: u.subPosition };
  return (
    <div className="stack">
      <Hero champ="Ezreal" title={u.nickname} sub={`아이디 ${u.loginId} · ${RATING} ${u.mmr}`}>
        <Link to={`/members/${u.id}`} className="btn small ghost">
          내 전적
        </Link>
      </Hero>

      <Card title="포지션" right={<span className="muted tiny">바로 바뀌어요</span>}>
        <div className="form">
          <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <label>
              주 포지션
              <select value={cur.mainPosition} onChange={(e) => setPos({ ...cur, mainPosition: e.target.value })}>
                {POSITIONS.map((p) => <option key={p} value={p}>{POSITION_LABEL[p]}</option>)}
              </select>
            </label>
            <label>
              부 포지션
              <select value={cur.subPosition} onChange={(e) => setPos({ ...cur, subPosition: e.target.value })}>
                {SUB_POSITIONS.map((p) => <option key={p} value={p}>{POSITION_LABEL[p]}</option>)}
              </select>
            </label>
          </div>
          <p className="muted tiny" style={{ margin: 0 }}>이미 팀이 확정된 내전은 확정할 때의 포지션으로 점수를 계산해요.</p>
          <button className="btn primary block" disabled={busy} onClick={() => run(() => patch('/members/me/positions', cur), '포지션을 바꿨어요')}>
            저장
          </button>
        </div>
      </Card>

      <Card
        title={
          <>
            최고 티어 (직전 3시즌)
            <InfoTip title="최고 티어">
              최근 3시즌 동안 솔로 랭크에서 찍었던 <b>가장 높은 티어</b>예요. 지난 시즌 티어는 라이엇 API로 조회할 수 없어서 직접 적어요.
            </InfoTip>
          </>
        }
        right={<span className="muted tiny">관리자 승인 후 반영</span>}
      >
        <div className="row tight" style={{ marginBottom: 10 }}>
          <span className="small muted">지금</span>
          {u.peakTier ? <TierBadge tier={u.peakTier} rank={u.peakRank} lp={u.peakLp} /> : <span className="small">기록 없음</span>}
        </div>
        {data.peakRequest ? (
          <div className="info-box">
            <b>{data.peakRequest.peakTier ? <TierBadge tier={data.peakRequest.peakTier} rank={data.peakRequest.peakRank} lp={data.peakRequest.peakLp} /> : '기록 없음'}</b>(으)로 바꾸는 신청이 관리자 확인을 기다리고 있어요.
          </div>
        ) : (
          <div className="form">
            <TierSelect value={peak ?? { tier: u.peakTier || 'NONE', rank: u.peakRank || 'IV', lp: u.peakLp != null ? String(u.peakLp) : '' }} onChange={setPeak} />
            <button
              className="btn primary block"
              disabled={busy || !peak || !peak.tier || (APEX.includes(peak.tier) && !peak.lp)}
              onClick={async () => {
                if (peak && (await run(() => post('/members/me/peak-request', peakPayload(peak)), '변경 신청을 보냈어요'))) setPeak(null);
              }}
            >
              변경 신청
            </button>
          </div>
        )}
        {data.lastPeakDecision && (
          <p className="muted tiny">
            지난 신청: {data.lastPeakDecision.status === 'APPROVED' ? '승인' : `거절${data.lastPeakDecision.rejectReason ? ` (${data.lastPeakDecision.rejectReason})` : ''}`}
          </p>
        )}
      </Card>

      <Card title="라이엇 ID 변경 반영" right={<span className="muted tiny">관리자 승인 후 반영</span>}>
        {data.nicknameRequest ? (
          <div className="info-box">
            <b>{data.nicknameRequest.newNickname}</b>(으)로 바꾸는 신청이 관리자 확인을 기다리고 있어요.
          </div>
        ) : (
          <div className="form">
            <p className="muted small" style={{ margin: 0 }}>
              롤에서 라이엇 ID를 바꿨다면 새 ID를 적어 주세요. 지금 연결된 계정과 같은 계정인지 확인한 뒤 관리자가 승인해요.
            </p>
            <input value={riotId} onChange={(e) => setRiotId(e.target.value)} placeholder="새 닉네임#태그" autoCapitalize="none" />
            <button
              className="btn primary block"
              disabled={busy || !riotId.includes('#')}
              onClick={async () => {
                if (await run(() => post('/members/me/nickname-request', { newRiotId: riotId }), '변경 신청을 보냈어요')) setRiotId('');
              }}
            >
              변경 신청
            </button>
          </div>
        )}
        {data.lastNicknameDecision && (
          <p className="muted tiny">
            지난 신청 {data.lastNicknameDecision.newNickname}:{' '}
            {data.lastNicknameDecision.status === 'APPROVED' ? '승인' : `거절${data.lastNicknameDecision.rejectReason ? ` (${data.lastNicknameDecision.rejectReason})` : ''}`}
          </p>
        )}
      </Card>

      <Card title="비밀번호 변경">
        <div className="form">
          <input type="password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} autoComplete="current-password" placeholder="지금 비밀번호" />
          <input type="password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} autoComplete="new-password" placeholder="새 비밀번호 (8자 이상)" />
          <button
            className="btn block"
            disabled={busy || !pw.currentPassword || !pw.newPassword}
            onClick={async () => {
              if (await run(() => post('/auth/password', pw), '비밀번호를 바꿨어요')) setPw({ currentPassword: '', newPassword: '' });
            }}
          >
            비밀번호 바꾸기
          </button>
        </div>
      </Card>

      <button className="btn ghost block" onClick={logout}>
        로그아웃
      </button>

      <details className="card">
        <summary>회원 탈퇴</summary>
        <div className="form" style={{ marginTop: 8 }}>
          <p className="muted small" style={{ margin: 0 }}>
            탈퇴하면 아이디, 라이엇 ID, 랭크 정보가 바로 지워지고 되돌릴 수 없어요. 이미 치른 내전의 승패는 다른 회원 기록을 위해 이름 없이 남아요.
          </p>
          <input type="password" value={leavePw} onChange={(e) => setLeavePw(e.target.value)} placeholder="비밀번호 확인" autoComplete="current-password" />
          <button
            className="btn danger block"
            disabled={busy || !leavePw}
            onClick={async () => {
              if (!await askConfirm('정말 탈퇴할까요? 되돌릴 수 없어요.')) return;
              setBusy(true);
              try {
                await post('/auth/withdraw', { password: leavePw });
                toast.success('탈퇴했어요');
                await logout();
              } catch (e) {
                toast.error((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            탈퇴하기
          </button>
        </div>
      </details>
    </div>
  );
}
