import { expect, test } from '@playwright/test'

/** AC6：断网 10 秒不崩、不丢草稿、恢复后自动补发、页面不重载。 */
test('断网 10 秒后恢复，消息补发且页面不重载', async ({ page, context }) => {
  await page.goto('/entry')
  await page.getByTestId('entry-start').click()
  await page.getByTestId('consent-checkbox').check()
  await page.getByTestId('consent-submit').click()
  await expect(page).toHaveURL(/\/chat/)

  const loadsAfterSession = await page.evaluate(() => (window as any).__loadCount)
  expect(loadsAfterSession).toBe(1)

  // 先把会话推进到有进度，避免断网期间无从比对
  await page.getByTestId('chat-input').fill('我叫王三')
  await page.getByTestId('send-btn').click()
  await expect(page.getByTestId('progress-text')).toHaveText('1/7')

  // 断网
  await context.setOffline(true)
  await page.waitForTimeout(300)
  await expect(page.getByTestId('offline-bar')).toBeVisible({ timeout: 5_000 })

  // 断网期间发两条，明确提示没发出去
  await page.getByTestId('chat-input').fill('91年5月')
  await page.getByTestId('send-btn').click()
  await page.getByTestId('chat-input').fill('朝阳区')
  await page.getByTestId('send-btn').click()

  await expect(page.getByTestId('offline-bar')).toContainText('2 条待发')
  await expect(page.getByTestId('send-btn')).toContainText('重连中')
  // 断网期间进度不该自己往前走
  await expect(page.getByTestId('progress-text')).toHaveText('1/7')

  // 断 10 秒
  await page.waitForTimeout(10_000)

  // 恢复
  await context.setOffline(false)
  await page.getByTestId('offline-bar').waitFor({ state: 'hidden', timeout: 20_000 })
  await expect(page.getByTestId('progress-text')).toHaveText('3/7', { timeout: 20_000 })

  // 页面没重载
  const loadsAfterRecover = await page.evaluate(() => (window as any).__loadCount)
  expect(loadsAfterRecover, '重连过程发生了整页重载').toBe(1)

  // 两条都真的补发到了服务端
  const sid = await page.evaluate(() => sessionStorage.getItem('rc_session_id'))
  const r = await page.request.get(`http://127.0.0.1:8001/api/v1/agent/sessions/${sid}`)
  const body = await r.json()
  expect(body.slots.birth_ym).toBe('1991-05')
  expect(body.slots.area_text).toBe('朝阳区')
})

test('断网期间草稿不丢', async ({ page, context }) => {
  await page.goto('/entry')
  await page.getByTestId('entry-start').click()
  await page.getByTestId('consent-checkbox').check()
  await page.getByTestId('consent-submit').click()
  await expect(page).toHaveURL(/\/chat/)

  await page.getByTestId('chat-input').fill('还没发出去的话')
  await page.waitForTimeout(200)

  await page.reload()
  await expect(page.getByTestId('chat-input')).toHaveValue('还没发出去的话')
})
