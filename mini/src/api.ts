import Taro from '@tarojs/taro'
import { API_BASE, makeApi, type Transport } from '../../shared/api-core'
import { readKey, writeKey, K } from '../../shared/cache'

export type {
  Progress,
  MsgResp,
  Station,
  Booking,
  SessionState,
  ConsentVersion,
  Api,
} from '../../shared/api-core'

/**
 * 小程序没有同源代理，必须绝对地址。开发时把 API_HOST 指到本机 mock，
 * 并在开发者工具里勾「不校验合法域名」；上线时换成正式域名并在后台配置安全域名。
 */
export const API_HOST = process.env.TARO_APP_API || 'http://127.0.0.1:8001'

/** 渠道归因：入口页写入本地缓存，之后每个请求都带，中途不能丢。 */
export function sourceChannel(): string | null {
  return readKey(K.channel)
}

const transport: Transport = async (path, opt) => {
  const ch = sourceChannel()
  const res = await Taro.request({
    url: API_HOST + API_BASE + path,
    method: (opt?.method ?? 'GET') as any,
    header: {
      'Content-Type': 'application/json',
      ...(ch ? { 'X-Source-Channel': ch } : {}),
    },
    data: opt?.body === undefined ? undefined : opt.body,
    dataType: 'json',
  })
  if (res.statusCode < 200 || res.statusCode >= 300) {
    throw new Error(`${res.statusCode} ${JSON.stringify(res.data)}`)
  }
  return res.data
}

export const api = makeApi(transport, sourceChannel)

export { K, writeKey, readKey }
