/** @param {Date} date 浏览器本地时间。 @returns {string} 本地日历日期，避免 UTC 日界漂移。 */
export function localDay(date) {
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

/** @param {object} item 本次服务端返回的引用。 @param {string} today 当前业务日。 @returns {string} 计划状态，不为不可用项推断状态。 */
export function progress(item, today) {
  if (item.unavailable) return "不可用";
  if (!item.due) return "未安排";
  if (item.finished) return "已完成";
  if (item.due < today) return "已逾期";
  return item.due === today ? "今天" : "未来";
}

/** @param {object[]} entries 已经权限裁剪的记录。 @param {string} today 打开或刷新时本地日期。
 * @param {object} filter 本地筛选。 @returns {object[]} 在可见值中按字面搜索，定期核对时最早截止的先显示，不改变原始收录顺序。
 */
export function selectEntries(entries, today, filter) {
  const word = filter.search.trim().toLowerCase();
  const result = entries.filter((row) => {
    if (filter.changed && !row.changed || filter.group && filter.group !== row.group) return false;
    if (word && (row.unavailable || ![row.note, row.group, ...row.values.map((cell) => cell.text)]
      .some((v) => typeof v === "string" && v.toLowerCase().includes(word)))) return false;
    const label = progress(row, today);
    if (filter.state === "待跟进") return ["已逾期", "今天", "未来"].includes(label);
    if (filter.state === "变更重开") return row.reopened === true;
    return !filter.state || label === filter.state;
  });
  if (["待跟进", "已逾期", "未来", "变更重开"].includes(filter.state)) result.sort((a,b) => a.due.localeCompare(b.due));
  return result;
}
