import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // 只跑单元测试；e2e/*.spec.ts 归 Playwright，别让它抓进来
    include: ['src/**/*.test.ts'],
    environment: 'node',
    reporters: ['default'],
  },
})
