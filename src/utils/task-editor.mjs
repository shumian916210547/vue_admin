/**
 * @param {object} local 用户正在编辑的标题、截止日、优先级和页面。
 * @param {object|null} baseline 已保存的值，新建时为 null。
 * @returns {boolean} 清空关联与未关联等效，工时和步骤不在本表单中，不能触发误报。
 */
export function edited(local, baseline) {
  const original = baseline || { title: "", priority: "normal" };
  return ["title", "due", "page", "priority"].some(key => (local[key] || "") !== (original[key] || ""));
}

/**
 * @param {object} draft 待保存的本地草稿。 @param {object[]} tasks 可见任务快照。
 * @returns {string} 仅预检本地能判断的输入和容量。不展示隐藏记录数量，服务器仍执行完整校验。
 */
export function taskIssue(draft, tasks) {
  if (!draft.id && tasks.length >= 60) return "已达 60 项上限。请先核对并清理不再需要的事项。";
  const title = draft.title;
  if (typeof title !== "string" || !title.trim()) return "请输入事项标题，不能只填空格。";
  if (title.length > 72 || /[\x00-\x1f\x7f\ud800-\udfff]/u.test(title)) return "标题最多 72 个字符，请移除异常字符。";
  const day = draft.due;
  if (day && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) ||
    new Date(day).toISOString().slice(0, 10) !== day)) return "请检查截止日期，年份须为四位。";
  return "";
}

/**
 * @param {object} draft 表单输入。 @param {object[]} tasks 可见事项。
 * @returns {boolean} 提示同题、同日、同页面的其他未完成事项，允许用户自行决定是否保存。
 */
export function similarTask(draft, tasks) {
  return Boolean(draft.title?.trim()) && tasks.some(item => !item.done && item.id !== draft.id &&
    item.title === draft.title.trim() && (item.due || "") === (draft.due || "") && (item.page || "") === (draft.page || ""));
}

/**
 * @param {object} task 待办。 @param {string} today 本机日历日。
 * @returns {string} 今天、明天或已逾期天数。把两个日历日转换为 UTC 日序，避免夏令时影响。
 */
export function dueLabel(task, today) {
  if (!task.due || task.done) return "";
  const gap = (Date.parse(task.due) - Date.parse(today)) / 86400000;
  if (gap < 0) return "已逾期 " + -gap + " 天";
  return gap === 0 ? "今天到期" : gap === 1 ? "明天到期" : "";
}
