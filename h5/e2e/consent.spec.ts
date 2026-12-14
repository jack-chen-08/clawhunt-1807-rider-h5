import { expect, test } from '@playwright/test'

/** AC2：同意页五项 + 未勾选时按钮不可用且零请求 + 电话出口。 */
test('同意页五件事逐条可见', async ({ page }) => {
  await page.goto('/consent')
  const items = page.getByTestId('consent-items')
  await expect(items).toBeVisible()

  for (const t of ['收集什么', '不收集什么', '用来做什么', '保存多久', '你有什么权利']) {
    await expect(items.getByText(t, { exact: true })).toBeVisible()
  }
  await expect(items.locator('.consent-item')).toHaveCount(5)
})

test('未勾选时点击不创建会话', async ({ page }) => {
  let createCalls = 0
  await page.route('**/api/v1/agent/sessions', async (route) => {
    if (route.request().method() === 'POST') createCalls += 1
    await route.continue()
  })

  await page.goto('/consent')
  const btn = page.getByTestId('consent-submit')
  await expect(btn).toBeDisabled()
  await expect(btn).toHaveAttribute('aria-disabled', 'true')

  // 硬点一次，按钮 disabled 时 Playwright 会 force 派发事件
  await btn.click({ force: true }).catch(() => {})
  await page.waitForTimeout(500)

  expect(page.url()).toContain('/consent')
  expect(createCalls, '未勾选却调了创建会话接口').toBe(0)
})

test('勾选后可用，且带版本号与服务端时间戳', async ({ page }) => {
  let body: any = null
  await page.route('**/api/v1/agent/sessions', async (route) => {
    body = route.request().postDataJSON()
    await route.continue()
  })

  await page.goto('/consent')
  await expect(page.getByText(/同意书版本 v2026-11/)).toBeVisible()
  await page.getByTestId('consent-checkbox').check()
  await expect(page.getByTestId('consent-submit')).toBeEnabled()
  await page.getByTestId('consent-submit').click()
  await expect(page).toHaveURL(/\/chat/)

  expect(body.consent_version).toBe('v2026-11')
  expect(body.consent_at, '同意时间应为服务端时间戳').toMatch(/^\d{4}-\d{2}-\d{2}T/)
})

test('不同意有电话出口', async ({ page }) => {
  await page.goto('/consent')
  const call = page.getByTestId('consent-call')
  await expect(call).toBeVisible()
  await expect(call).toHaveAttribute('href', /^tel:/)
})
