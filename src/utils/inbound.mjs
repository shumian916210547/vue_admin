import { decimal, quantity } from "./quantity.mjs";

/**
 * @param {string} text 去掉首尾空白的原文。 @param {string} mode 百分数或括号负数。
 * @returns {string|null|undefined} 符合格式且可精确读回的十进制文本，错误返回 null，无标记保留原值。
 * 不猜货币、分隔符和小数点。服务端预检仍有最终决定权。
 */
export function accounting(text, mode) {
  const percentage = mode === "percent";
  if (percentage ? !text.includes("%") : !/[()]/.test(text)) return undefined;
  if (text.length > 512) return null;
  const match = (percentage ? /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))%$/ : /^\((\d+(?:\.\d+)?)\)$/).exec(text);
  if (!match) return null;
  const raw = quantity(match[1]);
  if (raw === null || (percentage && raw % 100n !== 0n)) return null;
  const result = percentage ? raw / 100n : -raw;
  const label = decimal(result);
  const value = Number(label);
  return Math.abs(value) <= Number.MAX_SAFE_INTEGER && quantity(value) === result ? label : null;
}

/**
 * @param {object[]} rows 按原行号排列的草稿。 @param {number} column 已映射列号。
 * @returns {object} 仅统计本批有效行。空格按入账前去边界空白后的值分组，保持大小写和源行号。
 */
export function profile(rows, column) {
  const labels = new Map();
  const gaps = [], padded = [], long = [];
  let count = 0;
  for (const row of rows) {
    const cell = row.values[column];
    if (row.held || typeof cell !== "string") continue;
    count++;
    const value = cell.trim();
    if (cell.length > 512) long.push(row.line);
    if (cell !== value) padded.push(row.line);
    if (!value) gaps.push(row.line);
    else {
      if (!labels.has(value)) labels.set(value, []);
      labels.get(value).push(row.line);
    }
  }
  const repeats = [...labels.values()].filter(lines => lines.length > 1);
  return { count, distinct: labels.size, gaps, padded, long, repeats };
}

/**
 * @param {string[]} keys 字段标识。 @param {string[]} headers 源列名。 @param {object[]} columns 目标元数据。
 * @returns {string[]} 提示重复映射及尚未映射的必填字段，不更改草稿或自动猜测。
 */
export function mappingNotes(keys, headers, columns) {
  const notes = [];
  for (const item of columns) {
    const names = headers.filter((_, i) => keys[i] === item.key);
    if (item.required && !names.length) notes.push("必填字段未映射 · " + item.label);
    if (names.length > 1) notes.push("重复映射到" + item.label + " · " + names.join("、"));
  }
  return notes;
}
