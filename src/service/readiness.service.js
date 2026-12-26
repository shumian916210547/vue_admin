import { request } from "./api-client";

/**
 * 查询 BFF 的基础服务就绪状态，不发起认证恢复、不操作数据。
 * @param {AbortSignal} [signal] 可选，页面离开时取消此次网络请求。
 * @returns {Promise<"ready"|"unavailable"|"unsupported"|"unknown">}
 * 仅明确的 ready 响应证明基础服务就绪；503 表示暂未就绪，
 * 404 表示旧版服务器不支持；其他错误或无效响应视为未知。
 */
export const getServiceReadiness = async (signal) => {
  try {
    const result = await request({
      method: "get",
      url: "/readiness",
      timeout: 5_000,
      skipAuthRecovery: true,
      signal,
    });
    return result?.status === "ready" ? "ready" : "unknown";
  } catch (error) {
    if (error?.status === 503) return "unavailable";
    if (error?.status === 404) return "unsupported";
    return "unknown";
  }
};
