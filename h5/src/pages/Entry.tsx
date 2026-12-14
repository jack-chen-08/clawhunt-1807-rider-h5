import { useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import AppShell from '../components/AppShell'
import { useStore } from '../store'

export default function Entry() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const setChannel = useStore((s) => s.sourceChannel)

  useEffect(() => {
    const ch = params.get('source_channel')
    if (ch) {
      try {
        sessionStorage.setItem('rc_source_channel', ch)
      } catch {
        /* ignore */
      }
    }
  }, [params])

  const channel = params.get('source_channel') || setChannel

  return (
    <AppShell>
      <div className="entry-hero">
        <h1 className="entry-title">骑手报名，聊几句就行</h1>
        <p className="sub">AI 助手帮您登记意向、推荐附近站点、约面试时间。全程约 3 分钟。</p>
      </div>

      <div className="card stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="sub">预计用时</span>
          <strong>约 3 分钟</strong>
        </div>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="sub">需要准备</span>
          <strong>手机号、身份证原件（到站时出示）</strong>
        </div>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="sub">不收集</span>
          <strong>银行卡、人脸、门牌号</strong>
        </div>
      </div>

      {channel ? <p className="sub">来源渠道：{channel}</p> : null}

      <button className="btn" onClick={() => navigate('/consent')} data-testid="entry-start">
        开始报名
      </button>
    </AppShell>
  )
}
