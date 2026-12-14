import { expect, test } from '@playwright/test'

async function reachMe(page: any) {
  await page.goto('/entry')
  await page.getByTestId('entry-start').click()
  await page.getByTestId('consent-checkbox').check()
  await page.getByTestId('consent-submit').click()
  await expect(page).toHaveURL(/\/chat/)
  await page.getByTestId('chat-input').fill('我叫王三')
  await page.getByTestId('send-btn').click()
  await expect(page.getByTestId('bubble-ai').last()).toBeVisible()
  await page.goto('/me')
}

/** AC4：我的页四项自助权 + 撤回清干净。 */
test('我的页四项都在', async ({ page }) => {
  await reachMe(page)
  await expect(page.getByTestId('me-view')).toBeVisible()
  await expect(page.getByTestId('me-edit')).toBeVisible()
  await expect(page.getByTestId('me-export')).toBeVisible()
  await expect(page.getByTestId('me-revoke')).toBeVisible()
})

test('查看与更正能看到已收集字段', async ({ page }) => {
  await reachMe(page)
  await page.getByTestId('me-view').click()
  const kv = page.getByTestId('profile-kv')
  await expect(kv).toBeVisible()
  await expect(kv.getByText('称呼')).toBeVisible()
  // profile 接口返回的是脱敏后的值，不是原文
  await expect(kv.getByText('王**')).toBeVisible()

  // 视图是组件内状态，用页内「返回」回列表；浏览器后退不会重置它
  await page.getByRole('button', { name: '返回' }).click()
  await page.getByTestId('me-edit').click()
  await expect(page.getByRole('heading', { name: '更正信息' })).toBeVisible()
})

test('下载副本会触发文件保存', async ({ page }) => {
  await reachMe(page)
  const dl = page.waitForEvent('download', { timeout: 15_000 })
  await page.getByTestId('me-export').click()
  const file = await dl
  expect(file.suggestedFilename()).toMatch(/^报名信息_\d{4}-\d{2}-\d{2}\.json$/)
})

test('撤回授权后本地缓存清空且回入口页', async ({ page }) => {
  await reachMe(page)

  const before = await page.evaluate(() =>
    Object.keys(sessionStorage).filter((k) => k.startsWith('rc_')).length,
  )
  expect(before, '撤回前应存在 rc_ 缓存').toBeGreaterThan(0)

  await page.getByTestId('me-revoke').click()
  await expect(page.getByTestId('revoke-confirm')).toBeVisible()
  await page.getByTestId('revoke-confirm-yes').click()

  await expect(page).toHaveURL(/\/entry/)

  const after = await page.evaluate(() => ({
    rc: Object.keys(sessionStorage).filter((k) => k.startsWith('rc_')),
    lsRc: Object.keys(localStorage).filter((k) => k.startsWith('rc_')),
  }))
  expect(after.rc, 'sessionStorage 里还残留 rc_ 键').toEqual([])
  expect(after.lsRc, 'localStorage 里还残留 rc_ 键').toEqual([])

  // 刷新也不能恢复旧会话
  await page.reload()
  await expect(page).toHaveURL(/\/entry/)
  const stillGone = await page.evaluate(() => sessionStorage.getItem('rc_session_id'))
  expect(stillGone).toBeNull()
})
