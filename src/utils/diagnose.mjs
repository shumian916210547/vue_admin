import { display, missing } from "./analysis.mjs";

export const checks = {
  link: "对应冲突", variants: "相似写法", invisible: "隐形字符", age: "日期分段",
  missing: "逐行完整性", share: "贡献集中度", spread: "分位分布", outliers: "离群候选",
};
export const guide = {
  link: "检查同一标识是否对应多个不同值。跳过缺失项，先确认业务上应当一一对应。",
  variants: "列出原文不同但经 Unicode NFKC、首尾去空、空白合并及转小写后相同的写法。只做人工复核，不能认定同一对象。",
  invisible: "按行检查不可见控制符、零宽及双向标记，显示码位。换行、表情、不同文字方向可能有合法用途。",
  age: "按快照读取日与日期字段的 UTC 自然日之差分段。晚于读取日的日期单独列作未来。",
  missing: "找出关键列缺失的原行。按缺失列数从多到少排列，空白视为缺失，0 和否均保留。",
  share: "按分组汇总非负值，从高到低列出贡献及累计占比。空数值不参加，负数或总和为零时不计算。",
  spread: "以排序后下标 (样本数−1) × 分位做线性插值。忽略数值缺失，明细为全部参与样本。",
  outliers: "至少 4 个样本。按四分位距的 1.5 倍标出两侧界外值。只提示复核，无自动处置。",
};

/** @param {unknown} raw 列值。 @returns {string} 仅用于寻找候选，不修改或保存原文。 */
function canonical(raw) { return raw.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase(); }

/** @param {object[]} source 带快照下标的可见行。 @param {Function} group 分组键。 @returns {Map} 按原顺序归组。 */
function partition(source, group) {
  const result = new Map();
  for (const row of source) {
    const key = group(row.values);
    if (!result.has(key)) result.set(key, []);
    result.get(key).push(row);
  }
  return result;
}

/** @param {number[]} sorted 有限、有序、非空的样本。 @param {number} p [0,1]。 @returns {number} 分位插值。 */
function quantile(sorted, p) {
  const index = (sorted.length - 1) * p;
  const left = Math.floor(index), right = Math.ceil(index);
  if (left === right || sorted[left] === sorted[right]) return sorted[left];
  const part = index - left;
  return (1 - part) * sorted[left] + part * sorted[right];
}

/** @param {number} number 统计量。 @returns {string} 近似值，禁止把溢出或微小非零误报为零。 */
function approximate(number) { return Number.isFinite(number) ? String(Number(number.toPrecision(10))) : "超出范围"; }

/**
 * @param {object} state 本次授权快照、方法和列序号。 @returns {object} 仅在内存计算。保留每个结果对应的行号供下钻。
 * 以服务端校验后的 500 行、24 列、1 MiB 为界，不扩展授权字段，不访问工作区。
 */
