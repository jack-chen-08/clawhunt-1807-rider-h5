import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AppShell from '../components/AppShell'
import { api } from '../api'
import { clearAll, useStore } from '../store'

/** 只渲染这 7 项。name_token / phone_token / health_cert 这些内部字段不上屏。 */
const FIELDS: Array<[string, string]> = [
  ['name_masked', '称呼'],
  ['birth_ym', '出生年月'],
  ['area_text', '意向区域'],
  ['job_type', '岗位意向'],
  ['has_ebike', '车辆'],
  ['start_text', '到岗时间'],
  ['experience_text', '配送经验'],
]

/** 本人可自助更正的 5 项；称呼、出生年月、手机号涉身份与年龄合规，走核身。 */
const EDITABLE: Array<{ key: string; label: string; options?: string[] }> = [
  { key: 'area_text', label: '意向区域' },
  { key: 'job_type', label: '岗位意向', options: ['全职', '兼职'] },
  { key: 'has_ebike', label: '车辆', options: ['有', '没有'] },
  { key: 'start_text', label: '到岗时间', options: ['随时', '一周内', '一个月内'] },
  { key: 'experience_text', label: '配送经验' },
]

export default function Me() {
  const navigate = useNavigate()
  const sessionId = useStore((s) => s.sessionId)
  const reset = useStore((s) => s.reset)
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null)
  const [view, setView] = useState<'list' | 'profile' | 'edit'>('list')
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [confirmRevoke, setConfirmRevoke] = useState(false)

  useEffect(() => {
    if (!sessionId) return
    api
      .profile(sessionId)
      .then(setProfile)
      .catch(() => setToast('信息加载失败'))
  }, [sessionId])

  const openEdit = () => {
    const d: Record<string, string> = {}
    for (const f of EDITABLE) {
      const v = profile?.[f.key]
      d[f.key] = v === null || v === undefined ? '' : String(v)
    }
    setDraft(d)
    setSaved(false)
    setView('edit')
  }

  const saveEdit = async () => {
    if (!sessionId) return
    const patch: Record<string, string> = {}
    for (const f of EDITABLE) {
      const v = (draft[f.key] ?? '').trim()
      if (v && v !== String(profile?.[f.key] ?? '')) patch[f.key] = v
    }
    if (Object.keys(patch).length === 0) {
      setToast('没有改动')
      return
    }
    setSaving(true)
    try {
      const fresh = await api.patchProfile(sessionId, patch)
      // 保存后回读服务端真值，不以本地草稿为准
      setProfile(fresh)
      setSaved(true)
      setToast('已保存')
    } catch {
      setToast('保存失败')
    } finally {
      setSaving(false)
    }
  }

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

  if (view === 'edit') {
    return (
      <AppShell>
        <h1 className="h1">更正信息</h1>
        <div className="card stack" data-testid="edit-form">
          {EDITABLE.map((f) => (
            <label key={f.key} className="field">
              <span>{f.label}</span>
              {f.options ? (
                <select
                  data-testid={`edit-${f.key}`}
                  value={draft[f.key] ?? ''}
                  onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                >
                  {f.options.map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              ) : (
                <input
                  data-testid={`edit-${f.key}`}
                  value={draft[f.key] ?? ''}
                  onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                />
              )}
            </label>
          ))}
        </div>
        <p className="sub">
          称呼、出生年月与手机号涉及身份与年龄核验，不能自助改，请拨 400-123-4567 走人工核身。
        </p>
        <button className="btn" onClick={saveEdit} disabled={saving} data-testid="edit-save">
          {saving ? '保存中…' : '保存更正'}
        </button>
        {saved ? (
          <div className="card" data-testid="edit-saved">已保存，下面显示的是服务端回读的值。</div>
        ) : null}
        <div className="card" data-testid="edit-readback">
          <dl className="kv">
            {profile &&
              FIELDS.map(([k, label]) => (
                <div key={k} style={{ display: 'contents' }}>
                  <dt>{label}</dt>
                  <dd>{profile[k] === null || profile[k] === undefined || profile[k] === '' ? '—' : String(profile[k])}</dd>
                </div>
              ))}
          </dl>
        </div>
        <button className="btn plain" onClick={() => setView('list')} data-testid="edit-back">返回</button>
        {toast ? <div className="toast" onClick={() => setToast(null)}>{toast}</div> : null}
      </AppShell>
    )
  }

  if (view === 'profile') {
    return (
      <AppShell>
        <h1 className="h1">我的报名信息</h1>
        <div className="card">
          <dl className="kv" data-testid="profile-kv">
            {profile &&
              FIELDS.map(([k, label]) => (
                <div key={k} style={{ display: 'contents' }}>
                  <dt>{label}</dt>
                  <dd>
                    {profile[k] === null || profile[k] === undefined || profile[k] === '' ? '—' : String(profile[k])}
                  </dd>
                </div>
              ))}
          </dl>
        </div>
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
          <button className="me-item" onClick={openEdit} data-testid="me-edit">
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
