/**
 * 라이엇 공식 패치노트(leagueoflegends.com/ko-kr) HTML에서 "챔피언" 부분만 읽는다.
 * 구조: h2 "챔피언" → (h3 챔피언 이름, blockquote 요약, h4 스킬 이름, li "항목: 이전 ⇒ 이후") 반복 → 다음 h2.
 * 클래스 이름 대신 태그 순서만 보고 읽어서 페이지 디자인이 바뀌어도 덜 깨진다.
 */

export type ChangeDir = 'up' | 'down' | null;

export interface PatchChange {
  text: string;
  label: string | null;
  before: string | null;
  after: string | null;
  dir: ChangeDir; // 이 줄이 챔피언에게 좋은 쪽(up)인지 나쁜 쪽(down)인지
}

export interface PatchAbility {
  title: string; // "W - 수호자의 성소", "기본 능력치"
  slot: 'P' | 'Q' | 'W' | 'E' | 'R' | null;
  changes: PatchChange[];
}

export interface PatchChampion {
  name: string;
  summary: string;
  abilities: PatchAbility[];
}

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

export function decodeEntities(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENT[e.toLowerCase()] ?? m;
  });
}

const clean = (s: string) => decodeEntities(s).replace(/\s+/g, ' ').trim();

type Block = { tag: 'h2' | 'h3' | 'h4' | 'blockquote' | 'li'; text: string };

/** HTML을 순서대로 읽어 제목·인용·목록 줄만 뽑는다 */
export function blocks(html: string): Block[] {
  const out: Block[] = [];
  const watch = new Set(['h2', 'h3', 'h4', 'blockquote', 'li']);
  let cur: { tag: Block['tag']; text: string } | null = null;
  let skip = 0; // script/style 안
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^>]*?(\/?)>|<!--[\s\S]*?-->|([^<]+)/g;
  let m: RegExpExecArray | null;
  const flush = () => {
    if (cur) {
      const t = clean(cur.text);
      if (t) out.push({ tag: cur.tag, text: t });
    }
    cur = null;
  };
  while ((m = re.exec(html))) {
    const [, close, rawTag, , text] = m;
    if (text !== undefined) {
      if (!skip && cur) cur.text += text;
      continue;
    }
    if (!rawTag) continue;
    const tag = rawTag.toLowerCase();
    if (tag === 'script' || tag === 'style') {
      skip += close ? -1 : 1;
      if (skip < 0) skip = 0;
      continue;
    }
    if (tag === 'br' && cur) {
      cur.text += ' ';
      continue;
    }
    if (!watch.has(tag)) continue;
    if (!close) {
      // 목록 안의 목록·인용 안의 문단처럼 겹치면 앞의 것을 먼저 끝낸다
      if (cur && (cur as any).tag !== 'blockquote') flush();
      if (cur && (cur as any).tag === 'blockquote' && tag !== 'blockquote') continue;
      if (!cur) cur = { tag: tag as Block['tag'], text: '' };
    } else if (cur && (cur as any).tag === tag) {
      flush();
    }
  }
  flush();
  return out;
}

/** 값이 작을수록 좋은 항목 (재사용 대기시간, 소모값 등) */
const LOWER_IS_BETTER = /(재사용|대기\s*시간|대기시간|쿨타임|소모|비용|시전 시간|지연|충전 시간|준비 시간|부활|받는 피해)/;

