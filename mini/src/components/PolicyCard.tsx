import { View, Text } from '@tarojs/components'

/** 政策回答卡：出处必须是能回原文的三段（文档名 + 版本 + 章节），下面固定挂免责声明。 */
export default function PolicyCard({
  source,
}: {
  source: { title: string; version: string; section: string }
}) {
  return (
    <View className='policy-card'>
      <View className='policy-head'>
        <Text className='policy-label'>出处</Text>
        <Text className='policy-tag'>
          《{source.title}》{source.version} · {source.section}
        </Text>
      </View>
      <Text className='policy-note'>以上为政策摘要，最终以用工方书面规则为准。</Text>
    </View>
  )
}
