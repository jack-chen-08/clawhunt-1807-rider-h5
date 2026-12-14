/** 政策回答卡：出处必须是能点回原文的三段信息（文档名 + 版本 + 章节），
 *  下面固定挂免责声明。AI 说的政策口径不算数，以用工方书面规则为准。 */
export default function PolicyCard({
  source,
}: {
  source: { title: string; version: string; section: string }
}) {
  return (
    <div className="policy-card" data-testid="policy-card">
      <div className="policy-card-head">
        <span className="policy-card-label">出处</span>
        <span className="source-tag" data-testid="policy-source">
          《{source.title}》{source.version} · {source.section}
        </span>
      </div>
      <div className="policy-card-disclaimer" data-testid="policy-disclaimer">
        以上为政策摘要，最终以用工方书面规则为准。
      </div>
    </div>
  )
}
