// 本地预检（不发送钉钉）：node test-local.mjs
import crypto from 'node:crypto';
import worker, { runOnce, dingtalkSign, judge, buildMessage } from './src/index.js';

const now = Date.now();
const morning = Date.UTC(2026, 11, 16, 0, 0, 0) - 8 * 3600 * 1000 + 6 * 3600 * 1000;  // 北京 2026-12-16 06:00
const evening = Date.UTC(2026, 11, 16, 0, 0, 0) - 8 * 3600 * 1000 + 20 * 3600 * 1000; // 北京 2026-12-16 20:00

for (const [name, t] of [['早间场 06:00', morning], ['晚间场 20:00', evening]]) {
  const r = await runOnce({}, t, { dryRun: true });
  console.log('====', name, '→ 目标', r.target, r.weekday, '|', r.title);
  console.log(r.text);
  console.log('judge:', JSON.stringify(r.judge), 'hour:', JSON.stringify(r.hour));
  console.log();
}

// 加签自检：Web Crypto 结果与 Node crypto 一致
const secret = 'SECa1b2c3d4e5f6';
const ts = '1797383122000';
const a = await dingtalkSign(secret, ts);
const b = encodeURIComponent(crypto.createHmac('sha256', secret).update(`${ts}\n${secret}`).digest('base64'));
console.log('sign match:', decodeURIComponent(a) === decodeURIComponent(b), decodeURIComponent(a));

// 当前时间干跑
const cur = await runOnce({}, now, { dryRun: true });
console.log('now scene:', cur.scene, 'target:', cur.target, '|', cur.title);
