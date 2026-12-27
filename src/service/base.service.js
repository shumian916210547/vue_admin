import { request } from "./api-client";
import Parse from "@/service/parse-client";
import { Capture, FindList, handleParseError } from "@/service/service.config";
import { ElNotification } from "element-plus";

/* 搜索数据的方法 */
/**
 * 根据 Schema 字段类型选择 Parse 查询方法；未知字段类型回退为精确匹配以避免筛选页抛出运行时异常。
 * @param {{type?: string} | undefined} field 当前筛选字段的 Schema 配置，可为空。
 * @returns {"equalTo" | "containedIn" | "contains"} Parse Query 可调用的方法名。
 */
const matchMethod = (field) => {
  const method = {
    Pointer: "equalTo",
    Array: "containedIn",
    String: "contains",
    Boolean: "equalTo",
  };
  return method[field?.type] || "equalTo";
};

/**
 * 判断筛选值是否应发送给 BFF；保留 false 与 0 这两类合法业务筛选值。
 * @param {unknown} value 表单或查询状态中的筛选值。
 * @returns {boolean} 值不是 undefined、null 或空字符串时返回 true。
 */
const hasFilterValue = (value) =>
  value !== undefined && value !== null && value !== "" &&
  (!Array.isArray(value) || value.length > 0);

/**
 * 按 BFF 每页 500 条上限完整读取选项/导出数据，保留 false、0 筛选；授权始终由服务端执行。
 * @param {string} className 必填，Parse 类名。
 * @param {Record<string, unknown>} [where] 可选，精确筛选；默认当前企业的兼容条件。
 * @param {Function} [checkpoint] 每页通过完整性检查后等待。返回 false 中止，不交付部分数据。
 * @param {{signal?:AbortSignal,columns?:string[]}} [options] 导出读取取消信号和可安全投影的列。
 * @returns {Promise<Array<Record<string, unknown>>>} 完整记录数组。
 * @throws {Error} 任一分页请求失败或超过服务端可分页范围时抛出，避免把截断数据当作完整导出。
 */
export const findAll = async (
  className,
  where = { company: sessionStorage.getItem("companyId") },
  checkpoint,
  options = {},
) => {
  const table = new Parse.Query(className == "_User" ? Parse.User : className);
  Object.keys(where).forEach((key) => {
    if (
      className != "ElementIcon" &&
      className != "UserLogs" &&
      className != "_Session" &&
      className != "Permission"
    ) {
      if (hasFilterValue(where[key])) table.equalTo(key, where[key]);
    }
  });
  table.limit(500);
  table.descending("createdAt,objectId");
  if (!options.columns) table.includeAll();
  return collectPages(table, checkpoint, options);
};

/**
 * 对全量和已筛选的导出复用相同的分页完整性检查，拒绝无 ID、重复行或总数变化。
 * @param {Parse.Query} table 已构造筛选与稳定排序的查询，服务端负责重新授权每一页。
 * @param {Function} [checkpoint] 接收已完成和总行数，在读取下一页前等待继续或停止。
 * @param {{signal?:AbortSignal,columns?:string[]}} [options] 组件提供的读取限定。
 * @returns {Promise<object[]>} 连续读取 500 行一页，失败抛错且不返回部分结果。
 */
const collectPages = async (table, checkpoint, options = {}) => {
  if (options.columns) {
    if (!options.columns.length || options.columns.length > 50) throw new Error("请核对交接列范围");
    table.select(...options.columns);
  }
  const records = [];
  const seen = new Set();
  let offset = 0;
  let expectedCount;
  while (true) {
    table.skip(offset);
    const result = await table.findWithCount(options.signal);
    if (!Number.isInteger(result.count) || result.count < 0) {
      throw new Error("服务器返回的记录总数无效，请刷新后重试。");
    }
    if (expectedCount === undefined) expectedCount = result.count;
    if (expectedCount > 100500 || offset + result.data.length > expectedCount) {
      throw new Error("数据超过可导出范围或分页不一致，请缩小数据范围后重试。");
    }
    // 多页之间有新建、删除或记录重复时不能把不完整数据当作全量结果。
    if (result.count !== expectedCount || (!result.data.length && offset < expectedCount)) {
      throw new Error("分页数据已变化，请刷新后重新导出。");
    }
    for (const item of result.data) {
      if (typeof item.id !== "string" || !item.id || seen.has(item.id)) {
        throw new Error("分页数据缺失或重复，请刷新后重新导出。");
      }
      seen.add(item.id);
      records.push(item.toJSON());
    }
    offset += result.data.length;
    if (checkpoint && !await checkpoint(offset, expectedCount)) throw new Error("已停止读取，未交付部分数据");
    if (offset === expectedCount) return records;
    if (offset > 100000) throw new Error("数据超过可导出范围，请缩小数据范围后重试。");
  }
};

