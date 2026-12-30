import type { ReactNode } from 'react';
import { POSITION_LABEL, RATING, signed, tierShort, tierText } from '../format';

export function TierBadge({ tier, rank, lp, status }: { tier?: string | null; rank?: string | null; lp?: number | null; status?: string }) {
  if (status === 'FAILED') return <span className="tier tier-none small">조회 실패</span>;
  return (
    <span className={`tier small tier-${(tier || 'none').toLowerCase()}`}>
      <span className="t-long">{tierText(tier, rank, lp)}</span>
      <span className="t-short">{tierShort(tier, rank, lp)}</span>
    </span>
  );
}

export function Pos({ p, dim }: { p?: string | null; dim?: boolean }) {
  if (!p) return <span className="pos dim">-</span>;
  return <span className={`pos${dim ? ' dim' : ''}`}>{POSITION_LABEL[p] || p}</span>;
}

export function Delta({ v }: { v?: number | null }) {
  if (v === null || v === undefined) return <span className="muted">-</span>;
  return <span className={v > 0 ? 'up' : v < 0 ? 'down' : 'muted'}>{signed(v)}</span>;
}

export function Champ({ c, size = 32, title }: { c?: { name: string; image: string } | null; size?: number; title?: string }) {
  if (!c) return <span className="champ noimg" style={{ width: size, height: size }} />;
  return (
    <img
      className="champ"
      src={c.image}
      alt={c.name}
      title={title || c.name}
      width={size}
      height={size}
      loading="lazy"
      style={{ borderRadius: Math.round(size / 3.5) }}
    />
  );
}

