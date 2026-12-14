import { View, Text, Button } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { api } from '../../api'
import { useStore } from '../../store'

type Pick = { id: string; name: string; slot: string }

export default function Stations() {
  const sessionId = useStore((s) => s.sessionId)
  const [items, setItems] = useState<any[]>([])
  const [picked, setPicked] = useState<Pick | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!sessionId) {
      Taro.redirectTo({ url: '/pages/index/index' })
      return
    }
    api
      .recommend(sessionId)
      .then((r) => setItems(r.items))
      .catch((e) => setErr('站点加载失败：' + String(e)))
  }, [sessionId])

  const go = () => {
    if (!picked) return
    Taro.navigateTo({
      url: `/pages/booking/booking?stationId=${encodeURIComponent(picked.id)}&stationName=${encodeURIComponent(
        picked.name
      )}&slot=${encodeURIComponent(picked.slot)}`,
    })
  }

  return (
    <View className='page'>
      <Text className='h1'>附近可报名站点</Text>
      <Text className='sub'>按距离由近到远排列，名额已满的排在最后。</Text>
      {err ? <Text className='err'>{err}</Text> : null}

      <View className='stack'>
        {items.map((st) => {
          const full = st.open_quota <= 0
          return (
            <View className='card station' key={st.id}>
              <View className='row between'>
                <Text className='station-name'>{st.name}</Text>
                {full ? <Text className='sub'>名额已满</Text> : null}
              </View>

              {/* 三要素：距离、在招人数、可约时段。缺一个用户就没法决策 */}
              <View className='station-meta'>
                <Text className='meta-item'>
                  距离 <Text className='strong'>{st.distance_km.toFixed(1)}km</Text>
                </Text>
                <Text className='meta-item'>
                  在招 <Text className='strong'>{st.open_quota}</Text> 人
                </Text>
                <Text className='meta-item'>
                  可约 <Text className='strong'>{st.slots.length}</Text> 个时段
                </Text>
              </View>

              {full ? (
                <Text className='sub'>该站点暂时约满，可以看看其他站点</Text>
              ) : (
                <View className='chip-row'>
                  {st.slots.map((slot: string) => {
                    const on = picked?.id === st.id && picked?.slot === slot
                    return (
                      <Text
                        key={slot}
                        className={on ? 'slot-chip on' : 'slot-chip'}
                        onClick={() => setPicked({ id: st.id, name: st.name, slot })}
                      >
                        {slot}
                      </Text>
                    )
                  })}
                </View>
              )}
            </View>
          )
        })}
      </View>

      <Button className='btn' disabled={!picked} onClick={go}>
        {picked ? `选好了：${picked.name} ${picked.slot}` : '先选一个时段'}
      </Button>
    </View>
  )
}
