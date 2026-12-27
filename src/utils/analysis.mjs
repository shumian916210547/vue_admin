import { quantity, unit, decimal } from "./quantity.mjs";

/** @param {unknown} value BFF 返回的标量。 @returns {boolean} 将空白文本视为缺失，保留 0 和 false。 */
export const missing = (value) => value == null || (typeof value === "string" && !value.trim());

/** @param {unknown} value 已校验的标量。 @returns {string} 可读值，日期保持 ISO 时区标记。 */
export const display = (value) => missing(value) ? "（空）" : typeof value === "boolean" ? (value ? "是" : "否") : String(value);

/** @param {number} value 浮点计算结果。 @returns {string} 汇总通常显示六位小数，极小非零保留有效数字，溢出单独说明。 */
const format = (value) => Number.isFinite(value) ? String(value && Math.abs(value)<0.000001 ? Number(value.toPrecision(10)) : Number(value.toFixed(6))) : "超出范围";

/**
 * @param {bigint} scaled 十进制累加值。 @param {number} count 有效样本数。
 * @returns {string} 合计与中位数无损，非整除平均数保留至少六位小数，小量保留十位有效数字。
 * 仅在能往返原值时用科学计数法缩短显示。针对已读出的值，不推算入库前的精度。
 */
function quotient(scaled, count = 1) {
  const divisor = BigInt(count);
  const absolute = scaled < 0n ? -scaled : scaled;
  const sign = scaled < 0n ? "-" : "";
  if (absolute % divisor === 0n) {
    const value = scaled / divisor;
    const text = decimal(value);
    const compact = Number(text);
    return Number.isFinite(compact) && quantity(compact) === value ? String(compact) : text;
  }
  const places = count === 2 ? 325 : absolute * 10000n >= divisor * unit ? 6 :
    10 + (divisor * unit).toString().length - absolute.toString().length;
  const denominator = divisor * unit;
  const rounded = (absolute * 10n ** BigInt(places) + denominator / 2n) / denominator;
  const digits = String(rounded).padStart(places + 1, "0");
  return sign + digits.slice(0, -places) + ("." + digits.slice(-places)).replace(/0+$/, "").replace(/\.$/, "");
}

/**
 * @param {object[]} source 当前分组内的快照原行。 @param {string} needle 显示值关键词。
 * @param {number} key 排序列，-1 沿用原次序。 @param {boolean} reverse 是否降序。
 * @returns {object[]} 仅返回当前来源的匹配项，空值始终在末尾，保持原行号且不改变快照。
 */
export function inspectRows(source, needle, key, reverse) {
  const word = needle.trim().toLowerCase();
  const rows = word ? source.filter(row => row.values.some(value => display(value).toLowerCase().includes(word))) : source;
  if (key < 0) return rows;
  const order = new Intl.Collator("zh-CN", { numeric:true });
  return rows.slice().sort((a, b) => {
    const x = a.values[key], y = b.values[key];
    if (missing(x) || missing(y)) return Number(missing(x)) - Number(missing(y)) || a.index - b.index;
    const diff = typeof x === "string" ? order.compare(x, y) : Number(x) - Number(y);
    return (reverse ? -diff : diff) || a.index - b.index;
  });
}

/**
 * @param {Array<Array<unknown>>} rows 已授权的行数组。 @param {number} key 数值列序号。
 * @returns {string[]} 排除缺失项的样本数、合计、平均、中位、最小、最大。无有效值时不伪造零。
 */
export function summary(rows, key) {
  const numbers = rows.map((row) => row[key]).filter(Number.isFinite).sort((a, b) => a - b);
  const size = numbers.length;
  if (!size) return ["0", "—", "—", "—", "—", "—"];
  const half = Math.floor(size / 2);
  const median = size % 2 ? String(numbers[half]) : quotient(quantity(numbers[half - 1]) + quantity(numbers[half]), 2);
  const total = numbers.reduce((sum, n) => sum + quantity(n), 0n);
  return [String(size), quotient(total), quotient(total, size), median, String(numbers[0]), String(numbers.at(-1))];
}

/**
 * @param {object[]} rows 值和行号。 @param {number[]} keys 所选维度，按元组而非连接字符串聚合。
 * @param {string} [period] UTC 日期粒度，可按天或月。 @returns {object[]} 每组保留对应行以供下钻。
 */
function aggregate(rows, keys, period) {
  const groups = new Map();
  for (const item of rows) {
    const parts = keys.map((key) => {
      const value = item.values[key];
      if (missing(value)) return null;
      return period ? value.slice(0, period === "day" ? 10 : 7) : value;
    });
    const id = JSON.stringify(parts);
    if (!groups.has(id)) groups.set(id, { parts, source: [] });
    groups.get(id).source.push(item);
  }
  return [...groups.values()];
}

/**
 * @param {object} state 只包含本次快照数据、字段和用户选择，不执行网络请求。
 * @returns {{headers:string[],items:object[],hint?:string}} 核对结果与原始行对应关系，空或无效输入返回说明。
 */
