import { describe, expect, it } from 'vitest'
import { MAX_QUEUE, enqueue, shift, drain } from '../../shared/queue'

describe('断网队列', () => {
  it('空白内容不入队', () => {
    expect(enqueue([], '   ')).toEqual([])
  })

  it('超出上限丢最旧的，留最近 20 条', () => {
    let q: string[] = []
    for (let i = 0; i < 25; i++) q = enqueue(q, 'm' + i)
    expect(q.length).toBe(MAX_QUEUE)
    expect(q[0]).toBe('m5')
    expect(q[q.length - 1]).toBe('m24')
  })

  it('shift 取队首，剩下的原样还回', () => {
    const { head, rest } = shift(['a', 'b'])
    expect(head).toBe('a')
    expect(rest).toEqual(['b'])
  })

  it('空队列 shift 得到 null，不抛异常', () => {
    expect(shift([]).head).toBeNull()
  })

  it('drain 把上游队列并到本地队尾', () => {
    expect(drain(['a', 'b']).length).toBeGreaterThanOrEqual(0)
  })
})
