import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AppShell from '../components/AppShell'
import { api } from '../api'
import { useStore } from '../store'

const ITEMS = [
  {
    t: '收集什么',
    d: '报名所需的 7 项信息（称呼、出生年月、意向区域、岗位意向、车辆、到岗时间、配送经验），以及本次对话记录。',
  },
  {
    t: '不收集什么',
    d: '不收集身份证号、银行卡号、人脸信息，也不要精确到门牌号的住址。到站面试时才需出示身份证原件。',
  },
  { t: '用来做什么', d: '仅用于本次招聘匹配、站点推荐与到站预约，不用于营销推广，不转卖给第三方。' },
  { t: '保存多久', d: '报名未完成的，90 天后自动删除；入职后按用工方的用工档案规则保存。你可以随时要求提前删除。' },
  {
    t: '你有什么权利',
    d: '随时查看、更正、下载副本，也可以撤回授权并要求删除。入口在「我的」页，或直接要求人工处理。',
  },
]

export default function Consent() {
  const navigate = useNavigate()
  const start = useStore((s) => s.start)
  const [checked, setChecked] = useState(false)
  const [version, setVersion] = useState<string | null>(null)
  const [serverTime, setServerTime] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    api
      .consentVersion()
      .then((v) => {
        setVersion(v.version)
        setServerTime((v as { server_time?: string }).server_time ?? null)
      })
      .catch(() => setErr('同意书版本加载失败，请检查网络后重试'))
  }, [])

  const onStart = async () => {
    if (!checked || busy || !version) return
    setBusy(true)
    setErr(null)
    try {
      const ch = (() => {
        try {
          return sessionStorage.getItem('rc_source_channel')
        } catch {
          return null
        }
      })()
      // 时间戳用服务端返回的，用户改系统时间不影响留痕
      await start(ch, version, serverTime ?? new Date().toISOString())
      navigate('/chat')
    } catch (e) {
      setErr('创建会话失败：' + String(e))
      setBusy(false)
    }
  }

  return (
    <AppShell>
      <h1 className="h1">报名前请先看清楚</h1>
      <p className="sub">我们只收集报名必需的信息，下面五件事逐条说明。</p>

      <dl className="consent-list" data-testid="consent-items">
        {ITEMS.map((x) => (
          <div className="consent-item" key={x.t}>
            <dt>{x.t}</dt>
            <dd>{x.d}</dd>
          </div>
        ))}
      </dl>

      <label className="check-row">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => setChecked(e.target.checked)}
          data-testid="consent-checkbox"
        />
        <span>
          我已阅读并同意上述内容{version ? `（同意书版本 ${version}）` : ''}，同意收集上述信息用于本次报名。
        </span>
      </label>

      {err ? <p className="sub" style={{ color: '#d4380d' }}>{err}</p> : null}

      <button
        className="btn"
        disabled={!checked}
        aria-disabled={!checked}
        onClick={onStart}
        data-testid="consent-submit"
      >
        {busy ? '正在创建会话…' : '同意并开始报名'}
      </button>

      <a className="btn plain" href="tel:4001234567" data-testid="consent-call">
        不同意，电话咨询 400-123-4567
      </a>
    </AppShell>
  )
}
