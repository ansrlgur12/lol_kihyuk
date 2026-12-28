/**
 * 롤 리플레이 파일(.rofl)에서 경기 정보를 읽는다.
 * 파일 안에 JSON 메타데이터 {"gameLength":…, "gameVersion":…, "statsJson":"[…]"} 가 들어 있다.
 * 위치는 버전마다 다를 수 있어 시작 표식을 찾아 괄호 짝을 맞춰 잘라 낸다.
 */
export interface ReplayPlayer {
  puuid: string | null;
  gameName: string | null;
  tagLine: string | null;
  name: string | null;
  team: 100 | 200;
  win: boolean;
  position: string | null;
  champion: string | null;
  kills: number | null;
  deaths: number | null;
  assists: number | null;
}

export interface ReplayInfo {
  gameLength: number | null;
  gameVersion: string | null;
  players: ReplayPlayer[];
}

export class ReplayParseError extends Error {}

const START = Buffer.from('{"gameLength"');

function extractJson(buf: Buffer, from: number): string | null {
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = from; i < buf.length; i++) {
    const c = buf[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === 0x5c) esc = true;
      else if (c === 0x22) inStr = false;
      continue;
    }
    if (c === 0x22) inStr = true;
    else if (c === 0x7b) depth++;
    else if (c === 0x7d) {
      depth--;
      if (depth === 0) return buf.subarray(from, i + 1).toString('utf8');
    } else if (c < 0x09) return null; // 바이너리 영역에 들어갔으면 메타데이터가 아님
  }
  return null;
}

const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);

export function parseReplay(buf: Buffer): ReplayInfo {
  let pos = buf.indexOf(START);
  let meta: any = null;
  while (pos !== -1 && !meta) {
    const text = extractJson(buf, pos);
    if (text) {
      try {
        const j = JSON.parse(text);
        if (j && j.statsJson !== undefined) meta = j;
      } catch {
        /* 다음 후보 */
      }
    }
    if (!meta) pos = buf.indexOf(START, pos + 1);
  }
  if (!meta) throw new ReplayParseError('리플레이 파일에서 경기 정보를 찾지 못했어요. 롤 클라이언트에서 받은 .rofl 파일인지 확인해 주세요');

  let stats: any = meta.statsJson;
  if (typeof stats === 'string') {
    try {
      stats = JSON.parse(stats);
    } catch {
      throw new ReplayParseError('리플레이 파일의 경기 기록을 읽지 못했어요');
    }
  }
  if (!Array.isArray(stats) || !stats.length) throw new ReplayParseError('리플레이 파일에 플레이어 기록이 없어요');

  const players: ReplayPlayer[] = stats.map((s: any) => {
    const team = num(s.TEAM) === 200 ? 200 : 100;
    return {
      puuid: str(s.PUUID),
      gameName: str(s.RIOT_ID_GAME_NAME),
      tagLine: str(s.RIOT_ID_TAG_LINE),
      name: str(s.NAME),
      team,
      win: String(s.WIN || '').toLowerCase() === 'win',
      position: str(s.TEAM_POSITION) || str(s.INDIVIDUAL_POSITION),
      champion: str(s.SKIN),
      kills: num(s.CHAMPIONS_KILLED),
      deaths: num(s.NUM_DEATHS),
      assists: num(s.ASSISTS),
    };
  });
  if (!players.some((p) => p.win)) throw new ReplayParseError('리플레이 파일에 이긴 팀 기록이 없어요. 끝까지 진행된 경기의 리플레이인지 확인해 주세요');
  return { gameLength: num(meta.gameLength), gameVersion: str(meta.gameVersion), players };
}

/** 라이엇 ID 비교용: 대소문자·공백 무시 */
export function riotIdKey(gameName: string | null | undefined, tagLine: string | null | undefined) {
  return `${(gameName || '').replace(/\s+/g, '').toLowerCase()}#${(tagLine || '').replace(/\s+/g, '').toLowerCase()}`;
}
