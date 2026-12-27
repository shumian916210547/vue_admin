const DEFAULT_WEATHER_CONFIG = Object.freeze({
  apiBase: "https://api.open-meteo.com/v1/forecast",
  ipApi: "https://ipapi.co/json/",
  latitude: 39.9042,
  longitude: 116.4074,
  location: "北京",
});

/**
 * 将 Open-Meteo 的天气代码转换为适合管理台阅读的中文天气描述。
 * @param {number} weatherCode Open-Meteo current.weather_code 的数值代码。
 * @returns {string} 中文天气文本；未知代码会回退为“天气未知”。
 */
export const getWeatherDescription = (weatherCode) => {
  const descriptions = {
    0: "晴朗",
    1: "大部晴朗",
    2: "局部多云",
    3: "阴天",
    45: "有雾",
    48: "雾凇",
    51: "毛毛雨",
    53: "中等毛毛雨",
    55: "强毛毛雨",
    56: "冻毛毛雨",
    57: "强冻毛毛雨",
    61: "小雨",
    63: "中雨",
    65: "大雨",
    66: "冻雨",
    67: "强冻雨",
    71: "小雪",
    73: "中雪",
    75: "大雪",
    77: "霰",
    80: "阵雨",
    81: "中等阵雨",
    82: "强阵雨",
    85: "阵雪",
    86: "强阵雪",
    95: "雷暴",
    96: "雷暴伴冰雹",
    99: "强雷暴伴冰雹",
  };
  return descriptions[weatherCode] || "天气未知";
};

/** @param {unknown} value 公开响应值或配置。@returns {number} 不把空值、布尔或空白视为零。 */
const reading = value => typeof value === "number" || (typeof value === "string" && /^-?(?:\d+\.?\d*|\.\d+)$/.test(value.trim()))
  ? Number(value) : NaN;

/** @param {number} latitude 纬度。@param {number} longitude 经度。@returns {boolean} 检查有限性和经纬度范围。 */
const coordinate = (latitude, longitude) => Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;

/**
 * 读取不会包含机密的运行时天气配置，并对经纬度做数值回退。
 * @param {Record<string, unknown> | undefined} runtimeConfig window.__SHUMIAN_CONFIG__ 的值。
 * @returns {{apiBase: string, ipApi: string, enabled: boolean, allowDevice: boolean, allowIp: boolean, latitude: number, longitude: number, location: string}} 可直接用于天气请求的安全配置。
 */
export const getWeatherRuntimeConfig = (runtimeConfig = window.__SHUMIAN_CONFIG__) => {
  const configured = runtimeConfig?.weather || {};
  const latitude = reading(configured.latitude ?? DEFAULT_WEATHER_CONFIG.latitude);
  const longitude = reading(configured.longitude ?? DEFAULT_WEATHER_CONFIG.longitude);
  return {
    apiBase: typeof configured.apiBase === "string" && configured.apiBase ? configured.apiBase : DEFAULT_WEATHER_CONFIG.apiBase,
    ipApi: typeof configured.ipApi === "string" && configured.ipApi ? configured.ipApi : DEFAULT_WEATHER_CONFIG.ipApi,
    latitude, longitude,
    enabled: configured.enabled !== false,
    allowDevice: configured.allowDevice !== false,
    allowIp: configured.allowIp !== false,
    location:
      typeof configured.location === "string" && configured.location.trim()
        ? configured.location.trim()
        : DEFAULT_WEATHER_CONFIG.location,
  };
};

/**
 * 使用设备原生 Geolocation API 获取坐标；权限拒绝、超时和浏览器不支持均交给调用方降级处理。
 * @param {{timeoutMs?: number}} options 定位超时时间，单位为毫秒，默认 5000 毫秒。
 * @returns {Promise<{latitude: number, longitude: number}>} 设备当前的十进制度纬度和经度。
 * @throws {Error} 浏览器不支持定位、用户拒绝授权、定位超时或坐标无效时抛出异常。
 */
export const getDeviceCoordinates = ({ timeoutMs = 5_000 } = {}) =>
  new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("当前浏览器不支持设备定位"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const latitude = reading(position.coords?.latitude);
        const longitude = reading(position.coords?.longitude);
        if (!coordinate(latitude, longitude)) {
          reject(new Error("设备定位返回了无效坐标"));
          return;
        }
        resolve({ latitude, longitude });
      },
      (error) => reject(new Error(error?.message || "设备定位失败")),
      { enableHighAccuracy: false, maximumAge: 5 * 60_000, timeout: timeoutMs }
    );
  });

/**
 * 使用无密钥 IP 定位服务获取城市与坐标，仅在用户明确选择此方式时调用。
 * @param {string} apiUrl IP 定位 API 地址，只使用运行时公开配置。
 * @param {AbortSignal} [signal] 取消本次 IP 请求。
 * @returns {Promise<{latitude: number, longitude: number, location: string}>} IP 服务返回的坐标和城市名称。
 * @throws {Error} IP API 网络失败、响应非 2xx 或缺少有效坐标时抛出异常。
 */
export const getIpLocation = async (apiUrl, signal) => {
  const response = await fetchJsonWithTimeout(apiUrl, 8_000, signal);
  if (response?.error) throw new Error("IP 城市定位服务返回错误");
  const latitude = reading(response?.latitude);
  const longitude = reading(response?.longitude);
  if (!coordinate(latitude, longitude)) {
    throw new Error("IP 城市定位返回了无效坐标");
  }
  const location = [response?.city, response?.region, response?.country_name]
    .filter((value) => typeof value === "string" && value.trim())
    .map((value) => value.trim())
    .slice(0, 2)
    .join(" · ") || "IP 定位城市";
  return { latitude, longitude, location };
};

