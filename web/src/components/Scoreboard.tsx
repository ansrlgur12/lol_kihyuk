import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import BuildDetail from './BuildDetail';
import { Delta, TierBadge } from './ui';
import { duration } from '../format';

/** 회원 이름은 전적으로 가는 링크 (줄의 나머지를 누르면 펼쳐짐) */
function PlayerName({ p }: { p: any }) {
  const text = p.nickname || p.riotId;
  if (!p.memberId) return <b className="ellipsis">{text}</b>;
  return (
    <Link to={`/members/${p.memberId}`} className="sb-link ellipsis" onClick={(e) => e.stopPropagation()}>
      {text}
    </Link>
  );
}

type Img = { name: string; image: string } | null | undefined;

function Icon({ c, size, round }: { c: Img; size: number; round?: boolean }) {
  if (!c?.image) return <span className={`sb-ic noimg${round ? ' round' : ''}`} style={{ width: size, height: size }} />;
  return <img className={`sb-ic${round ? ' round' : ''}`} src={c.image} alt={c.name} title={c.name} width={size} height={size} />;
}

function kdaRatio(k: number, d: number, a: number) {
  if (!d) return { text: 'Perfect', cls: 'kda-5' };
  const r = (k + a) / d;
  return { text: `${r.toFixed(2)}:1`, cls: r >= 5 ? 'kda-5' : r >= 4 ? 'kda-4' : r >= 3 ? 'kda-3' : '' };
}

