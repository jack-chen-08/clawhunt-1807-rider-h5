import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { useStore } from './store'
import './styles.css'

// E2E 用它断言断网恢复过程中页面没有整页重载
declare global {
  interface Window {
    __loadCount?: number
  }
}
window.__loadCount = (window.__loadCount ?? 0) + 1

// 挂建立即对齐：注册断网/恢复监听，有旧会话就去服务端把进度拉回来
useStore.getState().init()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
)
