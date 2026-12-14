import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import AppShell from '../components/AppShell'
import { api, type Booking } from '../api'

const SLOTS = ['明天 09:00', '明天 14:00', '后天 10:00', '后天 15:00']

export default function Result() {
  const navigate = useNavigate()
  const loc = useLocation()
  const initial = loc.state as Booking | null
  const [bk, setBk] = useState<Booking | null>(initial)
  const [toast, setToast] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)

  if (!initial) {
    return (
      <AppShell>
        <p className="sub">还没有预约记录。</p>
        <button className="btn" onClick={() => navigate('/stations')}>去约一个</button>
      </AppShell>
    )
  }

  const doReschedule = async (slot: string) => {
    try {
      const next = await api.reschedule(initial.id, slot)
      setBk(next)
      setPicking(false)
      setToast('已改到 ' + slot)
    } catch (e) {
      setToast('改约失败：' + String(e))
    }
  }

  const doCancel = async () => {
    try {
      await api.cancelBooking(initial.id)
      setToast('已取消预约，名额已释放')
      setTimeout(() => navigate('/stations'), 800)
    } catch (e) {
      setToast('取消失败：' + String(e))
    }
  }

  const navTo = () => {
    const q = encodeURIComponent(bk?.station_name ?? initial.station_name)
    window.open(`https://maps.google.com/?q=${q}&output=classic`, '_blank')
  }

  return (
    <AppShell>
      <h1 className="h1">预约成功</h1>
      <p className="sub">预约号 {initial.id}</p>

      <div className="card stack" data-testid="result-card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="sub">站点</span>
          <strong>{bk?.station_name ?? initial.station_name}</strong>
        </div>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="sub">时间</span>
          <strong data-testid="result-slot">{bk?.slot_start ?? initial.slot_start}</strong>
        </div>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="sub">站长虚拟号</span>
          <a href={`tel:${initial.leader_virtual_no}`} data-testid="result-call">
            {initial.leader_virtual_no}
          </a>
        </div>
      </div>

      <div className="card">
        <h2 className="h2">到站须知</h2>
        <ul className="notice-list">
          <li>{bk?.notice ?? initial.notice}</li>
          <li>提前 10 分钟到，找站长报到登记</li>
          <li>没办健康证的，到站后可以去指定医院办，凭回执先登记</li>
        </ul>
      </div>

      <button className="btn" onClick={navTo} data-testid="result-navigate">
        打开导航
      </button>

      {picking ? (
        <div className="slot-row">
          {SLOTS.filter((s) => s !== (bk?.slot_start ?? initial.slot_start)).map((s) => (
            <button key={s} className="slot-chip" onClick={() => doReschedule(s)} data-testid="reschedule-slot">
              {s}
            </button>
          ))}
        </div>
      ) : (
        <button className="btn ghost" onClick={() => setPicking(true)} data-testid="result-reschedule">
          改约时间
        </button>
      )}

      <button className="btn plain" onClick={doCancel} data-testid="result-cancel">
        取消预约
      </button>

      <button className="btn plain" onClick={() => navigate('/me')} data-testid="result-me">
        我的报名信息
      </button>

      {toast ? <div className="toast" onClick={() => setToast(null)}>{toast}</div> : null}
    </AppShell>
  )
}
