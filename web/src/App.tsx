import type { ReactElement } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth';
import { Brand, Icon, Loading } from './components/ui';
import { SITE_NAME, RATING } from './format';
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
import AboutPage from './pages/About';
import ConsentPage from './pages/Consent';
import { PrivacyPage, TermsPage } from './pages/Legal';


const NAV = [
  { to: '/', label: '홈', icon: 'home' as const, end: true },
  { to: '/ranking', label: '랭킹', icon: 'trophy' as const },
  { to: '/matches', label: '내전', icon: 'swords' as const },
  { to: '/members', label: '회원', icon: 'users' as const },
  { to: '/me', label: '내 정보', icon: 'user' as const },
];

function Footer({ withTabbar }: { withTabbar: boolean }) {
  return (
    <footer className={`footer${withTabbar ? '' : ' no-tabbar'}`}>
      <p>{RATING}은 라이엇 공식 랭크나 매치메이킹 점수가 아니라, 클랜 내전 기록으로만 계산한 클랜 안의 점수예요. 승인된 클랜원만 볼 수 있어요.</p>
      <p>
        <NavLink to="/about">소개</NavLink> · <NavLink to="/terms">이용약관</NavLink> · <NavLink to="/privacy">개인정보처리방침</NavLink>
      </p>
      <p>
        {SITE_NAME}는 Riot Games의 &quot;Legal Jibber Jabber&quot; 정책에 따라 Riot Games 소유 자료를 사용해 만들었습니다. Riot Games는 이 사이트를
        보증하거나 후원하지 않습니다. League of Legends와 Riot Games는 Riot Games, Inc.의 상표 또는 등록 상표입니다.
      </p>
    </footer>
  );
}

function TopBar({ active }: { active: boolean }) {
  const { me, logout } = useAuth();
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <NavLink to="/">
          <Brand />
        </NavLink>
        {active && (
          <nav className="topnav">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end}>
                {n.label}
              </NavLink>
            ))}
            {me?.role === 'ADMIN' && <NavLink to="/admin">관리자</NavLink>}
          </nav>
        )}
        <div className="topbar-right">
          {active && me?.role === 'ADMIN' && (
            <NavLink to="/admin" className={({ isActive }) => `icon-btn${isActive ? ' active' : ''}`} title="관리자" aria-label="관리자">
              <Icon name="shield" />
            </NavLink>
          )}
          {me && (
            <button className="icon-btn" onClick={logout} title="로그아웃" aria-label="로그아웃">
              <Icon name="logout" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

function TabBar() {
  return (
    <nav className="tabbar">
      {NAV.map((n) => (
        <NavLink key={n.to} to={n.to} end={n.end}>
          <Icon name={n.icon} size={22} />
          {n.label}
        </NavLink>
      ))}
    </nav>
  );
}

function Guard({ children, admin }: { children: ReactElement; admin?: boolean }) {
  const { me, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <Loading />;
  if (!me) return loc.pathname === '/' ? <AboutPage /> : <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  if (me.status !== 'ACTIVE') return <Navigate to="/pending" replace />;
  if (me.needsConsent) return <ConsentPage />;
  if (admin && me.role !== 'ADMIN') return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const { me, loading } = useAuth();
  const active = me?.status === 'ACTIVE' && !me.needsConsent;
  return (
    <div className="app">
      <TopBar active={active} />
      <main className="main">
        <Routes>
          <Route path="/login" element={!loading && me ? <Navigate to={active ? '/' : '/pending'} replace /> : <LoginPage />} />
          <Route path="/signup" element={!loading && me ? <Navigate to="/" replace /> : <SignupPage />} />
          <Route path="/pending" element={<PendingPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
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
      <Footer withTabbar={active} />
      {active && <TabBar />}
    </div>
  );
}
