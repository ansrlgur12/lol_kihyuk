import { Link } from 'react-router-dom';
import { Card } from '../components/ui';
import { CONTACT, RATING, SITE_NAME } from '../format';

const EFFECTIVE = '2026년 12월 28일';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="legal-sec">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

export function TermsPage() {
  return (
    <div className="stack legal">
      <Link to="/about" className="small">‹ {SITE_NAME} 소개</Link>
      <Card>
        <h2>이용약관</h2>
        <p className="muted small">시행일: {EFFECTIVE}</p>
        <Section title="제1조 목적">
          <p>이 약관은 {SITE_NAME}(이하 &quot;사이트&quot;)가 제공하는 리그 오브 레전드 클랜 내전 관리 서비스를 이용하는 조건과 절차를 정합니다.</p>
        </Section>
        <Section title="제2조 서비스 내용">
          <ul>
            <li>클랜원 가입 신청과 운영자(관리자) 승인</li>
            <li>내전 생성·참가 신청, {RATING}과 포지션을 반영한 팀 구성</li>
            <li>관리자가 여는 토너먼트(2·4·8팀 대진표) 운영과 결과 기록</li>
            <li>라이엇 게임즈 대회 코드로 치른 내전의 결과 기록, 개인 전적과 {RATING} 관리</li>
            <li>라이엇 게임즈 API로 받은 회원의 랭크·숙련도 등 게임 정보 표시</li>
          </ul>
          <p>서비스는 무료이며, 승인된 클랜원만 이용할 수 있습니다.</p>
        </Section>
        <Section title="제3조 가입과 승인">
          <ul>
            <li>가입은 이 약관과 개인정보처리방침, 내 내전 기록·게임 정보 공개에 동의한 뒤 신청할 수 있습니다.</li>
            <li>만 14세 미만은 가입할 수 없습니다.</li>
            <li>관리자는 클랜원 여부와 라이엇 계정 본인 여부를 확인한 뒤 승인하며, 확인되지 않으면 거절할 수 있습니다.</li>
          </ul>
        </Section>
        <Section title="제4조 회원의 의무">
          <ul>
            <li>본인의 라이엇 계정으로만 가입해야 하며, 다른 사람의 계정을 적으면 안 됩니다.</li>
            <li>다른 회원을 비방하거나 서비스 운영을 방해하는 행동을 하면 안 됩니다.</li>
            <li>대회 코드는 해당 경기 참가자끼리만 사용해야 합니다.</li>
          </ul>
        </Section>
        <Section title={`제5조 ${RATING}`}>
          <p>
            {RATING}은 클랜 내전 결과로만 계산하는 클랜 안의 점수이며, 라이엇 게임즈의 공식 랭크나 점수와 무관합니다. 팀을 고르게 나누는 데 쓰며, 금전이나 보상과 연결되지 않습니다.
          </p>
        </Section>
        <Section title="제6조 이용 제한과 탈퇴">
          <ul>
            <li>회원은 언제든지 내 정보 화면에서 탈퇴할 수 있습니다.</li>
            <li>제4조를 어기면 관리자가 이용을 정지할 수 있으며, 정지 사유를 알려 드립니다.</li>
          </ul>
        </Section>
        <Section title="제7조 서비스 변경과 중단">
          <p>사이트는 개인이 운영하는 비영리 서비스로, 운영상 필요하거나 라이엇 게임즈 API 정책이 바뀌면 기능을 바꾸거나 중단할 수 있습니다. 중요한 변경은 사이트나 클랜 채널로 미리 알립니다.</p>
        </Section>
        <Section title="제8조 라이엇 게임즈 관련">
          <p>
            {SITE_NAME}는 Riot Games의 &quot;Legal Jibber Jabber&quot; 정책에 따라 Riot Games 소유 자료를 사용해 만들었습니다. Riot Games는 이 사이트를 보증하거나 후원하지 않습니다.
            League of Legends와 Riot Games는 Riot Games, Inc.의 상표 또는 등록 상표입니다.
          </p>
        </Section>
        <Section title="제9조 책임의 한계">
          <p>사이트는 라이엇 게임즈 API 장애 등 운영자가 통제할 수 없는 사유로 정보가 늦거나 틀리게 보이는 경우 책임을 지지 않습니다. 다만 운영자는 잘못된 기록을 바로잡기 위해 노력합니다.</p>
        </Section>
        <Section title="문의">
          <p>{CONTACT}</p>
        </Section>
      </Card>
    </div>
  );
}

