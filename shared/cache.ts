/** 本应用所有本地缓存的键前缀。撤回授权时只清自己这一片，不碰别人的。 */
export const PREFIX = 'rc_'

export const K = {
  sid: 'rc_session_id',
  last: 'rc_last_message_id',
  draft: 'rc_draft',
  channel: 'rc_source_channel',
} as const

/**
 * 跨端存储接口。H5 用 sessionStorage/localStorage，小程序用 Taro 的同步 storage。
 * 只要求这五个成员，两边的原生 API 都能包出来。
 */
export type KVStore = {
  getItem(k: string): string | null
  setItem(k: string, v: string): void
  removeItem(k: string): void
  key(i: number): string | null
  readonly length: number
}

let injected: KVStore | null = null

/**
 * 端上注册自己的存储实现。小程序没有 sessionStorage，
 * 必须在 app 启动时调一次，否则下面的默认推断会拿到 null 而静默降级。
 */
export function bindStore(s: KVStore): void {
  injected = s
}

function pick(explicit?: KVStore): KVStore | null {
  if (explicit) return explicit
  if (injected) return injected
  try {
    // H5 分支：不注入也能用，测试与环境都不用改
    return typeof sessionStorage !== 'undefined' ? (sessionStorage as unknown as KVStore) : null
  } catch {
    return null
  }
}

export function readKey(k: string, store?: KVStore): string | null {
  const s = pick(store)
  if (!s) return null
  try {
    return s.getItem(k)
  } catch {
    return null
  }
}

export function writeKey(k: string, v: string, store?: KVStore): void {
  const s = pick(store)
  if (!s) return
  try {
    s.setItem(k, v)
  } catch {
    /* 隐私模式配额为 0，写不进去不影响主流程 */
  }
}

export function removeKey(k: string, store?: KVStore): void {
  const s = pick(store)
  if (!s) return
  try {
    s.removeItem(k)
  } catch {
    /* ignore */
  }
}

/** 列出某个存储里所有 rc_ 前缀的键。 */
export function rcKeys(store: KVStore): string[] {
  const out: string[] = []
  try {
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i)
      if (k && k.startsWith(PREFIX)) out.push(k)
    }
  } catch {
    /* ignore */
  }
  return out
}

/**
 * 撤回：把所有 rc_ 键删干净。返回删掉的键名，便于断言与日志。
 * 小程序只有一个 storage，两个参数传同一个即可。
 */
export function clearAll(session?: KVStore, local?: KVStore): string[] {
  const removed: string[] = []
  const a = pick(session)
  const b = local ?? a
  for (const store of [a, b]) {
    if (!store) continue
    for (const k of rcKeys(store)) {
      try {
        store.removeItem(k)
        removed.push(k)
      } catch {
        /* ignore */
      }
    }
  }
  return Array.from(new Set(removed))
}
