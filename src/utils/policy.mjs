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
  ["either", "两列至少填一项"], ["whenTrue", "另一列为是时必填"], ["same", "两列应一致"], ["pairUnique", "两列组合不重复"],
  ["code", "编码格式", ["String"]], ["plainText", "排除控制与格式字符", ["String"]], ["monthEnd", "只允许月末（UTC）", ["Date"]],
];
export const linkedRules = new Set(["requiredWith", "exclusive", "different", "ceiling", "same", "either", "whenTrue", "pairUnique"]);
/** @param {object} rule 已编辑规则。 @param {Array<object>} columns 本表可用列。 @returns {object[]} 列比较只能用同类型且不同的列。 */
export function related(rule, columns) {
  const type = columns.find((col) => col.key === rule.key)?.type;
  return columns.filter((col) => col.key !== rule.key && (rule.kind !== "whenTrue" || col.type === "Boolean") && (!["different","ceiling","same"].includes(rule.kind) || col.type === type));
}
/** @param {object} rule 当前编辑行。 @param {object[]} columns 仅可见标量。 @param {boolean} extended 关联规则。 @param {boolean} [business] 二元查重等业务规则。 @returns {Array} 不提供与当前类型及可关联列矛盾的规则。 */
export function allowedRules(rule, columns, extended, business = false) {
  const type = columns.find((col) => col.key === rule.key)?.type;
  return ruleChoices.filter(([id, , types], index) => (extended || index < 6) && (business || index < 13) && (!types || types.includes(type)) &&
    (!linkedRules.has(id) || related({ key: rule.key, kind: id }, columns).length));
}

/**
 * @param {object[]} rules 尚未提交的企业规则，按编辑顺序。 @returns {string[]} 可定位到行号的冲突提示。
 * 仅读取草稿，不推断实际业务行，也不阻止恢复旧版规则。
 */
export function conflicts(rules) {
  const warnings = [];
  const sameKey = (a, b) => a.key === b.key;
  for (const [i,a] of rules.entries()) {
    for (const [j,b] of rules.entries()) {
      if (j <= i) continue;
      const ids = "第 " + (i + 1) + "、" + (j + 1) + " 条";
      const pair = (one,two) => (a.kind === one && b.kind === two) || (a.kind === two && b.kind === one);
      if (sameKey(a,b) && a.kind === b.kind) warnings.push(ids + "重复配置同一种检查");
      else if (pair("pairUnique","pairUnique")) warnings.push(ids + "超过每表一组的组合查重限制");
      if (pair("different","same") && ((sameKey(a,b) && a.value && a.value === b.value) || (a.key === b.value && b.key === a.value))) {
        warnings.push(ids + "要求两列同时相同和不同");
      }
      if (pair("exclusive","requiredWith")) {
        const required = a.kind === "requiredWith" ? a : b;
        const forbid = a.kind === "exclusive" ? a : b;
        if (required.value && new Set([required.key, required.value]).size === 2 &&
            [required.key, required.value].every(key => [forbid.key, forbid.value].includes(key))) {
          warnings.push(ids + "使 " + required.value + " 无法填值");
        }
      }
      if (sameKey(a,b) && pair("oneOf","prefix")) {
        const prefix = (a.kind === "prefix" ? a : b).value?.trim();
        const values = (a.kind === "oneOf" ? a : b).value?.split("|").map(v => v.trim()).filter(Boolean);
        if (prefix && values?.length && !values.some(v => v.startsWith(prefix))) warnings.push(ids + "没有允许值符合指定开头");
      }
    }
  }
  return warnings;
}
