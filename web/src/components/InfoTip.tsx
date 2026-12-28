import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

/** 라벨 옆 (i) 버튼. 누르면 말풍선이 열리고, 바깥을 누르거나 Esc를 누르면 닫힌다. */
export default function InfoTip({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <span className={`infotip${open ? ' open' : ''}`} ref={ref}>
      <button
        type="button"
        className="infotip-btn"
        aria-label={`${title} 도움말`}
        aria-expanded={open}
        aria-controls={id}
        onClick={(e) => {
          e.preventDefault();
          setOpen((v) => !v);
        }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
          <path d="M12 11v6M12 7.5v.01" />
        </svg>
      </button>
      <span className="infotip-bubble" role="tooltip" id={id}>
        <span className="infotip-title">{title}</span>
        <span className="infotip-body">{children}</span>
      </span>
    </span>
  );
}
