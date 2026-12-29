import { useEffect, useState } from 'react';
import { get } from '../api';
import { Champ, Empty, Loading } from './ui';
import { duration, kdaText } from '../format';

/** 내전 한 경기에서 한 회원의 빌드: 아이템 순서, 스킬트리, 룬 */
export default function BuildDetail({ matchId, userId }: { matchId: string; userId: string }) {
  const [b, setB] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    get(`/matches/${matchId}/build/${userId}`).then(setB, (e) => setErr(e.message));
  }, [matchId, userId]);
  if (err) return <Empty>{err}</Empty>;
  if (!b) return <Loading text="빌드를 불러오는 중…" />;
  if (!b.available) return <Empty>{b.reason}</Empty>;

  const spellOf = (key: string) => b.championSpells?.spells?.find((s: any) => s.key === key);
  const levels = Array.from({ length: Math.max(18, b.skillOrder.length) }, (_, i) => i + 1).slice(0, b.skillOrder.length || 18);
  return (
    <div className="build">
      <div className="build-sec">
        <div className="row">
          <Champ c={b.champion} size={44} />
          <div className="col grow">
            <b>
              {b.champion?.name} · {kdaText(b.kills, b.deaths, b.assists)}
            </b>
            <span className="muted small">
              레벨 {b.level ?? '-'} · CS {b.cs} ({b.csPerMin}){b.durationSec ? ` · ${duration(b.durationSec)}` : ''}
            </span>
          </div>
          <div className="mini-icons">
            {b.spells?.map((s: any, i: number) => <img key={i} src={s.image} alt={s.name} title={s.name} width={24} height={24} />)}
          </div>
        </div>
        <div className="build-stats">
          <span>피해량 <b>{b.damage?.toLocaleString()}</b></span>
          {b.damagePerMin != null && <span>분당 피해 <b>{b.damagePerMin.toLocaleString()}</b></span>}
          {b.physicalDamage != null && <span>물리 <b>{b.physicalDamage.toLocaleString()}</b></span>}
          {b.magicDamage != null && <span>마법 <b>{b.magicDamage.toLocaleString()}</b></span>}
          {b.trueDamage != null && <span>고정 <b>{b.trueDamage.toLocaleString()}</b></span>}
          <span>받은 피해 <b>{b.damageTaken?.toLocaleString()}</b></span>
          <span>골드 <b>{b.gold?.toLocaleString()}</b></span>
          <span>시야 <b>{b.visionScore}</b></span>
        </div>
      </div>

      <div className="build-sec">
        <h4>최종 아이템</h4>
        <div className="items">
          {b.finalItems.map((it: any, i: number) => <img key={i} src={it.image} alt={it.name} title={it.name} width={32} height={32} />)}
        </div>
      </div>

      {b.coreItems.length > 0 && (
        <div className="build-sec">
          <h4>핵심 아이템 순서</h4>
          <div className="core-path">
            {b.coreItems.map((it: any, i: number) => (
              <div key={i} className="core-item">
                <img src={it.image} alt={it.name} title={it.name} width={36} height={36} />
                <span className="tiny muted">{it.minute}분</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {b.source !== 'REPLAY' && (
      <div className="build-sec">
        <h4>스킬트리</h4>
        {b.skillOrder.length ? (
          <>
            <div className="row tight" style={{ marginBottom: 8 }}>
              <span className="small muted">선마 순서</span>
              {b.skillMaxOrder.map((k: string, i: number) => (
                <span key={k} className="row tight">
                  {i > 0 && <span className="muted">›</span>}
                  {spellOf(k)?.image ? <img className="skill-ico" src={spellOf(k).image} alt={k} title={spellOf(k).name} /> : null}
                  <b>{k}</b>
                </span>
              ))}
            </div>
            <div className="skill-grid-wrap">
              <table className="skill-grid">
                <tbody>
                  {['Q', 'W', 'E', 'R'].map((k) => (
                    <tr key={k}>
                      <th>
                        {spellOf(k)?.image ? <img className="skill-ico" src={spellOf(k).image} alt={k} title={spellOf(k).name} /> : k}
                      </th>
                      {levels.map((lv) => {
                        const on = b.skillOrder[lv - 1]?.key === k;
                        return <td key={lv} className={on ? `on k-${k}` : ''}>{on ? lv : ''}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <Empty>타임라인을 아직 불러오지 못했어요.</Empty>
        )}
      </div>
      )}

      {b.itemTimeline.length > 0 && (
        <div className="build-sec">
          <h4>아이템 구매 순서</h4>
          <div className="item-timeline">
            {b.itemTimeline.map((g: any) => (
              <div key={g.minute} className="it-group">
                <div className="items">
                  {g.items.map((it: any, i: number) => <img key={i} src={it.image} alt={it.name} title={it.name} width={28} height={28} />)}
                </div>
                <span className="tiny muted">{g.minute}분</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {b.runes?.primary && (
        <div className="build-sec">
          <h4>룬</h4>
          <div className="runes">
            {[b.runes.primary, b.runes.secondary].filter(Boolean).map((st: any, i: number) => (
              <div key={i} className="rune-col">
                <div className="row tight">
                  {st.style?.image && <img src={st.style.image} alt="" width={20} height={20} />}
                  <b className="small">{st.style?.name}</b>
                </div>
                {st.perks.map((r: any, j: number) => (
                  <div key={j} className="row tight small">
                    {r.image && <img src={r.image} alt="" width={j === 0 && i === 0 ? 30 : 22} height={j === 0 && i === 0 ? 30 : 22} />}
                    <span>{r.name}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
          {b.runes.shards.length > 0 && <div className="small muted" style={{ marginTop: 6 }}>능력치: {b.runes.shards.join(' · ')}</div>}
        </div>
      )}
    </div>
  );
}
