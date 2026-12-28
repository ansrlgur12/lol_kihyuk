import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

type Tone = 'success' | 'error' | 'info';
interface Toast {
  id: number;
  text: string;
  tone: Tone;
  leaving: boolean;
}

interface ToastApi {
  show: (text: string, tone?: Tone) => void;
  success: (text: string) => void;
  error: (text: string) => void;
  info: (text: string) => void;
}

const Ctx = createContext<ToastApi>(null as any);
const SHOW_MS = 3000;
const LEAVE_MS = 300;

/** 화면 위에서 내려왔다가 몇 초 뒤 다시 올라가는 알림 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);

  const show = useCallback((text: string, tone: Tone = 'info') => {
    if (!text) return;
    const id = ++seq.current;
    // 같은 내용이 겹쳐 쌓이지 않게, 최대 3개까지만
    setToasts((list) => [...list.filter((t) => t.text !== text).slice(-2), { id, text, tone, leaving: false }]);
    const ms = tone === 'error' ? SHOW_MS + 1500 : SHOW_MS;
    setTimeout(() => setToasts((list) => list.map((t) => (t.id === id ? { ...t, leaving: true } : t))), ms);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), ms + LEAVE_MS);
  }, []);

  const dismiss = (id: number) => {
    setToasts((list) => list.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), LEAVE_MS);
  };

  const api: ToastApi = {
    show,
    success: (t) => show(t, 'success'),
    error: (t) => show(t, 'error'),
    info: (t) => show(t, 'info'),
  };

  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <button key={t.id} className={`toast toast-${t.tone}${t.leaving ? ' leaving' : ''}`} onClick={() => dismiss(t.id)}>
            <span className="toast-icon">{t.tone === 'success' ? '✓' : t.tone === 'error' ? '!' : 'i'}</span>
            <span>{t.text}</span>
          </button>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
