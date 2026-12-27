/** 只允许可直观编辑的标量。组件由应用映射，模板和文件均不能指定脚本、组件、默认值、权限或页面路径。 */
export const scalarTypes = Object.freeze({
  String: { title: "文本", control: "ElInput", example: "示例" },
  Number: { title: "数字", control: "ElInputNumber", example: "0" },
  Date: { title: "日期", control: "ElDatePicker", example: "2026-12-26" },
  Boolean: { title: "是非", control: "ElSwitch", example: "是" },
});
const system = new Set(["objectId", "company", "organization", "createdAt", "updatedAt", "ACL", "sessionToken", "password", "authData", "prototype", "constructor", "operation"]);

/** @param {string} [key] 标识。 @param {string} [label] 中文名。 @param {string} [type] 标量类型。 @returns {object} 全新的可编辑字段，默认显示并可筛选。 */
export function draftField(key = "", label = "", type = "String") {
  return { key, label, type, show: true, search: true };
}

/** 内置样例只提供模型。新建前需本人检查确认，不写任何样例业务数据。 */
export const starters = [
  { name: "物料台账", key: "MaterialLedger", fields: [
    draftField("name", "名称"), draftField("status", "状态"), draftField("stock", "库存", "Number"), draftField("updatedOn", "更新日期", "Date"),
  ] },
  { name: "服务工单", key: "ServiceTicket", fields: [
    draftField("subject", "工单主题"), draftField("priority", "优先级"), draftField("dueAt", "截止日期", "Date"), draftField("resolved", "已解决", "Boolean"),
  ] },
  { name: "客户跟进", key: "FollowUp", fields: [
    draftField("account", "客户简称"), draftField("stage", "阶段"), draftField("nextVisit", "下次跟进", "Date"), draftField("estimate", "预估金额", "Number"),
  ] },
];

/**
 * 从当前企业页面已加载的模型中仅复制标量结构，忽略系统列、关系、控件参数和默认值。
 * @param {object[]} fields 表格管理页的字段描述。 @returns {object[]} 不含数据和标识符的草稿。无可复制字段或数量超限时抛错。
 */
export function cloneColumns(fields) {
  const result = [];
  for (const { formState, optionState } of fields) {
    const { fieldName, fieldType } = formState;
    if (system.has(fieldName) || !Object.hasOwn(scalarTypes, fieldType)) continue;
    result.push({
      ...draftField(fieldName, optionState.chineseName || fieldName, fieldType),
      show: !!optionState.isTable, search: !!optionState.isFilter,
    });
  }
  if (!result.length || result.length > 32) throw new Error("请选择包含 1 至 32 个可复制标量字段的表");
  return result;
}

/**
 * 批量录入制表符隔开的字段说明，拒绝多余列和未知类型。格式错误时整批不采纳。
 * @param {string} source 只粘贴字段定义，一行对应一个字段。 @returns {object[]} 简单标量配置，无外部请求。
 */
export function parseColumns(source) {
  const lines = source.trim().split(/\r?\n/);
  if (lines.length > 32 || source.length > 8000) throw new Error("每次最多导入 32 行、8000 字符");
  return lines.map((line, index) => {
    const [key, label, type, ...extra] = line.split("\t").map((value) => value.trim());
    const match = Object.keys(scalarTypes).find((name) => name === type || scalarTypes[name].title === type);
    if (!key || !label || !match || extra.length) throw new Error(`第 ${index + 1} 行需要标识、中文名和类型三列`);
    return draftField(key, label, match);
  });
}

/**
 * 复用结构文件时只取允许字段，不接受任意组件、路由、权限或租户设置。
 * @param {string} text 本地 UTF-8 JSON，最多 32 KiB。 @returns {object[]} 无引用共享的字段。格式错误抛出。
 */
export function readBlueprint(text) {
  if (text.length > 32768) throw new Error("文件过大");
  const parsed = JSON.parse(text);
  if (parsed?.format !== "admin-fields-v1" || !Array.isArray(parsed.fields) || !parsed.fields.length || parsed.fields.length > 32) {
    throw new Error("请选择从本系统导出的字段草稿");
  }
  return parsed.fields.map((input) => {
    const { key, label, type, search, show } = input || {};
    if (typeof key !== "string" || key.length > 48 || typeof label !== "string" || label.length > 36 ||
      !Object.hasOwn(scalarTypes, type) || typeof search !== "boolean" || typeof show !== "boolean") throw new Error("存在格式不正确的字段");
    return { key, label, type, search, show };
  });
}

/** @param {object[]} fields 已通过预检的字段。 @returns {object[]} 转成已有元数据与物理表共用的定义，不含任意脚本或受保护键。 */
export function toDefinitions(fields) {
  return fields.map(({ key, label, type, show, search }) => {
    if (!Object.hasOwn(scalarTypes, type) || system.has(key) || !/^[A-Za-z][A-Za-z0-9_]{0,47}$/.test(key)) throw new Error("不支持该字段");
    return {
      fieldName: key, type,
      fieldOption: { chineseName: label.trim(), required: false, isTable: show, isFilter: search, editComponent: scalarTypes[type].control, componentOption: {} },
    };
  });
}
