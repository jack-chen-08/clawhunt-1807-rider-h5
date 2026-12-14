import Taro from '@tarojs/taro'
import { bindStore, type KVStore } from '../../shared/cache'

/**
 * 小程序没有 sessionStorage/localStorage，用 Taro 同步存储顶上。
 * shared/cache.ts 的读写逻辑两端共用，这里只提供键值存储的实现。
 */
const taroStore: KVStore = {
  getItem(key: string): string | null {
    try {
      const v = Taro.getStorageSync(key)
      return v === '' || v === undefined || v === null ? null : String(v)
    } catch {
      return null
    }
  },
  setItem(key: string, value: string): void {
    Taro.setStorageSync(key, value)
  },
  removeItem(key: string): void {
    Taro.removeStorageSync(key)
  },
  key(i: number): string | null {
    try {
      return Taro.getStorageInfoSync().keys[i] ?? null
    } catch {
      return null
    }
  },
  get length(): number {
    try {
      return Taro.getStorageInfoSync().keys.length
    } catch {
      return 0
    }
  },
}

bindStore(taroStore)

export default taroStore
