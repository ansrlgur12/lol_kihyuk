import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { DemoContext } from '../demo';
import { demoData } from '../demo';

/**
 * 로그인하지 않은 방문자용 화면.
 * 페이지를 예시 데이터로 그린 뒤 흐리게 덮고, 그 위에 로그인 안내를 띄운다.
 */
export default function LoginWall({ children }: { children: ReactNode }) {
  const loc = useLocation();
  return (
    <div className="wall">
      <div className="wall-content" aria-hidden="true" inert>
        <DemoContext.Provider value={demoData}>{children}</DemoContext.Provider>
      </div>
      <div className="wall-overlay">
        <div className="wall-card" role="dialog" aria-labelledby="wall-title">
          <span className="wall-lock" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="4" y="11" width="16" height="10" rx="2.5" />
              <path d="M8 11V8a4 4 0 0 1 8 0v3" />
            </svg>
          </span>
          <b id="wall-title">로그인이 필요합니다</b>
          <p>클랜원만 볼 수 있어요. 뒤에 보이는 내용은 예시예요.</p>
          <div className="wall-actions">
            <Link to="/login" state={{ from: loc.pathname }} className="btn primary block">
              로그인
            </Link>
            <Link to="/signup" className="btn block">
              가입 신청
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
