import { View, Text, Button } from '@tarojs/components'
import Taro, { useRouter } from '@tarojs/taro'
import { useState } from 'react'
import { api } from '../../api'
import { useStore } from '../../store'

export default function Booking() {
  const router = useRouter()
  const sessionId = useStore((s) => s.sessionId)
  const stationId = router.params.stationId || ''
  const stationName = decodeURIComponent(router.params.stationName || '')
  const slot = decodeURIComponent(router.params.slot || '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const go = async () => {
    if (!sessionId || busy) return
    setBusy(true)
    setErr(null)
    try {
      const bk = await api.book(sessionId, stationId, slot)
      Taro.setStorageSync('rc_booking', bk)
      Taro.redirectTo({ url: '/pages/result/result' })
    } catch (e) {
      setErr('预约失败：' + String(e))
      setBusy(false)
    }
  }

  if (!stationId || !slot) {
    return (
      <View className='page'>
        <Text className='sub'>没有选中的时段。</Text>
        <Button className='btn' onClick={() => Taro.navigateBack()}>
          返回选站点
        </Button>
      </View>
    )
  }

  return (
    <View className='page'>
      <Text className='h1'>确认预约</Text>
      <Text className='sub'>提交后名额会锁定 30 分钟，超时自动释放。</Text>

      <View className='card stack'>
        <View className='row between'>
          <Text className='sub'>站点</Text>
          <Text className='strong'>{stationName}</Text>
        </View>
        <View className='row between'>
          <Text className='sub'>时间</Text>
          <Text className='strong'>{slot}</Text>
        </View>
        <View className='row between'>
          <Text className='sub'>需要带</Text>
          <Text className='strong'>身份证原件</Text>
        </View>
      </View>

      {err ? <Text className='err'>{err}</Text> : null}

      <Button className='btn' disabled={busy} onClick={go}>
        {busy ? '提交中…' : '确认预约'}
      </Button>
      <Button className='btn plain' onClick={() => Taro.navigateBack()}>
        换个时段
      </Button>
    </View>
  )
}
