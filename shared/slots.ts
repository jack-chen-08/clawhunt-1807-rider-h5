export type Slot = {
  key: string
  label: string
  ask: string
}

/** 七个必填槽位，顺序即追问顺序。 */
export const SLOTS: Slot[] = [
  { key: 'name', label: '称呼', ask: '怎么称呼您？' },
  { key: 'birth_ym', label: '出生年月', ask: '出生年月是？（例如 1991-05）' },
  { key: 'area_text', label: '意向区域', ask: '想在哪个区域跑？' },
  { key: 'job_type', label: '岗位意向', ask: '全职还是兼职？' },
  { key: 'has_ebike', label: '车辆', ask: '自己有电动车吗？' },
  { key: 'start_text', label: '到岗时间', ask: '什么时候能到岗？' },
  { key: 'experience_text', label: '配送经验', ask: '以前送过吗？多久？' },
]

export const TOTAL = SLOTS.length

/** 从槽位对象算进度。进度只有一个来源：服务端回的槽位，前端不猜。 */
export function progressOf(slots: Record<string, unknown>): {
  done: number
  total: number
  fields: { key: string; label: string; value: unknown }[]
} {
  const fields = SLOTS.filter((s) => {
    const v = slots[s.key]
    return v !== undefined && v !== null && v !== ''
  }).map((s) => ({ key: s.key, label: s.label, value: slots[s.key] }))
  return { done: fields.length, total: TOTAL, fields }
}

/** 下一个该问的槽位；都填完返回 null。 */
export function nextMissing(slots: Record<string, unknown>): Slot | null {
  return (
    SLOTS.find((s) => {
      const v = slots[s.key]
      return v === undefined || v === null || v === ''
    }) ?? null
  )
}

/** 是否成年：按出生年月算到给定日期。整月边界按当月 1 号算，宁可算小不放过。 */
export function isAdult(birthYm: string, now: Date): boolean {
  const m = /^(\d{4})-(\d{2})$/.exec(birthYm)
  if (!m) return true // 格式不对不在这里拦，交给服务端
  const y = Number(m[1])
  const mo = Number(m[2])
  const age = now.getFullYear() - y - (now.getMonth() + 1 < mo ? 1 : 0)
  return age >= 18
}