export function diagnose({ rows, columns, check, dimension, measure, second, keys, checkedAt }) {
  const source = rows.map((values, index) => ({ values, index }));
  const field = columns[dimension], other = columns[second], amount = columns[measure];
  const empty = (hint) => ({ hint, headers: [], items: [] });
  const line = (cells, source) => ({ cells, source });
  const bucket = (key) => partition(source, (row) => missing(row[key]) ? null : row[key]);
  if (check === "missing") {
    if (!keys.length) return empty("请选择需要完整填写的字段。");
    const items = source.flatMap((row) => {
      const missingKeys = keys.filter((key) => missing(row.values[key]));
      return missingKeys.length ? [line([row.index + 1, missingKeys.length, missingKeys.map((key) => columns[key].title).join("、")], [row])] : [];
    });
    return { headers: ["行号", "缺失数", "缺失字段"], items: items.sort((a,b) => b.cells[1]-a.cells[1]) };
  }
  if (check === "link") {
    if (!field || !other || dimension === second) return empty("请选择标识与需要核对的另一列。");
    const items = [];
    for (const [key, group] of bucket(dimension)) {
      if (key === null) continue;
      const samples = group.filter((row) => !missing(row.values[second]));
      const size = new Set(samples.map((row) => row.values[second])).size;
      if (size > 1) items.push(line([display(key), size, samples.length], samples));
    }
    return { headers: [field.title, other.title + "不同值数", "行数"], items };
  }
  if (["variants", "invisible"].includes(check)) {
    if (field?.type !== "String") return empty("请先选择可见的文本列。");
    const items = [];
    if (check === "invisible") {
      for (const row of source) {
        const text = row.values[dimension];
        const matches = text?.match(/[\p{Cf}\p{Cc}]/gu);
        if (!matches) continue;
        const codes = [...new Set(matches)].map((char) => "U+" + char.codePointAt(0).toString(16).toUpperCase().padStart(4,"0"));
        items.push(line([row.index + 1, matches.length, codes.join("、")], [row]));
      }
      return { headers: ["行号", field.title+"字符数（可疑）", "码位"], items };
    }
    const present = source.filter((row) => !missing(row.values[dimension]));
    for (const [key, group] of partition(present, (row) => canonical(row[dimension]))) {
      const distinct = new Set(group.map((row) => row.values[dimension])).size;
      if (distinct > 1) items.push(line([key, distinct, group.length], group));
    }
    return { headers: [field.title+"归一候选", "原文种数", "行数"], items };
  }
  if (check === "age") {
    if (field?.type !== "Date") return empty("请先选择可见的日期列。");
    const reference = checkedAt.slice(0,10);
    const labels = ["未来", "当日", "1–7 天", "8–30 天", "31–90 天", "超过 90 天", "缺失"];
    const groups = partition(source, (row) => {
      const date = row[dimension];
      if (!date) return 6;
      const days = (Date.parse(reference) - Date.parse(date.slice(0,10))) / 86400000;
      return days < 0 ? 0 : days === 0 ? 1 : days <= 7 ? 2 : days <= 30 ? 3 : days <= 90 ? 4 : 5;
    });
    return { headers: [field.title+" 距 "+reference+" UTC", "行数"],
      items: labels.flatMap((label,i) => groups.has(i) ? [line([label, groups.get(i).length], groups.get(i))] : []) };
  }
  if (amount?.type !== "Number") return empty("请选择数值字段。");
  const samples = source.filter((row) => Number.isFinite(row.values[measure]));
  const values = samples.map((row) => row.values[measure]).sort((a,b) => a-b);
  if (!values.length) return empty("没有有效数值样本。");
  if (check === "share") {
    if (!field || dimension === measure) return empty("请选择与数值不同的分组字段。");
    if (values[0] < 0 || values.at(-1) === 0) return empty("贡献占比需要非负数据且合计大于零。");
    const groups = partition(samples, (row) => missing(row[dimension]) ? null : row[dimension]);
    const ranks = Array.from(groups, ([key, source]) => ({ key, source, value: source.reduce((total,row) => total + row.values[measure], 0) }))
      .sort((a,b) => b.value - a.value);
    const total = ranks.reduce((sum, item) => sum + item.value, 0);
    if (!Number.isFinite(total)) return empty("合计超出数值范围。");
    let before = 0;
    const items = ranks.map(({ key, source, value }) => {
      before += value;
      return line([display(key), approximate(value), (value/total*100).toFixed(2)+"%", (before/total*100).toFixed(2)+"%"], source);
    });
    return { headers: [field.title, amount.title+"合计", "贡献占比", "累计占比"], items };
  }
  const cuts = [0.1,0.25,0.5,0.75,0.9].map((p) => quantile(values, p));
  if (check === "spread") return { headers: ["字段", "有效数", "P10", "P25", "P50", "P75", "P90"],
    items: [line([amount.title, values.length, ...cuts.map(approximate)], samples)] };
  if (values.length < 4) return empty("至少需要 4 个有效样本。");
  const fence = 1.5 * (cuts[3] - cuts[1]);
  const low = cuts[1] - fence, high = cuts[3] + fence;
  if (![low,high].every(Number.isFinite)) return empty("四分位界限超出数值范围。");
  return { headers: ["行号", amount.title, "方向", "下界", "上界"], items: samples.flatMap((row) => {
    const value = row.values[measure];
    return value < low || value > high ? [line([row.index+1, value, value < low ? "偏低" : "偏高",
      approximate(low), approximate(high)], [row])] : [];
  }) };
}
