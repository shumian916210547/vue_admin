/** @param {string} value 本地日历日。 @returns {boolean} 只接受能被公历完整表示的 YYYY-MM-DD。 */
function valid(value) {
  return typeof value === "string" && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().slice(0,10) === value;
}
/** @param {string} day 起始日。 @param {number} count 偏移日数。 @returns {string} 仅做日历运算，越界返回空串。 */
export function shift(day, count) {
  if (!valid(day) || !Number.isInteger(count) || Math.abs(count) > 400) return "";
  const result = new Date(Date.parse(day) + count * 86400000).toISOString().slice(0,10);
  return valid(result) ? result : "";
}
/** @param {string} first 首次日期。 @param {string} rhythm 频次。 @param {number} size 期数。
 * @returns {string[]} 每月始终参照原日号，短月取最后一天。工作日仅跳过周六日，不推断法定假期。
 */
export function sequence(first, rhythm, size) {
  if (!valid(first) || !Number.isInteger(size) || size < 2 || size > 12 ||
    !["monthly","weekly","daily","weekday"].includes(rhythm)) return [];
  const anchor = new Date(first);
  if (rhythm === "weekday" && [0,6].includes(anchor.getUTCDay())) return [];
  const output = [first];
  for (let i = 1; i < size; i++) {
    let next;
    if (rhythm === "monthly") {
      const end = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth()+i+1, 0));
      end.setUTCDate(Math.min(anchor.getUTCDate(), end.getUTCDate()));
      next = end.toISOString().slice(0,10);
    } else {
      next = shift(output.at(-1), rhythm === "weekly" ? 7 : 1);
      if (rhythm === "weekday" && new Date(next).getUTCDay() === 6) next = shift(next,2);
    }
    if (!valid(next)) return [];
    output.push(next);
  }
  return output;
}
/** @param {object[]} tasks 授权任务。 @param {string} today 本机今天。 @returns {object} 单轮计数，不排序或改写原数据。 */
export function taskCounts(tasks, today) {
  const result = { open: 0, late: 0, high: 0, today: 0, done: 0 };
  for (const row of tasks) {
    if (row.done) { result.done++; continue; }
    result.open++;
    if (row.due === today) result.today++;
    if (row.due && row.due < today) result.late++;
    if (row.priority === "high") result.high++;
  }
  return result;
}
/** @param {string} line 日历逻辑行。 @returns {string} 按 UTF-8 字节折行，每行至多 75 字节，不拆字符。 */
export function fold(line) {
  const encoder = new TextEncoder();
  let bytes = 0, output = "";
  for (const character of line) {
    const length = encoder.encode(character).length;
    if (bytes + length > 75) { output += "\r\n "; bytes = 1; }
    output += character;
    bytes += length;
  }
  return output;
}
/** @param {object[]} tasks 刚更新且本人可见的勾选项。 @param {Date} now 生成时间。
 * @returns {string} 本地 iCalendar 全天事件，标题按 TEXT 转义。一次性随机 UID，不含工作区标识、路径、闹铃或参与人。
 */
export function calendar(tasks, now) {
  const stamp = now.toISOString().replace(/[-:]/g,"").replace(/\.\d+Z$/,"Z");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Admin//Personal Agenda//ZH"];
  for (const row of tasks) {
    if (!valid(row.due) || row.done || !row.title || /[\x00-\x1f\x7f]/.test(row.title)) throw new Error("仅能下载有日期的未完成事项");
    const uid = Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2,"0")).join("");
    lines.push("BEGIN:VEVENT", "UID:" + uid + "@agenda.invalid", "DTSTAMP:" + stamp,
      "DTSTART;VALUE=DATE:" + row.due.replaceAll("-",""), "CLASS:PRIVATE", "TRANSP:TRANSPARENT",
      "SUMMARY:" + row.title.replace(/[\\,;]/g,"\\$&"), "END:VEVENT");
  }
  return [...lines, "END:VCALENDAR"].map(fold).join("\r\n") + "\r\n";
}
/**
 * @param {object} baseline 开始编辑时的已授权项。 @param {object} local 本机草稿。 @param {object} remote 刷新后本人可见版本。
 * @returns {{draft:object,conflicts:object[]}} 继承远端未冲突修改，保留本机编辑，把分歧留给用户，不写入服务端。
 */
export function reconcile(baseline, local, remote) {
  const draft = { ...remote }, conflicts = [];
  for (const key of ["title", "due", "priority", "page"]) {
    const value = key === "page" ? local.page || null : local[key];
    if (value === baseline[key] || value === remote[key]) continue;
    draft[key] = value;
    if (baseline[key] !== remote[key]) conflicts.push({ key, remote: remote[key] });
  }
  return { draft, conflicts };
}

/**
 * @param {string} first 起始日。@param {number} count 期数。@param {number[]} days 用户选择的星期（0 周日）。
 * @returns {string[]} 从首日开始按选定星期生成 2 至 12 期。第一期必须在所选星期内。
 */
export function weekdays(first, count, days) {
  const matches = [];
  if (!valid(first) || !Number.isInteger(count) || count < 2 || count > 12 || !days.includes(new Date(first).getUTCDay())) return [];
  for (let i = 0; i < 84 && matches.length < count; i++) {
    const day = shift(first, i);
    if (!day) return [];
    if (days.includes(new Date(day).getUTCDay())) matches.push(day);
  }
  return matches;
}

/**
 * @param {string} first 核对月份内任一天。@param {number} count 期数。
 * @returns {string[]} 每月最后一个周一至周五，不推断当地节假日。越界不返回半份。
 */
export function monthEnds(first, count) {
  if (!valid(first) || !Number.isInteger(count) || count < 2 || count > 12) return [];
  const result = [];
  const base = new Date(first);
  for (let i = 1; i <= count; i++) {
    const date = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + i, 0));
    const day = date.getUTCDay();
    if (day === 0 || day === 6) date.setUTCDate(date.getUTCDate() - (day === 0 ? 2 : 1));
    const value = date.toISOString().slice(0, 10);
    if (!valid(value)) return [];
    result.push(value);
  }
  return result;
}

/** @param {string} day 现有截止日。@param {number} count 前后有排班的天数。@param {object} calendar 本人可用分钟设置。
 * @returns {string} 仅计可用分钟大于零的日期，指定例外优先，最多向前或向后查 366 天。
 */
export function shiftWorking(day, count, calendar) {
  if (!calendar || !valid(day) || !Number.isInteger(count) || !count || Math.abs(count) > 90) return "";
  const overrides = new Map(calendar.overrides.map(item => [item.day, item.minutes]));
  let remaining = Math.abs(count);
  for (let i = 1; i <= 366; i++) {
    const current = shift(day, Math.sign(count) * i);
    if (!current) return "";
    const minutes = overrides.get(current) ?? calendar.week[(new Date(current).getUTCDay() + 6) % 7];
    if (minutes && --remaining === 0) return current;
  }
  return "";
}
