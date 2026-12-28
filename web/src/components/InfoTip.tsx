import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

const EDGE = 12; // 화면 가장자리와 띄우는 거리
const GAP = 10; // 버튼과 말풍선 사이
const MAX_W = 280;

type Place = { left: number; top: number; width: number; arrow: number; above: boolean };

/**
 * 라벨 옆 (i) 버튼. 누르면 말풍선이 열리고, 바깥을 누르거나 Esc를 누르면 닫힌다.
 * 말풍선은 화면 안에 들어오도록 좌우 위치를 맞추고, 아래 공간이 모자라면 위로 연다.
 */
export default function InfoTip({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);
  const [shown, setShown] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const bubbleRef = useRef<HTMLSpanElement>(null);
  const id = useId();

  const measure = useCallback(() => {
    const btn = btnRef.current;
    const bubble = bubbleRef.current;
    if (!btn || !bubble) return;
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const b = btn.getBoundingClientRect();
    const width = Math.min(MAX_W, vw - EDGE * 2);
    // 버튼 왼쪽에 맞추되, 화면 밖으로 나가면 안쪽으로 민다
    const left = Math.max(EDGE, Math.min(b.left - 14, vw - width - EDGE));
    const center = b.left + b.width / 2;
    const arrow = Math.max(14, Math.min(center - left - 6, width - 26));
    const h = bubble.offsetHeight;
    const below = vh - b.bottom - GAP - EDGE;
    const above = b.top >= h + GAP + EDGE && below < h;
    const top = above ? b.top - GAP - h : b.bottom + GAP;
    setPlace({ left, top, width, arrow, above });
  }, []);

  useLayoutEffect(() => {
    if (!open) return setShown(false);
    measure();
    // 위치를 잡은 다음 프레임에 보여 줘야 열리는 움직임이 보인다
    const raf = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(raf);
  }, [open, measure]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, measure]);

  const style = place
    ? ({ left: place.left, top: place.top, width: place.width, '--arrow-left': `${place.arrow}px` } as CSSProperties)
    : undefined;

  return (
    <span className={`infotip${open && place && shown ? ' open' : ''}${place?.above ? ' above' : ''}`} ref={ref}>
      <button
        ref={btnRef}
        type="button"
        className="infotip-btn"
        aria-label={`${title} 도움말`}
        aria-expanded={open}
        aria-controls={id}
        onClick={(e) => {
          e.preventDefault();
          if (open) setPlace(null);
          setOpen((v) => !v);
        }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
          <path d="M12 11v6M12 7.5v.01" />
        </svg>
      </button>
      <span className="infotip-bubble" role="tooltip" id={id} ref={bubbleRef} style={style} hidden={!open}>
        <span className="infotip-title">{title}</span>
        <span className="infotip-body">{children}</span>
      </span>
    </span>
  );
}
