import type { ReactNode } from 'react';
import { POSITION_LABEL, signed, tierText } from '../format';

export function TierBadge({ tier, rank, lp, status }: { tier?: string | null; rank?: string | null; lp?: number | null; status?: string }) {
  if (status === 'FAILED') return <span className="badge tier-none">조회 실패</span>;
  return <span className={`badge tier-${(tier || 'none').toLowerCase()}`}>{tierText(tier, rank, lp)}</span>;
}

export function Pos({ p, dim }: { p?: string | null; dim?: boolean }) {
  if (!p) return <span className="pos muted">-</span>;
  return <span className={`pos pos-${p.toLowerCase()}${dim ? ' muted' : ''}`}>{POSITION_LABEL[p] || p}</span>;
}

export function Delta({ v }: { v?: number | null }) {
  if (v === null || v === undefined) return <span className="muted">-</span>;
  return <span className={v > 0 ? 'up' : v < 0 ? 'down' : 'muted'}>{signed(v)}</span>;
}

export function Champ({ c, size = 28, title }: { c?: { name: string; image: string } | null; size?: number; title?: string }) {
  if (!c) return <span className="champ empty" style={{ width: size, height: size }} />;
  return (
    <img
      className="champ"
      src={c.image}
      alt={c.name}
      title={title || c.name}
      width={size}
      height={size}
      loading="lazy"
      onError={(e) => ((e.currentTarget as HTMLImageElement).style.visibility = 'hidden')}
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
  return <div className="muted pad">{text}</div>;
}

export function ErrorBox({ error }: { error?: string | null }) {
  if (!error) return null;
  return <div className="error">{error}</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="muted pad">{children}</div>;
}

/** 내전MMR 추이 그래프 (외부 라이브러리 없이 SVG) */
export function MmrChart({ points }: { points: { after: number; at: string; type: string; delta: number; matchTitle?: string | null }[] }) {
  if (points.length < 2) return <Empty>경기를 치르면 내전MMR 추이가 여기에 그려져요.</Empty>;
  const W = 640;
  const H = 180;
  const P = 28;
  const vals = points.map((p) => p.after);
  const min = Math.min(...vals) - 10;
  const max = Math.max(...vals) + 10;
  const x = (i: number) => P + (i * (W - P * 2)) / (points.length - 1);
  const y = (v: number) => H - P - ((v - min) * (H - P * 2)) / Math.max(1, max - min);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.after).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="내전MMR 추이">
      <line x1={P} x2={W - P} y1={y(max - 10)} y2={y(max - 10)} className="grid" />
      <line x1={P} x2={W - P} y1={y(min + 10)} y2={y(min + 10)} className="grid" />
      <text x={4} y={y(max - 10) + 4} className="axis">{max - 10}</text>
      <text x={4} y={y(min + 10) + 4} className="axis">{min + 10}</text>
      <path d={d} className="line" />
      {points.map((p, i) => (
        <circle key={i} cx={x(i)} cy={y(p.after)} r={3.5} className={p.delta > 0 ? 'dot up' : p.delta < 0 ? 'dot down' : 'dot'}>
          <title>{`${p.after} (${signed(p.delta)}) ${p.matchTitle || p.type}`}</title>
        </circle>
      ))}
    </svg>
  );
}

export function Bar({ value, max = 100, tone }: { value: number; max?: number; tone?: 'blue' | 'red' | 'gold' }) {
  return (
    <div className="bar">
      <div className={`bar-fill ${tone || ''}`} style={{ width: `${Math.min(100, (value / Math.max(1, max)) * 100)}%` }} />
    </div>
  );
}
