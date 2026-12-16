# 六点雨报

每天早上 6 点，浙江警察学院（杭州市滨江区滨文路 555 号）会不会下雨？

- **在线版**：https://icn41zimodf0.doubao.link/app/app_17m1qwgbkb0
- **本仓库**：`index.html` 为单文件自包含网页（无构建、无依赖，浏览器直接打开即可）；`worker/` 为 Cloudflare Worker 定时推送（钉钉自定义机器人）。

## 功能

- 实时拉取 Open-Meteo 逐小时预报（降水概率、降水量、天气代码、气温，`Asia/Shanghai`，7 天）
- 主判定点：浙江警察学院（30.1712°N, 120.1510°E），另含滨江 6 个片区点位
- 首页大字号展示某天 06:00 的判定结论、天气、降水概率、降水量、气温
- 「每小时降水概率 · 24 小时」可拖动柱状图：7 天日期切换、点击柱子看该小时详情、≥50% 参考线
- 判定规则（网页与 Worker 一致）：降水概率 ≥ 50% / 降水量 ≥ 0.1 mm / 天气码属于降水类（51–57、61–67、71–77、80–82、85–86、95–99），满足任一条即「会下雨」
- 固定文案：下雨「好伤心又不能遵守精五花了」／不下雨「放弃幻想，准备斗争！」

## Cloudflare Worker + 钉钉机器人

`worker/` 下是可直接部署的 Worker：

| 文件 | 说明 |
| --- | --- |
| `src/index.js` | 取数、判定、钉钉加签与 markdown 消息 |
| `wrangler.toml` | Cron：`0 12 * * *`（北京 20:00，判次日 06:00）、`0 22 * * *`（北京次日 06:00，判当天 06:00） |
| `test-local.mjs` | 本地干跑：`node test-local.mjs` |
| `部署说明.md` | 钉钉建群加机器人 + Wrangler / 控制台两种部署步骤 |

所需 Secret：`DINGTALK_WEBHOOK`、`DINGTALK_SECRET`（钉钉机器人「加签」密钥）。

```bash
cd worker
npx wrangler login
npx wrangler deploy
npx wrangler secret put DINGTALK_WEBHOOK
npx wrangler secret put DINGTALK_SECRET
```

## GitHub Pages

仓库根目录即 `index.html`，在仓库 Settings → Pages 选择 `main` 分支 `/` 即可通过 Pages 访问（也可直接下载 `index.html` 本地打开）。

数据来源：[Open-Meteo](https://open-meteo.com/)（免费、无需 API Key）。