export function evaluate({ rows, columns, mode, dimension, measure, second, period, keys, low, high, chosen, changed }) {
  const source = rows.map((values, index) => ({ values, index }));
  const titles = columns.map((field) => field.title);
  const empty = (hint) => ({ headers: [], items: [], hint });
  const item = (cells, origin) => ({ cells, source: origin });
  const numbers = columns.map((field, index) => field.type === "Number" ? index : -1).filter((key) => key >= 0);
  if (!rows.length) return empty("没有可核对的记录。");
  if (mode === "summary") {
    if (!numbers.length) return empty("当前可见列没有数值字段。");
    return { headers: ["字段", "有效数", "合计", "平均", "中位数", "最小", "最大"],
      items: numbers.map((key) => item([titles[key], ...summary(rows, key)], source.filter((row) => !missing(row.values[key])))) };
  }
  if (mode === "missing") {
    return { headers: ["字段", "缺失数", "缺失率"], items: titles.map((title, index) => {
      const absent = source.filter((row) => missing(row.values[index]));
      return item([title, absent.length, (absent.length * 100 / rows.length).toFixed(1) + "%"], absent);
    }) };
  }
  if (mode === "duplicate") {
    if (!keys.length) return empty("请选择 1 至 3 个判重字段。");
    const complete = source.filter((row) => keys.every((key) => !missing(row.values[key])));
    const repeated = aggregate(complete, keys).filter((group) => group.source.length > 1);
    return { headers: [...keys.map((key) => titles[key]), "重复行数"],
      items: repeated.map((group) => item([...group.parts.map(display), group.source.length], group.source)) };
  }
  if (mode === "range") {
    if (!numbers.includes(measure)) return empty("请选择数值字段。");
    const hasLow = low.trim() !== "";
    const hasHigh = high.trim() !== "";
    const valid = (v) => /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(v.trim()) && Number.isFinite(Number(v));
    if ((!hasLow && !hasHigh) || (hasLow && !valid(low)) || (hasHigh && !valid(high)) ||
      (hasLow && hasHigh && Number(low) > Number(high))) return empty("至少填写一侧有效数字，下限不得大于上限。");
    const items = [];
    for (const row of source) {
      const value = row.values[measure];
      if (missing(value)) continue;
      const below = hasLow && value < Number(low);
      if (below || (hasHigh && value > Number(high))) {
        items.push(item([row.index + 1, display(value), below ? "低于下限" : "高于上限",
          format(Math.abs(value - Number(below ? low : high)))], [row]));
      }
    }
    return { headers: ["行号", titles[measure], "异常", "偏离量"], items };
  }
  if (mode === "compare") {
    if (chosen.length < 2) return empty("选择 2 至 4 行进行比较。");
    const selected = chosen.map((index) => source[index]);
    const items = [];
    titles.forEach((title, index) => {
      const values = selected.map((row) => row.values[index]);
      const different = new Set(values).size > 1;
      if (!changed || different) items.push(item([title, different ? "不同" : "相同", ...values.map(display)], selected));
    });
    return { headers: ["字段", "核对", ...chosen.map((index) => "第 " + (index + 1) + " 行")], items };
  }
  if (mode === "pivot") {
    if (dimension === second || !columns[second]) return empty("请选择两个不同维度。");
    const values = aggregate(source, [second]).map(({ parts }) => parts[0]);
    if (values.length > 12) return empty("列维度超过 12 个值，请缩小筛选范围或交换维度。");
    const items = aggregate(source, [dimension]).map((group) => {
      const counts = new Map(aggregate(group.source, [second]).map((cell) => [cell.parts[0], cell.source.length]));
      return item([display(group.parts[0]), ...values.map((key) => counts.get(key) || 0), group.source.length], group.source);
    });
    return { headers: [titles[dimension] + " / " + titles[second], ...values.map(display), "合计"], items };
  }
  const timeline = mode === "time";
  if (timeline && columns[dimension]?.type !== "Date") return empty("请先在个人视图显示一个日期字段。");
  const groups = aggregate(source, [dimension], timeline ? period : undefined);
  if (timeline) groups.sort((a, b) => String(a.parts[0]).localeCompare(String(b.parts[0])));
  else groups.sort((a, b) => b.source.length - a.source.length);
  const measured = numbers.includes(measure);
  const headers = [titles[dimension] + (timeline ? " UTC" : ""), "行数", "占比"];
  if (measured) headers.push(titles[measure] + "合计");
  if (timeline) headers.push("行数较上一有值周期");
  let previous = null;
  const items = groups.map((group) => {
    const count = group.source.length;
    const cells = [display(group.parts[0]), count, (count * 100 / rows.length).toFixed(1) + "%"];
    if (measured) cells.push(summary(group.source.map((row) => row.values), measure)[1]);
    if (timeline) {
      cells.push(previous === null || group.parts[0] === null ? "—" : count - previous);
      if (group.parts[0] !== null) previous = count;
    }
    return item(cells, group.source);
  });
  return { headers, items };
}
