/** 공지 본문(편집기 HTML)을 디스코드 마크다운으로 바꾼다. 허용 서식만 남은 HTML(cleanNoticeHtml)을 받는다. */
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };

function decode(s: string) {
  return s.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    const k = e.toLowerCase();
    if (k in ENT) return ENT[k];
    if (k.startsWith('#x')) return String.fromCodePoint(parseInt(k.slice(2), 16));
    if (k.startsWith('#')) return String.fromCodePoint(Number(k.slice(1)));
    return m;
  });
}

export function noticeToMarkdown(html: string) {
  let out = '';
  const lists: { ordered: boolean; n: number }[] = [];
  const links: string[] = [];
  let quote = false;
  const nl = () => {
    if (out && !out.endsWith('\n')) out += '\n';
    if (quote) out += '> ';
  };
  const re = /<(\/?)([a-z0-9]+)([^>]*)>|([^<]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (m[4] !== undefined) {
      const text = decode(m[4]).replace(/\s*\n\s*/g, ' ');
      if (text.trim() || !/\n$|^$/.test(out)) out += text;
      continue;
    }
    const close = m[1] === '/';
    const tag = m[2].toLowerCase();
    switch (tag) {
      case 'br':
        out += '\n' + (quote ? '> ' : '');
        break;
      case 'p':
        if (close) out += '\n';
        else nl();
        break;
      case 'h2':
      case 'h3':
        if (close) out += '**\n';
        else {
          if (out) out += out.endsWith('\n\n') ? '' : out.endsWith('\n') ? '\n' : '\n\n';
          out += '**';
        }
        break;
      case 'strong':
      case 'b':
        out += '**';
        break;
      case 'em':
      case 'i':
        out += '*';
        break;
      case 'u':
        out += '__';
        break;
      case 's':
        out += '~~';
        break;
      case 'ul':
      case 'ol':
        if (close) lists.pop();
        else lists.push({ ordered: tag === 'ol', n: 0 });
        if (close && !lists.length) out += '\n';
        break;
      case 'li':
        if (!close) {
          nl();
          const l = lists[lists.length - 1];
          out += '  '.repeat(Math.max(0, lists.length - 1)) + (l?.ordered ? `${++l.n}. ` : '- ');
        }
        break;
      case 'blockquote':
        quote = !close;
        if (!close) nl();
        else out += '\n';
        break;
      case 'hr':
        nl();
        out += '──────────\n';
        break;
      case 'a':
        if (!close) {
          const href = /href="([^"]*)"/i.exec(m[3])?.[1];
          links.push(href ? decode(href) : '');
          out += href ? '[' : '';
        } else {
          const href = links.pop();
          if (href) out += `](${href})`;
        }
        break;
      default:
        break; // span 등은 글자만 남긴다
    }
  }
  return out
    .replace(/\*\*\s*\*\*/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
