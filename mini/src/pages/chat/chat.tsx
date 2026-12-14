import { View, Text, Input, ScrollView, Button } from '@tarojs/components'
import Taro, { useRouter, useUnload } from '@tarojs/taro'
import { useEffect, useRef, useState } from 'react'
import PolicyCard from '../../components/PolicyCard'
import { useStore } from '../../store'

const LABELS: Record<string, string> = {
  name: '称呼',
  birth_ym: '出生年月',
  area_text: '意向区域',
  job_type: '岗位意向',
  has_ebike: '车辆',
  start_text: '到岗时间',
  experience_text: '配送经验',
}

export default function Chat() {
  const router = useRouter()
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
  const [anchor, setAnchor] = useState('bottom-anchor')
  const handoffSent = useRef(false)
  const timer = useRef<any>(null)

  useEffect(() => {
    if (!sessionId) Taro.redirectTo({ url: '/pages/index/index' })
  }, [sessionId])

  // 消息变了就滚到底
  useEffect(() => {
    setAnchor('')
    const t = setTimeout(() => setAnchor('bottom-anchor'), 30)
    return () => clearTimeout(t)
  }, [messages.length])

  // 页面跳转只有一个来源：服务端 action
  useEffect(() => {
    if (lastActions.includes('show_stations')) {
      Taro.navigateTo({ url: '/pages/stations/stations' })
    }
  }, [lastActions])

  // 顶栏「转人工」
  useEffect(() => {
    if (router.params.handoff === '1' && sessionId && !handoffSent.current) {
      handoffSent.current = true
      void send('__handoff__')
    }
  }, [router.params.handoff, sessionId, send])

  // 弱网下 online 事件不可靠：断网期间每 3 秒主动探一次
  useEffect(() => {
    if (!offline || !sessionId) return
    timer.current = setInterval(() => {
      void flush()
    }, 3000)
    return () => {
      if (timer.current) clearInterval(timer.current)
    }
  }, [offline, sessionId, flush])

  useUnload(() => {
    if (timer.current) clearInterval(timer.current)
  })

  const disabled = status === 'end_minor' || status === 'handoff'
  const pct = Math.round((progress.done / Math.max(progress.total, 1)) * 100)

  const onSend = async () => {
    const text = draft.trim()
    if (!text) return
    await send(text)
  }

  // 小程序没有浏览器语音识别：录音留证，转写需服务端 ASR。不假装能转。
  const onVoice = async () => {
    try {
      const rec = Taro.getRecorderManager()
      setToast('录音中，再次点击结束')
      rec.onStop((res) => {
        setToast(`已录音 ${Math.round(res.duration / 1000)} 秒。语音转文字需接入 ASR 服务，当前请用文字输入或电话 400-123-4567`)
      })
      rec.onError(() => setToast('没录上，打字也行'))
      rec.start({ duration: 60000, format: 'mp3' })
      setTimeout(() => {
        try {
          rec.stop()
        } catch (e) {
          /* 已停止 */
        }
      }, 3000)
    } catch (e) {
      setToast('当前设备不支持录音，打字也行')
    }
  }

  return (
    <View className='chat-wrap'>
      {offline ? (
        <View className='offline-bar'>
          <Text>网络已断开，恢复后自动继续{queue.length ? `（${queue.length} 条待发）` : ''}</Text>
        </View>
      ) : null}

      <View className='progress-bar'>
        <Text className='progress-text'>
          {progress.done}/{progress.total}
        </Text>
        <View className='progress-track'>
          <View className='progress-fill' style={`width:${pct}%`} />
        </View>
        <View className='chip-row'>
          {progress.fields.map((f) => (
            <Text className='field-chip' key={f.key}>
              {LABELS[f.key] ?? f.label}
            </Text>
          ))}
        </View>
      </View>

      <ScrollView className='chat-scroll' scrollY scrollIntoView={anchor} scrollWithAnimation>
        {messages.map((m) => (
          <View key={m.id} className={m.role === 'user' ? 'bubble user' : 'bubble ai'}>
            <Text className='bubble-text'>{m.text}</Text>
            {m.source ? <PolicyCard source={m.source} /> : null}
          </View>
        ))}

        {status === 'handoff' && handoffTicket ? (
          <View className='bubble system'>
            <Text className='bubble-text'>
              已转人工，工单号 {handoffTicket}。客服 10 分钟内联系您，也可以直接拨 400-123-4567。
            </Text>
          </View>
        ) : null}

        {status === 'end_minor' ? (
          <View className='bubble system'>
            <Text className='bubble-text'>报名已终止：未满 18 周岁不能从事骑手岗位。</Text>
          </View>
        ) : null}

        {sending ? (
          <View className='bubble system'>
            <Text className='bubble-text'>正在回复…</Text>
          </View>
        ) : null}

        <View id='bottom-anchor' className='anchor' />
      </ScrollView>

      {!disabled && quick.length ? (
        <View className='chip-row quick'>
          {quick.map((q) => (
            <Text className='quick-chip' key={q} onClick={() => void send(q)}>
              {q}
            </Text>
          ))}
        </View>
      ) : null}

      <View className='composer'>
        <Button className='icon-btn' onClick={onVoice} aria-label='语音输入'>
          🎤
        </Button>
        <Input
          className='input'
          value={draft}
          disabled={disabled}
          placeholder={disabled ? '本次对话已结束' : '说点什么…'}
          onInput={(e) => setDraft(e.detail.value)}
          confirmType='send'
          onConfirm={onSend}
        />
        <Button className='send-btn' disabled={disabled || !draft.trim()} onClick={onSend}>
          {offline ? '重连中' : '发送'}
        </Button>
      </View>

      {toast ? (
        <View className='toast' onClick={() => setToast(null)}>
          <Text className='toast-text'>{toast}</Text>
        </View>
      ) : null}
    </View>
  )
}