export function Card({ title, children, right, className }: { title?: ReactNode; children: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <section className={`card ${className || ''}`}>
      {(title || right) && (
        <div className="card-head">
          <h3>{title}</h3>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

export function Loading({ text = '불러오는 중…' }: { text?: string }) {
  return <div className="empty">{text}</div>;
}

/** 화면을 못 불러왔을 때만 쓴다. 버튼 결과는 토스트로 알린다. */
export function ErrorBox({ error }: { error?: string | null }) {
  if (!error) return null;
  return <div className="error">{error}</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Bar({ value, max = 100, tone }: { value: number; max?: number; tone?: 'blue' | 'red' | 'primary' }) {
  return (
    <div className="bar">
      <div className={`bar-fill ${tone || ''}`} style={{ width: `${Math.min(100, (value / Math.max(1, max)) * 100)}%` }} />
    </div>
  );
}

export function StatusBadge({ status, label }: { status: string; label: string }) {
  return <span className={`badge st-${status.toLowerCase()}`}>{label}</span>;
}

/** 점수 추이 그래프 (SVG) */
export function MmrChart({ points }: { points: { after: number; at: string; type: string; delta: number; matchTitle?: string | null }[] }) {
  if (points.length < 2) return <Empty>경기를 치르면 {RATING} 추이가 여기에 그려져요.</Empty>;
  const W = 600;
  const H = 200;
  const P = 30;
  const vals = points.map((p) => p.after);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const min = lo - 10;
  const max = hi + 10;
  const x = (i: number) => P + (i * (W - P * 1.5)) / (points.length - 1);
  const y = (v: number) => H - P - ((v - min) * (H - P * 2)) / Math.max(1, max - min);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.after).toFixed(1)}`).join(' ');
  const area = `${d} L${x(points.length - 1).toFixed(1)},${H - P} L${x(0).toFixed(1)},${H - P} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={`${RATING} 추이`}>
      <line x1={P} x2={W - P / 2} y1={y(hi)} y2={y(hi)} className="grid" />
      <line x1={P} x2={W - P / 2} y1={y(lo)} y2={y(lo)} className="grid" />
      <text x={0} y={y(hi) + 4} className="axis">{hi}</text>
      <text x={0} y={y(lo) + 4} className="axis">{lo}</text>
      <path d={area} className="area" />
      <path d={d} className="line" />
      {points.length <= 60 &&
        points.map((p, i) => (
          <circle key={i} cx={x(i)} cy={y(p.after)} r={4} className={p.delta > 0 ? 'dot up' : p.delta < 0 ? 'dot down' : 'dot'}>
            <title>{`${p.after} (${signed(p.delta)}) ${p.matchTitle || p.type}`}</title>
          </circle>
        ))}
    </svg>
  );
}

/** 아이콘 (외부 의존 없이 SVG) */
export function Icon({ name, size = 22 }: { name: 'home' | 'trophy' | 'bracket' | 'megaphone' | 'swords' | 'users' | 'user' | 'shield' | 'logout' | 'copy' | 'refresh' | 'plus' | 'upload' | 'chat' | 'menu' | 'list' | 'bell' | 'heart' | 'chart' | 'thumbdown' | 'sun' | 'moon'; size?: number }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  switch (name) {
    case 'home':
      return <svg {...p}><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg>;
    case 'megaphone':
      return <svg {...p}><path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" /></svg>;
    case 'bracket':
      return <svg {...p}><path d="M3 5h5v5H3M3 14h5v5H3M8 7.5h4v9H8M12 12h4M16 9.5h5v5h-5" /></svg>;
    case 'trophy':
      return <svg {...p}><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z" /><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" /></svg>;
    case 'swords':
      return <svg {...p}><path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M9.5 6.5 14 2h3v3l-4.5 4.5" /></svg>;
    case 'users':
      return <svg {...p}><circle cx="9" cy="8" r="4" /><path d="M2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 9M22 21a7 7 0 0 0-4-6.3" /></svg>;
    case 'user':
      return <svg {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>;
    case 'shield':
      return <svg {...p}><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" /><path d="m9 12 2 2 4-4" /></svg>;
    case 'logout':
      return <svg {...p}><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3" /></svg>;
    case 'copy':
      return <svg {...p}><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" /></svg>;
    case 'list':
      return (
        <svg {...p}>
          <path d="M8 6h12M8 12h12M8 18h12" />
          <circle cx="4" cy="6" r="1" />
          <circle cx="4" cy="12" r="1" />
          <circle cx="4" cy="18" r="1" />
        </svg>
      );
    case 'thumbdown':
      return <svg {...p}><path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.7a2 2 0 0 0-2 1.7l-1.4 9A2 2 0 0 0 4.3 15zM17 2h2.7A2.3 2.3 0 0 1 22 4.3v6.4a2.3 2.3 0 0 1-2.3 2.3H17" /></svg>;
    case 'chart':
      return <svg {...p}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>;
    case 'heart':
      return <svg {...p}><path d="M12 20.5s-7.5-4.6-9.3-9.6C1.5 7.3 3.8 4 7.3 4c2 0 3.6 1.1 4.7 2.7C13.1 5.1 14.7 4 16.7 4c3.5 0 5.8 3.3 4.6 6.9-1.8 5-9.3 9.6-9.3 9.6z" /></svg>;
    case 'sun':
      return <svg {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>;
    case 'moon':
      return <svg {...p}><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /></svg>;
    case 'bell':
      return <svg {...p}><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z" /><path d="M10.3 20a1.9 1.9 0 0 0 3.4 0" /></svg>;
    case 'menu':
      return (
        <svg {...p}>
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      );
    case 'chat':
      return (
        <svg {...p}>
          <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
        </svg>
      );
    case 'upload':
      return (
        <svg {...p}>
          <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />
        </svg>
      );
    case 'refresh':
      return <svg {...p}><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5" /></svg>;
    case 'plus':
      return <svg {...p}><path d="M12 5v14M5 12h14" /></svg>;
  }
}

export function Brand() {
  return (
    <span className="brand">
      JUYEOP<b>.LOL</b>
    </span>
  );
}

const APEX_TIERS = ['MASTER', 'GRANDMASTER', 'CHALLENGER'];
const apexLp = (tier?: string | null, lp?: number | null) => (tier && APEX_TIERS.includes(tier) ? lp : null);

/** 회원 한 줄 정보: 주·부 포지션, 현재 티어, 직전 3시즌 최고 티어 */
export function PlayerTags({ p }: { p: any }) {
  return (
    <span className="ptags-box">
    <span className="ptags">
      <span className="pt-pos">
        <Pos p={p.mainPosition} />
        <Pos p={p.subPosition} dim />
      </span>
      <span className="pt-tiers">
        <span className="pt-tier">
          <span className="tag-label">현재</span> <TierBadge tier={p.soloTier} rank={p.soloRank} lp={apexLp(p.soloTier, p.soloLp)} status={p.tierStatus} />
        </span>
        <span className="pt-tier">
          <span className="tag-label">최고</span> {p.peakTier ? <TierBadge tier={p.peakTier} rank={p.peakRank} lp={apexLp(p.peakTier, p.peakLp)} /> : <span className="tag-label">-</span>}
        </span>
      </span>
    </span>
    </span>
  );
}
