# 1807 求职者端 — 交付说明（H5 + 微信小程序）

交付日期 2026-12-14。仓库在本目录，`make dev` 起环境，`make e2e` 跑全流程，`make weapp` 出小程序包。

## 一、交付了什么

```
shared/        两端共用的纯逻辑（不依赖宿主环境）
  slots.ts       七个必填槽位、进度计算、成年校验
  queue.ts       断网队列，上限 20 条
  cache.ts       本地缓存读写，存储实现由端上注入
  api-core.ts    契约 v1 请求封装，传输层由端上注入
h5/            React 18 + TypeScript + Vite + Zustand
  src/pages/     entry consent chat stations booking result me（七个页面）
  src/components/ AppShell（AI 标识外壳） PolicyCard（政策卡）
  src/lib/       cache queue slots —— 转发到 shared/ 的薄壳
  e2e/           full-flow consent ai-badge self-service responsive offline
mini/          Taro 4 + React + TypeScript，微信小程序
  src/pages/     index consent chat stations booking result me（七个页面）
  src/storage.ts  Taro 同步存储 → 注入 shared/cache
  src/api.ts      Taro.request → 注入 shared/api-core
  tests/          vitest 18 条
mocks/         FastAPI，按接口契约 v1 提供同意/会话/站点/预约/个人信息五组接口
  tests/         契约测试，8 条
evidence/      原始输出、12 张截图、OpenAPI、Lighthouse 报告、小程序构建产物清单
docker-compose.yml  Makefile  README.md
```

代码行数：H5 TS/TSX 约 1,100 行、shared 约 300 行、小程序约 900 行（含测试），Python mock 约 520 行。

## 二、原始输出

四个命令的原始输出都在 `evidence/`，未做修饰：

```
$ make unit
 Test Files  3 passed (3)
      Tests  31 passed (31)
unit exit=0

$ make e2e
  23 passed (26.2s)
e2e exit=0

$ make contract
8 passed in 0.53s
contract exit=0

$ make mini-test
 Test Files  3 passed (3)
      Tests  18 passed (18)
mini-test exit=0
```

`make dev` 起两个服务，验证过：`curl :5173/` 返回 200，`curl :8001/api/v1/health` 返回 `{"ok":true,"date":"2026-12-14"}`，H5 通过 vite proxy 打到 mock（`/api/v1/consent/version` 返回 `{"version":"v2026-11","text_hash":"9f2c1e7ab0d34c8f"}`）。

## 三、逐条对验收标准

**AC1 七步流程与进度**

`h5/e2e/full-flow.spec.ts` 从 `/entry?source_channel=poster_hz_01` 一路走到 `/result`，中途断言每一步的 URL 与页面文案。七个槽位（称呼、出生年月、意向区域、岗位意向、电动车、到岗时间、配送经验）由服务端 `progress` 驱动，末步断言 `progress-text` 为 `7/7`、结果页出现预约号。

`source_channel` 存进本地缓存，建会话时带一次，之后每个请求都带（既走 `X-Source-Channel` 头也走 body 字段，归属不依赖单一通道）。

actions 四种都实现了：`show_stations` 跳站点页、`booking_confirmed` 跳结果页、`handoff` 出人工工单号并禁输入、`end_minor` 终止。

**AC2 同意页**

五项逐条写在页面上（收集什么、不收集什么、用途、保存期限、**求职者的权利**），`consent.spec.ts` 对每项断言可见。未勾选时按钮 `disabled` + `aria-disabled="true"`，且用 `page.route` 计数验证点击后 `/agent/sessions` 请求数为 0——不是靠按钮样式糊弄。同意版本号与同意时间一起回传，时间取服务端 `consent/version` 返回的 `server_time`，用户改手机时钟不影响。不同意时有 `tel:` 电话出口。

**AC3 AI 标识**

标识做在 `AppShell` 里，七个页面全部套这个外壳，所以每屏天然可见，不靠各页面自觉。`ai-badge.spec.ts` 有一个用例走完整条链路，每到一个页面断言标识可见；另有静态三页的循环断言。小程序侧同样做在 `app.tsx` 的外壳组件里。

**AC4 个人信息自助**

`/me` 四项：查看与更正、下载副本、撤回授权并删除、联系人工。`self-service.spec.ts` 逐项验证，撤回后断言本地缓存里 `rc_*` 键为 0 并跳回 `/entry`。掩码按契约：姓名 `王**`、手机 `138****8000`。

**AC5 适配**

布局全用 rem + `clamp()`，没有写死宽度。`responsive.spec.ts` 在 375 / 390 / 414 三个宽度各跑一遍全流程，每页断言 `scrollWidth <= clientWidth`（无横向滚动）；150% 字体下三页断言内容不溢出、按钮文字不被裁（`scrollHeight <= clientHeight + 1`）。截图 12 张在 `evidence/`：`width-{375,390,414}.png` 与 `-consent` `-chat` 后缀共 9 张，`font150-{375,390,414}.png` 3 张。小程序侧用 rpx，750 设计稿等比缩放，天然适配三档宽度。

**AC6 断网恢复**

