import axios from "axios";

const CSRF_STORAGE_KEY = "shumian_admin_csrf";
const AUTH_CONTEXT_RECOVERED_EVENT = "shumian-auth-context-recovered";
const AUTH_EXPIRED_EVENT = "shumian-auth-expired";
const runtimeConfig = window.__SHUMIAN_CONFIG__ || {};

const api = axios.create({
  baseURL: runtimeConfig.apiBase || process.env.VUE_APP_API_BASE || "/api",
  timeout: 15_000,
  withCredentials: true,
  headers: { Accept: "application/json" },
});

const isUnsafeMethod = (method = "get") => !["get", "head", "options"].includes(method.toLowerCase());

/**
 * 判断请求是否属于认证恢复的排除路径，避免登录、恢复本身触发无限递归。
 * @param {string | undefined} url Axios 请求 URL，可能包含 API 前缀或查询参数。
 * @returns {boolean} 当前请求不应被 401 会话恢复逻辑再次处理时返回 true。
 */
const isAuthRecoveryExcluded = (url = "") =>
  ["/auth/login", "/auth/session", "/auth/logout"].some((path) => url.includes(path));

/**
 * 向 Parse 兼容适配层广播服务端返回的最新认证上下文，保持用户资料与会话 Cookie 同步。
 * @param {Record<string, unknown>} context BFF `/auth/session` 返回的脱敏认证上下文。
 * @returns {void} 在浏览器环境派发一次自定义事件，不把 Token 暴露给页面脚本。
 */
const dispatchRecoveredAuthContext = (context) => {
  if (typeof window === "undefined" || !context) return;
  window.dispatchEvent(new CustomEvent(AUTH_CONTEXT_RECOVERED_EVENT, { detail: context }));
};

/**
 * 通知路由层会话恢复失败，触发清理上下文和跳转登录页的统一降级流程。
 * @returns {void} 仅派发浏览器事件并清除 CSRF 缓存，不直接操作 Vue Router。
 */
const dispatchAuthExpired = () => {
  clearCsrfToken();
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
};

/**
 * 将 Axios 错误转换为应用统一错误对象，保留业务错误码和 HTTP 状态。
 * @param {unknown} error Axios 或恢复流程抛出的原始错误。
 * @returns {Error} 含 code、status 和 normalized 标记的统一错误对象。
 */
const normalizeApiError = (error) => {
  if (error?.normalized) return error;
  const payload = error?.response?.data?.error;
  const normalized = new Error(payload?.message || error?.message || "Request failed");
  normalized.code = payload?.code;
  normalized.status = error?.response?.status;
  normalized.normalized = true;
  return normalized;
};

let sessionRecoveryPromise = null;
let epoch = 0;

/** @returns {Error} 当前请求所属登录状态已改变，不向下一会话交付恢复结果或重发请求。 */
function changedSession() {
  return Object.assign(new Error("登录状态已变化，请核对当前账号后重新操作"), { normalized:true, code:"SESSION_CHANGED", status:409 });
}

/**
 * 以单飞方式恢复仍然有效的 Cookie 会话，避免多个并发 401 同时请求恢复接口。
 * @returns {Promise<unknown>} `/auth/session` 的 Axios 响应；失败时由调用方清理上下文。
 */
const recoverSession = () => {
  if (!sessionRecoveryPromise) {
    const started = epoch;
    const before = getCsrfToken();
    const recovery = api
      .request({ method: "get", url: "/auth/session", skipAuthRecovery: true })
      .then((response) => {
        if (started !== epoch) throw changedSession();
        const updated = response.data?.data;
        if (before && updated?.csrfToken !== before) {
          dispatchAuthExpired();
          throw changedSession();
        }
        dispatchRecoveredAuthContext(updated);
        return response;
      }, (failure) => {
        if (started !== epoch) throw changedSession();
        const reason = normalizeApiError(failure);
        if (reason.status === 401) dispatchAuthExpired();
        throw reason;
      })
      .finally(() => {
        if (sessionRecoveryPromise === recovery) sessionRecoveryPromise = null;
      });
    sessionRecoveryPromise = recovery;
  }
  return sessionRecoveryPromise;
};

api.interceptors.request.use((request) => {
  if (request._authRetry && request._sessionEpoch !== epoch) throw changedSession();
  request._sessionEpoch = epoch;
  if (isUnsafeMethod(request.method)) {
    const csrfToken = sessionStorage.getItem(CSRF_STORAGE_KEY);
    if (csrfToken) request.headers["X-CSRF-Token"] = csrfToken;
  }
  return request;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const requestConfig = error?.config;
    if (error?.response?.status === 401 && requestConfig && requestConfig._sessionEpoch !== epoch) {
      return Promise.reject(changedSession());
    }
    const shouldRecover =
      error?.response?.status === 401 &&
      requestConfig &&
      !requestConfig._authRetry &&
      !requestConfig.skipAuthRecovery &&
      !isAuthRecoveryExcluded(requestConfig.url);

    if (shouldRecover) {
      requestConfig._authRetry = true;
      return recoverSession().then(() => {
        // 不能从一次 401 判断上游是否已提交。包括只读 POST 在内，统一交给用户确认后再发起。
        if (isUnsafeMethod(requestConfig.method)) {
          throw Object.assign(new Error("会话已恢复，原请求未重发，请先核对结果"), {
            normalized:true, code:"AUTH_REPLAY_BLOCKED", status:401,
          });
        }
        return api.request(requestConfig);
      });
    }

    if (error?.response?.status === 401 && requestConfig?._authRetry) dispatchAuthExpired();
    return Promise.reject(normalizeApiError(error));
  }
);

export const setCsrfToken = (token) => {
  if (token && token !== getCsrfToken()) {
    epoch++;
    sessionRecoveryPromise = null;
    sessionStorage.setItem(CSRF_STORAGE_KEY, token);
  }
};

/** @returns {void} 退出或过期时分隔后续请求，防止旧恢复结果覆盖新登录状态。 */
export const clearCsrfToken = () => {
  epoch++;
  sessionRecoveryPromise = null;
  sessionStorage.removeItem(CSRF_STORAGE_KEY);
};

export const getCsrfToken = () => sessionStorage.getItem(CSRF_STORAGE_KEY);

export const request = async (options) => {
  const response = await api.request(options);
  return response.data?.data;
};

export default api;
