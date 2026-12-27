// 仅保留本页初次进入的站内路径，不持久化原 URL、查询值或片段，不解析 redirect 参数。
let pending = "";

/** @param {string} path 初次到达的路由路径。 @returns {void} 只记住站内普通路径；未知格式和独立文档入口回首页。 */
export function rememberEntry(path) {
  pending = typeof path === "string" && path.length <= 240 && /^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(path) &&
    !/^\/(?:api|parse|login|home|404|collab|assets)(?:\/|$)/i.test(path) ? path : "";
}

/** @returns {boolean} 在登录前只告知是否存在原始目标，避免显示其地址和业务标识。 */
export function hasEntry() { return Boolean(pending); }

/** @param {boolean} resume 是否继续原路径。 @returns {string} 消耗一次性目标，后续仍由路由守卫检查会话和权限。 */
export function takeEntry(resume) {
  const destination = resume && pending ? pending : "/home";
  pending = "";
  return destination;
}
