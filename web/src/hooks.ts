import { useCallback, useContext, useEffect, useState } from 'react';
import { get } from './api';
import { DemoContext } from './demo';

/** GET 요청 하나를 불러오고 다시 불러오기 함수를 준다. */
export function useFetch<T = any>(path: string | null) {
  // 로그인 전 미리보기 화면에서는 서버 대신 예시 데이터를 쓴다
  const demo = useContext(DemoContext);
  const [data, setData] = useState<T | null>(() => (demo && path ? (demo(path) as T) : null));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path && !demo);
  const load = useCallback(async () => {
    if (!path) return;
    if (demo) {
      setData(demo(path) as T);
      return;
    }
    setLoading(true);
    try {
      setData(await get<T>(path));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [path, demo]);
  useEffect(() => {
    load();
  }, [load]);
  return { data, error, loading, reload: load, setData };
}
