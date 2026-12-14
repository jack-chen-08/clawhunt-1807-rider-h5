/**
 * 每次跑 E2E 前把 mock 恢复到启动态。
 *
 * 为什么必须有这一步：mock 的 open_quota 是"下单就减"的有状态计数器。
 * 不重置的话，同一容器第二次跑 E2E 时站点全满，用例会在选时段那一步全红，
 * 看起来像"代码坏了"，实际是测试之间互相污染。
 */
export default async function globalSetup() {
  const external = process.env.E2E_BASE_URL
  const base = external ?? 'http://127.0.0.1:8001'
  const url = `${base.replace(/\/$/, '')}/api/v1/test/reset`

  try {
    const r = await fetch(url, { method: 'POST' })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const body = (await r.json()) as { stations?: number }
    console.log(`[globalSetup] mock 已重置，站点 ${body.stations} 个`)
  } catch (e) {
    // 重置失败要立刻炸掉，不能带着脏状态往下跑，否则失败原因会被误读成功能 bug
    throw new Error(`[globalSetup] mock 重置失败 (${url})：${String(e)}`)
  }
}
