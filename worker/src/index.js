// 六点雨报 · Cloudflare Worker
// 每天北京时间 06:00（早间场，判定当天 06:00）与 20:00（晚间场，判定次日 06:00）
// 取 Open-Meteo 逐小时预报 → 判定是否下雨 → 通过钉钉自定义机器人推送 markdown 消息。
//
// 环境变量（在 Cloudflare Worker 设置里配置，建议用 Secret 类型）：
//   DINGTALK_WEBHOOK  钉钉机器人 Webhook 完整地址（https://oapi.dingtalk.com/robot/send?access_token=xxx）
//   DINGTALK_SECRET   钉钉机器人「加签」密钥（SEC 开头）；不用加签可留空
//
// 手动预览 / 测试：
//   GET  https://<worker>.workers.dev/          只返回将生成的消息 JSON，不发钉钉
//   GET  https://<worker>.workers.dev/send      立即向钉钉发送一条真实消息（用于验收）

export const PLACE = '浙江警察学院（滨文路555号）';
export const LAT = 30.171191;
export const LON = 120.150982;

// 用户锁定的两句原文，不得改写
export const MSG_RAIN = '好伤心又不能遵守精五花了';
export const MSG_NO = '放弃幻想，准备斗争！';

const TZ = 8 * 3600 * 1000;

export const WMO = {
  0: ['晴', '☀️'], 1: ['晴间多云', '🌤️'], 2: ['多云', '⛅'], 3: ['阴', '☁️'],
  45: ['雾', '🌫️'], 48: ['雾凇', '🌫️'],
  51: ['小毛毛雨', '🌦️'], 53: ['毛毛雨', '🌦️'], 55: ['大毛毛雨', '🌧️'], 56: ['冻毛毛雨', '🌧️'], 57: ['强冻毛毛雨', '🌧️'],
  61: ['小雨', '🌧️'], 63: ['中雨', '🌧️'], 65: ['大雨', '🌧️'], 66: ['冻雨', '🌧️'], 67: ['强冻雨', '🌧️'],
  71: ['小雪', '🌨️'], 73: ['中雪', '🌨️'], 75: ['大雪', '❄️'], 77: ['米雪', '🌨️'],
  80: ['阵雨', '🌦️'], 81: ['强阵雨', '🌧️'], 82: ['暴雨', '⛈️'],
  85: ['阵雪', '🌨️'], 86: ['强阵雪', '❄️'],
  95: ['雷阵雨', '⛈️'], 96: ['雷阵雨伴冰雹', '⛈️'], 99: ['强雷暴伴冰雹', '⛈️']
};
export const RAIN_CODES = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);
export const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86]);

export function pad(n) { return (n < 10 ? '0' : '') + n; }

export function bjParts(epoch) {
  const d = new Date((epoch == null ? Date.now() : epoch) + TZ);
  return {
    y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(),
    hh: d.getUTCHours(), mm: d.getUTCMinutes()
  };
}
export function dateKey(y, m, d) { return y + '-' + pad(m) + '-' + pad(d); }
export function addDays(y, m, d, n) {
  const t = new Date(Date.UTC(y, m - 1, d) + n * 86400000);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}
const WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
export function wdOf(y, m, d) { return WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]; }

// 与网页版完全一致的判定规则
export function judge(code, pop, mm) {
  const isRainCode = RAIN_CODES.has(code);
  const isSnowCode = SNOW_CODES.has(code);
  const wet = isRainCode || isSnowCode || pop >= 50 || mm >= 0.1;
  const kind = !wet ? 'dry' : (isSnowCode && !isRainCode ? 'snow' : 'rain');
  return { wet, kind, code, pop, mm };
}

export function wmoOf(code) {
  const v = WMO[code];
  return v ? { label: v[0], icon: v[1] } : { label: '未知', icon: '🌡️' };
}

export function buildMessage({ scene, target, h, v }) {
  // scene: 'morning' 早间场（今天 06:00）| 'evening' 晚间场（明天 06:00）
  const isMorning = scene === 'morning';
  const word = isMorning ? '今天' : '明天';
  const wdName = wdOf(target.y, target.m, target.d);
  const wm = wmoOf(h.code);
  const verdict = v.wet ? (v.kind === 'snow' ? '会下雪' : '会下雨') : '不会下雨';
  const headMsg = v.wet ? MSG_RAIN : MSG_NO;

  const pop = Math.round(h.pop);
  const mm = Number(h.mm || 0).toFixed(1);
  const temp = (h.temp == null || isNaN(h.temp)) ? '—' : Number(h.temp).toFixed(1) + ' ℃';

  // 判定依据
  const why = [];
  why.push(pop >= 50 ? `降水概率 ${pop}% ≥ 50%` : `降水概率 ${pop}% < 50%`);
  why.push(Number(h.mm || 0) >= 0.1 ? `降水量 ${mm} mm ≥ 0.1 mm` : `降水量 ${mm} mm < 0.1 mm`);
  if (RAIN_CODES.has(h.code)) why.push(`天气现象「${wm.label}」属于降水类`);
  else if (SNOW_CODES.has(h.code)) why.push(`天气现象「${wm.label}」属于降雪类`);
  else why.push(`天气现象「${wm.label}」非降水类`);
  const basis = v.wet ? why.join('；') : why.join('，') + '，三条均未触发';

  const title = `六点雨报 · ${word}${v.wet ? (v.kind === 'snow' ? '会下雪' : '会下雨') : '不会下雨'}`;
  const text = [
    `### ${headMsg}`,
    '',
    `**${word} ${target.m}/${target.d}（${wdName}）06:00 · ${PLACE}**`,
    '',
    `## ${verdict}`,
    '',
    `### 天气现象：${wm.icon} ${wm.label}`,
    `### 降水概率：${pop}%`,
    `### 降水量：${mm} mm`,
    `### 气温：${temp}`,
    '',
    `判定依据：${basis}`
  ].join('\n');

  return {
    title,
    text,
    payload: {
      msgtype: 'markdown',
      markdown: { title, text }
    }
  };
}