/**
 * 把已提交的页面条件转换为列表和跨页导出共用的查询，保持布尔值和零值。
 * @param {{className:string,where?:object,filterFilds?:object,exact?:object,sort?:object}} query 必填，包含字段类型、精确匹配开关与排序。
 * @param {object} [where] 额外筛选条件，不作为授权依据。
 * @param {boolean} [expand] 仅纯标量交接可以省略关联展开。
 * @returns {Parse.Query} 未发送的查询，日期或数字无效时抛错。
 */
const buildListQuery = (query, where = {}, expand = true) => {
  const { className } = query;
  const filters = Object.assign({}, where, query.where);
  const table = new Parse.Query(className == "_User" ? Parse.User : className);
  if (
    className != "ElementIcon" &&
    className != "UserLogs" &&
    className != "_Session"
  ) {
    table.equalTo("company", sessionStorage.getItem("companyId"));
  }
  Object.keys(filters).forEach((key) => {
    if (hasFilterValue(filters[key])) {
      const field = query.filterFilds?.[key];
      if (field?.type === "Number" && Array.isArray(filters[key])) {
        const [low, high] = filters[key];
        if (filters[key].length !== 2 || [low, high].some((value) => hasFilterValue(value) && !Number.isFinite(value))) {
          throw new Error("请输入有效的数值范围。");
        }
        if (hasFilterValue(low) && hasFilterValue(high) && low > high) throw new Error("最小值不能大于最大值。");
        if (hasFilterValue(low)) table.greaterThanOrEqualTo(key, low);
        if (hasFilterValue(high)) table.lessThanOrEqualTo(key, high);
      } else if (field?.type === "String" && field.editComponent === "ElInput" && Array.isArray(filters[key])) {
        if (filters[key].length > 30 || filters[key].some((item) => typeof item !== "string" || !item.trim() || item.length > 200 || /[\x00\r\n]/.test(item))) {
          throw new Error("清单最多 30 行不同文本，每行最多 200 字");
        }
        table.containedIn(key, filters[key]);
      } else if (field?.type === "String" && query.exact?.[key] === true) {
        table.equalTo(key, filters[key]);
      } else if (field?.type === "Date") {
        const value = filters[key];
        if (Array.isArray(value)) {
          if (!value.some(hasFilterValue)) return;
          if (value.length !== 2 || value.some((item) => !hasFilterValue(item) || !Number.isFinite(new Date(item).getTime()))) {
            throw new Error("请同时填写有效的开始日期和结束日期");
          }
          if (new Date(value[0]) > new Date(value[1])) throw new Error("开始日期不能晚于结束日期");
          table.greaterThanOrEqualTo(key, new Date(value[0]));
          table.lessThanOrEqualTo(key, new Date(value[1]));
        } else {
          table.equalTo(key, new Date(value));
        }
      } else {
        const value = field?.type === "Array" && !Array.isArray(filters[key])
          ? [filters[key]] : filters[key];
        table[matchMethod(field)](key, value);
      }
    }
  });
  if (query.sort) table.orderBy(query.sort);
  else table.descending("createdAt,objectId");
  if (expand) table.includeAll();
  return table;
};

/**
 * 导出最近一次成功查询的全部匹配行，重新向 BFF 申请授权，禁止丢失条件后回退至全量。
 * @param {object} query 必填，已提交的列表快照，不读取编辑中表单。
 * @param {Function} [checkpoint] 可选的导出进度与取消回调，返回 false 则中止整批。
 * @param {{signal?:AbortSignal,columns?:string[]}} [options] 可选导出限定。
 * @returns {Promise<object[]>} 稳定排序的匹配记录，服务端或分页异常时抛错。
 */
