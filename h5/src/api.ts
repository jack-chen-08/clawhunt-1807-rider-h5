import { API_BASE, makeApi, type Transport } from '../../shared/api-core'

export type {
  Progress,
  MsgResp,
  Station,
  Booking,
  SessionState,
  ConsentVersion,
  Api,
} from '../../shared/api-core'

/** 渠道归因：进站时存在 sessionStorage，之后每个请求都带上，中途不能丢。 */
export function sourceChannel(): string | null {
  try {
    return sessionStorage.getItem('rc_source_channel')
  } catch {
    return null
  }
}

const transport: Transport = async (path, opt) => {
  const ch = sourceChannel()
  const res = await fetch(API_BASE + path, {
    method: opt?.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      // 有渠道值就带在头里，服务端不依赖 body 才能归因
      ...(ch ? { 'X-Source-Channel': ch } : {}),
    },
    body: opt?.body === undefined ? undefined : JSON.stringify(opt.body),
  })
  if (!res.ok) {
    throw new Error(`${res.status} ${await res.text()}`)
  }
  return res.json()
}

export const api = makeApi(transport, sourceChannel)
