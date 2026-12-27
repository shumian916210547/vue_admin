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
  if (typeof text !== "string" || new TextEncoder().encode(text).byteLength > 32768) throw new Error("文件过大");
  const parsed = JSON.parse(text);
  if (parsed?.format !== "admin-fields-v1" || !Array.isArray(parsed.fields) || !parsed.fields.length || parsed.fields.length > 32) {
    throw new Error("请选择从本系统导出的字段草稿");
  }
  return parsed.fields.map((input) => {
    const { key, label, type, search, show } = input || {};
    if (typeof key !== "string" || key.length > 48 || typeof label !== "string" || label.length > 36 ||
      typeof type !== "string" || !Object.hasOwn(scalarTypes, type) || typeof search !== "boolean" || typeof show !== "boolean") throw new Error("存在格式不正确的字段");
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

/**
 * @param {string} text 只粘贴电子表格第一行，列间制表符。@param {object[]} fields 已有字段。
 * @returns {object[]} 本地草稿，中文等非标识用可编辑顺序键。只接受一行、拒绝空列和重复标题，不推断数据类型。
 */
export function fromHeader(text, fields) {
  const labels = text.replace(/\r?\n$/, "").split("\t").map((value) => value.trim());
  if (/[\r\n]/.test(text.replace(/\r?\n$/, "")) || labels.length > 32 || labels.some((label) => !label || label.length > 36) ||
      new Set(labels.map((label) => label.toLowerCase())).size !== labels.length) throw new Error("仅粘贴一行表头，最多 32 列，标题须为 1 至 36 字且不重复");
  const keys = new Set([...fields.map((item) => item.key), ...system, ...labels].map((value) => value.toLowerCase()));
  let next = 1;
  return labels.map((label) => {
    let key = label;
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(key) || [...system].some((name) => name.toLowerCase() === key.toLowerCase())) {
      do { key = "field" + next++; } while (keys.has(key.toLowerCase()));
    }
    return draftField(key, label);
  });
}

/**
 * @param {object[]} fields 既有草稿。@param {object[]} source 来自模板、表头或制表符定义的标量字段。
 * @returns {object[]} 新增默认勾选，同键冲突默认保留原字段。不能用模糊或重复的键推断对应关系。
 */
export function compareColumns(fields, source) {
  for (const list of [fields, source]) {
    if (list.some((item) => !item.key.trim()) || new Set(list.map((item) => item.key.toLowerCase())).size !== list.length) {
      throw new Error("请先补全字段标识并消除重复");
    }
  }
  return source.map((candidate) => {
    const index = fields.findIndex((row) => row.key.toLowerCase() === candidate.key.toLowerCase());
    const original = fields[index];
    const same = original && ["key", "type", "show", "search", "label"].every((key) => original[key] === candidate[key]);
    return { candidate: { ...candidate }, original, index, same: Boolean(same), picked: index < 0 };
  });
}

/** @param {object[]} fields 当前草稿。@param {object[]} plan 未修改原字段的本次预览。@returns {object[]} 合并副本。超过容量或未选变更时整批拒绝。 */
export function mergeColumns(fields, plan) {
  const result = fields.map((item) => ({ ...item }));
  const picked = plan.filter((row) => row.picked && !row.same);
  if (!picked.length) throw new Error("请选择需要新增或覆盖的字段");
  for (const row of picked) {
    if (row.index < 0) result.push({ ...row.candidate });
    else result[row.index] = { ...row.candidate };
  }
  if (result.length > 32) throw new Error("合并后超过 32 列，请减少勾选");
  return result;
}

/** @param {object[]} fields 当前字段。@param {number[]} selected 选中的原始序号。@param {string} mode 置前、置后或三种展示预设。@returns {object[]} 保持组内相对顺序的新副本。非法模式或全部隐藏时拒绝。 */
export function arrange(fields, selected, mode) {
  const picked = new Set(selected);
  if (!picked.size || !["start", "end", "both", "show", "hidden"].includes(mode)) throw new Error("请选择字段与操作");
  const rows = fields.map((item, index) => ({ item: { ...item }, on: picked.has(index) }));
  if (["start", "end"].includes(mode)) rows.sort((a, b) => (Number(b.on) - Number(a.on)) * (mode === "start" ? 1 : -1));
  else for (const { item, on } of rows) if (on) {
    item.show = mode !== "hidden";
    item.search = mode === "both";
  }
  if (!rows.some(({ item }) => item.show)) throw new Error("至少保留一个展示字段");
  return rows.map(({ item }) => item);
}
