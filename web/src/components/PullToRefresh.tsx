import { useEffect, useRef, useState } from 'react';
import { Icon } from './ui';

/** 홈 화면 앱(아이폰 바로가기 등)일 때만: 맨 위에서 아래로 당기면 새로고침 */
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
const TRIGGER = 70;

export default function PullToRefresh() {
  const [pull, setPull] = useState(0);
  const [loading, setLoading] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const dist = useRef(0);

  useEffect(() => {
    if (!standalone()) return;
    const onStart = (e: TouchEvent) => {
      if (window.scrollY > 0 || e.touches.length !== 1 || document.querySelector('.dialog-back, .menu-sheet-back')) return (start.current = null);
      start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      dist.current = 0;
    };
    const onMove = (e: TouchEvent) => {
      if (!start.current) return;
      const dy = e.touches[0].clientY - start.current.y;
      const dx = Math.abs(e.touches[0].clientX - start.current.x);
      if (dy <= 0 || dx > dy || window.scrollY > 0) {
        dist.current = 0;
        setPull(0);
        return;
      }
      dist.current = Math.min(dy * 0.5, 110);
      setPull(dist.current);
    };
    const onEnd = () => {
      if (!start.current) return;
      start.current = null;
      if (dist.current >= TRIGGER) {
        setLoading(true);
        setPull(TRIGGER);
        window.location.reload();
      } else setPull(0);
      dist.current = 0;
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  if (!pull && !loading) return null;
  const ready = pull >= TRIGGER;
  return (
    <div className="ptr" style={{ transform: `translate(-50%, ${pull - 44}px)`, opacity: Math.min(1, pull / TRIGGER) }}>
      <span className={`ptr-ic${ready ? ' ready' : ''}${loading ? ' spin' : ''}`} style={{ transform: loading ? undefined : `rotate(${pull * 3}deg)` }}>
        <Icon name="refresh" size={18} />
      </span>
    </div>
  );
}
