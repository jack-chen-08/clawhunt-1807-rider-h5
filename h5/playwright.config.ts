import { defineConfig, devices } from '@playwright/test'

// E2E_BASE_URL 指向已有服务（比如 docker compose 起的 4173），此时不再自己拉进程。
// PY 用于指定装好 mocks/requirements.txt 的解释器，默认 python3。
const EXTERNAL = process.env.E2E_BASE_URL
const PY = process.env.PY ?? 'python3'

const selfHosted = [
  {
    command: `cd ../mocks && ${PY} -m uvicorn app:app --port 8001 --log-level warning`,
    url: 'http://127.0.0.1:8001/api/v1/health',
    reuseExistingServer: true,
    timeout: 60_000,
  },
  {
    command: 'npx vite --port 5173 --host 127.0.0.1',
    url: 'http://127.0.0.1:5173/',
    reuseExistingServer: true,
    timeout: 60_000,
  },
]

export default defineConfig({
  testDir: './e2e',
  // 每次跑之前把 mock 的站点配额、会话、预约清回初始态，保证 E2E 可重复
  globalSetup: './e2e/global-setup.ts',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: '../evidence/e2e_result.json' }]],
  use: {
    baseURL: EXTERNAL ?? 'http://127.0.0.1:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    permissions: [],
  },
  outputDir: '../evidence/traces',
  projects: [
    { name: 'mobile-chromium', use: { ...devices['Pixel 5'] } },
    // iOS 全是 WebKit：只跑主链路与适配断言，避免 25 条全量翻倍
    {
      name: 'mobile-webkit',
      use: { ...devices['iPhone 13'] },
      testMatch: /(full-flow|responsive)\.spec\.ts/,
    },
  ],
  webServer: EXTERNAL ? undefined : selfHosted,
})
