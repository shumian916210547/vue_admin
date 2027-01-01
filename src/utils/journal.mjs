import { shift } from "./schedule.mjs";

/** @param {object} task 本人可见任务。@returns {number|null} 未分配到日期的累计，兼容旧事项。 */
export function unassigned(task) {
  return task.journal ? task.unallocated : task.spent ?? null;
}

/** @param {string} day 本地日历日。@returns {string} 所在周周一，越界为空。 */
export function monday(day) {
  return shift(day, -((new Date(day).getUTCDay() + 6) % 7));
}

/**
 * @param {object[]} tasks 所有可见任务。@param {object} calendar 可用周和指定日覆盖。
 * @param {string} start 周一日期。@param {Map} pages 当前可见入口。
 * @returns {object|null} 七日实耗、可用时间、上周同期、页面构成及逐项明细，空白日不推断未工作。日期越界无结果。
 */
export function weekReport(tasks, calendar, start, pages) {
  if (!start || !shift(start, 6) || start !== monday(start)) return null;
  const days = [], rows = [], distribution = new Map();
  const overrides = new Map(calendar.overrides.map(item => [item.day, item.minutes]));
  let total = 0, previous = 0, capacity = 0;
  for (let i = 0; i < 7; i++) {
    const day = shift(start, i), last = shift(day, -7);
    const limit = overrides.get(day) ?? calendar.week[i];
    let actual = 0;
    capacity += limit;
    for (const task of tasks) {
      previous += task.journal?.[last] || 0;
      const value = task.journal?.[day];
      if (!value) continue;
      actual += value;
      const link = pages.get(task.page);
      const name = link ? link.group + " / " + link.name : task.page ? "页面不可用" : "未关联";
      const group = distribution.get(task.page) || { name, minutes: 0, count: 0 };
      group.minutes += value;
      group.count++;
      distribution.set(task.page, group);
      rows.push({ day, title: task.title, page: name, value, id: task.id });
    }
    days.push({ day, actual, limit, difference: actual - limit });
    total += actual;
  }
  return { days, rows, total, capacity, previous: shift(start, -7) ? previous : null,
    groups: [...distribution.values()].sort((a, b) => b.minutes - a.minutes) };
}

/** @param {object} report 当前周报。@returns {Array[]} 交付列排除任务标识及未分配总数。 */
export function weekRows(report) {
  return report.rows.map(row => [row.day, row.title, row.page, row.value]);
}
