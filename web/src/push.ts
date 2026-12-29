import { get, post } from './api';

/** 이 브라우저가 웹 푸시를 받을 수 있는지 (아이폰은 홈 화면에 추가한 앱에서만) */
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export function registerSw() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => undefined));
}

async function registration() {
  await navigator.serviceWorker.register('/sw.js');
  return navigator.serviceWorker.ready;
}

function keyBytes(base64: string) {
  const s = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(s);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** 지금 알림이 켜져 있으면 서버에 구독을 다시 알려 주고 true */
export async function pushState(): Promise<boolean> {
  if (!pushSupported() || Notification.permission !== 'granted') return false;
  const reg = await registration();
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return false;
  await post('/push/subscribe', sub.toJSON()).catch(() => undefined);
  return true;
}

export async function enablePush() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('브라우저에서 알림이 차단돼 있어요');
  const { publicKey } = await get<{ publicKey: string }>('/push/key');
  if (!publicKey) throw new Error('알림을 지금 켤 수 없어요');
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
  await post('/push/subscribe', sub.toJSON());
}

export async function disablePush() {
  const reg = await registration();
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return;
  await post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => undefined);
  await sub.unsubscribe();
}