/**
 * @param {object} [options] source 只能是 config、device 或 ip。signal 用于取消，geolocationTimeoutMs 为设备定位毫秒上限。
 * 可使用公开配置的 API 和城市坐标。绝不在定位失败后自动改用另一来源。
 * @returns {Promise<object>} 城市配置或缩减到小数点后两位的位置，设备精确坐标不写入返回对象。
 * @throws {Error} 来源被禁、定位失败、配置坐标无效或用户取消。
 */
export async function resolveWeatherLocation(options = {}) {
  const policy = getWeatherRuntimeConfig();
  const source = options.source ?? "config";
  if (!policy.enabled || !["config", "device", "ip"].includes(source) ||
      (source === "device" && !policy.allowDevice) || (source === "ip" && !policy.allowIp)) {
    throw new Error("当前配置不支持该天气来源");
  }
  options.signal?.throwIfAborted();
  let point;
  if (source === "device") {
    point = { ...await getDeviceCoordinates({ timeoutMs: options.geolocationTimeoutMs }), location: "设备所在区域" };
  } else if (source === "ip") {
    point = await getIpLocation(options.ipApi ?? policy.ipApi, options.signal);
  } else {
    point = { ...policy, ...options };
  }
  options.signal?.throwIfAborted();
  const lat = reading(point.latitude), lon = reading(point.longitude);
  if (!coordinate(lat, lon)) throw new Error("天气服务坐标配置无效");
  return {
    apiBase: options.apiBase ?? policy.apiBase, locationSource: source, location: point.location,
    latitude: source === "config" ? lat : Number(lat.toFixed(2)),
    longitude: source === "config" ? lon : Number(lon.toFixed(2)),
  };
}

/**
 * @param {string} url 公开 HTTPS 端点或同源网关。@param {number} timeoutMs 请求和读取 JSON 的合计时间上限。
 * @param {AbortSignal} [signal] 调用方中止信号。@returns {Promise<object>} 不带 Cookie 和来源地址的公开响应。
 * @throws {Error} 禁用协议、重定向、超时、请求中止、非 2xx 或格式错误。
 */
async function fetchJsonWithTimeout(url, timeoutMs, signal) {
  const target = new URL(url, window.location.origin);
  if (!["http:", "https:"].includes(target.protocol) || target.username || target.password ||
      (target.protocol !== "https:" && target.origin !== window.location.origin)) throw new Error("天气来源地址不可用");
  const controller = new AbortController();
  /** @returns {void} 请求和响应体读取一并中止。 */
  const stop = () => controller.abort();
  signal?.throwIfAborted();
  signal?.addEventListener("abort", stop, { once: true });
  const timeoutId = window.setTimeout(stop, timeoutMs);
  try {
    const response = await fetch(target, { headers: { Accept: "application/json" }, signal: controller.signal,
      credentials: "omit", referrerPolicy: "no-referrer", redirect: "error", cache: "no-store" });
    if (!response.ok) throw new Error("公开服务暂不可用");
    const payload = await response.json();
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("公开服务响应格式无效");
    return payload;
  } finally {
    signal?.removeEventListener("abort", stop);
    window.clearTimeout(timeoutId);
  }
}

/**
 * 获取实时天气；仅使用选定的来源，默认使用运行时城市。
 * @param {{source?: string, signal?: AbortSignal, apiBase?: string, ipApi?: string, latitude?: number, longitude?: number, location?: string, geolocationTimeoutMs?: number}} options 覆盖运行时配置的可选天气参数，坐标单位为十进制度，定位超时单位为毫秒。
 * @returns {Promise<{location: string, locationSource: "device" | "ip" | "config", temperature: number | null, weatherCode: number | null, description: string, windSpeed: number | null, observedAt: string | null, zone: string}>} 适用于首页卡片的标准天气对象。
 * @throws {Error} 网络、跨域或第三方天气服务响应异常时抛出错误。
 */
export const getCurrentWeather = async (options = {}) => {
  const config = await resolveWeatherLocation(options);
  const latitude = Number(config.latitude);
  const longitude = Number(config.longitude);
  if (!coordinate(latitude, longitude)) {
    throw new Error("天气服务坐标配置无效");
  }
  const endpoint = new URL(config.apiBase, window.location.origin);
  endpoint.searchParams.set("latitude", String(latitude));
  endpoint.searchParams.set("longitude", String(longitude));
  endpoint.searchParams.set("current", "temperature_2m,weather_code,wind_speed_10m");
  endpoint.searchParams.set("timezone", "auto");

  const payload = await fetchJsonWithTimeout(endpoint.toString(), 8_000, options.signal);
  const current = payload?.current;
  if (!current || typeof current !== "object") throw new Error("天气服务返回了无效数据");

  const weatherCode = reading(current.weather_code);
  const temperature = reading(current.temperature_2m);
  const windSpeed = reading(current.wind_speed_10m);

  return {
    location: config.location,
    locationSource: config.locationSource,
    temperature: Number.isFinite(temperature) ? Math.round(temperature) : null,
    weatherCode: Number.isFinite(weatherCode) ? weatherCode : null,
    description: getWeatherDescription(weatherCode),
    windSpeed: Number.isFinite(windSpeed) ? Math.round(windSpeed) : null,
    observedAt: typeof current.time === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(current.time) ? current.time : null,
    zone: typeof payload.timezone === "string" ? payload.timezone.slice(0, 48) : "",
  };
};
