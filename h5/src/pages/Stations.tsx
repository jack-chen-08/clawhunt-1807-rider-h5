import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AppShell from '../components/AppShell'
import { api, type Station } from '../api'
import { useStore } from '../store'

export default function Stations() {
  const navigate = useNavigate()
  const sessionId = useStore((s) => s.sessionId)
  const [items, setItems] = useState<Station[]>([])
  const [picked, setPicked] = useState<{ st: Station; slot: string } | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!sessionId) {
      navigate('/entry', { replace: true })
      return
    }
    api
      .recommend(sessionId)
      .then((r) => setItems(r.items))
      .catch((e) => setErr('站点加载失败：' + String(e)))
  }, [sessionId, navigate])

  const go = () => {
    if (!picked) return
    navigate('/booking', { state: picked })
  }

  return (
    <AppShell>
      <h1 className="h1">附近可报名站点</h1>
      <p className="sub">按距离由近到远排列，名额已满的排在最后。</p>

      {err ? <p className="sub">{err}</p> : null}

      <div className="stack" data-testid="station-list">
        {items.map((st) => {
          const full = st.open_quota <= 0
          return (
            <div className="station" key={st.id} data-testid="station-card">
              <div className="station-head">
                <span className="station-name">{st.name}</span>
                {full ? <span className="sub">名额已满</span> : null}
              </div>

              {/* 三要素：距离、在招人数、可约时段。缺一个用户就没法决策 */}
              <div className="station-meta">
                <span>
                  距离 <strong>{st.distance_km.toFixed(1)}km</strong>
                </span>
                <span>
                  在招 <strong>{st.open_quota}</strong> 人
                </span>
                <span>
                  可约 <strong>{st.slots.length}</strong> 个时段
                </span>
              </div>

              {full ? (
                <p className="empty">该站点暂时约满，可以看看其他站点</p>
              ) : (
                <div className="slot-row">
                  {st.slots.map((slot) => {
                    const on = picked?.st.id === st.id && picked?.slot === slot
                    return (
                      <button
                        key={slot}
                        className={on ? 'slot-chip on' : 'slot-chip'}
                        onClick={() => setPicked({ st, slot })}
                        data-testid="slot-chip"
                      >
                        {slot}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <button className="btn" disabled={!picked} onClick={go} data-testid="station-confirm">
        {picked ? `选好了：${picked.st.name} ${picked.slot}` : '先选一个时段'}
      </button>
    </AppShell>
  )
}