/** 경기 결과 표 (OP.GG 종합 탭 형태, PC): 팀별 챔피언·스펠·룬, 레이팅 변화, KDA, 피해량, 와드, CS, 아이템 */
function DesktopTable({ r, m }: { r: any; m: any }) {
  const [open, setOpen] = useState<string | null>(null);
  const members = new Map<string, any>((m.joined || []).map((p: any) => [p.userId, p]));
  const mins = r.durationSec ? r.durationSec / 60 : null;
  const maxDealt = Math.max(1, ...r.players.map((p: any) => p.damage || 0));
  const maxTaken = Math.max(1, ...r.players.map((p: any) => p.damageTaken || 0));
  const teams = [...r.teams].sort((a: any, b: any) => Number(b.win) - Number(a.win));
  const blue = r.teams.find((t: any) => t.side === 'BLUE');
  const red = r.teams.find((t: any) => t.side === 'RED');
  const kills = (t: any) => r.players.filter((p: any) => p.teamId === t.teamId).reduce((s: number, p: any) => s + (p.kills || 0), 0);

  const teamBlock = (t: any) => {
    const tk = kills(t);
    const side = t.side.toLowerCase();
    return (
      <div className={`sb-team sb-${side}${t.win ? ' win' : ' lose'}`}>
        <div className="sb-row sb-head">
          <span className="sb-title">
            <b className={t.win ? 'win' : 'lose'}>{t.win ? '승리' : '패배'}</b> ({t.side === 'BLUE' ? '블루팀' : '레드팀'})
          </span>
          <span className="sb-c-rate">레이팅</span>
          <span className="sb-c-kda">KDA</span>
          <span className="sb-c-dmg">피해량</span>
          <span className="sb-c-ward">와드</span>
          <span className="sb-c-cs">CS</span>
          <span className="sb-c-items">아이템</span>
        </div>
        {r.players
          .filter((p: any) => p.teamId === t.teamId)
          .map((p: any, i: number) => {
            const mem = p.memberId ? members.get(p.memberId) : null;
            const ratio = kdaRatio(p.kills || 0, p.deaths || 0, p.assists || 0);
            const kp = tk ? Math.round((((p.kills || 0) + (p.assists || 0)) / tk) * 100) : 0;
            const csm = p.csPerMin ?? (mins ? +(p.cs / mins).toFixed(1) : null);
            const key = p.memberId || `g${t.teamId}-${i}`;
            return (
              <Fragment key={key}>
                <div className={`sb-row sb-player${p.memberId ? ' clickable' : ''}${p.memberId && open === p.memberId ? ' open' : ''}`} onClick={() => p.memberId && setOpen(open === p.memberId ? null : p.memberId)}>
                  <span className="sb-champ">
                    <Icon c={p.champion} size={38} />
                    {p.level != null && <span className="sb-lv">{p.level}</span>}
                  </span>
                  <span className="sb-load">
                    <span className="sb-col2">
                      <Icon c={p.spells?.[0]} size={18} />
                      <Icon c={p.spells?.[1]} size={18} />
                    </span>
                    <span className="sb-col2">
                      <Icon c={p.keystone} size={18} round />
                      <Icon c={p.subStyle} size={18} round />
                    </span>
                  </span>
                  <span className="sb-name">
                    <PlayerName p={p} />
                    {mem && <span className="sb-sub"><TierBadge tier={mem.soloTier} rank={mem.soloRank} lp={mem.soloLp} /></span>}
                  </span>
                  <span className="sb-c-rate">
                    {mem ? (
                      <>
                        <b className="sb-delta"><Delta v={mem.mmrDelta} /></b>
                        <span className="tiny muted">{mem.mmr}</span>
                      </>
                    ) : (
                      <span className="badge">게스트</span>
                    )}
                  </span>
                  <span className="sb-c-kda">
                    <span className="sb-kda">
                      {p.kills}/{p.deaths}/{p.assists} <span className="tiny muted">({kp}%)</span>
                    </span>
                    <span className={`sb-ratio ${ratio.cls}`}>{ratio.text}</span>
                  </span>
                  <span className="sb-c-dmg">
                    <span className="sb-dmg">
                      <span className="sb-num">{p.damage?.toLocaleString() ?? '-'}</span>
                      <span className="sb-bar"><i className="dealt" style={{ width: `${((p.damage || 0) / maxDealt) * 100}%` }} /></span>
                    </span>
                    <span className="sb-dmg">
                      <span className="sb-num muted">{p.damageTaken?.toLocaleString() ?? '-'}</span>
                      <span className="sb-bar"><i className="taken" style={{ width: `${((p.damageTaken || 0) / maxTaken) * 100}%` }} /></span>
                    </span>
                  </span>
                  <span className="sb-c-ward">
                    <span>{p.controlWards ?? '-'}</span>
                    <span className="tiny muted">
                      {p.wardsPlaced ?? '-'} / {p.wardsKilled ?? '-'}
                    </span>
                  </span>
                  <span className="sb-c-cs">
                    <span>{p.cs}</span>
                    {csm != null && <span className="tiny muted">분당 {csm}</span>}
                  </span>
                  <span className="sb-c-items">
                    {(p.slots || p.items || []).slice(0, 7).map((src: string | null, j: number) =>
                      src ? <img key={j} className="sb-item" src={src} alt="" /> : <span key={j} className="sb-item noimg" />,
                    )}
                  </span>
                </div>
                {open === p.memberId && p.memberId && (
                  <div className="sb-detail">
                    <BuildDetail matchId={m.id} userId={p.memberId} />
                  </div>
                )}
              </Fragment>
            );
          })}
      </div>
    );
  };

  const obj = (t: any) =>
    (
      [
        ['포탑', t?.objectives?.tower],
        ['억제기', t?.objectives?.inhibitor],
        ['드래곤', t?.objectives?.dragon],
        ['바론', t?.objectives?.baron],
        ['전령', t?.objectives?.herald],
        ['유충', t?.objectives?.horde],
      ] as [string, number | null][]
    ).filter(([, v]) => v !== null && v !== undefined);
  const bk = blue ? kills(blue) : 0;
  const rk = red ? kills(red) : 0;
  const bg = blue?.gold || 0;
  const rg = red?.gold || 0;

  const summary = (
    <div className="sb-summary">
      <div className="sb-obj blue">
        {obj(blue).map(([k, v]) => (
          <span key={k}>
            {k} <b>{v}</b>
          </span>
        ))}
      </div>
      <div className="sb-totals">
        <div className="sb-total">
          <span className="l">{bk}</span>
          <span className="sb-split">
            <i className="b" style={{ width: `${bk + rk ? (bk / (bk + rk)) * 100 : 50}%` }} />
            <i className="r" />
          </span>
          <span className="r">{rk}</span>
          <em>총 킬</em>
        </div>
        {bg + rg > 0 && (
          <div className="sb-total">
            <span className="l">{bg.toLocaleString()}</span>
            <span className="sb-split">
              <i className="b" style={{ width: `${(bg / (bg + rg)) * 100}%` }} />
              <i className="r" />
            </span>
            <span className="r">{rg.toLocaleString()}</span>
            <em>총 골드</em>
          </div>
        )}
      </div>
      <div className="sb-obj red">
        {obj(red).map(([k, v]) => (
          <span key={k}>
            {k} <b>{v}</b>
          </span>
        ))}
      </div>
    </div>
  );

  return (
    <div className="scoreboard sb-desktop">
      {teamBlock(teams[0])}
      {summary}
      {teamBlock(teams[1])}
    </div>
  );
}

