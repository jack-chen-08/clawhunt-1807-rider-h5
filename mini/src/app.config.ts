export default defineAppConfig({
  pages: [
    'pages/index/index',
    'pages/consent/consent',
    'pages/chat/chat',
    'pages/stations/stations',
    'pages/booking/booking',
    'pages/result/result',
    'pages/me/me',
  ],
  window: {
    backgroundTextStyle: 'light',
    navigationBarBackgroundColor: '#ffffff',
    navigationBarTitleText: '骑手报名',
    navigationBarTextStyle: 'black',
  },
  // 小程序没有地址栏，来源渠道靠分享/扫码带参数进 index 页
  permission: {},
})
