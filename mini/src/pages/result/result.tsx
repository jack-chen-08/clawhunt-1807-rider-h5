import { View, Text, Button } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { api } from '../../api'

const OTHER_SLOTS = ['明天 09:00', '明天 14:00', '后天 10:00', '后天 15:00']

export default function Result() {
  const [bk, setBk] = useState<any>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)

  useEffect(() => {
    try {
      setBk(Taro.getStorageSync('rc_booking') || null)
    } catch (e) {
      setBk(null)
    }
  }, [])

  if (!bk) {
    return (
      <View className='page'>
        <Text className='sub'>还没有预约记录。</Text>
        <Button className='btn' onClick={() => Taro.redirectTo({ url: '/pages/stations/stations' })}>
          去约一个
        </Button>
      </View>
    )
  }

  const doReschedule = async (slot: string) => {
    try {
      const next = await api.reschedule(bk.id, slot)
      setBk(next)
      Taro.setStorageSync('rc_booking', next)
      setPicking(false)
      setToast('已改到 ' + slot)
    } catch (e) {
      setToast('改约失败：' + String(e))
    }
  }

  const doCancel = async () => {
    try {
      await api.cancelBooking(bk.id)
      Taro.removeStorageSync('rc_booking')
      setToast('已取消预约，名额已释放')
      setTimeout(() => Taro.redirectTo({ url: '/pages/stations/stations' }), 800)
    } catch (e) {
      setToast('取消失败：' + String(e))
    }
  }

  // 小程序内打开地图导航（真机可用）
  const navTo = () => {
    Taro.openLocation({
      latitude: bk.lat ?? 30.2741,
      longitude: bk.lng ?? 120.1551,
      name: bk.station_name,
      address: bk.station_name,
      scale: 15,
    }).catch(() => setToast('当前环境不支持打开地图'))
  }

  return (
    <View className='page'>
      <Text className='h1'>预约成功</Text>
      <Text className='sub'>预约号 {bk.id}</Text>

      <View className='card stack'>
        <View className='row between'>
          <Text className='sub'>站点</Text>
          <Text className='strong'>{bk.station_name}</Text>
        </View>
        <View className='row between'>
          <Text className='sub'>时间</Text>
          <Text className='strong'>{bk.slot_start}</Text>
        </View>
        <View className='row between'>
          <Text className='sub'>站长虚拟号</Text>
          <Text className='strong' onClick={() => Taro.makePhoneCall({ phoneNumber: bk.leader_virtual_no })}>
            {bk.leader_virtual_no}
          </Text>
        </View>
      </View>

      <View className='card stack'>
        <Text className='h2'>到站须知</Text>
        <Text className='notice'>· {bk.notice}</Text>
        <Text className='notice'>· 提前 10 分钟到，找站长报到登记</Text>
        <Text className='notice'>· 没办健康证的，到站后可以去指定医院办，凭回执先登记</Text>
      </View>

      <Button className='btn' onClick={navTo}>
        打开导航
      </Button>

      {picking ? (
        <View className='chip-row'>
          {OTHER_SLOTS.filter((s) => s !== bk.slot_start).map((s) => (
            <Text key={s} className='slot-chip' onClick={() => doReschedule(s)}>
              {s}
            </Text>
          ))}
        </View>
      ) : (
        <Button className='btn ghost' onClick={() => setPicking(true)}>
          改约时间
        </Button>
      )}

      <Button className='btn plain' onClick={doCancel}>
        取消预约
      </Button>

      <Button className='btn plain' onClick={() => Taro.navigateTo({ url: '/pages/me/me' })}>
        我的报名信息
      </Button>

      {toast ? (
        <View className='toast' onClick={() => setToast(null)}>
          <Text className='toast-text'>{toast}</Text>
        </View>
      ) : null}
    </View>
  )
}
