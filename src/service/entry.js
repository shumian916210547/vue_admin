import { deepClone } from "@/utils/utils";

/**
 * @param {string} key 字段名。
 * @param {object} field 规范化字段配置。
 * @returns {boolean} 仅允许普通、可写的表格标量沿用，排除指针、关联选项、密码、唯一值及平台字段。
 */
export function reusable(key, field) {
  if (/^(objectId|createdAt|updatedAt|company|organization|ACL|id)$/i.test(key) ||
      /password|token|secret|credential|密码|密钥|口令/i.test(key + field.chineseName)) return false;
  return !!field.isTable && !field.isPointer && !field.isSole && !field.unique && !field.componentOption?.disabled &&
    !field.componentOption?.selectTable &&
    ({ String: "ElInput", Number: "ElInputNumber", Boolean: "ElSwitch", Date: "ElDatePicker" })[field.type] === field.editComponent;
}

/**
 * @param {object} fields 已配置的表单字段。
 * @param {object} values 本次数据。
 * @param {string[]} keys 操作员选择的字段。
 * @returns {object} 仅复制类型正确的非空标量，不复制表单引用。Date 可来自已编码业务行。
 */
export function transfer(fields, values, keys) {
  const result = {};
  for (const key of keys) {
    if (!Object.hasOwn(fields, key) || !reusable(key, fields[key])) continue;
    const type = fields[key].type;
    const value = values[key];
    if (type === "Date") {
      const date = value?.__type === "Date" ? value.iso : value;
      if ((date instanceof Date || typeof date === "string") && Number.isFinite(new Date(date).getTime())) result[key] = new Date(date);
    } else if ((type === "String" && typeof value === "string" && value.trim()) ||
               (type === "Number" && Number.isFinite(value)) || (type === "Boolean" && typeof value === "boolean")) {
      result[key] = value;
    }
  }
  return result;
}

/**
 * @param {object} field 编辑配置。
 * @param {unknown} value 草稿或原字段值。
 * @returns {unknown} 送交表单编码器的值。单文件仅提交 URL，清空数值时显式提交 null。
 */
export function writable(field, value) {
  if (field.editComponent === "ElUpload" && field.componentOption?.maxLength === 1) return value?.[0]?.url || "";
  return value === undefined && field.type === "Number" ? null : deepClone(value);
}

/**
 * @param {object} field 编辑配置。
 * @param {unknown} value 原始表单值。
 * @returns {string|undefined} 比较保存语义，避免上传临时标识、日期表现类型导致伪差异。
 */
function fingerprint(field, value) {
  if (field.type === "Date" && value && Number.isFinite(new Date(value).getTime())) return new Date(value).toISOString();
  if (field.type === "Pointer" && !value) return "";
  return JSON.stringify(writable(field, value));
}

/**
 * @param {object} fields 表单配置。
 * @param {string[]} keys 可编辑字段名。
 * @param {object} base 打开时的状态。
 * @param {object} mine 本地草稿。
 * @param {object|null} [remote] 同一行最新状态。
 * @returns {object[]} 按表单顺序列出本地和远端差异。两端同改成相同值无需裁决。
 */
export function differences(fields, keys, base, mine, remote = null) {
  const result = [];
  for (const key of keys) {
    const initial = fingerprint(fields[key], base[key]);
    const local = fingerprint(fields[key], mine[key]);
    const server = remote ? fingerprint(fields[key], remote[key]) : initial;
    if (initial === local && initial === server) continue;
    result.push({ key, local: initial !== local, changed: initial !== server, conflict: initial !== local && initial !== server && local !== server });
  }
  return result;
}
