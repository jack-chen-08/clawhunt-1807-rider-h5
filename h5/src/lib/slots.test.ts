import { describe, expect, it } from 'vitest'
import { SLOTS, TOTAL, isAdult, nextMissing, progressOf } from './slots'

describe('进度计算', () => {
  it('空槽位是 0/7', () => {
    const p = progressOf({})
    expect(p.done).toBe(0)
    expect(p.total).toBe(TOTAL)
    expect(p.fields).toEqual([])
  })

  it('填了几个算几个，顺序按 SLOTS 定义', () => {
    const p = progressOf({ name: '王三', birth_ym: '1991-05', area_text: '朝阳区' })
    expect(p.done).toBe(3)
    expect(p.fields.map((f) => f.key)).toEqual(['name', 'birth_ym', 'area_text'])
    expect(p.fields[0].label).toBe('称呼')
  })

  it('null 与空串不算已填', () => {
    const p = progressOf({ name: '王三', birth_ym: null, area_text: '' })
    expect(p.done).toBe(1)
  })

  it('false 是有效值（没电动车也要算填过）', () => {
    const p = progressOf({ has_ebike: false })
    expect(p.done).toBe(1)
  })

  it('七个全填是 7/7', () => {
    const all = Object.fromEntries(SLOTS.map((s) => [s.key, 'x']))
    expect(progressOf(all).done).toBe(TOTAL)
  })

  it('槽位外的字段不计入进度', () => {
    const p = progressOf({ name: '王三', unknown_field: 'x' })
    expect(p.done).toBe(1)
  })
})

describe('下一问', () => {
  it('按定义顺序找第一个空的', () => {
    expect(nextMissing({})?.key).toBe('name')
    expect(nextMissing({ name: '王三' })?.key).toBe('birth_ym')
    expect(nextMissing({ name: '王三', birth_ym: '1991-05' })?.key).toBe('area_text')
  })

  it('中间跳着填也能找到真正的空位', () => {
    expect(nextMissing({ name: '王三', birth_ym: '1991-05', area_text: '', job_type: 'fulltime' })?.key).toBe(
      'area_text',
    )
  })

  it('全填完返回 null', () => {
    const all = Object.fromEntries(SLOTS.map((s) => [s.key, 'x']))
    expect(nextMissing(all)).toBeNull()
  })
})

describe('成年判断', () => {
  const now = new Date('2026-12-14T10:00:00')

  it('1991 年生是成年人', () => {
    expect(isAdult('1991-05', now)).toBe(true)
  })

  it('2012 年生是未成年人', () => {
    expect(isAdult('2012-03', now)).toBe(false)
  })

  it('刚好 18 岁（生日月已到）算成年', () => {
    expect(isAdult('2008-11', now)).toBe(true)
  })

  it('生日月还没到就不算成年', () => {
    expect(isAdult('2008-12', new Date('2026-11-30T00:00:00'))).toBe(false)
  })

  it('到了生日当月就算成年', () => {
    expect(isAdult('2008-12', new Date('2026-12-01T00:00:00'))).toBe(true)
  })

  it('格式不对不在这里拦', () => {
    expect(isAdult('不是日期', now)).toBe(true)
  })
})
