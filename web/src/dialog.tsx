import { useEffect, useRef, useState } from 'react';

/**
 * 브라우저 기본 confirm/prompt 대신 쓰는 화면 안 확인 창.
 * 앱 안 브라우저(인앱 웹뷰)는 기본 창을 막아서 버튼이 아무 반응을 안 하는 경우가 있다.
 */
type Req = { kind: 'confirm' | 'text'; message: string; placeholder?: string; resolve: (v: any) => void };

let push: ((r: Req) => void) | null = null;

export function askConfirm(message: string): Promise<boolean> {
  return new Promise((resolve) => (push ? push({ kind: 'confirm', message, resolve }) : resolve(window.confirm(message))));
}

/** 글자 입력 받기. 취소하면 null, 빈 칸이면 null */
export function askText(message: string, placeholder?: string): Promise<string | null> {
  return new Promise((resolve) => (push ? push({ kind: 'text', message, placeholder, resolve }) : resolve(window.prompt(message))));
}

export function DialogHost() {
  const [req, setReq] = useState<Req | null>(null);
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    push = (r) => {
      setText('');
      setReq(r);
    };
    return () => {
      push = null;
    };
  }, []);
  useEffect(() => {
    if (req?.kind === 'text') setTimeout(() => input.current?.focus(), 50);
  }, [req]);
  if (!req) return null;
  const close = (v: any) => {
    req.resolve(v);
    setReq(null);
  };
  const ok = () => (req.kind === 'confirm' ? close(true) : close(text.trim() ? text.trim() : null));
  return (
    <div className="dialog-back" onClick={() => close(req.kind === 'confirm' ? false : null)}>
      <form
        className="dialog"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          ok();
        }}
      >
        <p className="dialog-msg">{req.message}</p>
        {req.kind === 'text' && <input ref={input} value={text} placeholder={req.placeholder} onChange={(e) => setText(e.target.value)} />}
        <div className="btn-row">
          <button type="button" className="btn" onClick={() => close(req.kind === 'confirm' ? false : null)}>
            취소
          </button>
          <button className="btn primary" disabled={req.kind === 'text' && !text.trim()}>
            확인
          </button>
        </div>
      </form>
    </div>
  );
}
