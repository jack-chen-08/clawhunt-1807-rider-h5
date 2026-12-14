import './storage'
import { create } from 'zustand'
import Taro from '@tarojs/taro'
import { api, type MsgResp, type Progress } from './api'
import { K, clearAll, readKey, writeKey } from '../../shared/cache'
import { enqueue } from '../../shared/queue'

export type ChatMsg = { id: string; role: 'user' | 'assistant'; text: string; source?: MsgResp['source'] }

let LISTENING = false
let seq = 0
const nextId = () => `m${++seq}`
const EMPTY: Progress = { done: 0, total: 7, fields: [] }

// 同步读：小程序冷启动直接进 chat 页时要立刻有 sessionId，
// 放到 useEffect 里会晚一拍，页面守卫会把用户踢回入口。
const BOOT_SID = readKey(K.sid)
const BOOT_DRAFT = readKey(K.draft) || ''
const BOOT_CHANNEL = readKey(K.channel)

type State = {
  sessionId: string | null
  sourceChannel: string | null
  messages: ChatMsg[]
  progress: Progress
  draft: string
  offline: boolean
  queue: string[]
  sending: boolean
  status: string
  error: string | null
  lastActions: string[]
  handoffTicket: string | null
  quick: string[]

  init: () => void
  start: (channel: string | null, consentVersion: string, consentAt: string) => Promise<void>
  send: (text: string) => Promise<void>
  setDraft: (t: string) => void
  setOffline: (b: boolean) => void
  flush: () => Promise<void>
  reset: () => void
}

export const useStore = create<State>((set, get) => ({
  sessionId: BOOT_SID,
  sourceChannel: BOOT_CHANNEL,
  messages: [],
  progress: EMPTY,
  draft: BOOT_DRAFT,
  offline: false,
  queue: [],
  sending: false,
  status: 'collecting',
  error: null,
  lastActions: [],
  handoffTicket: null,
  quick: [],

  init: () => {
    // 小程序的网络事件由 Taro 提供，和浏览器的 online/offline 不是一回事
    if (!LISTENING) {
      LISTENING = true
      Taro.onNetworkStatusChange((res) => {
        if (!res.isConnected) {
          useStore.setState({ offline: true })
        } else {
          void useStore.getState().flush()
        }
      })
      Taro.getNetworkType()
        .then((r) => {
          if (r.networkType === 'none') useStore.setState({ offline: true })
        })
        .catch(() => {
          /* 拿不到网络类型就不预判 */
        })
    }
    const sid = get().sessionId
    if (sid) {
      api
        .getSession(sid)
        .then((s) => set({ progress: s.progress, status: s.status }))
        .catch(() => {
          /* 服务端没有这个会话就当新会话，本地留着给用户自己撤回 */
        })
    }
  },

  start: async (channel, consentVersion, consentAt) => {
    const r = await api.createSession(consentVersion, consentAt, channel)
    writeKey(K.sid, r.session_id)
    if (channel) writeKey(K.channel, channel)
    const first: ChatMsg = { id: nextId(), role: 'assistant', text: r.reply }
    writeKey(K.last, first.id)
    set({
      sessionId: r.session_id,
      sourceChannel: channel,
      messages: [first],
      progress: r.progress,
      status: 'collecting',
      error: null,
      quick: r.quick_replies ?? [],
    })
  },

  send: async (text) => {
    const { sessionId, messages, queue, offline } = get()
    const trimmed = text.trim()
    if (!trimmed) return

    const mine: ChatMsg = { id: nextId(), role: 'user', text: trimmed }
    set({ messages: [...messages, mine], draft: '', error: null })
    writeKey(K.last, mine.id)
    writeKey(K.draft, '')

    // 断网：进队列并明确告诉用户没发出去，不假装成功
    if (offline) {
      set({ queue: enqueue(queue, trimmed) })
      return
    }
    if (!sessionId) return

    set({ sending: true })
    try {
      const r = await api.sendMessage(sessionId, trimmed)
      const aid = nextId()
      set((s) => ({
        messages: [...s.messages, { id: aid, role: 'assistant', text: r.reply, source: r.source }],
        progress: r.progress,
        sending: false,
        lastActions: r.actions ?? [],
        handoffTicket: r.handoff_ticket ?? s.handoffTicket,
        quick: r.quick_replies ?? [],
        status: (r.actions ?? []).includes('end_minor')
          ? 'end_minor'
          : (r.actions ?? []).includes('handoff')
            ? 'handoff'
            : s.status,
      }))
      writeKey(K.last, aid)
    } catch (e) {
      // 网络异常也进队列，别丢用户的话
      set((s) => ({
        sending: false,
        offline: true,
        queue: enqueue(s.queue, trimmed),
        error: String(e),
      }))
    }
  },

  setDraft: (t) => {
    set({ draft: t })
    writeKey(K.draft, t)
  },

  setOffline: (b) => set({ offline: b }),

  flush: async () => {
    const { queue, sessionId } = get()
    if (!sessionId) return
    // 先对齐服务端状态再补发；队列空也要真探一次，
    // 否则断网恢复时会因为「没东西要发」误判成已恢复
    try {
      const s = await api.getSession(sessionId)
      set({ progress: s.progress, status: s.status, offline: false })
    } catch {
      set({ offline: true })
      return
    }
    if (queue.length === 0) return
    for (const text of queue) {
      try {
        const r = await api.sendMessage(sessionId, text)
        set((st) => ({
          messages: [...st.messages, { id: nextId(), role: 'assistant', text: r.reply, source: r.source }],
          progress: r.progress,
        }))
      } catch {
        set({ offline: true })
        return
      }
    }
    set({ queue: [] })
  },

  reset: () =>
    set({
      sessionId: null,
      messages: [],
      progress: EMPTY,
      draft: '',
      queue: [],
      offline: false,
      status: 'collecting',
      lastActions: [],
      handoffTicket: null,
      quick: [],
    }),
}))

export { clearAll }
