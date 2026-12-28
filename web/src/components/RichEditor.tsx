import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Color, FontSize, TextStyle } from '@tiptap/extension-text-style';
import { useEffect } from 'react';

const COLORS = ['#111827', '#e5484d', '#f97316', '#c8a04e', '#16a34a', '#2f7de1', '#7c3aed', '#6b7280'];
const SIZES = [
  { label: '작게', value: '13px' },
  { label: '보통', value: '' },
  { label: '크게', value: '19px' },
  { label: '아주 크게', value: '24px' },
];

/** 예전 공지처럼 줄바꿈만 있는 글을 편집기에 넣을 수 있게 문단으로 바꾼다 */
export function plainToHtml(text: string) {
  if (/<\/?(p|h2|h3|ul|ol|li|strong|em|span|br|blockquote)\b/i.test(text)) return text;
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return text
    .split('\n')
    .map((line) => `<p>${esc(line) || '<br>'}</p>`)
    .join('');
}

export default function RichEditor({ value, onChange }: { value: string; onChange: (html: string) => void }) {
  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [2, 3] }, link: { openOnClick: false, autolink: true } }), TextStyle, Color, FontSize],
    content: plainToHtml(value),
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
  });
  const st = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e?.isActive('bold'),
      italic: e?.isActive('italic'),
      underline: e?.isActive('underline'),
      strike: e?.isActive('strike'),
      h2: e?.isActive('heading', { level: 2 }),
      h3: e?.isActive('heading', { level: 3 }),
      bullet: e?.isActive('bulletList'),
      ordered: e?.isActive('orderedList'),
      quote: e?.isActive('blockquote'),
      color: (e?.getAttributes('textStyle').color as string) || '',
      size: (e?.getAttributes('textStyle').fontSize as string) || '',
    }),
  });
  useEffect(() => () => editor?.destroy(), [editor]);
  if (!editor) return null;
  const c = () => editor.chain().focus();
  const B = ({ on, title, onClick, children }: { on?: boolean; title: string; onClick: () => void; children: React.ReactNode }) => (
    <button type="button" className={`rt-btn${on ? ' on' : ''}`} title={title} aria-label={title} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>
      {children}
    </button>
  );
  return (
    <div className="rt">
      <div className="rt-bar">
        <select className="rt-size" value={st?.size ?? ''} onChange={(e) => (e.target.value ? c().setFontSize(e.target.value).run() : c().unsetFontSize().run())} title="글자 크기">
          {SIZES.map((s) => (
            <option key={s.label} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <span className="rt-sep" />
        <B on={st?.bold} title="굵게" onClick={() => c().toggleBold().run()}><b>B</b></B>
        <B on={st?.italic} title="기울임" onClick={() => c().toggleItalic().run()}><i>I</i></B>
        <B on={st?.underline} title="밑줄" onClick={() => c().toggleUnderline().run()}><u>U</u></B>
        <B on={st?.strike} title="취소선" onClick={() => c().toggleStrike().run()}><s>S</s></B>
        <span className="rt-sep" />
        <span className="rt-colors" title="글자 색">
          {COLORS.map((col) => (
            <button
              type="button"
              key={col}
              className={`rt-color${st?.color === col ? ' on' : ''}`}
              style={{ background: col }}
              aria-label={`글자 색 ${col}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => (col === COLORS[0] ? c().unsetColor().run() : c().setColor(col).run())}
            />
          ))}
        </span>
        <span className="rt-sep" />
        <B on={st?.h2} title="큰 제목" onClick={() => c().toggleHeading({ level: 2 }).run()}>제목1</B>
        <B on={st?.h3} title="작은 제목" onClick={() => c().toggleHeading({ level: 3 }).run()}>제목2</B>
        <B on={st?.bullet} title="글머리 목록" onClick={() => c().toggleBulletList().run()}>• 목록</B>
        <B on={st?.ordered} title="번호 목록" onClick={() => c().toggleOrderedList().run()}>1. 목록</B>
        <B on={st?.quote} title="인용" onClick={() => c().toggleBlockquote().run()}>인용</B>
        <B title="구분선" onClick={() => c().setHorizontalRule().run()}>―</B>
        <span className="rt-sep" />
        <B title="되돌리기" onClick={() => c().undo().run()}>↶</B>
        <B title="다시 하기" onClick={() => c().redo().run()}>↷</B>
      </div>
      <EditorContent editor={editor} className="rt-body notice-body" />
    </div>
  );
}
