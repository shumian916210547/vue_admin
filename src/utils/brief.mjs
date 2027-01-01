/**
 * @param {object} task 工作台快照中的一条事项。@returns {string[]} 仅比较有明确日期的未完成事项，按自然日核查，不推断无截止项。
 */
export function lateActions(task) {
  if (task.done || !task.due) return [];
  const warnings = [];
  for (const [name, date] of [["跟进", task.follow?.day], ["时段", task.slot?.day]]) {
    if (!date || date <= task.due) continue;
    const days = (Date.parse(date) - Date.parse(task.due)) / 86400000;
    if (Number.isInteger(days)) warnings.push(name + "日 " + date + " 晚于截止 " + days + " 天");
  }
  return warnings;
}

/**
 * @param {object[]} items 已明确勾选的未完成事项，无需提供账号或菜单信息。@param {string} today 本地日期。
 * @param {boolean} details 是否允许输出下一步原文。@returns {string} 仅输出逐项白名单字段。
 * 不输出跟进原因、页面、标识或工时。无选中或超过二十条不生成。
 */
export function briefText(items, today, details) {
  if (!items.length || items.length > 20 || items.some(item => item.done)) return "";
  const groups = new Map([["遇到阻塞", []], ["等待回音", []], ["需要复核", []], ["继续推进", []]]);
  const kinds = { blocked: "遇到阻塞", waiting: "等待回音", review: "需要复核" };
  for (const task of items) {
    const steps = task.steps || [];
    const open = steps.filter(step => !step.done);
    const text = [(task.priority === "high" ? "重要 · " : "") + task.title, task.due ? "截止 " + task.due : "无截止日"];
    if (steps.length) text.push("步骤 " + (steps.length - open.length) + "/" + steps.length);
    if (task.follow && (!task.due || task.follow.day <= task.due)) text.push("跟进 " + task.follow.day);
    text.push(...lateActions(task));
    const next = task.follow?.next || open[0]?.title;
    if (details && next) text.push("下一步 " + next);
    const group = kinds[task.follow?.kind] || "继续推进";
    groups.get(group).push("• " + text.join(" · "));
  }
  const lines = ["交接简报 · " + today + " · " + items.length + " 项"];
  for (const [name, entries] of groups) {
    if (entries.length) lines.push("", name + "（" + entries.length + " 项）", ...entries);
  }
  return lines.join("\n");
}
