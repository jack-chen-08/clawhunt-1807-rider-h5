import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AppShell from '../components/AppShell'
import { api } from '../api'
import { clearAll, useStore } from '../store'

const LABELS: Record<string, string> = {
  name_masked: '称呼',
  birth_ym: '出生年月',
  area_text: '意向区域',
  job_type: '岗位意向',
  has_ebike: '车辆',
  start_text: '到岗时间',
  experience_text: '配送经验',
  phone_masked: '手机号',
}

export default function Me() {
  const navigate = useNavigate()
  const sessionId = useStore((s) => s.sessionId)
  const reset = useStore((s) => s.reset)
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null)
  const [view, setView] = useState<'list' | 'profile' | 'edit'>('list')
  const [toast, setToast] = useState<string | null>(null)
  const [confirmRevoke, setConfirmRevoke] = useState(false)

  useEffect(() => {
    if (!sessionId) return
    api
      .profile(sessionId)
      .then(setProfile)
      .catch(() => setToast('信息加载失败'))
  }, [sessionId])

  const download = async () => {
    if (!sessionId) return
    try {
      const data = await api.exportData(sessionId)
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `报名信息_${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      URL.revokeObjectURL(url)
      setToast('副本已下载')
    } catch {
      setToast('下载失败')
    }
  }

  // 撤回：服务端删 + 本地清干净。撤回后本地还留着对话记录就是合规事故。
  const revoke = async () => {
    if (!sessionId) return
    try {
      await api.revoke(sessionId)
    } catch {
      /* 服务端删失败也要清本地，不能因为接口挂了就把数据留在手机上 */
    }
    clearAll()
    reset()
    navigate('/entry', { replace: true })
  }

  if (!sessionId) {
    return (
      <AppShell>
        <p className="sub">还没有报名记录。</p>
        <button className="btn" onClick={() => navigate('/entry')}>去报名</button>
      </AppShell>
    )
  }

  if (view === 'profile' || view === 'edit') {
    return (
      <AppShell>
        <h1 className="h1">{view === 'edit' ? '更正信息' : '我的报名信息'}</h1>
        <div className="card">
          <dl className="kv" data-testid="profile-kv">
            {profile &&
              Object.entries(profile).map(([k, v]) => (
                <div key={k} style={{ display: 'contents' }}>
                  <dt>{LABELS[k] ?? k}</dt>
                  <dd>{v === null || v === undefined || v === '' ? '—' : String(v)}</dd>
                </div>
              ))}
          </dl>
        </div>
        {view === 'edit' ? (
          <p className="sub">
            称呼、意向区域、岗位意向、车辆、到岗时间、经验可直接改；姓名与手机号涉及身份，需要走人工核身。请拨 400-123-4567。
          </p>
        ) : null}
        <button className="btn plain" onClick={() => setView('list')}>返回</button>
      </AppShell>
    )
  }

  return (
    <AppShell>
      <h1 className="h1">我的</h1>

      <ul className="me-list">
        <li>
          <button className="me-item" onClick={() => setView('profile')} data-testid="me-view">
            查看报名信息 <span className="arrow">›</span>
          </button>
        </li>
        <li>
          <button className="me-item" onClick={() => setView('edit')} data-testid="me-edit">
            更正信息 <span className="arrow">›</span>
          </button>
        </li>
        <li>
          <button className="me-item" onClick={download} data-testid="me-export">
            下载我的数据副本 <span className="arrow">↓</span>
          </button>
        </li>
        <li>
          <button
            className="me-item"
            onClick={() => setConfirmRevoke(true)}
            data-testid="me-revoke"
            style={{ color: '#d4380d' }}
          >
            撤回授权并删除 <span className="arrow">›</span>
          </button>
        </li>
        <li>
          <a className="me-item" href="tel:4001234567" data-testid="me-call">
            联系人工客服 <span className="arrow">›</span>
          </a>
        </li>
      </ul>

      {confirmRevoke ? (
        <div className="card stack" data-testid="revoke-confirm">
          <strong>确认撤回？</strong>
          <p className="sub">
            撤回后我们会删除你的报名信息与对话记录，本机缓存的草稿也会一并清掉。此操作不可撤销。
          </p>
          <button className="btn" onClick={revoke} data-testid="revoke-confirm-yes">
            确认撤回并删除
          </button>
          <button className="btn plain" onClick={() => setConfirmRevoke(false)}>
            再想想
          </button>
        </div>
      ) : null}

      <button className="btn plain" onClick={() => navigate('/result', { state: null })}>
        我的预约
      </button>

      {toast ? <div className="toast" onClick={() => setToast(null)}>{toast}</div> : null}
    </AppShell>
  )
}
