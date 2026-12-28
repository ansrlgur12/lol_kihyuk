import { TIER_LABEL } from '../format';

export const TIER_ORDER = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'];
export const APEX = ['MASTER', 'GRANDMASTER', 'CHALLENGER'];

export interface PeakValue {
  tier: string;
  rank: string;
  lp: string;
}

/** 티어 + 단계 고르기. 마스터 이상은 단계 대신 최고 점수(LP)를 적는다 */
export default function TierSelect({ value, onChange }: { value: PeakValue; onChange: (v: PeakValue) => void }) {
  const { tier, rank, lp } = value;
  const apex = APEX.includes(tier);
  return (
    <div className="tier-select">
      <select value={tier} onChange={(e) => onChange({ tier: e.target.value, rank: rank || 'IV', lp })}>
        <option value="">선택해 주세요</option>
        <option value="NONE">기록 없음 (언랭)</option>
        {TIER_ORDER.map((t) => (
          <option key={t} value={t}>
            {TIER_LABEL[t]}
          </option>
        ))}
      </select>
      {tier && tier !== 'NONE' && !apex && (
        <select value={rank || 'IV'} onChange={(e) => onChange({ tier, rank: e.target.value, lp })} aria-label="단계">
          {['IV', 'III', 'II', 'I'].map((r) => (
            <option key={r} value={r}>
              {r === 'I' ? '1' : r === 'II' ? '2' : r === 'III' ? '3' : '4'}
            </option>
          ))}
        </select>
      )}
      {apex && (
        <span className="lp-input">
          <input inputMode="numeric" pattern="[0-9]*" placeholder="최고 점수" value={lp} onChange={(e) => onChange({ tier, rank, lp: e.target.value.replace(/\D/g, '').slice(0, 4) })} aria-label="최고 점수(LP)" />
          <span>LP</span>
        </span>
      )}
    </div>
  );
}

/** 서버로 보낼 값 */
export function peakPayload(v: PeakValue) {
  return { peakTier: v.tier, peakRank: v.rank, ...(APEX.includes(v.tier) ? { peakLp: Number(v.lp || 0) } : {}) };
}
