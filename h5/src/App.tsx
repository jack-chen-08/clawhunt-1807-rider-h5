import { Suspense, lazy } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'

// 路由按需加载：首屏只要入口页那点 JS，其余页面等用到再拉。
const Entry = lazy(() => import('./pages/Entry'))
const Consent = lazy(() => import('./pages/Consent'))
const Chat = lazy(() => import('./pages/Chat'))
const Stations = lazy(() => import('./pages/Stations'))
const Booking = lazy(() => import('./pages/Booking'))
const Result = lazy(() => import('./pages/Result'))
const Me = lazy(() => import('./pages/Me'))

function Loading() {
  return (
    <div className="route-loading" data-testid="route-loading">
      加载中…
    </div>
  )
}

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/entry" element={<Entry />} />
        <Route path="/consent" element={<Consent />} />
        <Route path="/chat" element={<Chat />} />
        <Route path="/stations" element={<Stations />} />
        <Route path="/booking" element={<Booking />} />
        <Route path="/result" element={<Result />} />
        <Route path="/me" element={<Me />} />
        <Route path="*" element={<Navigate to="/entry" replace />} />
      </Routes>
    </Suspense>
  )
}
