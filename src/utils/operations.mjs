/** 输出顺序与 API 的 operations-report 一致。single 只传第一列，界限和核差另带参数。 */
export const operations = {
  distribution: { name: "数值分位分布", single: true, first: "观测值", labels: ["最小", "P25", "P50", "P90", "P95", "最大"],
    note: "从小到大排列，取累计达到指定比例的首个实测值，不插值。可用于核查办理耗时的长尾。" },
  concentration: { name: "头部贡献集中度", single: true, first: "非负贡献量", labels: ["贡献总量", "最大行占比（%）", "达到八成所需行数", "所需行占比（%）"],
    note: "按单行贡献从高到低累计至八成。负值排除，总数为零不计算占比。若分析客户，请先确保每客户只有一行。" },
  flows: { name: "进出发生额", single: true, first: "带符号变动", labels: ["流入", "流出绝对额", "净变动", "双向发生额", "零变动行"],
    note: "正入负出，双向发生额累加绝对值，零变动单列。请限定同一口径，不适用于余额快照。" },
  specification: { name: "规格合格率", single: true, first: "测量值", labels: ["低于下限", "合格行", "高于上限", "合格率（%）"],
    note: "上下限均含边界，每行计一次测量。缺测不视为合格。" },
  sellThrough: { name: "库存售罄率", first: "期间售出量", second: "期末余量", labels: ["已售", "期末剩余", "售罄率（%）", "售出且无余量的行"],
    note: "售罄率为已售除以已售与期末余量之和。仅选同一期间各物料唯一快照，负量排除，双零无基数。" },
  cartons: { name: "逐单装箱", first: "发货件数", second: "每箱件数", labels: ["满箱", "尾箱散件", "所需总箱数", "尾箱空位"],
    note: "同一行按固定箱规，尾箱不跨单拼装。发货填非负整件，每箱填正整数。" },
  inspection: { name: "抽检不良件", first: "抽检件数", second: "不良件数", labels: ["抽检总件", "不良总件", "合格总件", "涉及不良批次", "每百万件不良数"],
    note: "每行一批。抽检须为正整件，不良在零至抽检件数之间。同一件多个缺陷仅记一件。" },
  clearance: { name: "逐单核销", first: "待核应收", second: "已到款", labels: ["相符行", "待收", "多收", "有效核销", "核销率（%）"],
    note: "按单取应收和到款的较小值作为有效核销，除以总应收得核销率。多收不跨单抵扣，负数排除，不产生会计分录。" },
  roundTrip: { name: "双列核差", first: "原记录", second: "复测值", labels: ["容限内", "超限行", "偏高差额", "偏低绝对差额", "相符率（%）"],
    note: "复测减原值，绝对差不超过容限算相符。仅超限行累计全部差额，正负分列。允许负读数。" },
};

/** @param {unknown} label 授权分组值。@returns {string} 明确区分空文本、空值和布尔值。 */
export function groupLabel(label) {
  if (label === null) return "未填写";
  if (typeof label === "boolean") return label ? "是" : "否";
  return JSON.stringify(label);
}

/**
 * @param {object[]} rows 已授权汇总。@param {object} options 指标序号、反向、关键词、异常类型、最小样本数、前几组和闭区间。
 * @returns {object[]} 不改原序，缺基数始终在后。区间不完整可单边筛，格式非法不放宽。
 */
export function matchGroups(rows, options) {
  const { keyword, order, ascending, issue, minimum, top, lower, upper } = options;
  const term = keyword.toLowerCase().trim();
  /** @param {object} item 授权分组。@returns {number|null} 缺失指标保留空值。 */
  const rank = item => order < 0 ? item.samples : item.outputs?.[order] ?? null;
  const result = rows.filter(item => {
    if (term && !groupLabel(item.label).toLowerCase().includes(term)) return false;
    if (issue === "excluded" && !item.invalid && !item.missing) return false;
    if (issue === "empty" && rank(item) !== null) return false;
    if (minimum !== "" && item.samples < minimum) return false;
    const value = rank(item);
    if (lower !== "" && (value === null || value < lower)) return false;
    if (upper !== "" && (value === null || value > upper)) return false;
    return true;
  });
  result.sort((a, b) => {
    const x = rank(a), y = rank(b);
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    return ascending ? x - y : y - x;
  });
  return top ? result.slice(0, top) : result;
}

/** @param {object} input 当前本地分组筛选。@returns {string} 阻止倒置范围或无效样本数，空串表示可用。 */
export function groupError({ minimum, lower, upper }) {
  if (minimum !== "" && (!Number.isInteger(minimum) || minimum < 0 || minimum > 2000)) return "最低样本数须为 0 至 2000 的整数。";
  if ([lower, upper].some(value => value !== "" && !Number.isFinite(value))) return "指标边界须为有限数。";
  if (lower !== "" && upper !== "" && lower > upper) return "指标下限不能高于上限。";
  return "";
}
