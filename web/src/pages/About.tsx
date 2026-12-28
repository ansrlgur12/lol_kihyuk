import { Link } from 'react-router-dom';
import { AuthBackdrop } from '../components/Hero';
import { useAuth } from '../auth';
import { Brand, Card, Pos } from '../components/ui';
import { SITE_NAME } from '../format';

/** 로그인 없이 보는 첫 화면. 라이엇 심사자가 읽으므로 영어로 쓴다. 팀 예시는 가짜 데이터. */
const SAMPLE = {
  BLUE: [
    ['TOP', 'Player A#KR1', 1240],
    ['JUNGLE', 'Player B#KR1', 1180],
    ['MID', 'Player C#KR1', 1310],
    ['ADC', 'Player D#KR1', 1095],
    ['SUPPORT', 'Player E#KR1', 1120],
  ],
  RED: [
    ['TOP', 'Player F#KR1', 1205],
    ['JUNGLE', 'Player G#KR1', 1260],
    ['MID', 'Player H#KR1', 1150],
    ['ADC', 'Player I#KR1', 1190],
    ['SUPPORT', 'Player J#KR1', 1135],
  ],
} as const;

const APIS: [string, string][] = [
  ['account-v1', 'Look up a member’s PUUID from their Riot ID when they sign up.'],
  ['league-v4', 'Read the current Solo/Duo rank. Used to set the starting in-house rating and shown on profiles.'],
  ['summoner-v4', 'Profile icon and summoner level on member profiles.'],
  ['champion-mastery-v4', 'Top champion masteries on member profiles.'],
  ['spectator-v5', 'Shows which members are currently in a game.'],
  ['tournament-v5', 'Creates one tournament code per match, limited to the 10 players on the two teams, and reads the result after the game.'],
  ['match-v5', 'Loads match details and timeline for those tournament-code games only (champions, KDA, items, skill order).'],
];

export default function AboutPage() {
  const { me } = useAuth();
  return (
    <div className="stack about" lang="en">
      <AuthBackdrop champ="Yasuo" />
      <div className="auth-hero" style={{ paddingBottom: 4 }}>
        <Brand />
        <p>In-house match manager for one League of Legends clan</p>
      </div>

      <Card>
        <p style={{ marginTop: 0 }}>
          {SITE_NAME} is a private website for one League of Legends clan on the Korean server, with more than 20 members. We play in-house 5v5 custom games two or more
          nights a week, and on match nights usually everyone joins. The site handles sign-ups, team splits, tournament codes and match history for those games.
        </p>
        <div className="btn-row">
          {me ? (
            <Link to="/" className="btn primary">Go to site</Link>
          ) : (
            <>
              <Link to="/login" className="btn primary">Log in</Link>
              <Link to="/signup" className="btn">Sign up</Link>
            </>
          )}
        </div>
      </Card>

      <Card title="What it does">
        <ul className="plain-list">
          <li>Members sign up with their Riot ID. A clan admin approves each account before it can see any member data.</li>
          <li>Any member can open a room for 10, 20 or 30 players. A 20- or 30-player room is split into separate 10-player games.</li>
          <li>Teams are split 5v5 by an in-house rating and each player’s main and secondary role. The admin can swap players before locking the teams.</li>
          <li>Admins can also run a single-elimination tournament for 2, 4 or 8 teams. Winners move on to the next round.</li>
          <li>When teams are locked, the site creates a tournament code that only those 10 players can use.</li>
          <li>After the game the admin presses refresh, the result comes back from the tournament API, and each member’s in-house record updates.</li>
        </ul>
      </Card>

      <Card title="Team split" right={<span className="badge warn">Sample data</span>}>
        <div className="teams">
          {(['BLUE', 'RED'] as const).map((team) => (
            <div key={team} className={`team team-${team.toLowerCase()}`}>
              <div className="team-head">
                <span className="team-name">{team === 'BLUE' ? 'Blue' : 'Red'}</span>
                <span className="small">
                  Total <b>{SAMPLE[team].reduce((s, r) => s + r[2], 0)}</b>
                </span>
              </div>
              {SAMPLE[team].map(([lane, name, rating]) => (
                <div key={name} className="slot">
                  <span className="lane">
                    <Pos p={lane} />
                  </span>
                  <b className="grow small">{name}</b>
                  <b className="small">{rating}</b>
                </div>
              ))}
            </div>
          ))}
        </div>
        <p className="muted small">
          The in-house rating moves only with results of our own custom games (+10 for a win, −5 or −10 for a loss). It is not a Riot rank or MMR, and the site says so next to every
          rating.
        </p>
      </Card>

      <Card title="Riot API usage">
        <div className="list">
          {APIS.map(([name, use]) => (
            <div key={name} className="item" style={{ alignItems: 'flex-start' }}>
              <code className="api-name">{name}</code>
              <span className="small">{use}</span>
            </div>
          ))}
        </div>
        <p className="muted small">Champion, item and rune images come from Data Dragon. Responses are cached so the site stays well inside the rate limits.</p>
      </Card>

      <Card title="Members and data">
        <ul className="plain-list">
          <li>Only approved, logged-in clan members can see rankings, match history and profiles. Pages are not indexed by search engines.</li>
          <li>Members agree at sign-up to share their in-house records and Riot game info with other members, and can delete their account at any time.</li>
          <li>The site is free. There is no betting, no paid features and no ads.</li>
        </ul>
      </Card>

      <div className="row" style={{ justifyContent: 'center', gap: 16 }}>
        <Link to="/terms" className="small">Terms of Service (KR)</Link>
        <Link to="/privacy" className="small">Privacy Policy (KR)</Link>
      </div>
    </div>
  );
}
