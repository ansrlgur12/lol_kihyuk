/** 웹 푸시용 VAPID 키를 만들어 .env에 넣는다. 이미 있으면 그대로 둔다. (server 폴더에서 npm run push:keys) */
import { chmodSync, copyFileSync, existsSync, readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import webpush from 'web-push';

const file = resolve(process.cwd(), '.env');
const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
const has = (k: string) => new RegExp(`^${k}=.+`, 'm').test(text);
if (has('VAPID_PUBLIC_KEY') && has('VAPID_PRIVATE_KEY')) {
  console.log('푸시 키가 이미 있어요. 그대로 둡니다.');
  process.exit(0);
}
if (existsSync(file)) copyFileSync(file, `${file}.bak.${Date.now()}`);
const keys = webpush.generateVAPIDKeys();
const kept = text
  .split('\n')
  .filter((l) => !/^VAPID_(PUBLIC|PRIVATE)_KEY=/.test(l))
  .join('\n')
  .replace(/\n*$/, '\n');
writeFileSync(file, `${kept}VAPID_PUBLIC_KEY=${keys.publicKey}\nVAPID_PRIVATE_KEY=${keys.privateKey}\n`);
chmodSync(file, 0o600);
console.log('푸시 키를 만들어 .env에 넣었어요.');
