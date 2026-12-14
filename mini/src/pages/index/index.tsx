import { View, Text, Button } from '@tarojs/components'
import Taro, { useRouter, useDidShow } from '@tarojs/taro'
import { useState } from 'react'
import { useStore } from '../../store'

export default function Index() {
  const router = useRouter()
  const setChannel = useStore((s) => s.sourceChannel)
  const [ch, setCh] = useState<string | null>(null)

  useDidShow(() => {
    // 小程序没有地址栏：扫码/分享带的 query 从这里进来
    const fromQuery = (router.params && router.params.source_channel) || null
    setCh(fromQuery || setChannel)
  })

  return (
    <View className='page'>
      <View className='hero'>
        <Text className='hero-title'>骑手报名，聊几句就行</Text>
        <Text className='sub'>AI 助手帮您登记意向、推荐附近站点、约面试时间。全程约 3 分钟。</Text>
      </View>

      <View className='card stack'>
        <View className='row between'>
          <Text className='sub'>预计用时</Text>
          <Text className='strong'>约 3 分钟</Text>
        </View>
        <View className='row between'>
          <Text className='sub'>需要准备</Text>
          <Text className='strong'>手机号、身份证原件（到站时出示）</Text>
        </View>
        <View className='row between'>
          <Text className='sub'>不收集</Text>
          <Text className='strong'>银行卡、人脸、门牌号</Text>
        </View>
      </View>

      {ch ? <Text className='sub'>来源渠道：{ch}</Text> : null}

      <Button className='btn' onClick={() => Taro.navigateTo({ url: '/pages/consent/consent' })}>
        开始报名
      </Button>

      <Button className='btn plain' onClick={() => Taro.navigateTo({ url: '/pages/me/me' })}>
        我的（查看/删除我的信息）
      </Button>
    </View>
  )
}
