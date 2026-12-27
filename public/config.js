// Runtime configuration intentionally contains only browser-safe values.
// Keep credentials, database URLs, and Parse configuration on the API server.
window.__SHUMIAN_CONFIG__ = Object.freeze({
  apiBase: "/api",
  dashboardUrl: "",
  mapKey: "",
  mapEnabled: true,
  // 示例使用北京坐标。2026-12-27 PST 查阅的托管服务限制如下。
  // Open-Meteo Free API 仅限非商业用途 https://open-meteo.com/en/terms
  // ipapi.co 免费试用仅供开发测试，禁止用于生产 https://ipapi.co/pricing/
  // 未获准使用时请关闭 weather.enabled、allowIp、allowDevice 和 mapEnabled。
  // 可使用获批准的受控网关。供应商密钥只留在服务端。见 docs/config.restricted.example.js。
  weather: {
    enabled: true,
    allowDevice: true,
    allowIp: true,
    apiBase: "https://api.open-meteo.com/v1/forecast",
    ipApi: "https://ipapi.co/json/",
    latitude: 39.9042,
    longitude: 116.4074,
    location: "北京",
  },
});
