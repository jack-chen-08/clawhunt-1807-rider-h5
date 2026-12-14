import { describe, expect, it } from 'vitest'
import { MAX_QUEUE, drain, enqueue, shift } from './queue'

/** 内存版 Storage，用来验证缓存清理不依赖真浏览器。 */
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

describe('消息队列', () => {
  it('按输入顺序入队', () => {
    let q: string[] = []
    q = enqueue(q, '第一条')
    q = enqueue(q, '第二条')
    expect(q).toEqual(['第一条', '第二条'])
  })

  it('上限 20 条，超出丢最旧的', () => {
    let q: string[] = []
    for (let i = 1; i <= 25; i++) q = enqueue(q, `第${i}条`)
    expect(q).toHaveLength(MAX_QUEUE)
    expect(q[0]).toBe('第6条')
    expect(q[q.length - 1]).toBe('第25条')
  })

  it('空串和纯空白不入队', () => {
    expect(enqueue([], '   ')).toEqual([])
    expect(enqueue([], '')).toEqual([])
  })

  it('入队时去掉首尾空白', () => {
    expect(enqueue([], '  你好  ')).toEqual(['你好'])
  })

  it('shift 拿出队头并从队列移除', () => {
    const r = shift(['a', 'b'])
    expect(r.head).toBe('a')
    expect(r.rest).toEqual(['b'])
  })

  it('空队列 shift 返回 null 且不炸', () => {
    const r = shift([])
    expect(r.head).toBeNull()
    expect(r.rest).toEqual([])
  })

  it('补发顺序与入队顺序一致', () => {
    let q: string[] = []
    q = enqueue(q, '我叫王三')
    q = enqueue(q, '91年5月')
    q = enqueue(q, '朝阳区')
    expect(drain(q)).toEqual(['我叫王三', '91年5月', '朝阳区'])
  })

  it('drain 不修改原数组', () => {
    const q = ['a', 'b']
    const out = drain(q)
    out.push('c')
    expect(q).toEqual(['a', 'b'])
  })
})

describe('FakeStorage 自检', () => {
  it('能 set/get/remove', () => {
    const s = new FakeStorage()
    s.setItem('k', 'v')
    expect(s.getItem('k')).toBe('v')
    expect(s.length).toBe(1)
    s.removeItem('k')
    expect(s.getItem('k')).toBeNull()
  })
})
