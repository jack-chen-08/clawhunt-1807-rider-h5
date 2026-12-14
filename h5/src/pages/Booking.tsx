import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import AppShell from '../components/AppShell'
import { api, type Station } from '../api'
import { useStore } from '../store'

export default function Booking() {
  const navigate = useNavigate()
  const loc = useLocation()
  const sessionId = useStore((s) => s.sessionId)
  const picked = loc.state as { st: Station; slot: string } | null
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  if (!picked || !sessionId) {
    return (
      <AppShell>
        <p className="sub">还没有选站点。</p>
        <button className="btn" onClick={() => navigate('/stations')}>
          去选站点
        </button>
      </AppShell>
    )
  }

  const confirm = async () => {
    setBusy(true)
    setErr(null)
    try {
      const bk = await api.book(sessionId, picked.st.id, picked.slot)
      navigate('/result', { state: bk, replace: true })
    } catch (e) {
      setErr('预约失败：' + String(e))
      setBusy(false)
    }
  }

  return (
    <AppShell>
      <h1 className="h1">确认预约</h1>

      <div className="card stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="sub">站点</span>
          <strong>{picked.st.name}</strong>
        </div>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="sub">距离</span>
          <strong>{picked.st.distance_km.toFixed(1)}km</strong>
        </div>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="sub">时间</span>
          <strong>{picked.slot}</strong>
        </div>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="sub">需带材料</span>
          <strong>身份证原件</strong>
        </div>
      </div>

      {err ? <p className="sub" style={{ color: '#d4380d' }}>{err}</p> : null}

      <button className="btn" onClick={confirm} disabled={busy} data-testid="booking-submit">
        {busy ? '正在预约…' : '确认预约'}
      </button>
      <button className="btn plain" onClick={() => navigate('/stations')}>
        换个时段
      </button>
    </AppShell>
  )
}
