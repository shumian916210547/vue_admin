import { shift, fold } from "./schedule.mjs";

/** @param {number} n 日内分钟。@returns {string} 00:00 至 24:00，越界为空。 */
export function timeText(n) {
  if (!Number.isInteger(n) || n < 0 || n > 1440) return "";
  return [Math.floor(n / 60), n % 60].map(value => String(value).padStart(2, "0")).join(":");
}
/** @param {string} input 24 小时制。@returns {number} 无效时为 -1，24:00 仅可作末端。 */
export function minute(input) {
  if (input === "24:00") return 1440;
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(input)) return -1;
  return Number(input.slice(0, 2)) * 60 + Number(input.slice(3));
}
/** @param {object} slot 时段。@returns {string} 日历和起止时刻，未安排时给出文字。 */
export function slotLabel(slot) {
  return slot ? slot.day + " " + timeText(slot.from) + "–" + timeText(slot.to) : "无时段";
}
/** @param {object[]} tasks 本人可见事项。@param {string} day 日期。@returns {object[]} 按开始时刻排序，已完成时段仍占用。 */
export function booked(tasks, day) {
  return tasks.filter(task => task.slot?.day === day).sort((a, b) => a.slot.from - b.slot.from);
}
/**
 * @param {object[]} tasks 当前全部可见事项。@param {string} day 工作日。@param {number} from 起点。@param {number} to 终点。
 * @param {number} [buffer] 各时段前后需要留出的间隔。@returns {object[]} 裁剪、合并占用后的可用时段。
 */
export function gaps(tasks, day, from, to, buffer = 0) {
  const windows = [];
  let cursor = from;
  for (const { slot } of booked(tasks, day)) {
    const end = Math.min(to, slot.from - buffer);
    if (cursor < end) windows.push({ day, from: cursor, to: end });
    cursor = Math.max(cursor, slot.to + buffer);
    if (cursor >= to) break;
  }
  if (cursor < to) windows.push({ day, from: cursor, to });
  return windows;
}
/**
 * @param {object[]} tasks 全部可见事项。@param {string[]} ids 用户勾选的未安排项。@param {object} window 日期、起止、间隔。
 * @returns {object} 重要优先，同级截止日优先。仅使用完整估时，放不下的单列，不拆开或改截止日。
 */
export function fit(tasks, ids, { day, from, to, buffer }) {
  const slots = gaps(tasks, day, from, to, buffer);
  const selected = tasks.filter(item => ids.includes(item.id) && !item.done && !item.slot && item.estimate);
  selected.sort((a, b) => Number(b.priority === "high") - Number(a.priority === "high") ||
    (a.due || "9999-99-99").localeCompare(b.due || "9999-99-99"));
  const rows = [], left = [];
  for (const item of selected) {
    const space = slots.find(slot => slot.to - slot.from >= item.estimate);
    if (!space) { left.push(item); continue; }
    rows.push({ id: item.id, slot: { day, from: space.from, to: space.from + item.estimate } });
    space.from += item.estimate + buffer;
  }
  return { rows, left };
}
/** @param {object[]} tasks 本人任务。@param {object[]} changes 待保存变动。@returns {string} 预览后的首个冲突提示，无写入。 */
export function conflictMessage(tasks, changes) {
  const moves = new Map(changes.map(row => [row.id, row.slot]));
  const after = tasks.map(item => moves.has(item.id) ? { ...item, slot: moves.get(item.id) } : item);
  for (const { id, slot } of changes) {
    if (!slot) continue;
    if (!shift(slot.day, 0) || !timeText(slot.from) || !timeText(slot.to) || slot.from >= slot.to ||
        (slot.to === 1440 && !shift(slot.day, 1))) return "请核对日期和时段，须在同一天结束。";
    const clash = after.find(item => item.id !== id && item.slot?.day === slot.day && item.slot.from < slot.to && item.slot.to > slot.from);
    if (clash) return "时段重叠 · " + clash.title + " · " + slotLabel(clash.slot);
  }
  return "";
}
/** @param {string} day 本地日历。@param {number} n 日内分钟。@returns {string} iCalendar 浮动时间，末端午夜进入次日。 */
function floating(day, n) {
  return (n === 1440 ? shift(day, 1) : day).replaceAll("-", "") + "T" + timeText(n % 1440).replace(":", "") + "00";
}
/**
 * @param {object[]} tasks 最新授权的单日事项。@param {Date} now 导出时刻。
 * @returns {string} 一次性浮动时间日历，不含内部标识、跟进说明或工时。无效输入抛异常。
 */
export function timedCalendar(tasks, now) {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Admin//Personal Time Blocks//ZH"];
  for (const { title, slot } of tasks) {
    if (!slot || conflictMessage([], [{ id: "", slot }]) || !title || /[\x00-\x1f\x7f]/.test(title)) throw new Error("请核对日程");
    const uid = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, "0")).join("");
    lines.push("BEGIN:VEVENT", "UID:" + uid + "@agenda.invalid", "DTSTAMP:" + stamp,
      "DTSTART:" + floating(slot.day, slot.from), "DTEND:" + floating(slot.day, slot.to),
      "CLASS:PRIVATE", "TRANSP:OPAQUE", "SUMMARY:" + title.replace(/[\\,;]/g, "\\$&"), "END:VEVENT");
  }
  return [...lines, "END:VCALENDAR"].map(fold).join("\r\n") + "\r\n";
}
