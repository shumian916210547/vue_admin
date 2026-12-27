import { display, missing } from "./analysis.mjs";
import { decimal, quantity } from "./quantity.mjs";

/** @param {bigint[]} list 已验证且非空的台账或实测数量。 @returns {bigint} 不作四舍五入的合计。 */
function sum(list) { return list.reduce((total,value) => total + value, 0n); }

/**
 * @param {object} input 当前授权的有序行列、文本键、数值列、实测文本、容差、合并方式和排序选项。
 * @returns {object} 差异与可比较项控制总数。只有显式开启合计才汇总同键多行，含缺值的组不以零抵补。
 * 只在浏览器内计算，行号仅用于定位原始清单，不写回或上传。
 */
export function reconcile({ rows, columns, dimension, measure, pasted, tolerance, differences, combine, varianceOrder }) {
  const error = (hint) => ({ headers: [], items: [], hint });
  if (columns[dimension]?.type !== "String" || columns[measure]?.type !== "Number") {
    return error("请先在视图显示一列文本标识和一列数值。");
  }
  if (!pasted.trim()) return error("从电子表格粘贴标识和实测数两列，不包含表头。");
  const lines = pasted.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  if (lines.length > 500 || pasted.length > 32768) return error("粘贴内容超过 500 行或 32768 个字符。");
  const limit = quantity(tolerance);
  if (!/^\d+(?:\.\d+)?$/.test(tolerance) || limit === null) return error("请填写非负容差。");
  const local = new Map(), remote = new Map();
  for (const [index, line] of lines.entries()) {
    const cells = line.split("\t");
    const [id, value] = cells;
    const observed = quantity(value);
    if (cells.length !== 2 || missing(id) || id !== id.trim() || id.length > 200 || observed === null) {
      return error("第 " + (index + 1) + " 行格式错误。需要无首尾空格的标识和有限十进制数，以制表符分隔。");
    }
    if (!local.has(id)) local.set(id, []);
    local.get(id).push({ line:index + 1, observed });
  }
  const items = [];
  rows.forEach((values, index) => {
    const key = values[dimension];
    const source = { index, values };
    if (missing(key)) items.push({ cells:["（空）", "台账缺少标识", display(values[measure]), "—", "—", "—"], source:[source] });
    else {
      if (!remote.has(key)) remote.set(key, []);
      remote.get(key).push(source);
    }
  });
  let compared = 0, gain = 0n, loss = 0n, excluded = items.length;
  for (const key of new Set([...remote.keys(), ...local.keys()])) {
    const source = remote.get(key) || [];
    const observed = local.get(key) || [];
    const ledger = source.map(({ values }) => quantity(values[measure]));
    const active = !ledger.includes(null) && ledger.length && (combine || ledger.length === 1);
    const actual = observed.length && (combine || observed.length === 1);
    const a = active ? sum(ledger) : null;
    const b = actual ? sum(observed.map(item => item.observed)) : null;
    let status, magnitude = -1n, delta = "—";
    if (!combine && (source.length > 1 || observed.length > 1)) status = "重复标识，请核实";
    else if (!source.length) status = "仅实测表";
    else if (!observed.length) status = "仅台账";
    else if (a === null) status = "台账缺少数值";
    else {
      const difference = b - a;
      compared++;
      if (difference > 0n) gain += difference;
      else loss -= difference;
      magnitude = difference < 0n ? -difference : difference;
      status = magnitude > limit ? "超出容差" : "容差内";
      if (status === "容差内" && differences) continue;
      delta = decimal(difference);
    }
    if (magnitude < 0n) excluded++;
    items.push({ cells:[key, status, a === null ? "—" : decimal(a), b === null ? "—" : decimal(b),
      delta, observed.map(item => item.line).join("、") || "—"], source, magnitude });
  }
  if (varianceOrder) items.sort((a,b) => {
    const x = a.magnitude ?? -1n, y = b.magnitude ?? -1n;
    return x === y ? 0 : x > y ? -1 : 1;
  });
  const totals = { compared, excluded, gain:decimal(gain), loss:decimal(loss), net:decimal(gain-loss) };
  return { headers:[columns[dimension].title,"核对状态",columns[measure].title,"实测","实测减台账","实测行号"], items, totals };
}
