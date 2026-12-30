import ResultsPage from './pages/Results';
import PatchNotesPage from './pages/PatchNotes';
import ChampionStatsPage from './pages/ChampionStats';
import { useEffect, useState, type ReactElement } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { useToast } from './toast';
import { useAuth } from './auth';
import { get } from './api';
import { disablePush, enablePush, pushState, pushSupported } from './push';
import { Brand, Icon, Loading } from './components/ui';
import { SITE_NAME, RATING } from './format';
import LoginPage from './pages/Login';
import SignupPage from './pages/Signup';
import PendingPage from './pages/Pending';
import HomePage from './pages/Home';
import RankingPage from './pages/Ranking';
import MatchesPage from './pages/Matches';
import MatchDetailPage, { AutoTeamsPage } from './pages/MatchDetail';
import PullToRefresh from './components/PullToRefresh';
import MembersPage from './pages/Members';
import MemberPage from './pages/Member';
import MyPage from './pages/MyPage';
import AdminPage from './pages/Admin';
import { NoticeDetailPage, NoticesPage } from './pages/Notices';
import AboutPage from './pages/About';
import ConsentPage from './pages/Consent';
import { PrivacyPage, TermsPage } from './pages/Legal';
import LoginWall from './components/LoginWall';
import { CommunityPage, PostDetailPage } from './pages/Community';


const NAV = [
  { to: '/', label: '홈', icon: 'home' as const, end: true },
  { to: '/ranking', label: '랭킹', icon: 'trophy' as const },
  { to: '/matches', label: '모집', icon: 'swords' as const },
  { to: '/results', label: '전적', icon: 'list' as const },
  { to: '/champions', label: '챔피언', icon: 'chart' as const },
  { to: '/tournaments', label: '토너먼트', icon: 'bracket' as const },
  { to: '/members', label: '멤버', icon: 'users' as const },
  { to: '/community', label: '커뮤니티', icon: 'chat' as const },
  { to: '/notices', label: '공지', icon: 'megaphone' as const },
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

/** 관리자가 처리할 요청(가입 승인, 라이엇 ID 변경)이 있는지. 화면을 옮기거나 30초마다 다시 본다 */
function useAdminAlert(enabled: boolean) {
  const loc = useLocation();
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled) return setCount(0);
    let alive = true;
    const load = () =>
      get('/admin/summary')
        .then((s: any) => alive && setCount((s.pending || 0) + (s.nicknameRequests || 0) + (s.peakRequests || 0)))
        .catch(() => {});
    load();
    const t = setInterval(load, 30_000);
    window.addEventListener('admin-requests-changed', load);
    window.addEventListener('focus', load);
    return () => {
      alive = false;
      clearInterval(t);
      window.removeEventListener('admin-requests-changed', load);
      window.removeEventListener('focus', load);
    };
  }, [enabled, loc.pathname]);
  return count;
}

/** 새 모집 알림 켜기·끄기 (켜면 금색 종) */
function PushBell() {
  const toast = useToast();
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const ok = pushSupported();
  useEffect(() => {
    if (ok) pushState().then(setOn).catch(() => setOn(false));
  }, [ok]);
  if (!ok) return null;
  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (on) {
        await disablePush();
        setOn(false);
        toast.info('모집 알림을 껐어요');
      } else {
        await enablePush();
        setOn(true);
        toast.success('모집 알림을 켰어요');
      }
    } catch (e) {
      toast.error((e as Error).message || '알림을 켜지 못했어요');
    } finally {
      setBusy(false);
    }
  };
  return (
    <button className={`icon-btn bell${on ? ' active' : ''}`} onClick={toggle} title={on ? '모집 알림 끄기' : '모집 알림 켜기'} aria-label={on ? '모집 알림 끄기' : '모집 알림 켜기'} aria-pressed={on}>
      <Icon name="bell" />
    </button>
  );
}

/** 라이트·다크 모드 전환 (브라우저에 저장, 처음은 라이트) */
function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark');
  const flip = () => {
    const next = !dark;
    setDark(next);
    if (next) document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
    try {
      localStorage.setItem('theme', next ? 'dark' : 'light');
    } catch {}
  };
  return (
    <button className="icon-btn" onClick={flip} aria-label={dark ? '라이트 모드' : '다크 모드'} title={dark ? '라이트 모드' : '다크 모드'}>
      <Icon name={dark ? 'sun' : 'moon'} />
    </button>
  );
}

