import { TIER_LABEL } from '../format';

export const TIER_ORDER = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'];
const APEX = ['MASTER', 'GRANDMASTER', 'CHALLENGER'];

/** 티어 + 단계 고르기 (마스터 이상은 단계 없음) */
export default function TierSelect({ tier, rank, onChange }: { tier: string; rank: string; onChange: (tier: string, rank: string) => void }) {
  const apex = APEX.includes(tier);
  return (
    <div className="tier-select">
      <select value={tier} onChange={(e) => onChange(e.target.value, rank || 'IV')}>
        <option value="">선택해 주세요</option>
        <option value="NONE">기록 없음 (언랭)</option>
        {TIER_ORDER.map((t) => (
          <option key={t} value={t}>
            {TIER_LABEL[t]}
          </option>
        ))}
      </select>
      {tier && tier !== 'NONE' && !apex && (
        <select value={rank || 'IV'} onChange={(e) => onChange(tier, e.target.value)} aria-label="단계">
          {['IV', 'III', 'II', 'I'].map((r) => (
            <option key={r} value={r}>
              {r.length === 1 ? '1' : r === 'II' ? '2' : r === 'III' ? '3' : '4'}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
