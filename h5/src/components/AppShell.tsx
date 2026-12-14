import { useNavigate } from 'react-router-dom'
import { useStore } from '../store'

/** 六页共用外壳。AI 标识做成外壳的一部分，所以每屏天然可见——不靠各页自觉。 */
export default function AppShell({
  children,
  noPad = false,
}: {
  children: React.ReactNode
  noPad?: boolean
}) {
  const navigate = useNavigate()
  const sessionId = useStore((s) => s.sessionId)

  const toHandoff = () => {
    if (sessionId) navigate('/chat?handoff=1')
    else navigate('/consent')
  }

  return (
    <div className="shell">
      <header className="shell-topbar">
        <div className="ai-badge" data-testid="ai-badge">
          <span className="ai-dot" />
          <span>本服务由 AI 提供 · 可随时转人工</span>
        </div>
        <button className="handoff-top" onClick={toHandoff} data-testid="handoff-top">
          转人工
        </button>
      </header>
      <main className={noPad ? 'shell-main no-pad' : 'shell-main'}>{children}</main>
    </div>
  )
}
