import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

// 容器里 mock 不是 127.0.0.1，用环境变量指过去；本地默认不变
const API = process.env.VITE_API_TARGET || 'http://127.0.0.1:8001'

export default defineConfig({
  plugins: [react()],
  build: { target: 'es2019' },
  // 纯逻辑抽到了 h5 之外的 shared/，得让 dev server 允许读上一级目录
  server: {
    port: 5173,
    fs: { allow: [resolve(__dirname, '..')] },
    proxy: {
      '/api': { target: API, changeOrigin: true },
    },
  },
  preview: {
    port: 4173,
    proxy: {
      '/api': { target: API, changeOrigin: true },
    },
  },
})