export const findMatching = async (query, checkpoint, options = {}) => {
  if (!query?.className) throw new Error("请先完成列表查询。");
  return collectPages(buildListQuery(query, {}, !options.columns).limit(500), checkpoint, options);
};

/**
 * 使用统一分页状态查询列表；空数组不筛选，日期区间转为包含上下界的 Date 条件。
 * @param {{className: string, pageSize?: number, pageNum?: number, where?: object, filterFilds?: object, exact?: object, sort?: object}} query 必填，分页及 Schema 筛选状态。
 * @param {Record<string, unknown>} [where={}] 可选，附加筛选条件。
 * @param {AbortSignal} [signal] 仅用于可替代的列表读取。
 * @returns {Promise<FindList>} 当前页与总数；保持 BFF 排序。
 * @throws {Error} 网络、权限或无效日期错误向页面抛出，由页面统一反馈并保留旧数据。
 */
export const findList = async (query, where = {}, signal) => {
  const { className, pageSize, pageNum } = query;
  if (!className) return new FindList();
  const table = buildListQuery(query, where);
  const size = pageSize ?? 200;
  const current = pageNum ?? 1;
  const offset = size * (current - 1);
  if (!Number.isSafeInteger(current) || !Number.isSafeInteger(size) || size <= 0 || current < 1 || size > 500 || offset > 100000) {
    throw new Error("页码超出可读取范围，请收窄条件");
  }
  table.limit(size);
  table.skip(offset);
  const { data, count } = await table.findWithCount(signal);
  const ids = data.map(item => item.id);
  // 正常删除末页最后一条时，允许空页交给上层校正，避免误判为失败。
  if (!Number.isSafeInteger(count) || count < 0 || Math.min(size, Math.max(0,count-offset)) !== data.length ||
      ids.some(id => typeof id !== "string" || !id) || new Set(ids).size !== data.length) {
    throw Object.assign(new Error("页内记录或总数已变化，请重新查询"),{ code:"PAGE_STALE" });
  }
  return new FindList(data.map((item) => item.toJSON()), count);
};

/**
 * @param {{className:string}} query 当前表。 @param {boolean} strict 业务页由调用方展示可重试错误。
 * @returns {Promise<object|undefined>} 仅取布局需要的字段，旧配置页保留原错误通知。
 */
export const findSchema = async (query, strict = false) => {
  const table = new Parse.Query("Schema");
  table.equalTo("name", query.className);
  table.select("fields","nickName");
  if (strict) return table.first();
  return await table.first().catch((err) => {
    handleParseError(err);
  });
};

/**
 * 按 Schema 规范化可写字段，清空关联时写 null，日期字符串转换为 Date，避免普通字符串写入 Date 字段。
 * @param {{type?: string, targetClass?: string, isPointer?: boolean}} field 必填，字段 Schema 元数据。
 * @param {unknown} value 必填，已校验的表单字段值，允许空值。
 * @returns {unknown} Parse 适配层可序列化的字段值；无效日期由后续序列化抛出错误。
 */
const fieldValue = (field, value) => {
  if (field.type === "Date") {
    if (value === "" || value === null || value === undefined) return null;
    return value?.__type === "Date" ? value : new Date(value);
  }
  if (field.type === "Pointer") {
    const id = typeof value === "object" ? value?.objectId : value;
    return id ? { __type: "Pointer", className: field.targetClass, objectId: id } : null;
  }
  if (field.type === "Array" && field.isPointer) {
    return (value || []).map((item) => ({
      __type: "Pointer", className: field.targetClass,
      objectId: typeof item === "object" ? item.objectId : item,
    }));
  }
  return value;
};

/**
 * 按 Schema 创建业务记录，Pointer 和 Date 沿用统一编码，成功后通知用户。
 * @param {{className: string, fields: object, params: object, inline?: boolean}} input 必填，目标表、字段元数据及已校验表单值。
 * @returns {Promise<object|undefined>} 仅业务表成功时返回标识及原始版本。inline 模式由表单提示，其他错误由 Capture 提示并向调用方抛出。
 */
