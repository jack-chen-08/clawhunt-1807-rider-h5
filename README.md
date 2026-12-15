# 1807 求职者端：H5 + 微信小程序

骑手报名用的移动端。求职者扫码进来，同意授权、跟 AI 对话把七个必填项说完、从推荐站点里挑一个约到站时间，最后拿到导航与虚拟号。同一套业务逻辑出两个端：移动端 H5 和微信小程序。

## 公开仓库与 CI

仓库：<https://github.com/jack-chen-08/clawhunt-1807-rider-h5>（public，branch `main`）

在线演示（永久 HTTPS，公司域名，不依赖临时隧道）：<https://yingguangzhineng.cn/demo/1807/?source_channel=clawhunt_demo>。跑的就是本仓库同一份 H5 构建产物 + `mocks/` FastAPI 服务；子路径部署由 `VITE_BASE=/demo/1807/`、`VITE_API_BASE=/demo/1807/api/v1` 构建期注入。

[![ci](https://github.com/jack-chen-08/clawhunt-1807-rider-h5/actions/workflows/ci.yml/badge.svg)](https://github.com/jack-chen-08/clawhunt-1807-rider-h5/actions/workflows/ci.yml)

GitHub Actions 三个 job 在干净 `ubuntu-latest` 上跑：`mocks contract tests (pytest)` 14 条、`H5 unit + build (vitest + vite)` 31 条 + `vite build`、`H5 Playwright e2e` chromium+webkit 36 条（含 375/390/414 三宽度与 150% 字体、断网 10 秒恢复）。本地复跑：`make contract`、`cd h5 && npm ci && npm run unit && npm run e2e`。原始输出见 `evidence/`。


## 目录

```
shared/      两端共用的纯逻辑，不依赖任何宿主环境
  slots.ts     七个必填槽位、进度计算、成年校验
  queue.ts     断网队列（上限 20 条）
  cache.ts     本地缓存读写（存储实现由端上注入）
  api-core.ts  契约 v1 的请求封装（传输层由端上注入）
h5/          React 18 + TypeScript + Vite + Zustand
  src/pages/    entry consent chat stations booking result me
  src/comp/     AppShell（AI 标识外壳） PolicyCard（政策卡）
  src/lib/      转发到 shared/ 的一层薄壳，保持既有 import 路径
  e2e/          Playwright，6 个 spec
mini/        Taro 4 + React + TypeScript，微信小程序
  src/pages/    index consent chat stations booking result me
  src/storage.ts  Taro 同步存储实现，注入给 shared/cache
  src/api.ts      Taro.request 实现，注入给 shared/api-core
  tests/          vitest，18 条
mocks/       FastAPI 联调服务，按接口契约 v1 提供五组接口
  tests/        契约测试（pytest）
evidence/    原始输出、截图、OpenAPI、Lighthouse 报告、小程序构建产物清单
docker-compose.yml
Makefile
```

`shared/` 是这次拆分出来的：七个槽位、断网队列、缓存清理这三段逻辑两端完全一样，写两遍必然走偏，所以抽成一份，靠注入存储与传输层适配宿主。

## 起环境

```bash
make dev PY=/path/to/python      # mock :8001 + H5 :5173，Ctrl-C 一起停
```

容器方式（build 上下文是项目根，因为 h5 要引用 `../shared`）：

```bash
docker compose up -d --build      # H5 :4173，mock :8001
```

验证过：两个镜像都能建，mock 过 healthcheck 后 h5 才启动，`curl :4173/api/v1/consent/version` 经容器网络代理到 mock 返回契约版本；`E2E_BASE_URL=http://127.0.0.1:4173 npx playwright test` 36 条全过——容器里跑的生产构建，不是 dev server。

国内网络下 Docker Hub 直连会超时，先配镜像源（`/etc/docker/daemon.json`）：

```json
{ "registry-mirrors": ["https://docker.m.daocloud.io", "https://docker.1ms.run"] }
```

改完 `sudo systemctl restart docker`。

## 小程序端

```bash
cd mini
npm install
npx taro build --type weapp      # 产物在 mini/dist
make weapp                        # 等价，从项目根调用
make mini-test                    # vitest 18 条
```

产物 500K（主包上限 2MB，无需分包），七页对应 H5 的七个页面，`wxml/wxss/js/json` 四件套齐全。把 `mini/` 目录导入微信开发者工具即可预览，`project.config.json` 里 `miniprogramRoot` 指向 `./dist`。

真机预览需要 AppID，`project.config.json` 里目前是 `touristappid`（游客模式），发单方填入自己的 AppID 后可直接上传。

`mini/src/api.ts` 里的 `API_BASE` 默认指 `http://127.0.0.1:8001`，小程序要求 HTTPS 合法域名，联调时在开发者工具里勾「不校验合法域名」；上线时要换成真实域名并在微信后台配置。

## 测试

```bash
make unit        # Vitest，31 条，覆盖 cache / queue / slots（走 shared 实现）
make e2e         # Playwright，36 条（chromium 29 + webkit 7），自己拉起 mock 与 H5
make e2e-docker  # 同样的 36 条，打在容器里的生产构建上
make contract    # pytest，14 条，校验契约 v1 的字段名与枚举值
make mini-test   # 小程序侧 vitest，18 条
make evidence    # 上面几个的原始输出 + 三宽度截图，落到 evidence/
```

`make e2e` 两个 Playwright project：`mobile-chromium`（Pixel 5 视口，29 条全量）与 `mobile-webkit`（iPhone 13 视口，只跑 `full-flow` 与 `responsive` 共 7 条），合计 36 条，不依赖外网。

## 接口

`evidence/openapi.json` 是 mock 导出的 OpenAPI 3.1，16 个路径。契约 v1 的实体字段以它为准：

- `station`：`id` `name` `lat` `lng` `open_quota`（`distance_km` 与 `slots` 是推荐接口的附加字段，不属于实体）
- `booking`：`id` `candidate_id` `station_id` `slot_start` `status`
- 错误体统一 `{code, message}`，不是 FastAPI 默认的 `{detail}`——这一点由 `mocks/tests` 盯着
- 掩码：姓名 `王**`，手机 `138****8000`

## 几处实现取舍

**七个槽位写在服务端，不写在前端。** 前端只认 `progress{done,total,fields}`，不自己推断“还差什么”。这样任务 1 的对话引擎换掉追问顺序时，前端不用跟着改。

**同一句话里能抽两个槽位就一次填两个。** 用户说“明天就能来，以前送过两年”，到岗时间和经验一起落库，进度从 5/7 直接跳到 7/7。当前槽位用宽松规则（只回两个字也认），后续槽位用严格规则，避免“91年5月”被当成九年配送经验。

**AI 标识放在 AppShell。** 每屏都挂着，不靠各页面自觉。

**policy 卡固定带免责声明。** “以上为政策摘要，最终以用工方书面规则为准”写在组件里，不交给后端字段控制。

**进度只信服务端。** 断网期间本地队列只存用户原话，不预估进度；恢复后按顺序补发，进度以服务端返回为准。

**断网靠事件 + 3 秒轮询双保险。** 弱网下 `online` 事件经常不派发，所以 offline 态每 3 秒主动探一次。小程序侧换 `Taro.onNetworkStatusChange`，轮询逻辑不变。

**主色用 `#0958d9` 不是 `#1677ff`。** 后者上白字对比度只有 4.10:1，过不了 WCAG AA 的 4.5。Lighthouse 无障碍分从 90 拉到 100 就是改这一处，没有删检查项。

## 已知边界

- H5 语音输入用 `webkitSpeechRecognition`，只在 Chrome/Edge 可用；不可用时按钮回退为纯文字输入。
- 小程序没有浏览器语音识别 API，语音按钮做的是录音并把时长回显，转写需要接 ASR 服务，当前版本请用文字输入或电话咨询——这一条没有假装实现，按钮文案里写清了。
- 站点距离是 mock 给的固定值，真接口由任务 3 按经纬度算。
- Lighthouse 100/100 打的是**本地生产构建**（`docker compose up` 起的 `http://127.0.0.1:4173/`，4G 限速模拟），不是线上 HTTPS 演示；原始报告 `evidence/lighthouse_scores.json`（fetchTime 2026-12-14T10:06Z，记录见 `evidence/lighthouse_run.txt`）。数字是 4G 限速模拟下的（FCP 0.8s / LCP 1.7s / TBT 0 / CLS 0），Performance 与 Accessibility 都是 100。

## AC0–AC7 对照

| AC | 用例（`h5/e2e/`） | 复跑命令 | 证据 |
|:--|:--|:--|:--|
| 0 可运行成果 | — | `make contract` / `cd h5 && npm ci && npm run unit && npm run e2e` | 本 README、CI 三 job、`evidence/contract_output.txt` |
| 1 一条命令走全流程 | `full-flow.spec.ts` 完整报名链路 | `make e2e` | `evidence/e2e_output.txt`、`evidence/e2e_result.json` |
| 2 不勾同意无法开始 | `consent.spec.ts` 未勾选时点击不创建会话 / 勾选后带版本号与时间戳 / 不同意有电话出口 | `make e2e` | 同上 |
| 3 AI 标识每屏可见 | `ai-badge.spec.ts` 七个路由逐屏断言（含转人工入口） | `make e2e` | 同上 |
| 4 自助四项 + 撤回清干净 | `self-service.spec.ts` 查看/更正/下载/撤回 + 服务端删除断言 | `make e2e` | 同上 |
| 5 三宽度 + 150% 字体 | `responsive.spec.ts` 375/390/414 + 150% 字体（chromium+webkit） | `make e2e` | `evidence/e2e_output.txt`、84 张截图：`evidence/width-*.png`（21）、`evidence/font150-*.png`（21）、`evidence/webkit-*.png`（42） |
| 6 断网 10 秒不丢进度 | `offline.spec.ts` 断网 10 秒补发且不重载 / 草稿不丢 | `make e2e` | `evidence/e2e_output.txt` |
| 7 E2E 全绿 | 全部 6 个 spec | `make e2e`（36 条：chromium 29 + webkit 7）、`make contract`（14）、`make unit`（31） | `evidence/e2e_output.txt`、`evidence/e2e_repeat.txt`、`evidence/e2e_result.json`、`evidence/contract_output.txt`、`evidence/unit_output.txt` |
