import { describe, expect, it } from 'vitest'
import { SLOTS, TOTAL, progressOf, nextMissing, isAdult } from '../../shared/slots'

describe('七个槽位', () => {
  it('顺序固定，追问与校验共用同一份定义', () => {
    expect(SLOTS.map((s) => s.key)).toEqual([
      'name', 'birth_ym', 'area_text', 'job_type', 'has_ebike', 'start_text', 'experience_text',
    ])
    expect(TOTAL).toBe(7)
  })
})

describe('进度', () => {
  it('只数真正有值的槽位', () => {
    const p = progressOf({ name: '王强', birth_ym: '', area_text: '杭州', job_type: null })
    expect(p.done).toBe(2)
    expect(p.total).toBe(7)
    expect(p.fields.map((f) => f.key)).toEqual(['name', 'area_text'])
  })

  it('空对象是 0/7', () => {
    expect(progressOf({}).done).toBe(0)
  })
})

describe('下一个该问的', () => {
  it('按顺序返回第一个空的', () => {
    expect(nextMissing({ name: '王强' })?.key).toBe('birth_ym')
  })

  it('都填完返回 null', () => {
    const all = Object.fromEntries(SLOTS.map((s) => [s.key, 'x']))
    expect(nextMissing(all)).toBeNull()
  })
})

describe('成年校验', () => {
  const now = new Date('2026-12-14T00:00:00Z')

  it('2008-12 出生在 2026-12 正好 18 岁，算成年', () => {
    expect(isAdult('2008-12', now)).toBe(true)
  })

  it('2009-01 出生还不满 18', () => {
    expect(isAdult('2009-01', now)).toBe(false)
  })

  it('1991-05 明显成年', () => {
    expect(isAdult('1991-05', now)).toBe(true)
  })

  it('格式不对不在这里拦，交给服务端', () => {
    expect(isAdult('不知道', now)).toBe(true)
  })
})
