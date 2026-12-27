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
      !Array.isArray(data.fields) || !data.fields.length || data.fields.length > 12 ||
      !Array.isArray(data.rules) || !data.rules.length || data.rules.length > 12 ||
      !data.fields.every((f) => exact(f, ["key", "type"]) && typeof f.key === "string" &&
        /^[A-Za-z][A-Za-z0-9_]{0,127}$/.test(f.key) && ["Number", "String", "Date", "Boolean"].includes(f.type)) ||
      !data.rules.every((r) => exact(r, ["key", "kind", "value"]) && typeof r.value === "string" && r.value.length <= 160 &&
        ["min", "max", "length", "unique", "oneOf", "required"].includes(r.kind) && data.fields.some((f) => f.key === r.key)) ||
      new Set(data.fields.map((f) => f.key)).size !== data.fields.length) throw new Error("请使用有效的质量规则包，禁止额外属性");
  return data;
}
