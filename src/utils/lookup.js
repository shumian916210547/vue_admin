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
  if (period === "priorWeek") {
    last.setDate(last.getDate() - (last.getDay() || 7));
    first.setTime(last.getTime());
    first.setDate(first.getDate() - 6);
  }
  if (period === "quarter" || period === "priorQuarter") {
    first.setMonth(Math.floor(first.getMonth() / 3) * 3, 1);
    if (period === "priorQuarter") {
      last.setTime(first.getTime());
      last.setDate(0);
      first.setMonth(first.getMonth() - 3);
    }
  }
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

/**
 * @param {string} text 本地粘贴的单列或制表符矩形，不推断 CSV 引号。
 * @returns {object} 保留原行的预览，遇到超量或列错位时仅提供错误。没有网络请求。
 */
export function selectionGrid(text) {
  if (text.length > 32768) return { error: "剪贴内容超过 32768 个字符，请分段处理" };
  const rows = text.split(/\r\n?|\n/);
  if (rows.length > 500) return { error: "每次最多整理 500 行，请分段处理" };
  const parts = rows.map((row) => row.split("\t"));
  const width = parts.find((cells) => cells.length > 1 || cells[0].trim())?.length || 1;
  if (width > 32) return { error: "最多支持 32 列" };
  const bad = parts.findIndex((cells) => cells.length !== width && (cells.length > 1 || cells[0].trim()));
  if (bad >= 0) return { error: `第 ${bad + 1} 行列数不一致，请检查制表符及单元格内换行` };
  return { parts, width };
}

/**
 * @param {object} grid 已分行的粘贴内容。 @param {string[]} prior 当前文本清单原稿。
 * @param {{column:number,trim:boolean,header:boolean,mode:string}} options 选列从零起，显式去空格、跳过首行和组合方式。
 * @returns {object} 精确文本集合和来源行诊断。错误、空集和超限不得写回，部分命中不会扩大检索范围。
 */
export function composeSelection(grid, prior, { column, trim, header, mode }) {
  if (grid.error) return { error: grid.error };
  if (!Number.isInteger(column) || column < 0 || column >= grid.width) return { error: "请确认一列作为检索值" };
  const seen = new Map();
  const duplicates = [];
  const blanks = [];
  const padded = [];
  for (let index = header ? 1 : 0; index < grid.parts.length; index++) {
    const source = grid.parts[index][column] || "";
    if (!source.trim()) { blanks.push(index + 1); continue; }
    if (source !== source.trim()) padded.push(index + 1);
    const value = trim ? source.trim() : source;
    if (value.length > 200 || /[\x00\r\n]/.test(value) || !value.isWellFormed()) {
      return { error: `第 ${index + 1} 行包含非法字符或超过 200 字` };
    }
    if (seen.has(value)) duplicates.push(`${index + 1}→${seen.get(value)}`);
    else seen.set(value, index + 1);
  }
  if (!seen.size) return { error: "没有可用的检索值" };
  const before = lines(prior.join("\n"));
  let values = [...seen.keys()];
  if (mode === "union") values = [...new Set([...before, ...values])];
  else if (mode === "intersect") values = before.filter((value) => seen.has(value));
  else if (mode === "subtract") values = before.filter((value) => !seen.has(value));
  else if (mode !== "replace") return { error: "请选择组合方式" };
  if (!values.length) return { error: "组合后为空，已保留原条件" };
  if (values.length > 30) return { error: `组合后共 ${values.length} 项，最多 30 项，请缩小清单` };
  if (values.some((v) => v.length > 200 || /[\x00\r\n]/.test(v) || !v.isWellFormed())) return { error: "原清单尚有不合规的内容，请先整理" };
  return { values, duplicates, blanks, padded };
}

/**
 * @param {string} month YYYY-MM 的本地月份。 @returns {Date[]} 完整自然月，含闰日和最后一毫秒。
 * @throws {Error} 超出本地业务日历范围。计算不依赖每月固定天数。
 */
export function monthWindow(month) {
  if (!/^[1-9]\d{3}-(?:0[1-9]|1[012])$/.test(month)) throw new Error("请填写四位年份的有效月份");
  const first = boundary(month + "-01", 0);
  const end = new Date(first);
  end.setMonth(end.getMonth() + 1, 0);
  return [first, boundary(calendar(end), 1)];
}

/**
 * @param {Date[]|string[]} pair 本地日期范围。 @returns {object} 含首尾的日数及周末日数，按日期计算，不按毫秒推算本地时长。
 */
export function spanInfo(pair) {
  const [from, to] = pair.map(calendar);
  if (!from && !to) return {};
  if (!from || !to) return { error: "请同时填写起止日" };
  const start = Date.parse(from);
  const days = 1 + (Date.parse(to) - start) / 86400000;
  if (!Number.isSafeInteger(days) || days < 1) return { error: "起始日不能晚于截止日" };
  const first = new Date(start).getUTCDay();
  let weekends = Math.floor(days / 7) * 2;
  for (let index = 0; index < days % 7; index++) {
    if ([0, 6].includes((first + index) % 7)) weekends++;
  }
  return { days, weekends };
}

/**
 * @param {Date[]|string[]} pair 选定的起止日期。 @param {number} direction 前一期 -1，后一期 1。
 * @returns {Date[]} 等长不重叠的相邻日期范围，重建本地日期边界以跨越夏令时。
 * @throws {Error} 缺少端点、顺序错误或超出日期范围，调用方保留原稿。
 */
export function adjacentWindow(pair, direction) {
  const info = spanInfo(pair);
  if (!info.days || ![-1, 1].includes(direction)) throw new Error("请先填写有效日期范围");
  return pair.map((value, edge) => {
    const day = new Date(value);
    day.setDate(day.getDate() + direction * info.days);
    if (day.getFullYear() < 1000 || day.getFullYear() > 9999) throw new Error("移动后超出日期范围");
    return boundary(calendar(day), edge);
  });
}
