/** 断网期间的待发消息队列。上限 20 条，超出丢最旧的——留着无限长只会更糟。 */
export const MAX_QUEUE = 20

export function enqueue(queue: string[], text: string, max = MAX_QUEUE): string[] {
  const t = text.trim()
  if (!t) return queue
  return [...queue, t].slice(-max)
}

/** 补发成功一条就从队头摘一条。 */
export function shift(queue: string[]): { head: string | null; rest: string[] } {
  if (queue.length === 0) return { head: null, rest: queue }
  return { head: queue[0], rest: queue.slice(1) }
}

/** 补发顺序必须与用户输入顺序一致，否则对话会错乱。 */
export function drain(queue: string[]): string[] {
  return [...queue]
}