function nums(s: string) {
  return (s.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
}

export function parseChange(text: string): PatchChange {
  const arrow = text.match(/\s*(⇒|→|=>|➜)\s*/);
  if (!arrow || arrow.index === undefined) return { text, label: null, before: null, after: null, dir: null };
  const left = text.slice(0, arrow.index);
  const after = text.slice(arrow.index + arrow[0].length).trim();
  const colon = left.indexOf(':');
  const label = colon >= 0 ? left.slice(0, colon).trim() : null;
  const before = (colon >= 0 ? left.slice(colon + 1) : left).trim();
  const a = nums(before);
  const b = nums(after);
  let dir: ChangeDir = null;
  if (a.length && b.length) {
    // 칸마다 비교해서 많이 바뀐 쪽, 칸 수가 다르면 합으로
    let up = 0;
    let down = 0;
    if (a.length === b.length) {
      a.forEach((x, i) => {
        if (b[i] > x) up++;
        else if (b[i] < x) down++;
      });
    } else {
      const sa = a.reduce((s, x) => s + x, 0) / a.length;
      const sb = b.reduce((s, x) => s + x, 0) / b.length;
      if (sb > sa) up++;
      else if (sb < sa) down++;
    }
    if (up !== down) {
      const bigger = up > down;
      const lowerBetter = LOWER_IS_BETTER.test(label || before);
      dir = bigger !== lowerBetter ? 'up' : 'down';
    }
  }
  return { text, label, before, after, dir };
}

function slotOf(title: string): PatchAbility['slot'] {
  const m = title.match(/^([QWER])\s*[-–:]/i);
  if (m) return m[1].toUpperCase() as PatchAbility['slot'];
  if (/^(기본 지속 효과|패시브|Passive)/i.test(title)) return 'P';
  return null;
}

export function parseChampionChanges(html: string): PatchChampion[] {
  const list = blocks(html);
  const start = list.findIndex((b) => b.tag === 'h2' && /^챔피언$/.test(b.text.replace(/\s/g, '')));
  if (start < 0) return [];
  const out: PatchChampion[] = [];
  let champ: PatchChampion | null = null;
  let ability: PatchAbility | null = null;
  for (let i = start + 1; i < list.length; i++) {
    const b = list[i];
    if (b.tag === 'h2') break;
    if (b.tag === 'h3') {
      champ = { name: b.text, summary: '', abilities: [] };
      ability = null;
      out.push(champ);
    } else if (!champ) {
      continue;
    } else if (b.tag === 'blockquote') {
      if (!champ.abilities.length) champ.summary = champ.summary ? `${champ.summary} ${b.text}` : b.text;
    } else if (b.tag === 'h4') {
      ability = { title: b.text, slot: slotOf(b.text), changes: [] };
      champ.abilities.push(ability);
    } else if (b.tag === 'li') {
      if (!ability) {
        ability = { title: '', slot: null, changes: [] };
        champ.abilities.push(ability);
      }
      ability.changes.push(parseChange(b.text));
    }
  }
  return out.filter((c) => c.abilities.some((a) => a.changes.length));
}

/** 챔피언 한 명이 상향·하향·조정 중 무엇인지 */
export function verdict(c: PatchChampion): 'buff' | 'nerf' | 'adjust' {
  let up = 0;
  let down = 0;
  for (const a of c.abilities) for (const ch of a.changes) {
    if (ch.dir === 'up') up++;
    else if (ch.dir === 'down') down++;
  }
  if (up && !down) return 'buff';
  if (down && !up) return 'nerf';
  if (!up && !down) {
    if (/(상향|강화|높였|올렸|늘렸|버프)/.test(c.summary) && !/(하향|낮췄|낮추|줄였|너프|약화)/.test(c.summary)) return 'buff';
    if (/(하향|낮췄|낮추|줄였|너프|약화)/.test(c.summary) && !/(상향|강화|높였|올렸|늘렸|버프)/.test(c.summary)) return 'nerf';
  }
  return 'adjust';
}

/** 페이지 HTML이 Next.js 데이터 안에 문자열로만 들어 있으면 풀어서 다시 읽는다 */
export function unwrapNextData(html: string) {
  return html.replace(/<\/?script\b[^>]*>/gi, ' ').replace(/\\u003c/gi, '<').replace(/\\u003e/gi, '>').replace(/\\u0026/gi, '&').replace(/\\"/g, '"').replace(/\\n/g, '\n').replace(/\\\//g, '/');
}
