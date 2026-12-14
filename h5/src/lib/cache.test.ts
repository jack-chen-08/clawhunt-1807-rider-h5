import { beforeEach, describe, expect, it } from 'vitest'
import { K, clearAll, readKey, rcKeys, writeKey } from './cache'

class FakeStorage {
  private m = new Map<string, string>()
  get length() {
    return this.m.size
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null
  }
  getItem(k: string) {
    return this.m.get(k) ?? null
  }
  setItem(k: string, v: string) {
    this.m.set(k, v)
  }
  removeItem(k: string) {
    this.m.delete(k)
  }
}

let session: FakeStorage
let local: FakeStorage

beforeEach(() => {
  session = new FakeStorage()
  local = new FakeStorage()
})

describe('缓存读写', () => {
  it('写进去能读出来', () => {
    writeKey(K.draft, '草稿内容', session)
    expect(readKey(K.draft, session)).toBe('草稿内容')
  })

  it('没写过的键返回 null 而不是抛错', () => {
    expect(readKey('rc_not_there', session)).toBeNull()
  })

  it('存储抛异常时读返回 null、写不抛', () => {
    const broken = {
      getItem() {
        throw new Error('quota')
      },
      setItem() {
        throw new Error('quota')
      },
      removeItem() {},
      key() {
        return null
      },
      length: 0,
    } as unknown as Storage
    expect(readKey('rc_x', broken)).toBeNull()
    expect(() => writeKey('rc_x', 'v', broken)).not.toThrow()
  })
})

describe('撤回时的缓存清理', () => {
  it('只删 rc_ 前缀，不动别的键', () => {
    session.setItem('rc_session_id', 's1')
    session.setItem('rc_draft', 'd')
    session.setItem('other_app_token', 'keep')
    local.setItem('rc_source_channel', 'poster_hz_01')
    local.setItem('theme', 'dark')

    const removed = clearAll(session, local)

    expect(removed.sort()).toEqual(['rc_draft', 'rc_session_id', 'rc_source_channel'])
    expect(session.getItem('rc_session_id')).toBeNull()
    expect(session.getItem('rc_draft')).toBeNull()
    expect(session.getItem('other_app_token')).toBe('keep')
    expect(local.getItem('rc_source_channel')).toBeNull()
    expect(local.getItem('theme')).toBe('dark')
  })

  it('两个 Storage 都清空 rc_ 键', () => {
    session.setItem('rc_session_id', 's1')
    session.setItem('rc_last_message_id', 'm1')
    local.setItem('rc_draft', 'd')

    clearAll(session, local)

    expect(rcKeys(session)).toEqual([])
    expect(rcKeys(local)).toEqual([])
  })

  it('没有 rc_ 键时返回空数组，不报错', () => {
    session.setItem('a', '1')
    expect(clearAll(session, local)).toEqual([])
  })

  it('rcKeys 只列本应用的键', () => {
    session.setItem('rc_a', '1')
    session.setItem('rc_b', '2')
    session.setItem('x', '3')
    expect(rcKeys(session)).toEqual(['rc_a', 'rc_b'])
  })
})
