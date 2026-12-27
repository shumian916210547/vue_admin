/** @param {object} row 一条授权申请。 @param {string} when 本次查询的服务器时刻。 @returns {boolean} 只认仍在办的逾期。 */
export const late = (row, when) => row.state === "pending" && Date.parse(row.deadline) < Date.parse(when);

/** @param {{items: object[], asOf: string}} report 当前服务端筛选结果。 @returns {object} 无副作用；处理时长排除撤回和待处理。 */
export function summary(report) {
  const rows = report.items;
  const closed = rows.filter((row) => ["approved", "returned"].includes(row.state) && row.closed_at);
  return {
    unread: rows.filter((row) => row.mail === "new").length,
    pending: rows.filter((row) => row.state === "pending").length,
    overdue: rows.filter((row) => late(row, report.asOf)).length,
    average: closed.length ? Math.round(closed.reduce((total, row) => total + Date.parse(row.closed_at) - Date.parse(row.created_at), 0) / 60000 / closed.length) : null,
  };
}

/** @param {object} report 服务端授权结果。 @param {string} query 单号或文本。 @param {boolean} urgent 仅逾期。 @returns {object[]} 本地筛选结果，不改动源数据。 */
export function selectRows(report, query, urgent) {
  const term = query.trim().toLowerCase();
  return report.items.filter((row) => (!urgent || late(row, report.asOf)) &&
    [row.id, row.actor, row.detail, row.reason, row.conclusion].some((v) => String(v || "").toLowerCase().includes(term)));
}

/**
 * @param {object[]} items 已核验当前段的列表。 @returns {object[]} 按主题归纳有效决定及超时，用时中位数排除在办和撤回。
 */
export function turnaround(items) {
  const groups = new Map();
  for (const row of items) {
    if (!["approved", "returned"].includes(row.state) || !row.closed_at) continue;
    const duration = Date.parse(row.closed_at) - Date.parse(row.created_at);
    if (!Number.isFinite(duration) || duration < 0) continue;
    if (!groups.has(row.topic)) groups.set(row.topic, { topic: row.topic, late: 0, durations: [] });
    const group = groups.get(row.topic);
    if (Date.parse(row.closed_at) > Date.parse(row.deadline)) group.late++;
    group.durations.push(duration);
  }
  return [...groups.values()].map(({ topic, late, durations }) => {
    durations.sort((a, b) => a - b);
    const count = durations.length;
    const median = Math.round((durations[Math.floor(count / 2)] + durations[Math.floor((count - 1) / 2)]) / 120000);
    return { topic, count, late, median };
  });
}
