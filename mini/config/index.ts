import { defineConfig } from '@tarojs/cli'
import { resolve } from 'node:path'

export default defineConfig({
  projectName: 'rider-mini',
  date: '2026-12-14',
  // 750 设计稿，rpx 自动换算
  designWidth: 750,
  deviceRatio: {
    640: 2.34 / 2,
    750: 1,
    828: 1.81 / 2,
    375: 2,
  },
  sourceRoot: 'src',
  outputRoot: 'dist',
  plugins: [],
  defineConstants: {},
  copy: {
    patterns: [],
    options: {},
  },
  framework: 'react',
  compiler: 'webpack5',
  cache: {
    enable: false,
  },
  mini: {
    // ../../shared 是 H5 与小程序共用的纯逻辑，不在 sourceRoot 里，要显式编进来
    compile: {
      include: [resolve(__dirname, '..', '..', 'shared')],
    },
    postcss: {
      pxtransform: {
        enable: true,
        config: {},
      },
      cssModules: {
        enable: false,
      },
    },
    // 主包体积卡在 2MB 以内，超了微信直接拒包
    webpackChain(chain) {
      chain.performance.maxEntrypointSize(2 * 1024 * 1024)
    },
  },
})