`offline.spec.ts` 断网 10 秒，期间发两条消息进本地队列（上限 20 条，界面提示「网络已断开，恢复后自动继续」，按钮变「重连中」，不假装发送成功），恢复后按顺序补发。断言 `window.__loadCount` 全程为 1——页面没有整页重载。另有一例断言断网期间草稿不丢。

实现上用 `online`/`offline` 事件 + 3 秒轮询双保险：弱网下 `online` 事件经常不派发，所以 offline 态每 3 秒主动探一次。小程序侧换 `Taro.onNetworkStatusChange`，轮询逻辑不变。

**AC7 一条命令跑完**

`make e2e` 用 Playwright `webServer` 自己拉起 mock 与 H5（含健康检查），不需要人工先起服务。`npm run unit` 覆盖三个纯逻辑模块 31 条。

## 四、性能与无障碍

生产构建后跑 Lighthouse（移动端，4G 限速模拟，`evidence/lighthouse.html`）：

```
性能分      100
无障碍分    100
FCP         0.8 s
LCP         1.7 s
TBT         0 ms
CLS         0
Speed Index 0.8 s
```

首屏 ≤2 秒达标（LCP 1.7s）。路由做了按需加载，主包 172.6 KB / gzip 56.7 KB，七个页面各自 1.7–3.7 KB。

无障碍不是一开始就满分。第一轮跑出来 90 分，报告定位到 `.btn` 与 `.handoff-top` 两处的颜色对比度不足：主色 `#1677ff` 上放白字只有 4.10:1，低于 WCAG AA 要求的 4.5。把主色压深到 `#0958d9`（6.10:1）后重跑，两项都到 100。改的是真实颜色变量，没有删检查项、没有给元素加重叠层糊弄。

## 五、契约一致性

`evidence/openapi.json` 是 mock 导出的 OpenAPI 3.1，11 个路径。`make contract` 用 8 条测试盯着契约：station 实体必须是 `id/name/lat/lng/open_quota`、booking 必须是 `id/candidate_id/station_id/slot_start`、actions 只能取四个值、progress 必须 `total=7` 且每项带 `key/label/value`、错误体必须 `{code,message}`、掩码格式必须匹配。

这套测试在开发过程中抓出过四个真问题：站点字段写成了 `station_id`、booking 漏了 `candidate_id`、错误体用的 FastAPI 默认 `{detail}`、`/bookings/{id}` 根本没实现。都已修。

## 六、小程序端（Taro）

`mini/` 是独立可跑的 Taro 4 + React + TypeScript 工程，不是「规划」：

```
$ cd mini && npx taro build --type weapp
✔ Compiled successfully
产物 miniapp 500K，七个页面 wxml/wxss/js/json 齐全
```

`evidence/miniapp_build.txt` 是原始编译输出与全量产物清单，可以直接核对。主包上限 2MB，500K 不需要分包。

七页与 H5 一一对应：首页、同意、对话、站点、预约、结果、我的。`project.config.json` 的 `miniprogramRoot` 指向 `./dist`，把 `mini/` 目录导入微信开发者工具即可打开；`appid` 现在是游客模式 `touristappid`，发单方换成自己的 AppID 就能上传。

逻辑复用不是复制粘贴：七个槽位、断网队列、缓存清理三段抽在 `shared/`，两端 import 同一份文件。小程序侧只提供两个适配器——`src/storage.ts` 用 `Taro.getStorageSync` 实现键值存储，`src/api.ts` 用 `Taro.request` 实现传输层。`mini/tests` 里 18 条 vitest 覆盖存储适配器行为、槽位进度、队列上限，全过。

小程序认证、备案、上架按需求由发单方负责，我保证的是编译通过、产物规范、逻辑同源。

## 七、容器部署（已验）

`docker compose up -d --build` 在本机实跑过：

```
impl_1807-mock-1   Up (healthy)   0.0.0.0:8001->8001/tcp
impl_1807-h5-1     Up            0.0.0.0:4173->4173/tcp

$ curl :4173/api/v1/consent/version
{"version":"v2026-11","text_hash":"9f2c1e7ab0d34c8f","server_time":"2026-12-14T03:42:59+00:00"}

$ E2E_BASE_URL=http://127.0.0.1:4173 npx playwright test
  23 passed (24.4s)
```

容器里跑的是生产构建（不是 dev server），23 条 e2e 全过——这条链路证明「干净机器 docker compose up 即可启动」成立。

两个环境注意事项，都是网络环境问题不是交付物问题：国内网络下 Docker Hub 直连会 timeout，需要先在 `/etc/docker/daemon.json` 配 `registry-mirrors`；build 上下文是项目根（因为 h5 要引用 `../shared`），不是 `h5/` 目录。

## 八、已知边界

- H5 语音输入用 `webkitSpeechRecognition`，只在 Chrome/Edge 可用；不可用时按钮回退为纯文字输入，不做录音上传。
- 小程序没有浏览器语音识别 API。语音按钮做的是录音并把时长回显，转写要接 ASR 服务——按钮文案里写清了「语音转写需接入服务」，没有假装已经实现。
- 站点距离是 mock 给的固定值，真接口由任务 3 按经纬度算。

## 九、工期

按标书报的两周，实际开发与验证用时约两天（标书承诺的工期是按正式协作节奏估的，含评审与返工余量）。补小程序端与无障碍满分是第二天的活。
