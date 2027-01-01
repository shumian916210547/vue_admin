import moment from "moment";

/**
 * 将 Schema 字段格式化为列表、预览和 CSV 共用的可读值，保留数值零并兼容空数组和 Parse Date。
 * @param {{key: string}} column 必填，字段列标识。
 * @param {Record<string, unknown>} record 必填，原始记录，不会修改。
 * @param {Record<string, {type?: string, isPointer?: boolean}>} fields 必填，Schema 字段定义。
 * @returns {string | number | boolean} 可展示/导出的值；未设置或无效日期返回空字符串，不伪造当前时间。
 */
export const data_dict = (column, record, fields) => {
  const field = fields?.[column.key];
  const value = record?.[column.key];
  if (value === null || value === undefined || value === "") return "";
  switch (field?.type) {
    case "Object": return JSON.stringify(value, null, 2);
    case "Array": return Array.isArray(value)
      ? value.map((item) => field.isPointer ? item?.name || item?.objectId || "" : item).join(",")
      : "";
    case "Date": {
      const raw = value?.__type === "Date" ? value.iso : value;
      // Moment 把 undefined、空数组及空对象视为当前时刻，禁止用它们生成台账日期。
      if (!(raw instanceof Date) && !Number.isFinite(raw) && typeof raw !== "string") return "";
      const date = typeof raw === "string" ? moment(raw, moment.ISO_8601, true) : moment(raw);
      return date.isValid() ? date.format("YYYY-MM-DD HH:mm:ss") : "";
    }
    case "Pointer": return value?.name || value?.objectId || (typeof value === "string" ? value : "");
    case "Boolean": return value ? "是" : "否";
    default: return value;
  }
};
