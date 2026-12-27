/**
 * @param {object} payload 当前企业在线会话响应。 @param {number} [fallback] 旧版服务缺少检查时点时使用的本机时间。
 * @returns {object} 脱敏快照与每个账号的设备计数。异常响应整体拒绝，避免错误行进入运维入口。
 */
export function roster(payload, fallback = Date.now()) {
  const { sessions, count } = payload || {};
  const at = payload?.checkedAt == null ? fallback : Date.parse(payload.checkedAt);
  if (!Array.isArray(sessions) || sessions.length !== count || !Number.isFinite(at)) throw new Error("在线列表不完整，请刷新");
  const accounts = new Map();
  const seen = new Set();
  for (const row of sessions) {
    if (!row?.userId || typeof row.userId !== "string" || !row.objectId || typeof row.objectId !== "string" ||
        seen.has(row.objectId) || typeof row.deviceInfo !== "string") throw new Error("无法确认会话归属，请刷新");
    seen.add(row.objectId);
    accounts.set(row.userId, (accounts.get(row.userId) || 0) + 1);
  }
  return {
    at, selection: payload.selection === true, limited: payload.limited === true, size: accounts.size,
    devices: [...new Set(sessions.map((row) => row.deviceInfo))].sort(),
    entries: sessions.map((row) => {
      const left = Date.parse(row.expiresAt) - at;
      return {
        ...row, instances: accounts.get(row.userId),
        idle: at - Date.parse(row.lastSeenAt) >= 3600000, expiring: left > 0 && left <= 3600000,
        search: [row.name, row.username, row.phone].join("\n").toLowerCase(),
      };
    }),
  };
}

/**
 * @param {object[]} entries 当前已获授权的会话。 @param {object} criteria 关键词、设备、状态和聚焦账号。
 * @returns {object[]} 多条件取交集。会话数以读取时点为准，不推断设备所有者的实际行为。
 */
export function focusRoster(entries, { term, device, mode, user }) {
  const text = term.trim().toLowerCase();
  return entries.filter((row) => {
    if (user && row.userId !== user) return false;
    if (device && row.deviceInfo !== device) return false;
    if (text && !row.search.includes(text)) return false;
    if (mode === "multi") return row.instances > 1;
    if (mode === "idle") return row.idle;
    if (mode === "expires") return row.expiring;
    if (mode === "own") return row.own === true;
    return mode === "all";
  });
}
