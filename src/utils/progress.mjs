import { shift } from "./schedule.mjs";

export const kinds = { waiting: "等待回音", blocked: "遇到阻塞", review: "需要复核" };

/** @param {object} task 单条本人事项。@returns {boolean} 尚有未完成步骤或待跟进事项时不可结单。 */
export function pending(task) {
  return Boolean(task.follow || task.steps?.some(step => !step.done));
}

/** @param {object} task 事项。@param {string} today 设备日历日。@returns {string} 无需展开的步骤、跟进日与延期次数。 */
export function statusLine(task, today) {
  const follow = task.follow, steps = task.steps || [], pieces = [];
  if (steps.length) pieces.push("步骤 " + steps.filter(step => step.done).length + "/" + steps.length);
  if (follow) {
    pieces.push(kinds[follow.kind], (follow.day <= today ? "应跟进 " : "跟进日 ") + follow.day);
    if (follow.deferrals) pieces.push("已延期 " + follow.deferrals + " 次");
  }
  return pieces.join(" · ");
}

/** @param {string} stamp 服务端完成时刻。@returns {string} 设备本地公历日，历史无时间的事项返回空串。 */
export function finishedOn(stamp) {
  if (!stamp) return "";
  const d = new Date(stamp);
  if (!Number.isFinite(+d)) return "";
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

/**
 * @param {object[]} tasks 所有保留的本人事项。@param {string} start 首日。@param {string} end 末日。
 * @returns {object|null} 按最新完成日排序，逾期率分母仅含有截止日的记录，历史无时间的单列，范围无效则不计算。
 */
export function recap(tasks, start, end) {
  if (!shift(start, 0) || !shift(end, 0) || start > end) return null;
  const rows = [];
  let unknown = 0, late = 0, onTime = 0, noDue = 0;
  for (const item of tasks) {
    if (!item.done) continue;
    const day = finishedOn(item.completedAt);
    if (!day) { unknown++; continue; }
    if (day < start || day > end) continue;
    const lag = item.due ? (Date.parse(day) - Date.parse(item.due)) / 86400000 : null;
    if (lag === null) noDue++;
    else if (lag > 0) late++;
    else onTime++;
    rows.push({ item, day, lag });
  }
  rows.sort((a, b) => b.item.completedAt.localeCompare(a.item.completedAt));
  return { rows, unknown, late, onTime, noDue, rate: late + onTime ? Math.round(onTime * 100 / (late + onTime)) : null };
}