async function fetchHourly() {
  const url = 'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${LAT}&longitude=${LON}` +
    '&hourly=precipitation_probability,precipitation,weather_code,temperature_2m' +
    '&timezone=Asia%2FShanghai&forecast_days=4';
  let lastErr = null;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'liudian-yubao-worker/1.0' } });
      if (!res.ok) throw new Error('open-meteo http ' + res.status);
      const j = await res.json();
      if (!j.hourly || !Array.isArray(j.hourly.time)) throw new Error('open-meteo bad payload');
      return j.hourly;
    } catch (e) {
      lastErr = e;
      await new Promise(r => setTimeout(r, 1500 * (i + 1)));
    }
  }
  throw lastErr || new Error('open-meteo fetch failed');
}

export function pickHour(hourly, key, hh) {
  const i = hourly.time.indexOf(`${key}T${pad(hh)}:00`);
  if (i < 0) return null;
  const num = x => (typeof x === 'number' && !isNaN(x)) ? x : 0;
  return {
    pop: num(hourly.precipitation_probability && hourly.precipitation_probability[i]),
    mm: num(hourly.precipitation && hourly.precipitation[i]),
    code: num(hourly.weather_code && hourly.weather_code[i]),
    temp: (hourly.temperature_2m && typeof hourly.temperature_2m[i] === 'number') ? hourly.temperature_2m[i] : null
  };
}

// 钉钉加签：base64(HMAC-SHA256(key=secret, msg=timestamp + "\n" + secret))，再 URL encode
export async function dingtalkSign(secret, timestamp) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`${timestamp}\n${secret}`));
  const b64 = btoa(String.fromCharCode(...new Uint8Array(sig)));
  return encodeURIComponent(b64);
}

export async function dingtalkSend(env, payload, now = Date.now()) {
  if (!env || !env.DINGTALK_WEBHOOK) throw new Error('缺少环境变量 DINGTALK_WEBHOOK');
  let url = env.DINGTALK_WEBHOOK;
  if (env.DINGTALK_SECRET) {
    const ts = String(now);
    const sign = await dingtalkSign(env.DINGTALK_SECRET, ts);
    url += `&timestamp=${ts}&sign=${sign}`;
  }
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload)
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`dingtalk http ${r.status}: ${t}`);
  let j = null;
  try { j = JSON.parse(t); } catch (e) {}
  if (j && j.errcode !== 0) throw new Error('dingtalk err: ' + t);
  return t;
}

export async function runOnce(env, now = Date.now(), opts = {}) {
  const p = bjParts(now);
  // 04:00–11:59 触发的算早间场（播报当天 06:00），其余算晚间场（播报次日 06:00）
  const isMorning = p.hh >= 4 && p.hh < 12;
  const scene = isMorning ? 'morning' : 'evening';
  const target = isMorning ? { y: p.y, m: p.m, d: p.d } : addDays(p.y, p.m, p.d, 1);
  const key = dateKey(target.y, target.m, target.d);

  let hourly;
  try {
    hourly = await fetchHourly();
  } catch (e) {
    if (!opts.dryRun && env && env.DINGTALK_WEBHOOK) {
      try {
        await dingtalkSend(env, {
          msgtype: 'markdown',
          markdown: {
            title: '六点雨报 · 取数失败',
            text: `### 六点雨报取数失败\n\nOpen-Meteo 接口连续 3 次没取到数据，请点开网页查看：\n\n${env.SITE_URL || 'https://icn41zimodf0.doubao.link/app/app_17m1qwgbkb0'}`
          }
        }, now);
      } catch (e2) {}
    }
    throw e;
  }

  const h = pickHour(hourly, key, 6);
  if (!h) throw new Error(`Open-Meteo 返回里没有 ${key} 06:00 的数据`);
  const v = judge(h.code, h.pop, h.mm);
  const msg = buildMessage({ scene, target, h, v });

  let sent = false;
  if (!opts.dryRun) {
    await dingtalkSend(env, msg.payload, now);
    sent = true;
  }
  return {
    ok: true, sent, scene,
    target: `${key} 06:00`, weekday: wdOf(target.y, target.m, target.d),
    hour: h, judge: v,
    title: msg.title, text: msg.text, payload: msg.payload
  };
}

export default {
  async scheduled(event, env, ctx) {
    const res = await runOnce(env, Date.now(), { dryRun: false });
    console.log(JSON.stringify({ cron: event && event.cron, scene: res.scene, target: res.target, sent: res.sent, title: res.title, hour: res.hour, judge: res.judge }));
  },
  async fetch(request, env, ctx) {
    const u = new URL(request.url);
    const doSend = u.pathname.replace(/\/+$/, '') === '/send' || u.searchParams.has('send');
    try {
      const res = await runOnce(env, Date.now(), { dryRun: !doSend });
      return new Response(JSON.stringify(res, null, 2), {
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
      });
    } catch (err) {
      return new Response(JSON.stringify({ ok: false, error: String((err && err.message) || err) }, null, 2), {
        status: 500,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
      });
    }
  }
};