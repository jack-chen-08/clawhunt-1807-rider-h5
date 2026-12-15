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

/** AC4：撤回不是只干净浏览器——服务端 token 作废、档案与导出通道关闭。 */
test('撤回后服务端也删干净：detokenize 403 / profile 404 / export 404', async ({ page, request }) => {
  const BASE = process.env.E2E_BASE_URL || 'http://127.0.0.1:5173'
  await reachMe(page)
  const sid = await page.evaluate(() => sessionStorage.getItem('rc_session_id'))
  expect(sid, '拿不到 session_id').toBeTruthy()

  const profBefore = await request.get(`${BASE}/api/v1/me/profile?session_id=${sid}`)
  expect(profBefore.status()).toBe(200)
  const token = (await profBefore.json()).name_token
  expect(token, '撤回前应已生成 name_token').toBeTruthy()

  // 撤回前 token 可用（有权限 + 留审计）
  const ok = await request.post(`${BASE}/api/v1/vault/detokenize`, { data: { token, reason: '撤回前核身' } })
  expect(ok.status()).toBe(200)

  await page.getByTestId('me-revoke').click()
  await page.getByTestId('revoke-confirm-yes').click()
  await expect(page).toHaveURL(/\/entry/)

  // 撤回后：token 立即作废，档案与导出通道都关
  const detok = await request.post(`${BASE}/api/v1/vault/detokenize`, { data: { token, reason: '撤回后尝试' } })
  expect(detok.status(), '撤回后 token 仍能还原手机号/姓名').toBe(403)
  expect((await request.get(`${BASE}/api/v1/me/profile?session_id=${sid}`)).status()).toBe(404)
  expect((await request.get(`${BASE}/api/v1/me/export?session_id=${sid}`)).status()).toBe(404)
})

/** 契约错误体：参数校验失败也走统一 {code, message}，不漏 FastAPI 的 {detail}。 */
test('422 也返回 {code, message} 信封', async ({ request }) => {
  const BASE = process.env.E2E_BASE_URL || 'http://127.0.0.1:5173'
  const r = await request.post(`${BASE}/api/v1/agent/sessions`, { data: {} })
  expect(r.status()).toBe(422)
  const body = await r.json()
  expect(body.detail, '仍在漏 FastAPI 的 detail').toBeUndefined()
  expect(body.code).toBe('validation_error')
  expect(typeof body.message).toBe('string')
})

/** AC4「更正」以前只有一段说明文字，点进去没有任何可编辑控件——补成真能改。 */
test('AC4 更正：改意向区域保存后，查看页回读新值', async ({ page }) => {
  await reachMe(page)
  await page.getByTestId('me-edit').click()
  await page.getByTestId('edit-area_text').fill('海淀区')
  await page.getByTestId('edit-save').click()
  await expect(page.getByTestId('edit-saved')).toBeVisible()
  // 刷新页面再用服务端数据拿一次，证明改的是服务端不是组件状态
  await page.goto('/me')
  await page.getByTestId('me-view').click()
  await expect(page.getByTestId('profile-kv')).toContainText('海淀区')
})

test('AC4 更正：姓名与手机号不可自助改，改走核身', async ({ page, request }) => {
  await reachMe(page)
  const sid = await page.evaluate(() => sessionStorage.getItem('rc_session_id'))
  const BASE = process.env.E2E_BASE_URL || 'http://127.0.0.1:5173'
  const r = await request.patch(`${BASE}/api/v1/me/profile`, {
    data: { session_id: sid, patch: { name: '李四' } },
  })
  expect(r.status()).toBe(400)
  expect((await r.json()).message || '').toContain('field_not_editable')
})

test('AC4 查看页不把内部字段甩给用户（name_token / 英文枚举不上屏）', async ({ page }) => {
  await reachMe(page)
  await page.getByTestId('me-view').click()
  const kv = page.getByTestId('profile-kv')
  await expect(kv).toBeVisible()
  await expect(kv).not.toContainText('tok_')
  await expect(kv).not.toContainText('unknown')
  await expect(kv).not.toContainText('token')
})

/** M1 回归：改「车辆」曾经 500 并把 /me 整页打空，这条只认五控件里最脆的那个。 */
test('AC4 更正：改车辆为「没有」保存后回读，七行仍在', async ({ page }) => {
  await reachMe(page)
  await page.getByTestId('me-edit').click()
  await page.getByTestId('edit-has_ebike').selectOption('没有')
  await page.getByTestId('edit-save').click()
  await expect(page.getByTestId('edit-saved')).toBeVisible()
  await page.getByTestId('edit-back').click()
  await page.getByTestId('me-view').click()
  const kv = page.getByTestId('profile-kv')
  await expect(kv).toContainText('没有')
  await expect(kv).not.toContainText('true')
  await expect(kv.locator('dt')).toHaveCount(7)
})
