/**
 * @returns {object} 每次重置返回独立的筛选草稿。不写入个人配置或浏览器存储。
 */
export function taskCriteria() {
  return { phase: "", linked: "", period: "", start: "", end: "", time: "", rank: "" };
}

/** @param {string} day 本地日历字符串。@returns {boolean} 只接受完整的四位年份公历日。 */
function validDay(day) {
  return typeof day === "string" && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
}

/**
 * @param {object[]} rows 当前分类与关键词命中的本人事项，已按默认顺序排列。
 * @param {object} criteria 本地页面、截止日、工时和排序条件。@param {string} today 当前设备日历日。
 * @returns {object} 所有匹配项及跨段工时。未填不算零，偏差仅比较同时填写的行，无效范围不返回未筛选原表。
 */
export function taskReview(rows, criteria, today) {
  const { phase, linked, period, start, end, time, rank } = criteria;
  if (period === "range" && (!validDay(start) || !validDay(end) || end < start)) {
    return { rows: [], error: "请填写完整的截止日期范围，结束不能早于开始。" };
  }
  const summary = { estimate: 0, spent: 0, estimated: 0, recorded: 0, comparable: 0, delta: 0 };
  const chosen = rows.filter((task) => {
    if (linked === "none" ? task.page != null : linked && "id:" + task.page !== linked) return false;
    if (period === "none" && task.due) return false;
    if (period === "range" && (!task.due || task.due < start || task.due > end)) return false;
    if (period === "week") {
      const offset = (Date.parse(task.due) - Date.parse(today)) / 86400000;
      if (!Number.isFinite(offset) || offset < 0 || offset > 6) return false;
    }
    if (phase === "due" && (!task.follow || task.follow.day > today)) return false;
    if (phase === "allFollow" && !task.follow) return false;
    if (phase === "repeated" && !(task.follow?.deferrals >= 2)) return false;
    if (phase === "unfinished" && !task.steps?.some(step => !step.done)) return false;
    if (phase === "ready" && (task.follow || !task.steps?.length || !task.steps.every(step => step.done))) return false;
    if (["waiting", "blocked", "review"].includes(phase) && task.follow?.kind !== phase) return false;
    const estimate = Number.isInteger(task.estimate), recorded = Number.isInteger(task.spent);
    if (time === "missing" && estimate) return false;
    if (time === "empty" && recorded) return false;
    if (time === "recorded" && !recorded) return false;
    if (time === "over" && !(estimate && recorded && task.spent > task.estimate)) return false;
    if (estimate) { summary.estimate += task.estimate; summary.estimated++; }
    if (recorded) { summary.spent += task.spent; summary.recorded++; }
    if (estimate && recorded) {
      summary.comparable++;
      summary.delta += task.spent - task.estimate;
    }
    return true;
  });
  if (rank === "follow") chosen.sort((a, b) => (a.follow?.day || "9999-99-99").localeCompare(b.follow?.day || "9999-99-99"));
  if (rank === "priority") chosen.sort((a, b) => Number(b.priority === "high") - Number(a.priority === "high"));
  if (rank === "short") chosen.sort((a, b) => (a.estimate ?? Infinity) - (b.estimate ?? Infinity));
  if (rank === "spent") chosen.sort((a, b) => (b.spent ?? -1) - (a.spent ?? -1));
  if (rank === "over") {
    /** @param {object} item 单条待办。@returns {number} 仅可比工时参与超时排序。 */
    const gap = item => Number.isInteger(item.estimate) && Number.isInteger(item.spent) ? item.spent - item.estimate : -Infinity;
    chosen.sort((a, b) => gap(b) - gap(a));
  }
  return { rows: chosen, summary };
}
