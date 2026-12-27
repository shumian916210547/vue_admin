import { request } from "@/service/api-client";

/**
 * 读写本人工作区，沿用统一登录恢复与 CSRF。当前表名称由动态路由传入。
 * @param {string} className 已打开的业务表标识。 @param {object} [command] 有值时只执行一次带版本的修改。
 * @returns {Promise<object>} 本表个人快照。旧 BFF、冲突及网络错误原样抛出，写入不自动重试。
 */
export async function fetchViews(className, command) {
  const result = await request({
    method: command ? "post" : "get", url: `/account/views/${encodeURIComponent(className)}`,
    data: command, timeout: command ? 8000 : 3000,
  });
  if (!Array.isArray(result?.items) || !Number.isInteger(result.revision)) throw new Error("当前服务未提供个人视图");
  return result;
}

/**
 * 从最后成功的查询提取筛选，排除套件元数据、未提交编辑、空条件及当前页码。
 * @param {object} query 已提交的查询，包含 where、exact、sort、pageSize。
 * @param {string[]} columns 用户确认的有序可见列。 @param {string} density 表格密度。
 * @returns {object} 可序列化的视图定义，无写入。指针等不受支持的条件由 BFF 拒绝，不会静默丢失。
 */
export function captureView(query, columns, density) {
  const where = {};
  const exact = {};
  for (const [key, value] of Object.entries(query.where || {})) {
    if (value === "" || value == null || (Array.isArray(value) && value.every((part) => part == null || part === ""))) continue;
    where[key] = value;
    if (query.exact?.[key]) exact[key] = true;
  }
  return { where, exact, columns, density, pageSize: query.pageSize, sort: query.sort || null };
}