const TIER_LETTER: Record<string, string> = { IRON: 'I', BRONZE: 'B', SILVER: 'S', GOLD: 'G', PLATINUM: 'P', EMERALD: 'E', DIAMOND: 'D', MASTER: 'M', GRANDMASTER: 'GM', CHALLENGER: 'C' };
const RANK_N: Record<string, string> = { I: '1', II: '2', III: '3', IV: '4' };
function TierChip({ mem }: { mem: any }) {
  if (!mem?.soloTier) return null;
  const apex = ['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(mem.soloTier);
  return <span className={`tchip tc-${mem.soloTier.toLowerCase()}`}>{TIER_LETTER[mem.soloTier] || '?'}{apex ? '' : RANK_N[mem.soloRank] || ''}</span>;
}
const kfmt = (n: number | null | undefined) => (n === null || n === undefined ? '-' : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

function teamSum(r: any, t: any, k: string) {
  return r.players.filter((p: any) => p.teamId === t.teamId).reduce((a: number, p: any) => a + (p[k] || 0), 0);
}

/** 모바일 종합: OP.GG 앱처럼 한 사람 두 줄 */
function MobileOverview({ r, m }: { r: any; m: any }) {
  const [open, setOpen] = useState<string | null>(null);
  const members = new Map<string, any>((m.joined || []).map((p: any) => [p.userId, p]));
  const mins = r.durationSec ? r.durationSec / 60 : null;
  const maxDealt = Math.max(1, ...r.players.map((p: any) => p.damage || 0));
  const teams = [...r.teams].sort((a: any, b: any) => Number(b.win) - Number(a.win));
  return (
    <div className="mb-board sb-mobile">
      {teams.map((t: any) => {
        const side = t.side === 'BLUE' ? 'blue' : 'red';
        const o = t.objectives || {};
        return (
          <div key={t.teamId} className={`mb-team ${t.win ? 'win' : 'lose'}`}>
            <div className="mb-head">
              <span>
                <b className={t.win ? 'blue' : 'red'}>{t.win ? '승리' : '패배'}</b> <span className="muted">({t.side === 'BLUE' ? '블루' : '레드'})</span>{' '}
                <b>
                  {teamSum(r, t, 'kills')} / {teamSum(r, t, 'deaths')} / {teamSum(r, t, 'assists')}
                </b>
              </span>
              <span className={`mb-obj ${side}`}>
                {o.baron != null && <>바론 <b>{o.baron}</b></>}
                {o.dragon != null && <>드래곤 <b>{o.dragon}</b></>}
                {o.tower != null && <>포탑 <b>{o.tower}</b></>}
              </span>
            </div>
            {r.players
              .filter((p: any) => p.teamId === t.teamId)
              .map((p: any, i: number) => {
                const mem = p.memberId ? members.get(p.memberId) : null;
                const ratio = kdaRatio(p.kills || 0, p.deaths || 0, p.assists || 0);
                const csm = p.csPerMin ?? (mins ? +(p.cs / mins).toFixed(1) : null);
                const isOpen = !!p.memberId && open === p.memberId;
                return (
                  <Fragment key={p.memberId || `g${t.teamId}-${i}`}>
                    <div className={`mb-row${p.memberId ? ' clickable' : ''}${isOpen ? ' open' : ''}`} onClick={() => p.memberId && setOpen(isOpen ? null : p.memberId)}>
                      <span className="sb-champ">
                        <Icon c={p.champion} size={42} />
                        {p.level != null && <span className="sb-lv">{p.level}</span>}
                      </span>
                      <span className="sb-load">
                        <span className="sb-col2">
                          <Icon c={p.spells?.[0]} size={18} />
                          <Icon c={p.spells?.[1]} size={18} />
                        </span>
                        <span className="sb-col2">
                          <Icon c={p.keystone} size={18} round />
                          <Icon c={p.subStyle} size={18} round />
                        </span>
                      </span>
                      <span className="mb-main">
                        <span className="mb-name">
                          <TierChip mem={mem} />
                          <PlayerName p={p} />
                        </span>
                        <span className="mb-kda">
                          {p.kills}/{p.deaths}/{p.assists}
                          <span className={`sb-ratio ${ratio.cls}`}>{ratio.text}</span>
                        </span>
                      </span>
                      <span className="mb-right">
                        <span className="mb-top">
                          {mem ? <b className="mb-delta"><Delta v={mem.mmrDelta} /></b> : <span className="badge mb-guest">게스트</span>}
                        </span>
                        <span className="mb-items">
                          {(p.slots || p.items || []).slice(0, 7).map((src: string | null, j: number) =>
                            src ? <img key={j} src={src} alt="" /> : <span key={j} className="noimg" />,
                          )}
                        </span>
                        <span className="mb-stats">
                          <span className="muted">
                            CS {p.cs}
                            {csm != null ? ` (${csm})` : ''}
                          </span>
                          <span className={`mb-dmg ${side}`}>
                            <i style={{ width: `${((p.damage || 0) / maxDealt) * 100}%` }} />
                            <em>{kfmt(p.damage)}</em>
                          </span>
                        </span>
                      </span>
                    </div>
                    {isOpen && (
                      <div className="sb-detail">
                        <BuildDetail matchId={m.id} userId={p.memberId} />
                      </div>
                    )}
                  </Fragment>
                );
              })}
          </div>
        );
      })}
    </div>
  );
}

const METRICS: [string, string][] = [
  ['kills', '챔피언 처치'],
  ['gold', '골드 획득'],
  ['damage', '챔피언에게 가한 피해'],
  ['damageTaken', '받은 피해'],
  ['wardsPlaced', '와드 설치'],
  ['cs', 'CS'],
];

/** 팀 분석: 지표별 팀 합계와 사람별 막대 */
function TeamAnalysis({ r, m }: { r: any; m: any }) {
  const [k, setK] = useState('damage');
  const blue = r.teams.find((t: any) => t.side === 'BLUE');
  const red = r.teams.find((t: any) => t.side === 'RED');
  const metrics = METRICS.filter(([key]) => r.players.some((p: any) => p[key] != null));
  const max = Math.max(1, ...r.players.map((p: any) => p[k] || 0));
  const b = blue ? teamSum(r, blue, k) : 0;
  const rr = red ? teamSum(r, red, k) : 0;
  const col = (t: any, side: string) => (
    <div className="ta-col">
      <div className={`ta-col-head ${side}`}>{t?.side === 'BLUE' ? '블루' : '레드'} {t?.win ? '승리' : '패배'}</div>
      {r.players
        .filter((p: any) => p.teamId === t?.teamId)
        .sort((a: any, c: any) => (c[k] || 0) - (a[k] || 0))
        .map((p: any, i: number) => (
          <div key={i} className="ta-row">
            <Icon c={p.champion} size={28} />
            <span className="ta-bar">
              <span className="ta-name ellipsis">{p.nickname || p.riotId}</span>
              <span className={`ta-track ${side}`}><i style={{ width: `${((p[k] || 0) / max) * 100}%` }} /></span>
            </span>
            <b className="ta-val">{(p[k] ?? 0).toLocaleString()}</b>
          </div>
        ))}
    </div>
  );
  return (
    <div className="stack">
      <div className="seg ta-seg">
        {metrics.map(([key, label]) => (
          <button key={key} className={k === key ? 'active' : ''} onClick={() => setK(key)}>
            {label}
          </button>
        ))}
      </div>
      <div className="sb-total ta-total">
        <span className="l">{b.toLocaleString()}</span>
        <span className="sb-split">
          <i className="b" style={{ width: `${b + rr ? (b / (b + rr)) * 100 : 50}%` }} />
          <i className="r" />
        </span>
        <span className="r">{rr.toLocaleString()}</span>
      </div>
      <div className="ta-cols">
        {col(blue, 'blue')}
        {col(red, 'red')}
      </div>
    </div>
  );
}

/** 빌드: 한 사람을 골라 빌드·룬 보기 */
function BuildTab({ r, m }: { r: any; m: any }) {
  const list = [...r.teams].sort((a: any, b: any) => Number(b.win) - Number(a.win)).flatMap((t: any) => r.players.filter((p: any) => p.teamId === t.teamId));
  const [sel, setSel] = useState(0);
  const p = list[sel];
  return (
    <div className="stack">
      <div className="bt-pick">
        {list.map((x: any, i: number) => (
          <button key={i} className={`bt-champ ${x.teamId === 100 ? 'blue' : 'red'}${i === sel ? ' on' : ''}`} onClick={() => setSel(i)} title={x.nickname || x.riotId}>
            <Icon c={x.champion} size={40} />
          </button>
        ))}
      </div>
      <div className="bt-who">
        <b>{p?.nickname || p?.riotId}</b>
        {!p?.memberId && <span className="badge">게스트</span>}
      </div>
      {p?.memberId ? (
        <BuildDetail key={p.memberId} matchId={m.id} userId={p.memberId} />
      ) : (
        <div className="stack">
          <div>
            <div className="field-label">최종 아이템</div>
            <div className="mb-items big">
              {(p?.slots || []).map((src: string | null, j: number) => (src ? <img key={j} src={src} alt="" /> : <span key={j} className="noimg" />))}
            </div>
          </div>
          <div>
            <div className="field-label">스펠 · 룬</div>
            <div className="row tight">
              <Icon c={p?.spells?.[0]} size={28} />
              <Icon c={p?.spells?.[1]} size={28} />
              <Icon c={p?.keystone} size={28} round />
              <Icon c={p?.subStyle} size={28} round />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** 결과 화면: 종합 / 팀 분석 / 빌드 탭 */
export default function Scoreboard({ r, m }: { r: any; m: any }) {
  const [tab, setTab] = useState<'all' | 'team' | 'build'>('all');
  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="meta">
          {r.durationSec ? <span>{duration(r.durationSec)}</span> : null}
          {r.gameVersion && <span>패치 {String(r.gameVersion).split('.').slice(0, 2).join('.')}</span>}
        </div>
      </div>
      <div className="seg sb-tabs">
        {(
          [
            ['all', '종합'],
            ['team', '팀 분석'],
            ['build', '빌드'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'all' && (
        <>
          <DesktopTable r={r} m={m} />
          <MobileOverview r={r} m={m} />
        </>
      )}
      {tab === 'team' && <TeamAnalysis r={r} m={m} />}
      {tab === 'build' && <BuildTab r={r} m={m} />}
    </div>
  );
}