function TopBar({ active }: { active: boolean; }) {
  const { me, logout } = useAuth();
  const alert = useAdminAlert(active && me?.role === 'ADMIN');
  return (
    <>
    <PullToRefresh />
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
            {me?.role === 'ADMIN' && (
              <NavLink to="/admin" className="has-dot">
                관리자{alert > 0 && <span className="red-dot" />}
              </NavLink>
            )}
          </nav>
        )}
        <div className="topbar-right">
          <ThemeToggle />
          {active && me?.status === 'ACTIVE' && <PushBell />}
          {active && me?.role === 'ADMIN' && (
            <NavLink to="/admin" className={({ isActive }) => `icon-btn${isActive ? ' active' : ''}`} title="관리자" aria-label="관리자">
              <Icon name="shield" />
              {alert > 0 && <span className="red-dot" />}
            </NavLink>
          )}
          {me ? (
            <button className="icon-btn" onClick={logout} title="로그아웃" aria-label="로그아웃">
              <Icon name="logout" />
            </button>
          ) : (
            <Link to="/login" className="btn small primary">
              로그인
            </Link>
          )}
        </div>
      </div>
    </header>
    </>
  );
}

/** 모바일 아래 메뉴: 자주 쓰는 4개 + 전체 메뉴(햄버거) */
const TAB_MAIN = ['/', '/ranking', '/matches', '/community'];
function TabBar() {
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [loc.pathname]);
  const inMenu = !NAV.filter((n) => TAB_MAIN.includes(n.to)).some((n) => (n.end ? loc.pathname === n.to : loc.pathname.startsWith(n.to)));
  return (
    <>
      {open && (
        <div className="menu-sheet-back" onClick={() => setOpen(false)}>
          <nav className="menu-sheet" onClick={(e) => e.stopPropagation()}>
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.end} className="menu-tile">
                <Icon name={n.icon} size={24} />
                {n.label}
              </NavLink>
            ))}
          </nav>
        </div>
      )}
      <nav className="tabbar">
        {NAV.filter((n) => TAB_MAIN.includes(n.to)).map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setOpen(false)}>
            <Icon name={n.icon} size={22} />
            {n.label}
          </NavLink>
        ))}
        <a href="#" className={open || inMenu ? 'active' : ''} onClick={(e) => { e.preventDefault(); setOpen(!open); }} aria-label="전체 메뉴">
          <Icon name="menu" size={22} />
          메뉴
        </a>
      </nav>
    </>
  );
}

/** 로그인이 필요한 화면에 로그인 없이 들어오면 알림을 띄우고 로그인 창으로 보낸다 */
function NeedLogin() {
  const toast = useToast();
  const loc = useLocation();
  useEffect(() => {
    toast.info('로그인이 필요합니다');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
}

function Guard({ children, admin, preview }: { children: ReactElement; admin?: boolean; preview?: boolean }) {
  const { me, loading } = useAuth();
  if (loading) return <Loading />;
  // 홈·랭킹·내전·회원은 로그인 전에도 예시 화면을 흐리게 보여 주고, 나머지는 로그인 창으로
  if (!me) return preview ? <LoginWall>{children}</LoginWall> : <NeedLogin />;
  if (me.status !== 'ACTIVE') return <Navigate to="/pending" replace />;
  if (me.needsConsent) return <ConsentPage />;
  if (admin && me.role !== 'ADMIN') return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const { me, loading } = useAuth();
  const active = me?.status === 'ACTIVE' && !me.needsConsent;
  // 로그인하지 않은 방문자도 메뉴를 보고 둘러볼 수 있다
  const showNav = active || (!loading && !me);
  return (
    <div className="app">
      <TopBar active={showNav} />
      <main className="main">
        <Routes>
          <Route path="/login" element={!loading && me ? <Navigate to={active ? '/' : '/pending'} replace /> : <LoginPage />} />
          <Route path="/signup" element={!loading && me ? <Navigate to="/" replace /> : <SignupPage />} />
          <Route path="/pending" element={<PendingPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/notices" element={<NoticesPage />} />
          <Route path="/notices/:id" element={<NoticeDetailPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/" element={<Guard preview><HomePage /></Guard>} />
          <Route path="/ranking" element={<Guard preview><RankingPage /></Guard>} />
          <Route path="/matches" element={<Guard preview><MatchesPage key="s" /></Guard>} />
          <Route path="/matches/:id" element={<Guard><MatchDetailPage /></Guard>} />
          <Route path="/matches/:id/teams" element={<Guard><AutoTeamsPage /></Guard>} />
          <Route path="/tournaments" element={<Guard preview><MatchesPage key="t" kind="TOURNAMENT" /></Guard>} />
          <Route path="/tournaments/:id" element={<Guard><MatchDetailPage /></Guard>} />
          <Route path="/members" element={<Guard preview><MembersPage /></Guard>} />
          <Route path="/members/:id" element={<Guard><MemberPage /></Guard>} />
          <Route path="/community" element={<Guard><CommunityPage /></Guard>} />
          <Route path="/results" element={<Guard><ResultsPage /></Guard>} />
          <Route path="/champions" element={<Guard><ChampionStatsPage /></Guard>} />
          <Route path="/patch" element={<PatchNotesPage />} />
          <Route path="/community/:id" element={<Guard><PostDetailPage /></Guard>} />
          <Route path="/me" element={<Guard><MyPage /></Guard>} />
          <Route path="/admin" element={<Guard admin><AdminPage /></Guard>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <Footer withTabbar={showNav} />
      {showNav && <TabBar />}
    </div>
  );
}
