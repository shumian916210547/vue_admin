/**
 * 当前个人待办清单的固定导出列。不要输出内部 ID、路径或其他服务端属性。
 * 各时间列以分钟为单位，空值与实际零值保持不同。
 */
export const taskExportColumns = ["事项标题", "状态", "优先级", "截止日", "关联模块", "关联页面", "预计分钟", "实耗分钟"];

/**
 * @param {object[]} tasks 当前匹配全部段、按已选排序的个人待办。
 * @param {Map<string,object>} pages 当前可用页面映射，包含展示名和模块名。
 * @returns {unknown[][]} 明确的导出行，保持原序，不修改任务；缺失页面仅显示不可用。
 */
export function taskExportRows(tasks, pages) {
  return tasks.map((task) => {
    const page = pages.get(task.page);
    return [
      task.title, task.done ? "已完成" : "未完成", task.priority === "high" ? "重要" : "普通",
      task.due || "", page?.group || "", page?.name || (task.page ? "不可用" : ""),
      Number.isInteger(task.estimate) ? task.estimate : "",
      Number.isInteger(task.spent) ? task.spent : "",
    ];
  });
}
