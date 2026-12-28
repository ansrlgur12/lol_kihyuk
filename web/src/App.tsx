import type { ReactElement } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth';
import { Loading } from './components/ui';
import LoginPage from './pages/Login';
import SignupPage from './pages/Signup';
import PendingPage from './pages/Pending';
import HomePage from './pages/Home';
import RankingPage from './pages/Ranking';
import MatchesPage from './pages/Matches';
import MatchDetailPage from './pages/MatchDetail';
import MembersPage from './pages/Members';
import MemberPage from './pages/Member';
import MyPage from './pages/MyPage';
import AdminPage from './pages/Admin';

function Footer() {
  return (
    <footer className="footer">
      <p>
        내전MMR은 라이엇 공식 MMR이 아니라 클랜 내전 기록으로만 계산한 점수예요. 사이트는 승인된 클랜원만 볼 수 있어요.
      </p>
      <p>
        이 사이트는 Riot Games의 &quot;Legal Jibber Jabber&quot; 정책에 따라 Riot Games 소유 자료를 사용해 만들었습니다. Riot Games는 이
        사이트를 보증하거나 후원하지 않습니다. League of Legends와 Riot Games는 Riot Games, Inc.의 상표 또는 등록 상표입니다.
      </p>
    </footer>
  );
}

function Header() {
  const { me, logout } = useAuth();
  const active = me?.status === 'ACTIVE';
  return (
    <header className="header">
      <div className="header-inner">
        <NavLink to="/" className="brand">
          클랜 내전
        </NavLink>
        {active && (
          <nav className="nav">
            <NavLink to="/" end>홈</NavLink>
            <NavLink to="/ranking">랭킹</NavLink>
            <NavLink to="/matches">내전</NavLink>
            <NavLink to="/members">회원</NavLink>
            <NavLink to="/me">내 정보</NavLink>
            {me?.role === 'ADMIN' && <NavLink to="/admin">관리자</NavLink>}
          </nav>
        )}
        <div className="header-right">
          {me ? (
            <>
              <span className="muted small">{me.nickname}</span>
              <button className="btn ghost small" onClick={logout}>
                로그아웃
              </button>
            </>
          ) : null}
        </div>
      </div>
    </header>
  );
}

function Guard({ children, admin }: { children: ReactElement; admin?: boolean }) {
  const { me, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <Loading />;
  if (!me) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  if (me.status !== 'ACTIVE') return <Navigate to="/pending" replace />;
  if (admin && me.role !== 'ADMIN') return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const { me, loading } = useAuth();
  return (
    <div className="app">
      <Header />
      <main className="main">
        <Routes>
          <Route path="/login" element={!loading && me ? <Navigate to={me.status === 'ACTIVE' ? '/' : '/pending'} replace /> : <LoginPage />} />
          <Route path="/signup" element={!loading && me ? <Navigate to="/" replace /> : <SignupPage />} />
          <Route path="/pending" element={<PendingPage />} />
          <Route path="/" element={<Guard><HomePage /></Guard>} />
          <Route path="/ranking" element={<Guard><RankingPage /></Guard>} />
          <Route path="/matches" element={<Guard><MatchesPage /></Guard>} />
          <Route path="/matches/:id" element={<Guard><MatchDetailPage /></Guard>} />
          <Route path="/members" element={<Guard><MembersPage /></Guard>} />
          <Route path="/members/:id" element={<Guard><MemberPage /></Guard>} />
          <Route path="/me" element={<Guard><MyPage /></Guard>} />
          <Route path="/admin" element={<Guard admin><AdminPage /></Guard>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <Footer />
    </div>
  );
}
