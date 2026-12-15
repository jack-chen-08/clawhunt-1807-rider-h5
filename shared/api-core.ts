export type Progress = { done: number; total: number; fields: { key: string; label: string; value: unknown }[] }

export type MsgResp = {
  reply: string
  quick_replies: string[]
  progress: Progress
  actions: string[]
  source?: { title: string; version: string; section: string }
  handoff_ticket?: string
}

// 契约 v1：station 用 id/name/lat/lng/open_quota；distance_km 与 slots 是推荐接口附加字段
export type Station = {
  id: string
  name: string
  lat: number
  lng: number
  distance_km: number
  open_quota: number
  slots: string[]
}

export type Booking = {
  id: string
  candidate_id: string
  station_id: string
  station_name: string
  station_lat: number
  station_lng: number
  slot_start: string
  status: string
  notice: string
  leader_virtual_no: string
  station_phone_masked: string
}

export type SessionState = {
  slots: Record<string, unknown>
  status: string
  progress: Progress
  booking_id: string | null
}

export type ConsentVersion = { version: string; text_hash: string; server_time?: string }

/**
 * 传输层由端上提供：H5 用 fetch，小程序用 Taro.request。
 * body 传对象，序列化交给传输层——小程序和浏览器的 JSON 处理差异不该漏到业务层。
 */
export type Transport = (path: string, opt?: { method?: string; body?: unknown }) => Promise<any>

// 默认同源 /api/v1；部署到子路径（比如 /demo/1807/）时由构建期注入 __API_BASE__
declare const __API_BASE__: string | undefined
export const API_BASE =
  typeof __API_BASE__ !== 'undefined' && __API_BASE__ ? __API_BASE__ : '/api/v1'

export function makeApi(transport: Transport, channel: () => string | null) {
  return {
    consentVersion: () => transport('/consent/version') as Promise<ConsentVersion>,

    createSession: (consent_version: string, consent_at: string, source_channel: string | null) =>
      transport('/agent/sessions', {
        method: 'POST',
        body: { consent_version, consent_at, source_channel },
      }) as Promise<{ session_id: string } & MsgResp>,

    // body 里也带一份渠道：既走头也走字段，归属不靠单一通道
    sendMessage: (sid: string, text: string) =>
      transport(`/agent/sessions/${sid}/messages`, {
        method: 'POST',
        body: { text, source_channel: channel() },
      }) as Promise<MsgResp>,

    getSession: (sid: string) => transport(`/agent/sessions/${sid}`) as Promise<SessionState>,

    recommend: (sid: string) => transport(`/stations/recommend?session_id=${sid}`) as Promise<{ items: Station[] }>,

    book: (candidate_id: string, station_id: string, slot_start: string) =>
      transport('/bookings', { method: 'POST', body: { candidate_id, station_id, slot_start } }) as Promise<Booking>,

    reschedule: (bid: string, slot_start: string) =>
      transport(`/bookings/${bid}`, { method: 'PATCH', body: { slot_start } }) as Promise<Booking>,

    cancelBooking: (bid: string) => transport(`/bookings/${bid}`, { method: 'DELETE' }) as Promise<Booking>,

    profile: (sid: string) => transport(`/me/profile?session_id=${sid}`) as Promise<Record<string, unknown>>,
    patchProfile: (sid: string, patch: Record<string, string>) =>
      transport('/me/profile', { method: 'PATCH', body: { session_id: sid, patch } }) as Promise<Record<string, unknown>>,

    exportData: (sid: string) => transport(`/me/export?session_id=${sid}`) as Promise<Record<string, unknown>>,

    revoke: (sid: string) =>
      transport('/me/revoke', { method: 'POST', body: { session_id: sid } }) as Promise<{ revoked: boolean }>,
  }
}

export type Api = ReturnType<typeof makeApi>
