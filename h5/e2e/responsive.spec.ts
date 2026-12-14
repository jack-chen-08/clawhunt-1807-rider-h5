import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const WIDTHS = [375, 390, 414]
// package.json 是 ESM，__dirname 不存在，用 import.meta.url 定位 evidence/
const EV = fileURLToPath(new URL('../../evidence', import.meta.url))

const ANSWERS = ['我叫王三', '91年5月', '朝阳区', '全职', '有', '明天就能来，以前送过两年']

function assertNoHScroll(width: number) {
  return async (page: any, label: string) => {
    const m = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
    }))
    expect(m.sw, `${width}px ${label} 出现横向滚动：scrollWidth ${m.sw} > clientWidth ${m.cw}`).toBeLessThanOrEqual(m.cw + 1)
  }
}

// WebKit 与 Chromium 各跑一遍，截图分前缀，互不覆盖。
function platPrefix(): string {
  return test.info().project.name === 'mobile-webkit' ? 'webkit-' : ''
}

async function shoot(page: any, w: number, label: string) {
  fs.mkdirSync(EV, { recursive: true })
  await page.screenshot({ path: path.join(EV, `${platPrefix()}width-${w}-${label}.png`), fullPage: true })
}

// 站点配额是有状态计数器：上一个宽度/上一个 project 跑完就耗光了，
// 每个用例前必须重置，否则 414px 这档会因「无可用站点」假失败。
test.beforeEach(async ({ request }) => {
  const BASE = process.env.E2E_BASE_URL || 'http://127.0.0.1:5173'
  await request.post(`${BASE}/api/v1/test/reset`)
})

for (const w of WIDTHS) {
  test(`${w}px 宽度：全流程七页逐页无横向滚动`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 844 })
    const noHScroll = assertNoHScroll(w)

    // 1 入口
    await page.goto('/entry?source_channel=poster_hz_01')
    await noHScroll(page, '入口页')
    await shoot(page, w, 'entry')

    // 2 同意
    await page.getByTestId('entry-start').click()
    await expect(page).toHaveURL(/\/consent/)
    await noHScroll(page, '同意页')
    await shoot(page, w, 'consent')

    // 3 对话（7 项报名）
    await page.getByTestId('consent-checkbox').check()
    await page.getByTestId('consent-submit').click()
    await expect(page).toHaveURL(/\/chat/)
    for (let i = 0; i < ANSWERS.length; i++) {
      await page.getByTestId('chat-input').fill(ANSWERS[i])
      await page.getByTestId('send-btn').click()
      // 第 5 条答完仍停在 /chat（5/7），此时截图才是对话页的样子
      if (i === 4) {
        await noHScroll(page, '对话页')
        await shoot(page, w, 'chat')
      }
    }
    await expect(page).toHaveURL(/\/stations/, { timeout: 15_000 })
    await noHScroll(page, '站点页')

    // 4 站点推荐
    await shoot(page, w, 'stations')

    // 5 预约
    const firstCard = page.getByTestId('station-card').first()
    await firstCard.getByTestId('slot-chip').first().click()
    await page.getByTestId('station-confirm').click()
    await expect(page).toHaveURL(/\/booking/)
    await noHScroll(page, '预约页')
    await shoot(page, w, 'booking')

    // 6 结果
    await page.getByTestId('booking-submit').click()
    await expect(page).toHaveURL(/\/result/, { timeout: 15_000 })
    await noHScroll(page, '结果页')
    await shoot(page, w, 'result')

    // 7 我的（个人信息页：表单 + 长文本，150% 字号下最容易溢出，必须测）
    await page.goto('/me')
    await noHScroll(page, '我的页')
    await shoot(page, w, 'me')
  })
}

test('150% 字体下七页均不溢出', async ({ page }) => {
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: 844 })
    // 模拟用户在系统里把字号调到最大档
    const enlarge = async () => {
      await page.addStyleTag({ content: 'html { font-size: 150% !important; }' })
      await page.waitForTimeout(150)
    }

    await page.goto('/entry')
    await enlarge()

    const check = async (label: string) => {
      const m = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        cw: document.documentElement.clientWidth,
      }))
      expect(m.sw, `${w}px ${label} + 150% 字体横向溢出`).toBeLessThanOrEqual(m.cw + 1)

      // 按钮文字不能被裁：内容高度超出盒子就是裁了
      const clipped = await page.evaluate(() =>
        [...document.querySelectorAll('button')].filter((b) => {
          const el = b as HTMLElement
          return el.offsetParent !== null && el.scrollHeight > el.clientHeight + 1
        }).map((b) => (b as HTMLElement).innerText.trim()),
      )
      expect(clipped, `${w}px ${label} 150% 字号下按钮文字被裁：${JSON.stringify(clipped)}`).toEqual([])
      fs.mkdirSync(EV, { recursive: true })
      await page.screenshot({ path: path.join(EV, `${platPrefix()}font150-${w}-${label}.png`), fullPage: true })
    }

    await check('entry')

    await page.getByTestId('entry-start').click()
    await expect(page).toHaveURL(/\/consent/)
    await enlarge()
    await check('consent')

    await page.getByTestId('consent-checkbox').check()
    await page.getByTestId('consent-submit').click()
    await expect(page).toHaveURL(/\/chat/)
    await enlarge()
    await check('chat')

    for (let i = 0; i < ANSWERS.length; i++) {
      await page.getByTestId('chat-input').fill(ANSWERS[i])
      await page.getByTestId('send-btn').click()
    }
    await expect(page).toHaveURL(/\/stations/, { timeout: 15_000 })
    await enlarge()
    await check('stations')

    const firstCard = page.getByTestId('station-card').first()
    // 150% 字号下首屏渲染更慢，先等卡片真的可见再点时段
    await expect(firstCard).toBeVisible({ timeout: 20_000 })
    await firstCard.getByTestId('slot-chip').first().click()
    await page.getByTestId('station-confirm').click()
    await expect(page).toHaveURL(/\/booking/)
    await enlarge()
    await check('booking')

    await page.getByTestId('booking-submit').click()
    await expect(page).toHaveURL(/\/result/, { timeout: 15_000 })
    await enlarge()
    await check('result')

    await page.goto('/me')
    await enlarge()
    await check('me')
  }
})

test('关键元素在各宽度下都落在视口内', async ({ page }) => {
  for (const w of WIDTHS) {
    await page.setViewportSize({ width: w, height: 844 })
    await page.goto('/entry')
    const box = await page.getByTestId('entry-start').boundingBox()
    expect(box, `${w}px 开始按钮不可见`).not.toBeNull()
    expect(box!.width, `${w}px 按钮宽度为 0`).toBeGreaterThan(0)
    expect(box!.x).toBeGreaterThanOrEqual(0)
    expect(box!.x + box!.width).toBeLessThanOrEqual(w + 1)
  }
})
