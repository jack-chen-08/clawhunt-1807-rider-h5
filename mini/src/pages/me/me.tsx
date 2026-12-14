import { View, Text, Button } from '@tarojs/components'
import Taro from '@tarojs/taro'
import { useEffect, useState } from 'react'
import { api } from '../../api'
import { useStore, clearAll } from '../../store'

export default function Me() {
  const sessionId = useStore((s) => s.sessionId)
  const reset = useStore((s) => s.reset)
  const [data, setData] = useState<any>(null)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    if (!sessionId) return
    api
      .exportData(sessionId)
      .then((d) => setData(d))
      .catch((e) => setToast('加载失败：' + String(e)))
  }, [sessionId])

  const doExport = async () => {
    if (!sessionId) return
    try {
      const d = await api.exportData(sessionId)
      setData(d)
      // 落一份到本地文件目录，用户可自行转存
      const p = `${Taro.env.USER_DATA_PATH}/my-data.json`
      await Taro.getFileSystemManager().writeFile({
        filePath: p,
        data: JSON.stringify(d, null, 2),
        encoding: 'utf8',
      })
      setToast('副本已生成：' + p)
    } catch (e) {
      setToast('生成失败：' + String(e))
    }
  }

  const doRevoke = () => {
    Taro.showModal({
      title: '撤回授权',
      content: '撤回后我们将删除本次报名收集的信息，且无法恢复。确定吗？',
      success: async (r) => {
        if (!r.confirm || !sessionId) return
        try {
          await api.revoke(sessionId)
          clearAll()
          reset()
          setData(null)
          setToast('已撤回并删除本地缓存')
          setTimeout(() => Taro.redirectTo({ url: '/pages/index/index' }), 800)
        } catch (e) {
          setToast('撤回失败：' + String(e))
        }
      },
    })
  }

  if (!sessionId) {
    return (
      <View className='page'>
        <Text className='sub'>还没有开始报名。</Text>
        <Button className='btn' onClick={() => Taro.redirectTo({ url: '/pages/index/index' })}>
          去报名
        </Button>
      </View>
    )
  }

  const c = data?.candidate
  const fields: [string, any][] = [
    ['称呼', c?.name],
    ['出生年月', c?.birth_ym],
    ['意向区域', c?.area_text],
    ['岗位意向', c?.job_type],
    ['车辆', c?.has_ebike],
    ['到岗时间', c?.start_text],
    ['配送经验', c?.experience_text],
  ]

  return (
    <View className='page'>
      <Text className='h1'>我的报名信息</Text>
      <Text className='sub'>这些是这次报名收集到的全部内容，你可以导出副本或要求删除。</Text>

      <View className='card stack'>
        {fields.map(([k, v]) => (
          <View className='row between' key={k}>
            <Text className='sub'>{k}</Text>
            <Text className='strong'>{v === undefined || v === null || v === '' ? '未填' : String(v)}</Text>
          </View>
        ))}
      </View>

      <Button className='btn' onClick={doExport}>
        导出我的数据副本
      </Button>

      <Button className='btn ghost' onClick={() => Taro.navigateTo({ url: '/pages/chat/chat' })}>
        继续对话
      </Button>

      <Button className='btn plain' onClick={doRevoke}>
        撤回授权并删除
      </Button>

      {toast ? (
        <View className='toast' onClick={() => setToast(null)}>
          <Text className='toast-text'>{toast}</Text>
        </View>
      ) : null}
    </View>
  )
}