export const InsertRow = async ({ className, fields, params, inline }) => {
  const Table = Parse.Object.extend(className);
  const table = new Table();
  Object.keys(params).forEach((key) => {
    table.set(key, fieldValue(fields[key], params[key]));
  });
  if (sessionStorage.getItem("companyId")) {
    table.set("company", {
      __type: "Pointer",
      className: "Company",
      objectId: sessionStorage.getItem("companyId"),
    });
  }
  if (inline) {
    const saved = await table.save();
    const version = saved.get("updatedAt");
    if (typeof saved.id !== "string" || !saved.id || typeof version !== "string" || !Number.isFinite(Date.parse(version))) {
      throw new Error("没有收到有效的保存回执");
    }
    return { id: saved.id, version };
  }
  return await Capture(table.save()).then((success) => {
    ElNotification.success({
      title: sessionStorage.getItem("pageName"),
      message:
        (success.get("name") || success.get("objectId")) + "新增成功",
      duration: 3000,
    });
    /*  UpdateTablePermission(className, success) */
  });
};

/**
 * 携带版本时直接提交差量，不额外读回整行。无版本沿用原查询流程，避免回传无关只读属性或覆盖其他用户更新。
 * @param {{className: string, fields: object, params: {objectId: string}, ifUpdatedAt?:string}} input 必填，目标类、字段和含记录 ID 的表单值。
 * @returns {Promise<object|undefined>} 版本写入成功时提供标识和版本。由表单提示结果，其他错误由 Capture 提示并抛出。
 */
export const UpdateById = async ({ className, fields, params, ifUpdatedAt }) => {
  const Record = Parse.Object.extend(className);
  const table = ifUpdatedAt ? new Record({ objectId: params.objectId }) : await loadRecord(className, params.objectId);
  if (!table) return Capture(Promise.reject(new Error("记录不存在或已删除，请刷新列表。")));
  Object.keys(params).forEach((key) => {
    if (key !== "objectId") {
      table.set(key, fieldValue(fields[key], params[key]));
    }
  });
  if (sessionStorage.getItem("companyId")) {
    table.set("company", {
      __type: "Pointer",
      className: "Company",
      objectId: sessionStorage.getItem("companyId"),
    });
  }
  const save = table.save({ ifUpdatedAt, fields: Object.keys(params).filter((key) => key !== "objectId") });
  if (ifUpdatedAt) {
    const saved = await save;
    return { id: saved.id, version: saved.get("updatedAt") };
  }
  return await Capture(save).then((success) => {
    ElNotification.success({
      title: sessionStorage.getItem("pageName"),
      message:
        (success.get("name") || success.get("objectId")) + "修改成功",
      duration: 3000,
    });
  });
};

/**
 * @param {string} className 业务表名。 @param {string} objectId 行标识。
 * @returns {Promise<object|undefined>} 按当前查询许可重读单行，越界时无结果，网络错误由 Capture 转交。
 */
export async function loadRecord(className, objectId) {
  const query = new Parse.Query(className);
  query.equalTo("objectId", objectId);
  return Capture(query.first());
}

/**
 * 删除已由界面二次确认的记录，服务端仍执行授权与租户校验。
 * @param {{className: string, objectId: string, ifUpdatedAt?:string}} input 必填，目标表名和记录 ID，可选版本。
 * @returns {Promise<void>} 有版本时由列表提示结果，其他错误由 Capture 提示并抛出。
 */
export const removeById = async ({ className, objectId, ifUpdatedAt }) => {
  const Record = Parse.Object.extend(className);
  const table = ifUpdatedAt ? new Record({ objectId }) : await loadRecord(className, objectId);
  if (!table) return Capture(Promise.reject(new Error("记录不存在或已删除，请刷新列表。")));
  if (ifUpdatedAt) { await table.destroy(ifUpdatedAt); return; }
  return await Capture(table.destroy()).then((success) => {
    ElNotification.success({
      title: sessionStorage.getItem("pageName"),
      message:
        (success.get("name") || success.get("objectId")) + "删除成功",
      duration: 3000,
    });
  });
};

