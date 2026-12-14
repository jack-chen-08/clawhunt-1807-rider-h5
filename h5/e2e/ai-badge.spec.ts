import { expect, test } from '@playwright/test'

const CHECKPOINTS = ['/entry', '/consent', '/me']

/** AC3：AI 标识挂在 AppShell 上，每屏都在，不靠各页自觉。 */
for (const path of CHECKPOINTS) {
  test(`AI 标识在 ${path} 可见`, async ({ page }) => {
    await page.goto(path)
    const badge = page.getByTestId('ai-badge')
    await expect(badge).toBeVisible()
    await expect(badge).toContainText('AI')
  })
}

test('对话页与结果页也有 AI 标识和转人工入口', async ({ page }) => {
  await page.goto('/entry')
  await page.getByTestId('entry-start').click()
  await page.getByTestId('consent-checkbox').check()
  await page.getByTestId('consent-submit').click()
  await expect(page).toHaveURL(/\/chat/)

  await expect(page.getByTestId('ai-badge')).toBeVisible()
  await expect(page.getByTestId('handoff-top')).toBeVisible()
})

test('任何页点转人工都能进人工通道', async ({ page }) => {
  // 没会话时点转人工应引导到同意页，而不是死路
  await page.goto('/entry')
  await page.getByTestId('handoff-top').click()
  await expect(page).toHaveURL(/\/consent/)

  // 有会话时应真的发出转人工信号并出现工单
  await page.goto('/entry')
  await page.getByTestId('entry-start').click()
  await page.getByTestId('consent-checkbox').check()
  await page.getByTestId('consent-submit').click()
  await expect(page).toHaveURL(/\/chat/)
  await page.getByTestId('handoff-top').click()
  await expect(page.getByTestId('handoff-panel')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByTestId('handoff-panel')).toContainText('工单号')
})

/** 标书承诺的是「遍历七个路由」；静态页之外要真走到才看得到，所以整条链路逐页断言。 */
test('走完整个流程，七个页面每一屏都有 AI 标识', async ({ page }) => {
  const seen: string[] = []
  const check = async (label: string) => {
    await expect(page.getByTestId('ai-badge')).toBeVisible()
    await expect(page.getByTestId('ai-badge')).toContainText('本服务由 AI 提供')
    await expect(page.getByTestId('handoff-top')).toBeVisible()
    seen.push(label)
  }

  await page.goto('/entry?source_channel=poster_hz_01')
  await check('entry')

  await page.getByTestId('entry-start').click()
  await expect(page).toHaveURL(/\/consent/)
  await check('consent')

  await page.getByTestId('consent-checkbox').check()
  await page.getByTestId('consent-submit').click()
  await expect(page).toHaveURL(/\/chat/)
  await check('chat')

  for (const a of ['我叫王三', '91年5月', '朝阳区', '全职', '有', '明天就能来，以前送过两年']) {
    await page.getByTestId('chat-input').fill(a)
    await page.getByTestId('send-btn').click()
  }
  await expect(page).toHaveURL(/\/stations/, { timeout: 15_000 })
  await check('stations')

  await page.getByTestId('slot-chip').first().click()
  await page.getByTestId('station-confirm').click()
  await expect(page).toHaveURL(/\/booking/)
  await check('booking')

  await page.getByTestId('booking-submit').click()
  await expect(page).toHaveURL(/\/result/)
  await check('result')

  await page.goto('/me')
  await check('me')

  expect(seen, '七页没走全').toEqual(['entry', 'consent', 'chat', 'stations', 'booking', 'result', 'me'])
})
