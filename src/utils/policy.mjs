/**
 * @param {string} text 本地文件内容，最多 32 KiB。 @returns {object} 仅允许本系统导出的基本结构，服务端还会做类型、语义和权限复核。
 * @throws {Error} 结构错误时不发送任何文件内容。
 */
export function parsePolicy(text) {
  const exact = (row, keys) => row && typeof row === "object" && !Array.isArray(row) &&
    Object.keys(row).length === keys.length && keys.every((key) => Object.hasOwn(row, key));
  let data;
  try { data = JSON.parse(text); }
  catch { throw new Error("请使用有效的 JSON 文件"); }
  if (!exact(data, ["format", "fields", "rules"]) || data.format !== "admin-quality-v1" ||
      !Array.isArray(data.fields) || !data.fields.length || data.fields.length > 24 ||
      !Array.isArray(data.rules) || !data.rules.length || data.rules.length > 12 ||
      !data.fields.every((f) => exact(f, ["key", "type"]) && typeof f.key === "string" &&
        /^[A-Za-z][A-Za-z0-9_]{0,127}$/.test(f.key) && ["Number", "String", "Date", "Boolean"].includes(f.type)) ||
      !data.rules.every((r) => exact(r, ["key", "kind", "value"]) && typeof r.value === "string" && r.value.length <= 160 &&
        ruleChoices.some(([key]) => key === r.kind) &&
        (!linkedRules.has(r.kind) || data.fields.some((f) => f.key === r.value && f.key !== r.key)) && data.fields.some((f) => f.key === r.key)) ||
      new Set(data.fields.map((f) => f.key)).size !== data.fields.length) throw new Error("请使用有效的质量规则包，禁止额外属性");
  return data;
}

/** 固定方式、中文说明及可用物理类型。前六项兼容未公布 extendedRules 的旧版 API。 */
export const ruleChoices = [
  ["required", "必填"], ["unique", "不重复"], ["min", "数值最小值", ["Number"]],
  ["max", "数值最大值", ["Number"]], ["length", "文本最长字符数", ["String"]], ["oneOf", "文本允许值", ["String"]],
  ["requiredWith", "另一列有值时必填"], ["exclusive", "与另一列互斥"],
  ["different", "不得与另一列相同"], ["ceiling", "不得大于或晚于另一列", ["Number", "Date"]],
  ["step", "整包或步长倍数", ["Number"]], ["prefix", "指定开头", ["String"]], ["weekday", "只允许周一至周五（UTC）", ["Date"]],
];
export const linkedRules = new Set(["requiredWith", "exclusive", "different", "ceiling"]);
/** @param {object} rule 已编辑规则。 @param {Array<object>} columns 本表可用列。 @returns {object[]} 列比较只能用同类型且不同的列。 */
export function related(rule, columns) {
  const type = columns.find((col) => col.key === rule.key)?.type;
  return columns.filter((col) => col.key !== rule.key && (!["different","ceiling"].includes(rule.kind) || col.type === type));
}
/** @param {object} rule 当前编辑行。 @param {object[]} columns 仅可见标量。 @param {boolean} extended 新 API 能力。 @returns {Array} 不提供与当前类型及可关联列矛盾的规则。 */
export function allowedRules(rule, columns, extended) {
  const type = columns.find((col) => col.key === rule.key)?.type;
  return ruleChoices.filter(([id, , types], index) => (extended || index < 6) && (!types || types.includes(type)) &&
    (!linkedRules.has(id) || related({ key: rule.key, kind: id }, columns).length));
}