export function PrivacyPage() {
  return (
    <div className="stack legal">
      <Link to="/about" className="small">‹ {SITE_NAME} 소개</Link>
      <Card>
        <h2>개인정보처리방침</h2>
        <p className="muted small">시행일: {EFFECTIVE}</p>
        <Section title="1. 수집하는 정보">
          <ul>
            <li>가입할 때 입력: 아이디, 비밀번호(복원할 수 없게 암호화해 저장), 라이엇 ID(게임 이름#태그), 주·부 포지션</li>
            <li>라이엇 게임즈 API로 받는 정보: 라이엇 계정 식별값(PUUID), 솔로·자유 랭크 티어와 전적, 소환사 레벨·아이콘, 챔피언 숙련도, 지금 게임 중인지 여부</li>
            <li>대회 코드로 치른 내전·토너먼트의 경기 기록: 챔피언, KDA, 아이템 구매 순서, 스킬 순서, 룬, 포지션</li>
            <li>서비스 이용 기록: 내전 참가·결과, {RATING} 변동, 동의 일시, 로그인 세션 쿠키, 접속 IP(보안 기록)</li>
          </ul>
        </Section>
        <Section title="2. 이용 목적">
          <ul>
            <li>클랜원 확인과 가입 승인, 로그인</li>
            <li>내전·토너먼트 팀 구성과 결과 기록, 개인 전적과 {RATING} 계산</li>
            <li>클랜원끼리 서로의 내전 기록과 게임 정보를 보여 주는 것</li>
            <li>부정 이용 방지와 서비스 보안</li>
          </ul>
        </Section>
        <Section title="3. 공개 범위">
          <p>회원의 라이엇 ID, 포지션, 랭크·숙련도 정보, 내전 기록과 {RATING}은 관리자가 승인한 클랜원에게만 보입니다. 로그인하지 않은 사람이나 검색엔진에는 보이지 않습니다.</p>
        </Section>
        <Section title="4. 보관 기간과 파기">
          <ul>
            <li>탈퇴할 때까지 보관합니다.</li>
            <li>탈퇴하면 아이디, 비밀번호, 라이엇 ID, PUUID, 랭크 정보를 바로 지우고 &quot;탈퇴한 회원&quot;으로 바꿉니다.</li>
            <li>다른 회원의 전적이 맞도록, 이미 치른 내전의 승패와 점수 변동은 이름 없이 남깁니다.</li>
            <li>로그인 세션은 최대 14일, 라이엇 API 응답 임시 저장은 최대 37일 뒤 자동으로 지웁니다.</li>
          </ul>
        </Section>
        <Section title="5. 다른 곳에 주는 정보">
          <p>회원 정보를 팔거나 다른 회사에 주지 않습니다. 게임 정보를 조회하려고 라이엇 ID와 PUUID를 라이엇 게임즈 API에 보내며, 이 과정에는 라이엇 게임즈의 정책이 적용됩니다. 처리를 맡기는 업체는 없습니다.</p>
        </Section>
        <Section title="6. 회원의 권리">
          <ul>
            <li>내 정보와 기록은 언제든지 사이트에서 볼 수 있습니다.</li>
            <li>포지션은 직접 바꾸고, 라이엇 ID가 바뀌면 변경 신청으로 고칠 수 있습니다.</li>
            <li>동의를 철회하려면 내 정보 화면에서 탈퇴하면 됩니다.</li>
          </ul>
        </Section>
        <Section title="7. 안전 조치">
          <ul>
            <li>비밀번호는 bcrypt로 암호화해 저장하고, 모든 접속은 https로 암호화합니다.</li>
            <li>로그인 세션은 자바스크립트에서 읽을 수 없는 쿠키로 관리합니다.</li>
            <li>회원 관리 기능은 관리자만 쓸 수 있습니다.</li>
          </ul>
        </Section>
        <Section title="8. 만 14세 미만">
          <p>만 14세 미만은 가입할 수 없으며, 확인되면 계정을 지웁니다.</p>
        </Section>
        <Section title="9. 개인정보 담당자와 문의">
          <p>{SITE_NAME} 운영자 · {CONTACT}</p>
        </Section>
      </Card>
    </div>
  );
}
