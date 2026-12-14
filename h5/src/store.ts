import { create } from 'zustand'
import { api, type MsgResp, type Progress } from './api'
import { K, clearAll, readKey, writeKey } from './lib/cache'
import { enqueue } from './lib/queue'

export type ChatMsg = { id: string; role: 'user' | 'assistant'; text: string; source?: MsgResp['source'] }

// 缓存与队列的实现都在 lib/ 下，那里有单测覆盖；这里只做状态编排。
let LISTENING = false

const read = readKey
const write = writeKey
export { clearAll }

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

let seq = 0
const nextId = () => `m${++seq}`

const EMPTY: Progress = { done: 0, total: 7, fields: [] }

// 同步读：刷新瞬间就要有值。放组件 useEffect 里会晚一拍，
// 页面守卫看到 sessionId=null 就把用户踢回入口，草稿也白存了。
const BOOT_SID = read(K.sid)
const BOOT_DRAFT = read(K.draft) || ''
const BOOT_CHANNEL = read(K.channel)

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
    // 浏览器一断网就置位，别等用户点了发送才提示——那时他以为已经发出去了
    if (!LISTENING) {
      LISTENING = true
      window.addEventListener('offline', () => useStore.setState({ offline: true }))
      window.addEventListener('online', () => {
        void useStore.getState().flush()
      })
    }
    const sid = get().sessionId
    if (sid) {
      api
        .getSession(sid)
        .then((s) => set({ progress: s.progress, status: s.status }))
        .catch(() => {
          /* 服务端没有这个会话就当新会话，不清本地——留着给用户自己撤回 */
        })
    }
  },

  start: async (channel, consentVersion, consentAt) => {
    const r = await api.createSession(consentVersion, consentAt, channel)
    write(K.sid, r.session_id)
    if (channel) write(K.channel, channel)
    const first: ChatMsg = { id: nextId(), role: 'assistant', text: r.reply }
    write(K.last, first.id)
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
    write(K.last, mine.id)
    write(K.draft, '')

    // 断网：进队列，明确告诉用户没发出去，不假装成功
    if (offline || !navigator.onLine) {
      set({ queue: enqueue(queue, trimmed), offline: true })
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
        lastActions: r.actions,
        handoffTicket: r.handoff_ticket ?? s.handoffTicket,
        quick: r.quick_replies ?? [],
        status: r.actions.includes('end_minor') ? 'end_minor' : r.actions.includes('handoff') ? 'handoff' : s.status,
      }))
      write(K.last, aid)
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
    write(K.draft, t)
  },

  setOffline: (b) => set({ offline: b }),

  flush: async () => {
    const { queue, sessionId, offline } = get()
    if (!sessionId) return
    // 先把服务端状态对齐，再按序补发。队列空也要真探一次：
    // 否则断网时会因为「没东西要发」误判成已恢复，提示条一闪就没了。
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
