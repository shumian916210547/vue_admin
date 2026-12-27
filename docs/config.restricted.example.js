// 企业部署示例，适用于 Web #89 起。保留站点自己的同源 API 配置。
// 默认关闭首页外部服务。浏览器可以读取此文件，不能保存供应商密钥。
window.__SHUMIAN_CONFIG__ = Object.freeze({
  apiBase: "/api",
  dashboardUrl: "",
  mapKey: "",
  mapEnabled: false,
  weather: {
    enabled: false,
    allowDevice: false,
    allowIp: false,
  },
});
