import { expect, test } from '@playwright/test'

const ANSWERS = ['我叫王三', '91年5月', '朝阳区', '全职', '有', '明天就能来，以前送过两年']

/** AC1：一条命令从 /entry 走到 /result，中间不跳步骤。 */
test('完整报名链路：入口→同意→对话7步→站点→预约→结果', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(String(e)))

  // 入口：带来源渠道参数
  await page.goto('/entry?source_channel=poster_hz_01')
  await expect(page).toHaveURL(/\/entry/)
  await expect(page.getByRole('heading', { name: /骑手报名/ })).toBeVisible()
  await expect(page.getByText('来源渠道：poster_hz_01')).toBeVisible()

  await page.getByTestId('entry-start').click()
  await expect(page).toHaveURL(/\/consent/)

  // 同意页
  await expect(page.getByTestId('consent-items')).toBeVisible()
  await page.getByTestId('consent-checkbox').check()
  await page.getByTestId('consent-submit').click()
  await expect(page).toHaveURL(/\/chat/)

  // 先问一句政策：需求要求走完「政策问答」，回答必须带出处与免责声明
  await page.getByTestId('chat-input').fill('一个月能挣多少钱')
  await page.getByTestId('send-btn').click()
  await expect(page.getByTestId('policy-card')).toBeVisible()
  await expect(page.getByTestId('policy-source')).toContainText('骑手招募与结算规则')
  await expect(page.getByTestId('policy-disclaimer')).toContainText('最终以用工方书面规则为准')

  // 对话：7 个槽位。前 5 条逐条等进度推进；第 6 条会一次填满并触发跳转
  for (let i = 0; i < ANSWERS.length; i++) {
    await page.getByTestId('chat-input').fill(ANSWERS[i])
    await page.getByTestId('send-btn').click()
    if (i < ANSWERS.length - 1) {
      await expect(page.getByTestId('progress-text')).toHaveText(`${i + 1}/7`)
    }
  }

  // 第 6 句一次填了到岗时间 + 配送经验，应直接到 7/7
  // 跳转后 chat 页已卸载，进度只能从服务端真值验——这比看 DOM 更硬
  {
    const sid = await page.evaluate(() => sessionStorage.getItem('rc_session_id'))
    expect(sid, 'session_id 应已落 sessionStorage').toBeTruthy()
    const resp = await page.request.get(`/api/v1/agent/sessions/${sid}`)
    expect(resp.ok()).toBeTruthy()
    const snap = await resp.json()
    expect(snap.progress.done, '服务端进度应为 7').toBe(7)
    expect(snap.progress.total, '总槽位应为 7').toBe(7)
  }

  // actions 驱动跳转：服务端要求出站点推荐就不会停在 /chat
  await expect(page).toHaveURL(/\/stations/, { timeout: 15_000 })

  // 站点卡三要素
  const firstCard = page.getByTestId('station-card').first()
  await expect(firstCard).toBeVisible()
  await expect(firstCard.getByText(/距离/)).toBeVisible()
  await expect(firstCard.getByText(/在招/)).toBeVisible()
  await expect(firstCard.getByText(/可约/)).toBeVisible()

  // 选第一个时段并确认
  await firstCard.getByTestId('slot-chip').first().click()
  await page.getByTestId('station-confirm').click()
  await expect(page).toHaveURL(/\/booking/)
  await page.getByTestId('booking-submit').click()

  // 结果页
  await expect(page).toHaveURL(/\/result/, { timeout: 15_000 })
  await expect(page.getByRole('heading', { name: '预约成功' })).toBeVisible()
  await expect(page.getByText(/^预约号\s/)).toBeVisible()
  await expect(page.getByTestId('result-slot')).not.toBeEmpty()
  await expect(page.getByTestId('result-navigate')).toBeVisible()
  await expect(page.getByTestId('result-me')).toBeVisible()

  expect(errors, `控制台未捕获异常：${errors.join(' | ')}`).toEqual([])
})

test('未成年拦截：说 2010 年后出生应终止并禁输入', async ({ page }) => {
  await page.goto('/entry')
  await page.getByTestId('entry-start').click()
  await page.getByTestId('consent-checkbox').check()
  await page.getByTestId('consent-submit').click()
  await expect(page).toHaveURL(/\/chat/)

  await page.getByTestId('chat-input').fill('我叫李小')
  await page.getByTestId('send-btn').click()
  await page.getByTestId('chat-input').fill('2012年3月')
  await page.getByTestId('send-btn').click()

  await expect(page.getByTestId('minor-panel')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByTestId('chat-input')).toBeDisabled()
})
