import { display, missing } from "./analysis.mjs";

/**
 * 将两列电子表格粘贴内容与已授权行按唯一文本标识核对，不联网、不写回。
 * @param {object} input 包括本次显示行、字段、业务键、数量列、粘贴文本和差额容差。
 * @returns {{headers:string[],items:object[],hint?:string}} 两侧缺项、重复与数量差异。格式错误时拒绝整批。
 */
export function reconcile({ rows, columns, dimension, measure, pasted, tolerance, differences }) {
  const error = (hint) => ({ headers: [], items: [], hint });
  if (columns[dimension]?.type !== "String" || columns[measure]?.type !== "Number") {
    return error("请先在视图显示一列文本标识和一列数值。");
  }
  if (!pasted.trim()) return error("从电子表格粘贴标识和实测数两列，不包含表头。");
  const lines = pasted.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  if (lines.length > 500 || pasted.length > 32768) return error("粘贴内容超过 500 行或 32768 个字符。");
  if (!/^\d+(?:\.\d+)?$/.test(tolerance) || !Number.isFinite(Number(tolerance))) return error("请填写非负容差。");
  const local = new Map();
  const remote = new Map();
  for (const [index, line] of lines.entries()) {
    const cells = line.split("\t");
    const [id, value] = cells;
    if (cells.length !== 2 || missing(id) || id !== id.trim() || id.length > 200 ||
      !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value.trim()) || !Number.isFinite(Number(value))) {
      return error(`第 ${index + 1} 行格式错误。需要无首尾空格的标识和十进制数，以制表符分隔。`);
    }
    if (!local.has(id)) local.set(id, []);
    local.get(id).push(Number(value));
  }
  const items = [];
  rows.forEach((values, index) => {
    const key = values[dimension];
    const source = { index, values };
    if (missing(key)) items.push({ cells: ["（空）", "台账缺少标识", display(values[measure]), "—", "—"], source: [source] });
    else {
      if (!remote.has(key)) remote.set(key, []);
      remote.get(key).push(source);
    }
  });
  for (const key of new Set([...remote.keys(), ...local.keys()])) {
    const source = remote.get(key) || [];
    const observed = local.get(key) || [];
    const ledger = source[0]?.values[measure];
    let status;
    let delta = "—";
    if (source.length > 1 || observed.length > 1) status = "重复标识，请核实";
    else if (!source.length) status = "仅实测表";
    else if (!observed.length) status = "仅台账";
    else if (missing(ledger)) status = "台账缺少数值";
    else {
      delta = observed[0] - ledger;
      if (!Number.isFinite(delta)) return error("差额超过数值范围，请检查数据。");
      const wiggle = Number.EPSILON * Math.max(Math.abs(delta), Number(tolerance));
      status = Math.abs(delta) - Number(tolerance) > wiggle ? "超出容差" : "容差内";
      if (status === "容差内" && differences) continue;
      delta = Number(delta.toPrecision(14));
    }
    items.push({ cells: [key, status, source.length === 1 ? display(ledger) : "—",
      observed.length === 1 ? display(observed[0]) : "—", delta], source });
  }
  return { headers: [columns[dimension].title, "核对状态", columns[measure].title, "实测", "实测减台账"], items };
}
