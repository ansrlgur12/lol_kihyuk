import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFetch } from '../hooks';
import { Card, Champ, Empty, ErrorBox, Loading } from '../components/ui';
import { dateTime } from '../format';
import Hero from '../components/Hero';

const MAPS: [string, string][] = [
  ['', '전체'],
  ['SUMMONERS_RIFT', '협곡'],
  ['HOWLING_ABYSS', '칼바람'],
];

function Side({ list, win, side }: { list: any[]; win: boolean; side: 'blue' | 'red' }) {
  return (
    <div className={`rs-side ${side}`}>
      <span className={`rs-res ${win ? 'win' : 'lose'}`}>{win ? '승리' : '패배'}</span>
      <span className="rs-champs">
        {list.map((p, i) => (
          <Champ key={i} c={p.champion} size={26} title={p.name} />
        ))}
      </span>
    </div>
  );
}

/** 전적: 끝난 내전 결과 전체 (최신순) */
export default function ResultsPage() {
  const [map, setMap] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading } = useFetch<any>(`/matches/results?page=${page}${map ? `&map=${map}` : ''}`);
  return (
    <div className="stack">
      <Hero champ="Jhin" title="전적" />
      <div className="seg">
        {MAPS.map(([k, label]) => (
          <button key={k} className={map === k ? 'active' : ''} onClick={() => { setMap(k); setPage(1); }}>
            {label}
          </button>
        ))}
      </div>
      {loading && !data ? (
        <Loading />
      ) : error ? (
        <ErrorBox error={error} />
      ) : data?.items?.length ? (
        <div>
          <div className="rs-list">
          {data.items.map((m: any) => (
            <Link key={m.id} to={`/matches/${m.id}`} className="rs-card">
              <div className="rs-top">
                <b className="ellipsis">{m.title}</b>
                <span className="muted small">{dateTime(m.playedAt)}</span>
              </div>
              <div className="rs-sub muted tiny">{m.mapType === 'HOWLING_ABYSS' ? '칼바람' : '협곡'}{m.kind === 'TOURNAMENT' ? ' · 토너먼트' : ''}</div>
              <div className="rs-teams">
                <Side list={m.blue} win={m.winnerTeam === 'BLUE'} side="blue" />
                <span className="rs-vs">VS</span>
                <Side list={m.red} win={m.winnerTeam === 'RED'} side="red" />
              </div>
            </Link>
          ))}
          </div>
          {data.pages > 1 && (
            <div className="pager">
              {Array.from({ length: data.pages }, (_, i) => i + 1).map((n) => (
                <button key={n} className={n === page ? 'active' : ''} onClick={() => setPage(n)}>
                  {n}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <Card>
          <Empty>아직 끝난 내전이 없어요.</Empty>
        </Card>
      )}
    </div>
  );
}
