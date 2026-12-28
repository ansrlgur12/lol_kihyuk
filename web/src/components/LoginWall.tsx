import type { MouseEvent, ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { DemoContext, demoData } from '../demo';
import { useToast } from '../toast';

/**
 * 로그인하지 않은 방문자용 화면.
 * 페이지는 그대로 보여 주되 흐리게 하고, 무엇이든 누르면 로그인 안내 후 로그인 창으로 보낸다.
 */
export default function LoginWall({ children }: { children: ReactNode }) {
  const loc = useLocation();
  const nav = useNavigate();
  const toast = useToast();
  const isPublic = (e: MouseEvent) => !!(e.target as HTMLElement).closest?.('[data-public]');
  const block = (e: MouseEvent) => {
    if (isPublic(e)) return;
    e.preventDefault();
    e.stopPropagation();
  };
  const goLogin = (e: MouseEvent) => {
    if (isPublic(e)) return;
    block(e);
    toast.info('로그인이 필요합니다');
    nav('/login', { state: { from: loc.pathname } });
  };
  return (
    <div className="wall" onMouseDownCapture={block} onClickCapture={goLogin}>
      <div className="wall-content" aria-hidden="true">
        <DemoContext.Provider value={demoData}>{children}</DemoContext.Provider>
      </div>
    </div>
  );
}
