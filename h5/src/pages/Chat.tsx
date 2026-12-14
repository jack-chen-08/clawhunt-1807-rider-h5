import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import AppShell from '../components/AppShell'
import PolicyCard from '../components/PolicyCard'
import { useStore } from '../store'

const SLOT_LABELS: Record<string, string> = {
  name: '称呼',
  birth_ym: '出生年月',
  area_text: '意向区域',
  job_type: '岗位意向',
  has_ebike: '车辆',
  start_text: '到岗时间',
  experience_text: '配送经验',
}

export default function Chat() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const {
    sessionId,
    messages,
    progress,
    draft,
    setDraft,
    send,
    sending,
    offline,
    queue,
    status,
    lastActions,
    handoffTicket,
    quick,
    flush,
  } = useStore()

  const [toast, setToast] = useState<string | null>(null)
  const bottom = useRef<HTMLDivElement>(null)
  const handoffSent = useRef(false)

  useEffect(() => {
    if (!sessionId) navigate('/entry', { replace: true })
  }, [sessionId, navigate])

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [messages.length])

  // action 驱动的页面跳转：进度只有一个来源，页面跳转同理，全听服务端
  useEffect(() => {
    if (lastActions.includes('show_stations')) navigate('/stations')
  }, [lastActions, navigate])

  // 顶栏「转人工」跳过来时自动发一次转人工信号
  useEffect(() => {
    if (params.get('handoff') === '1' && sessionId && !handoffSent.current) {
      handoffSent.current = true
      void send('__handoff__')
      navigate('/chat', { replace: true })
    }
  }, [params, sessionId, send, navigate])

  // AC6 双保险：弱网下 online 事件常常不触发，断网期间每 3 秒主动探一次
  useEffect(() => {
    if (!offline || !sessionId) return
    const t = window.setInterval(() => {
      void flush()
    }, 3000)
    return () => window.clearInterval(t)
  }, [offline, sessionId, flush])

  const disabled = status === 'end_minor' || status === 'handoff'

  const onSend = async () => {
    const text = draft.trim()
    if (!text) return
    await send(text)
  }

  // 语音：识别结果填进输入框，让用户确认后再发；不支持就安静地退回文字
  const onVoice = () => {
    const SR = (window as unknown as { webkitSpeechRecognition?: new () => any; SpeechRecognition?: new () => any })
    const Ctor = SR.webkitSpeechRecognition || SR.SpeechRecognition
    if (!Ctor) {
      setToast('当前浏览器不支持语音，直接打字就行')
      return
    }
    try {
      const rec = new Ctor()
      rec.lang = 'zh-CN'
      rec.interimResults = false
      rec.onresult = (e: any) => setDraft(e.results[0][0].transcript)
      rec.onerror = () => setToast('没听清，打字也行')
      rec.start()
    } catch {
      setToast('没听清，打字也行')
    }
  }

  const pct = Math.round((progress.done / Math.max(progress.total, 1)) * 100)

  return (
    <AppShell noPad>
      <div className="chat-wrap">
        {offline ? (
          <div className="offline-bar" data-testid="offline-bar">
            网络已断开，恢复后自动继续{queue.length ? `（${queue.length} 条待发）` : ''}
          </div>
        ) : null}

        <div className="progress-bar" data-testid="progress">
          <span data-testid="progress-text">
            {progress.done}/{progress.total}
          </span>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${pct}%` }} />
          </div>
          {progress.fields.map((f) => (
            <span className="field-chip" key={f.key}>
              {SLOT_LABELS[f.key] ?? f.label}
            </span>
          ))}
        </div>

        <div className="chat-scroll" data-testid="chat-scroll">
          {messages.map((m) => (
            <div key={m.id} className={`bubble ${m.role === 'user' ? 'user' : 'ai'}`} data-testid={m.role === 'user' ? 'bubble-user' : 'bubble-ai'}>
              {m.text}
              {m.source ? <PolicyCard source={m.source} /> : null}
            </div>
          ))}

          {status === 'handoff' && handoffTicket ? (
            <div className="bubble system" data-testid="handoff-panel">
              已转人工，工单号 {handoffTicket}。客服 10 分钟内联系您，也可以直接拨 400-123-4567。
            </div>
          ) : null}

          {status === 'end_minor' ? (
            <div className="bubble system" data-testid="minor-panel">
              报名已终止：未满 18 周岁不能从事骑手岗位。
            </div>
          ) : null}

          {sending ? <div className="bubble system">正在回复…</div> : null}
          <div ref={bottom} />
        </div>

        {!disabled && quick.length ? (
          <div className="quick-row" data-testid="quick-row">
            {quick.map((q) => (
              <button className="quick-chip" key={q} onClick={() => send(q)}>
                {q}
              </button>
            ))}
          </div>
        ) : null}

        <div className="composer">
          <button className="icon-btn" onClick={onVoice} aria-label="语音输入" data-testid="voice-btn">
            🎤
          </button>
          <input
            value={draft}
            disabled={disabled}
            placeholder={disabled ? '本次对话已结束' : '说点什么…'}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void onSend()
            }}
            data-testid="chat-input"
          />
          <button className="send-btn" onClick={onSend} disabled={disabled || !draft.trim()} data-testid="send-btn">
            {offline ? '重连中' : '发送'}
          </button>
        </div>
      </div>

      {toast ? (
        <div className="toast" onClick={() => setToast(null)}>
          {toast}
        </div>
      ) : null}
    </AppShell>
  )
}
