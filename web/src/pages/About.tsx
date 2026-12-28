import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import { Brand, Card, Pos } from '../components/ui';
import { RATING, RATING_NOTE, SITE_NAME } from '../format';

/** 로그인 전에 누구나 볼 수 있는 소개 화면 (라이엇 운영 키 심사용 포함). 아래 예시는 가짜 데이터다. */
const SAMPLE_BLUE = [
  ['TOP', 'Sample A#KR1', 1240],
  ['JUNGLE', 'Sample B#KR1', 1180],
  ['MID', 'Sample C#KR1', 1310],
  ['ADC', 'Sample D#KR1', 1095],
  ['SUPPORT', 'Sample E#KR1', 1120],
] as const;
const SAMPLE_RED = [
  ['TOP', 'Sample F#KR1', 1205],
  ['JUNGLE', 'Sample G#KR1', 1260],
  ['MID', 'Sample H#KR1', 1150],
  ['ADC', 'Sample I#KR1', 1190],
  ['SUPPORT', 'Sample J#KR1', 1135],
] as const;

export default function AboutPage() {
  const { me } = useAuth();
  const sum = (t: readonly (readonly [string, string, number])[]) => t.reduce((s, r) => s + r[2], 0);
  return (
    <div className="stack about">
      <div className="auth-hero" style={{ paddingBottom: 6 }}>
        <Brand />
        <p>리그 오브 레전드 클랜 내전 관리 사이트</p>
      </div>

      <Card>
        <p style={{ marginTop: 0 }}>
          {SITE_NAME}는 20명이 넘는 한 리그 오브 레전드 클랜이 일주일에 두 번 이상 여는 내전(사용자 설정 게임)을 운영하려고 만든 비공개 사이트예요. 관리자가 승인한 클랜원만 이용할 수 있어요.
        </p>
        <div className="btn-row">
          {me ? (
            <Link to="/" className="btn primary">사이트로 가기</Link>
          ) : (
            <>
              <Link to="/login" className="btn primary">로그인</Link>
              <Link to="/signup" className="btn">가입 신청</Link>
            </>
          )}
        </div>
      </Card>

      <Card title="이렇게 써요">
        <ol className="steps">
          <li><b>가입:</b> 라이엇 ID를 적으면 솔로 랭크 티어를 조회해 처음 {RATING}을 정하고, 관리자가 클랜원인지 확인해 승인해요.</li>
          <li><b>내전 모집:</b> 회원 누구나 내전을 열고, 선착순 10명이 참가해요. 넘치면 대기자로 들어가요.</li>
          <li><b>팀 나누기:</b> 126가지 조합을 모두 계산해 {RATING} 합과 주·부 포지션이 가장 고른 5:5를 추천해요.</li>
          <li><b>경기:</b> 팀을 확정하면 그 10명만 들어갈 수 있는 대회 코드를 만들어 줘요.</li>
          <li><b>결과:</b> 경기 뒤 관리자가 결과를 불러오면 승패와 경기 기록이 반영되고 {RATING}이 바뀌어요.</li>
        </ol>
      </Card>

      <Card title="화면 예시" right={<span className="badge warn">예시 데이터</span>}>
        <p className="muted small" style={{ marginTop: 0 }}>아래는 실제 회원이 아닌 예시 데이터로 만든 팀 추천 화면이에요.</p>
        <div className="teams">
          {[
            ['BLUE', SAMPLE_BLUE],
            ['RED', SAMPLE_RED],
          ].map(([team, rows]) => (
            <div key={team as string} className={`team team-${(team as string).toLowerCase()}`}>
              <div className="team-head">
                <span className="team-name">{team === 'BLUE' ? '블루' : '레드'}</span>
                <span className="small">합 <b>{sum(rows as any)}</b></span>
              </div>
              {(rows as any).map(([lane, name, rating]: any) => (
                <div key={name} className="slot">
                  <span className="lane"><Pos p={lane} /></span>
                  <b className="grow small">{name}</b>
                  <b className="small">{rating}</b>
                </div>
              ))}
            </div>
          ))}
        </div>
        <p className="muted tiny">{RATING_NOTE}. 클랜 안에서 팀을 고르게 나누는 데만 써요.</p>
      </Card>

      <Card title="라이엇 게임즈 API 사용">
        <ul className="api-list">
          <li><b>account-v1</b> 가입 때 라이엇 ID로 계정 확인 (PUUID)</li>
          <li><b>league-v4</b> 솔로 랭크 티어로 처음 {RATING} 정하기, 프로필 랭크 표시</li>
          <li><b>summoner-v4</b> 프로필 아이콘과 레벨</li>
          <li><b>champion-mastery-v4</b> 프로필 챔피언 숙련도</li>
          <li><b>spectator-v5</b> 지금 게임 중인 클랜원 표시</li>
          <li><b>tournament-v5</b> 확정된 10명만 들어가는 대회 코드 발급, 경기 결과 받기</li>
          <li><b>match-v5</b> 대회 코드로 치른 내전의 기록·타임라인 (빌드, 스킬 순서)</li>
          <li><b>Data Dragon</b> 챔피언·아이템·룬 이미지와 이름</li>
        </ul>
        <p className="muted tiny">회원의 게임 정보는 가입 때 동의를 받고, 승인된 클랜원에게만 보여요. 유료 기능이나 내기는 없어요.</p>
      </Card>

      <Card title="For Riot Games reviewers">
        <p className="small" style={{ margin: 0 }}>
          {SITE_NAME} is a private, members-only website for one League of Legends clan (20+ members, in-house custom games two or more times a week). Members sign up with their Riot
          ID and are approved by a clan admin. The site balances 5v5 teams by a clan-internal rating and lane preference, issues tournament codes restricted to the 10
          participants, and imports results via tournament-v5 and match-v5. The clan rating is calculated only from in-house results and is not presented as an official
          rank or MMR. Members consent at sign-up to sharing their in-house records and game info with other approved members. No monetization, no betting. Data is shown
          only to logged-in approved members and is not indexed by search engines.
        </p>
      </Card>

      <div className="row" style={{ justifyContent: 'center', gap: 16 }}>
        <Link to="/terms" className="small">이용약관</Link>
        <Link to="/privacy" className="small">개인정보처리방침</Link>
      </div>
    </div>
  );
}