/**
 * 复用成功提交的列表条件。排除浏览器中的 company 提示，租户及组织范围均由服务端计算。
 * @param {object} query 已提交条件。 @param {string[]} columns 当前展示标量列。
 * @param {{signal?:AbortSignal,verifyRevision?:string}} [options] 可取消读取；复验仅带版本及原查询。
 * @returns {Promise<object>} 有界快照，不提交未保存表单或页码，错误向上抛出。
 */
export const readAnalysis = async (query, columns, { signal, verifyRevision } = {}) => {
  const table = buildListQuery(query);
  return request({
    method: "POST", url: "/data/analysis/snapshot", signal,
    data: { className: query.className, columns, verifyRevision, filters: table.filters.filter((item) => item.field !== "company"), sort: table.sort },
  });
};

/**
 * @param {object} query 最近成功的业务查询。 @param {string} field 仍可见的清单列。
 * @param {AbortSignal} signal 对话框关闭或切换时取消。
 * @returns {Promise<object>} 按原条件重新鉴权，仅获取有序计数与时间。错误或取消交给面板处理。
 */
export const readCoverage = async (query, field, signal) => {
  const table = buildListQuery(query);
  return request({
    method: "POST", url: "/data/analysis/coverage", signal,
    data: { className: query.className, columns: [field], filters: table.filters.filter((item) => item.field !== "company"), sort: table.sort },
  });
};

/**
 * @param {object} query 列表最后成功提交的条件。 @param {string} action 固定的导入或检查操作。
 * @param {object} payload 操作参数，仅检查已有数据时自动附带列表条件。 @returns {Promise<object>} 业务结果，失败交给调用方。
 */
export const intakeRequest = (query, action, payload = {}) => {
  const data = { ...payload, className: query.className, action };
  if (action === "scan" || action === "trial") {
    const table = buildListQuery(query);
    data.filters = table.filters.filter((field) => field.field !== "company");
    data.sort = table.sort;
  }
  return request({ method: "POST", url: "/intake", data });
};

/**
 * @param {object} query 最近成功的业务查询，始终复用列表筛选，不接受页码或浏览器公司值。
 * @param {object} input 用户选择的计算方式、列、分组和阈值。
 * @param {AbortSignal} [signal] 条件改变或关闭时停止浏览器读取。
 * @returns {Promise<object>} 授权范围内的经营试算，只含汇总，失败原样抛出。
 */
export function readReport(query, input, signal) {
  const filters = buildListQuery(query).filters.filter((item) => item.field !== "company");
  return request({ method: "post", url: "/data/analysis/report", signal, data: { ...input, className: query.className, filters } });
}

/**
 * @param {object} snapshot 原先应用的查询，包含企业兼容条件、排序、原始筛选和精确标志。
 * @param {string} key 显式选择的可见文本检索列。 @param {string} value 初次提交值，不跟随之后的草稿改动。
 * @param {AbortSignal} [signal] 关闭核对页时取消本次读取。
 * @returns {Promise<object>} 原筛选交集中的行数和前五个时间。只读，不以匹配情况推断写入结果或全局唯一。
 */
export async function checkInsert(snapshot,key,value,signal) {
  if (!snapshot?.className || snapshot.filterFilds?.[key]?.type !== "String" || typeof value !== "string" || !value.trim()) {
    throw new Error("缺少已应用的查询配置");
  }
  const old = snapshot.where?.[key];
  if (hasFilterValue(old) && !(Array.isArray(old) ? old.includes(value) :
    typeof old === "string" && (snapshot.exact?.[key] ? value === old : value.includes(old)))) {
    throw new Error("业务键不在原筛选中");
  }
  const table = buildListQuery({ ...snapshot, where:{...snapshot.where,[key]:value},exact:{...snapshot.exact,[key]:true} },{},false);
  const {data,count} = await table.limit(5).select("updatedAt").findWithCount(signal);
  if (!Number.isSafeInteger(count) || count < 0 || data.length !== Math.min(count,5)) throw new Error("列表已变化");
  const times = data.map(row => row.get("updatedAt"));
  if (times.some(stamp => typeof stamp !== "string" || !Number.isFinite(Date.parse(stamp)))) throw new Error("缺少时间");
  return {count, times};
}
