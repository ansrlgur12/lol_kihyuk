import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { get } from './api';
import { DemoContext } from './demo';

/** GET 요청 하나를 불러오고 다시 불러오기 함수를 준다. */
export function useFetch<T = any>(path: string | null) {
  // 로그인 전 미리보기 화면에서는 서버 대신 예시 데이터를 쓴다
  const demo = useContext(DemoContext);
  const [data, setData] = useState<T | null>(() => (demo && path ? (demo(path) as T) : null));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path && !demo);
  const ctrl = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    if (!path) return;
    if (demo) {
      setData(demo(path) as T);
      return;
    }
    // 화면을 떠나면 끝나지 않은 요청은 끊는다 (느린 요청이 쌓여 다른 화면 요청이 막히지 않게)
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    setLoading(true);
    try {
      const d = await get<T>(path, c.signal);
      if (c.signal.aborted) return;
      setData(d);
      setError(null);
    } catch (e) {
      if (c.signal.aborted || (e as Error).name === 'AbortError') return;
      setError((e as Error).message);
    } finally {
      if (!c.signal.aborted) setLoading(false);
    }
  }, [path, demo]);
  useEffect(() => {
    load();
    return () => ctrl.current?.abort();
  }, [load]);
  return { data, error, loading, reload: load, setData };
}
