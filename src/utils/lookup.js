import { deepClone } from "@/utils/utils";

/** @param {unknown} value 筛选值。 @returns {boolean} 零与否是有效值。 */
export function present(value) {
  return Array.isArray(value) ? value.some(present) : value != null && value !== "";
}

/** @param {string} text 逐行文本。 @returns {string[]} 不裁剪有意义的空格，去除重复和空行。 */
export function lines(text) {
  return [...new Set(text.split(/\r\n?|\n/).filter((part) => part.trim()))];
}

/** @param {Date|string} at 绝对时间。 @returns {string} 以浏览器时区显示日历日期，输入非法时返回空。 */
export function calendar(at) {
  if (!at) return "";
  const date = new Date(at);
  if (!Number.isFinite(date.getTime())) return "";
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

/** @param {string} day 本地日历上的日期。 @param {number} edge 0 开始，1 结束。 @returns {Date|null} 包含首尾日，夏令时切换不按固定 24 小时相加。 */
export function boundary(day, edge) {
  if (!day) return null;
  const start = new Date(day + "T00:00:00");
  if (calendar(start) !== day) throw new Error("请填写有效的日历日期");
  if (edge) start.setHours(23, 59, 59, 999);
  return start;
}

/** @param {string} period 日期快捷范围。 @param {Date} [now] 当前本地时间。 @returns {Date[]} 固化的时间范围，重放时不随日期漂移。 */
export function periodDates(period, now = new Date()) {
  const first = new Date(now);
  const last = new Date(now);
  if (period === "week") first.setDate(first.getDate() - 6);
  if (period === "month") first.setDate(1);
  if (period === "previous") {
    first.setDate(1);
    first.setMonth(first.getMonth() - 1);
    last.setDate(0);
  }
  return [boundary(calendar(first), 0), boundary(calendar(last), 1)];
}

/**
 * @param {object} query 成功查询或当前草稿。 @returns {object} 去掉空条件、未使用精确开关和无关元数据的分页快照。
 */
export function checkpoint(query) {
  const where = {};
  const exact = {};
  for (const key of Object.keys(query.where || {}).sort()) {
    const value = query.where[key];
    if (!present(value)) continue;
    where[key] = deepClone(value);
    if (query.exact?.[key] && typeof value === "string") exact[key] = true;
  }
  return { where, exact, sort: deepClone(query.sort || null), pageSize: query.pageSize, pageNum: query.pageNum };
}

/** @param {object} item 纯查询快照。 @returns {string} 相同条件翻页只更新恢复位置。 */
export function identity(item) {
  return JSON.stringify([item.where, item.exact, item.sort]);
}

/** @param {object[]} prior 最近成功查询。 @param {object} query 新的成功结果。 @returns {object[]} 最多保留八组条件和上次页码，不缓存行。 */
export function remember(prior, query) {
  const entry = checkpoint(query);
  const key = identity(entry);
  if (key.length > 6000) return prior;
  if (Number.isSafeInteger(query.total) && query.total >= 0) {
    entry.total = query.total;
    const previous = prior.find((item) => identity(item) === key);
    if (Number.isSafeInteger(previous?.total)) entry.delta = entry.total - previous.total;
  }
  return [entry, ...prior.filter((item) => identity(item) !== key)].slice(0, 8);
}

/**
 * @param {object} from 已应用快照。 @param {object} to 规范化草稿。
 * @returns {string[]} 含匹配方式变化的字段名，保留 false、0、区间和清单，分页与排序单独处理。
 */
export function changedFilters(from, to) {
  const keys = new Set([...Object.keys(from.where), ...Object.keys(to.where)]);
  return [...keys].filter((key) => from.exact[key] !== to.exact[key] ||
    JSON.stringify(from.where[key]) !== JSON.stringify(to.where[key]));
}

/**
 * @param {object} draft 未归一的表单，保留其他列的重复行、空行和编辑模式。
 * @param {string} key 唯一替换的字段。 @param {object|null} source 已有条件，null 或未含此键则移除。
 * @returns {object} 只改草稿的独立副本。不会提交查询或移动结果页。
 */
export function patchFilter(draft, key, source) {
  const next = deepClone(draft);
  delete next.exact[key];
  if (source && Object.hasOwn(source.where, key)) {
    next.where[key] = deepClone(source.where[key]);
    if (source.exact[key] === true) next.exact[key] = true;
  } else delete next.where[key];
  return next;
}
