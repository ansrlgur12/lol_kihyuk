import { useState } from 'react';
import { useFetch } from '../hooks';
import { Card, Empty, ErrorBox, Loading } from '../components/ui';
import Hero from '../components/Hero';
import { dateOnly } from '../format';

const GROUPS: [string, string][] = [
  ['buff', '상향'],
  ['nerf', '하향'],
  ['adjust', '조정'],
];

function Change({ c }: { c: any }) {
  if (!c.after) return <li className="pn-line">{c.text}</li>;
  return (
    <li className="pn-line">
      {c.label && <span className="pn-label">{c.label}</span>}
      <span className="pn-vals">
        <span className="pn-before">{c.before}</span>
        <span className="pn-arrow">→</span>
        <b className={c.dir ? `pn-after ${c.dir}` : 'pn-after'}>{c.after}</b>
      </span>
    </li>
  );
}

function ChampCard({ c }: { c: any }) {
  return (
    <div className={`pn-champ ${c.verdict}`}>
      <div className="pn-head">
        {c.image ? <img className="pn-portrait" src={c.image} alt="" /> : <span className="pn-portrait noimg" />}
        <div className="pn-name">
          <b>{c.name}</b>
          <span className={`pn-tag ${c.verdict}`}>{c.verdict === 'buff' ? '상향' : c.verdict === 'nerf' ? '하향' : '조정'}</span>
        </div>
      </div>
      {c.summary && <p className="pn-summary">{c.summary}</p>}
      {c.abilities.map((a: any, i: number) => (
        <div key={i} className="pn-ability">
          <div className="pn-ab-title">
            {a.image ? <img className="pn-skill" src={a.image} alt="" /> : <span className="pn-skill noimg" />}
            <span>{a.title || '변경 사항'}</span>
          </div>
          <ul>
            {a.changes.map((ch: any, j: number) => (
              <Change key={j} c={ch} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** 현재 패치 챔피언 변경 (공식 패치노트에서 읽어 상향·하향·조정으로 나눔) */
export default function PatchNotesPage() {
  const { data, error, loading } = useFetch<any>('/info/patch-notes');
  const [tab, setTab] = useState('buff');
  const list = (data?.champions || []).filter((c: any) => c.verdict === tab);
  return (
    <div className="stack">
      <Hero
        champ="Ezreal"
        title={`패치 노트${data?.patch ? ` ${data.patch}` : ''}`}
        sub={data?.publishedAt ? `${dateOnly(data.publishedAt)} 업데이트` : undefined}
      />
      {loading && !data ? (
        <Loading />
      ) : error ? (
        <ErrorBox error={error} />
      ) : !data?.champions?.length ? (
        <Card>
          <Empty>{data?.error || '챔피언 변경 사항이 없어요.'}</Empty>
        </Card>
      ) : (
        <>
          <div className="seg">
            {GROUPS.map(([k, label]) => (
              <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>
                {label} {data.champions.filter((c: any) => c.verdict === k).length}
              </button>
            ))}
          </div>
          {list.length ? (
            <div className="pn-list">
              {list.map((c: any) => (
                <ChampCard key={c.name} c={c} />
              ))}
            </div>
          ) : (
            <Card>
              <Empty>해당하는 챔피언이 없어요.</Empty>
            </Card>
          )}
          {data.url && (
            <a className="pn-source muted small" href={data.url} target="_blank" rel="noreferrer">
              공식 패치노트 원문
            </a>
          )}
        </>
      )}
    </div>
  );
}
