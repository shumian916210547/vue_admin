import { accounting } from "./inbound.mjs";

/**
 * @param {string} text 按源格输入的日期，接受年在前的同分隔符写法或中文年月日。
 * @returns {string|null} 只接受真实日历日期，月日在前、含时间或时区的输入不猜测。
 */
function day(text) {
  if (/^\d{8}$/.test(text)) text = text.slice(0, 4) + "-" + text.slice(4, 6) + "-" + text.slice(6);
  const m = /^(\d{4})([-/.])(\d{1,2})\2(\d{1,2})$/.exec(text) || /^(\d{4})(年)(\d{1,2})月(\d{1,2})日$/.exec(text);
  if (!m) return null;
  const iso = [m[1], m[3].padStart(2, "0"), m[4].padStart(2, "0")].join("-");
  const date = new Date(iso + "T00:00:00.000Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === iso ? iso : null;
}

/**
 * @param {string} source 粘贴的两列对照表，每行一对，最多 50 项。
 * @returns {Map|null} 同一源值只能出现一次，保留字面匹配，不串联替换。
 */
function dictionary(source) {
  if (!source.trim() || source.length > 8192) return null;
  const lines = source.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  if (lines.length > 50) return null;
  const table = new Map();
  for (const line of lines) {
    const pair = line.split("\t");
    if (pair.length !== 2 || table.has(pair[0]) || pair.some((s) => !s.trim() || s.length > 512 || s.includes("\0"))) return null;
    table.set(pair[0], pair[1]);
  }
  return table;
}

/**
 * @param {object[]} rows 最多 20 行的原稿副本。 @param {number[]} fields 当前已映射源列号。
 * @param {object} plan 指定动作和源列。返回操作可用于一次撤销，未经确认不改变原始值。
 * @returns {object} 将改变的单元格或暂缓行、需人核对的原行、阻止应用的配置错误。只比较已映射列。
 */
export function prepare(rows, fields, { mode, column, source = "", other, delimiter, width }) {
  const edits = [], warnings = [];
  const invalid = (error) => ({ edits: [], warnings: [], error });
  if (!fields.includes(column)) return invalid("请先映射列");
  const table = mode === "map" ? dictionary(source) : null;
  if (mode === "map" && !table) return invalid("请粘贴 1 到 50 行原值和目标值，用制表符分列，两列都需有值，原值不可重复");
  if (mode === "split" && (!fields.includes(other) || other === column || !delimiter || delimiter.length > 8)) {
    return invalid("请选择另一已映射列和 1 到 8 字的分隔符");
  }
  if (mode === "join" && (!fields.includes(other) || other === column || typeof delimiter !== "string" || delimiter.length > 8)) {
    return invalid("请选择另一已映射列和最多 8 字的连接符");
  }
  if (mode === "pad" && (!Number.isInteger(width) || width < 2 || width > 64)) {
    return invalid("编码宽度请填 2 到 64 的整数");
  }
  let carry = null;
  const seen = new Map();
  for (const [index, row] of rows.entries()) {
    if (row.held) { carry = null; continue; }
    const before = row.values[column];
    const text = before.trim();
    if (mode === "repeat") {
      const mapped = fields.map((i) => row.values[i]);
      if (mapped.every((s) => !s.trim())) { warnings.push(row.line); continue; }
      const key = JSON.stringify(mapped);
      if (seen.has(key)) edits.push({ index, held: true, first: seen.get(key) });
      else seen.set(key, row.line);
      continue;
    }
    let after;
    if (mode === "carry") {
      if (text) { carry = before; continue; }
      if (fields.every((i) => !row.values[i].trim())) { carry = null; warnings.push(row.line); continue; }
      after = carry;
    } else if (mode === "join") {
      const suffix = row.values[other];
      if (!text || !suffix.trim()) { warnings.push(row.line); continue; }
      after = before + delimiter + suffix;
    } else if (!text) continue;
    else if (mode === "pad") after = /^\d+$/.test(before) && before.length <= width ? before.padStart(width, "0") : null;
    else if (mode === "ascii") {
      after = before.replace(/[\uFF01-\uFF5E]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 65248)).replaceAll("\u3000", " ");
    } else if (mode === "percent" || mode === "negative") {
      after = accounting(text, mode);
      if (after === undefined) continue;
    }
    else if (mode === "map") after = table.get(before);
    else if (mode === "date") after = day(text);
    else if (mode === "grouped") {
      if (!text.includes(",")) continue;
      after = /^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(text) ? text.replaceAll(",", "") : null;
    } else if (mode === "split") {
      const parts = before.split(delimiter);
      if (row.values[other] !== "" || parts.length !== 2 || parts.some((s) => !s.trim() || s.length > 512)) {
        warnings.push(row.line);
        continue;
      }
      after = parts[0];
      edits.push({ index, column: other, value: parts[1], before: "" });
    } else return invalid("请指定整理方式");
    if (after == null || after.length > 512) warnings.push(row.line);
    else if (after !== before) edits.push({ index, column, value: after, before });
  }
  return { edits, warnings, error: "" };
}
