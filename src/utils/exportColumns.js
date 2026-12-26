import { data_dict } from "@/utils/dataDict";

/**
 * 从页面实际显示的字段中生成可供 CSV 导出的列，保持表格顺序和字段标识一致。
 * @param {Array<{key?: string, dataIndex?: string, title?: string}>} tableColumns 当前表格列定义。
 * @param {Record<string, object>} fields Schema 字段定义。
 * @returns {Array<{key: string, dataIndex: string, title: string}>} 去除操作列、非 Schema 列、无效及重复字段后的列。
 */
export const getExportColumns = (tableColumns, fields) => {
  const keys = new Set();
  const columns = [];
  for (const column of tableColumns || []) {
    const key = column?.key || column?.dataIndex;
    if (!key || key === "operation" || keys.has(key) ||
        !Object.prototype.hasOwnProperty.call(fields || {}, key)) continue;
    keys.add(key);
    columns.push({ ...column, key, dataIndex: key, title: column.title || fields[key]?.chineseName || key });
  }
  return columns;
};

/**
 * 选择当前确认的导出列，保持预览表格顺序，拒绝未在表格中的字段名。
 * @param {Array<{key: string}>} columns 可导出列。
 * @param {string[]} selectedKeys 用户选择的字段键。
 * @returns {Array<{key: string}>} 实际导出列。
 */
export const selectExportColumns = (columns, selectedKeys) => {
  const selected = new Set(selectedKeys);
  return columns.filter((column) => selected.has(column.key));
};

/**
 * 将勾选的数据行和字段格式化为 CSV 标题与行，确保预览和文件使用同一列定义。
 * @param {Array<Record<string, unknown>>} rows 用户确认的记录列表。
 * @param {Array<{key: string, title: string}>} columns 用户确认的导出列。
 * @param {Record<string, object>} fields Schema 字段定义。
 * @returns {{columns: string[], columnData: unknown[][]}} CSV 标题及行数据。
 */
export const generateExportData = (rows, columns, fields) => ({
  columns: columns.map((column) => column.title),
  columnData: rows.map((row) => columns.map((column) => data_dict(column, row, fields))),
});

/**
 * 根据用户明确选择的导出范围加载记录；当前显示页不会触发额外的数据查询。
 * @param {"page"|"all"} scope 导出范围，默认由调用者明确提供。
 * @param {Array<Record<string, unknown>>} pageRows 当前列表已经展示的记录。
 * @param {() => Promise<Array<Record<string, unknown>>>} fetchAll 全部授权记录的加载函数。
 * @returns {Promise<Array<Record<string, unknown>>>} 独立数组；未知范围抛出错误，不回退到全量。
 */
export const loadExportRows = async (scope, pageRows, fetchAll) => {
  if (scope === "page") return [...pageRows];
  if (scope === "all") return [...await fetchAll()];
  throw new Error("无效的导出范围。");
};

/**
 * 过滤表格发出的选择事件，防止范围变化时仍保留旧记录。
 * @param {Array<{objectId?: string}>} rows 当前选择。
 * @param {Array<{objectId?: string}>} available 当前范围内的记录。
 * @returns {Array<object>} 当前范围内去重后的真实记录。
 */
export const selectExportRows = (rows, available) => {
  const selected = new Set(rows.map((row) => row?.objectId).filter(Boolean));
  return available.filter((row) => selected.delete(row?.objectId));
};
