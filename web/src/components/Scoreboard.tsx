import { Fragment, useState } from 'react';
import BuildDetail from './BuildDetail';
import { Delta, TierBadge } from './ui';
import { duration } from '../format';

type Img = { name: string; image: string } | null | undefined;

function Icon({ c, size, round }: { c: Img; size: number; round?: boolean }) {
  if (!c?.image) return <span className={`sb-ic empty${round ? ' round' : ''}`} style={{ width: size, height: size }} />;
  return <img className={`sb-ic${round ? ' round' : ''}`} src={c.image} alt={c.name} title={c.name} width={size} height={size} />;
}

function kdaRatio(k: number, d: number, a: number) {
  if (!d) return { text: 'Perfect', cls: 'kda-5' };
  const r = (k + a) / d;
  return { text: `${r.toFixed(2)}:1`, cls: r >= 5 ? 'kda-5' : r >= 4 ? 'kda-4' : r >= 3 ? 'kda-3' : '' };
}

/** 경기 결과 표 (OP.GG 종합 탭 형태): 팀별 챔피언·스펠·룬, 레이팅 변화, KDA, 피해량, 와드, CS, 아이템 */
export default function Scoreboard({ r, m }: { r: any; m: any }) {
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
                    <b className="ellipsis">{p.nickname || p.riotId}</b>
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
                      {p.kills}/<span className="down">{p.deaths}</span>/{p.assists} <span className="tiny muted">({kp}%)</span>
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
                      src ? <img key={j} className="sb-item" src={src} alt="" /> : <span key={j} className="sb-item empty" />,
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
    <div className="scoreboard">
      <div className="meta">
        {r.durationSec ? <span>{duration(r.durationSec)}</span> : null}
        {r.gameVersion && <span>패치 {String(r.gameVersion).split('.').slice(0, 2).join('.')}</span>}
      </div>
      {teamBlock(teams[0])}
      {summary}
      {teamBlock(teams[1])}
    </div>
  );
}
