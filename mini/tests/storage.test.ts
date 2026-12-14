import { describe, expect, it, beforeEach, vi } from 'vitest'

/**
 * 用一份内存实现顶替 Taro 的同步存储，验证 mini/src/storage.ts 的 KVStore 适配器
 * 能满足 shared/cache.ts 的全部读写方式。重点是 key(i)/length 遍历——
 * 浏览器 sessionStorage 天然有，微信小程序没有，是最容易踩空的一处。
 */
const mem = new Map<string, string>()

vi.mock('@tarojs/taro', () => ({
  default: {
    getStorageSync: (k: string) => (mem.has(k) ? mem.get(k) : ''),
    setStorageSync: (k: string, v: string) => void mem.set(k, v),
    removeStorageSync: (k: string) => void mem.delete(k),
    getStorageInfoSync: () => ({ keys: Array.from(mem.keys()) }),
  },
}))

describe('小程序存储适配器', () => {
  beforeEach(() => mem.clear())

  it('写入后再读出来是原值', async () => {
    await import('../src/storage')
    const { readKey, writeKey, K } = await import('../../shared/cache')
    writeKey(K.sid, 'sess-abc')
    expect(readKey(K.sid)).toBe('sess-abc')
  })

  it('不存在的键返回 null，而不是 Taro 的空字符串', async () => {
    await import('../src/storage')
    const { readKey } = await import('../../shared/cache')
    expect(readKey('rc_never_written')).toBeNull()
  })

  it('撤回授权只清自己前缀的键，别人的数据留着', async () => {
    await import('../src/storage')
    const { writeKey, clearAll, K } = await import('../../shared/cache')
    writeKey(K.sid, 's1')
    writeKey(K.draft, '半句话')
    writeKey(K.channel, 'poster_hz_01')
    writeKey('someone_else_key', '不该被清掉')

    const removed = clearAll()
    expect(removed.slice().sort()).toEqual(['rc_draft', 'rc_session_id', 'rc_source_channel'])
    expect(mem.has('someone_else_key')).toBe(true)
    expect(mem.has('rc_session_id')).toBe(false)
  })

  it('length 跟着实际键数量走', async () => {
    const store = (await import('../src/storage')).default
    expect(store.length).toBe(0)
    store.setItem('a', '1')
    store.setItem('b', '2')
    expect(store.length).toBe(2)
    store.removeItem('a')
    expect(store.length).toBe(1)
  })
})
