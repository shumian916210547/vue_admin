/** @param {number} value 有限差值。 @returns {string} 仅展示用的近似值，保留小数级别趋势，不将溢出表示为 0。 */
function display(value) { return Number.isFinite(value) ? String(Number(value.toPrecision(10))) : "超出范围"; }

/** @param {object} card 本次授权结果。 @returns {string} 本次是否需要人工核对样本或配置。 */
export function issue(card) {
  if (card.stale) return "配置失效";
  if (card.error) return "检查失败";
  if (!card.result) return "";
  const { samples, count } = card.result;
  if (!count) return "没有匹配行";
  if (card.definition?.kind === "runway" && card.result.value === null && samples) return "没有今天或未来的日期";
  if (samples < count) return "缺少 " + (count - samples) + " 个样本";
  return "";
}

/** @param {object} definition 配置。 @param {object} result 本次成功测量。 @returns {string} 距离各阈值的空间或需要的调整量。 */
export function headroom({ low, high }, { value }) {
  if (!Number.isFinite(value)) return "";
  const text = [];
  if (low !== null) text.push((value < low ? "距下限还差 " : "高于或等于下限 ") + display(Math.abs(value - low)));
  if (high !== null) text.push((value > high ? "超出上限 " : "上限余量 ") + display(Math.abs(high - value)));
  return text.join(" · ");
}

/** @param {object} base 基准卡。 @param {object} row 对照卡。 @returns {boolean} 必须为同字段同统计的两个不同有效读数。 */
export function comparable(base, row) {
  return Boolean(base && row && base.id !== row.id && Number.isFinite(base.result?.value) && Number.isFinite(row.result?.value)
    && base.definition.key === row.definition.key && base.definition.kind === row.definition.kind);
}

/** @param {object} base 基准卡。 @param {object} row 对照卡。 @returns {string} 数值差和相对变化。非正基准不计算百分比。 */
export function contrast(base, row) {
  if (!comparable(base, row)) return "";
  const value = base.result.value;
  const diff = row.result.value - value;
  const change = value > 0 ? display(diff / value * 100) : "";
  return "差额 " + display(diff) + " · " + (change ? (change === "超出范围" ? "相对变化超出范围" : "相对变化 " + change + "%") : "基准非正，不计算百分比");
}
