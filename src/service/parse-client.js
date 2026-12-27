import { clearCsrfToken, request, setCsrfToken } from "./api-client";

const AUTH_CONTEXT_KEY = "shumian_admin_auth_context";
const RESERVED_KEYS = new Set(["__proto__", "prototype", "constructor"]);

/**
 * 复制 API 载荷并按 Parse 约定编码 Date，过滤保留键；不修改原始表单数据。
 * @param {unknown} value 必填，原始值、日期、Parse 对象或嵌套数组/对象。
 * @returns {unknown} 可 JSON 序列化的独立数据；无效日期抛出 RangeError。
 */
const copy = (value) => {
  if (value === null || value === undefined || typeof value !== "object") return value;
  if (value instanceof Date) return { __type: "Date", iso: value.toISOString() };
  if (value instanceof ParseObject) return value.toJSON();
  if (Array.isArray(value)) return value.map(copy);
  return Object.entries(value).reduce((result, [key, child]) => {
    if (!RESERVED_KEYS.has(key)) result[key] = copy(child);
    return result;
  }, {});
};

const pointerLike = (value) =>
  value &&
  typeof value === "object" &&
  typeof value.objectId === "string" &&
  typeof value.className === "string";

const hydrate = (value) => {
  if (Array.isArray(value)) return value.map(hydrate);
  if (pointerLike(value)) return new ParseObject(value.className, value);
  return value;
};

const dehydrate = (value) => {
  if (value instanceof ParseObject) {
    return {
      __type: "Pointer",
      className: value.className,
      objectId: value.id,
    };
  }
  if (Array.isArray(value)) return value.map(dehydrate);
  if (value && typeof value === "object") return copy(value);
  return value;
};

const classNameFrom = (className) => {
  if (typeof className === "string") return className;
  if (className?.className) return className.className;
  throw new Error("A Parse class name is required");
};

const readContext = () => {
  try {
    return JSON.parse(sessionStorage.getItem(AUTH_CONTEXT_KEY) || "null");
  } catch {
    return null;
  }
};

/**
 * 通知已挂载组件认证上下文发生变化，使头像、姓名等派生 UI 无需整页刷新即可更新。
 * @returns {void} 在非浏览器环境或事件构造失败时安全跳过。
 */
const dispatchAuthContextUpdate = () => {
  if (typeof window === "undefined" || typeof window.dispatchEvent !== "function") return;
  window.dispatchEvent(new CustomEvent("shumian-auth-context-updated"));
};

/**
 * @param {object} context 登录、恢复或资料保存后的身份信息，兼容旧服务展开的岗位和企业。
 * @returns {object} 仅保留本人显示字段和已验证岗位的路由指针。无持久化副作用。
 */
function compactContext(context) {
  const allowed = ["objectId","username","name","email","nickname","avatar","systemOptions","createdAt","updatedAt"];
  const user = Object.fromEntries(allowed.filter(key => Object.hasOwn(context.user,key)).map(key => [key,context.user[key]]));
  const company = { objectId: context.company?.objectId, name: context.company?.name };
  if (company.objectId) user.company = { __type: "Pointer", className: "Company", objectId: company.objectId };
  let role = null;
  if (context.role?.objectId) {
    user.role = { __type: "Pointer", className: "Role", objectId: context.role.objectId };
    const source = context.role.module;
    role = { objectId:context.role.objectId, name:context.role.name, module: Array.isArray(source)
      ? source.filter(item => typeof item?.objectId === "string")
        .map(item => ({ __type:"Pointer", objectId:item.objectId, className:item.className })) : [] };
  }
  return { user, company, role, isAdmin: context.isAdmin === true, csrfToken: context.csrfToken, sessionExpiresAt: context.sessionExpiresAt };
}

/** @returns {void} 清除旧版持久化的冗余岗位副本，浏览器禁用本地存储时仍可正常使用会话。 */
function clearLegacyRole() {
  try { localStorage.removeItem("role"); } catch { /* 角色不再依赖此存储。 */ }
}
clearLegacyRole();
const existing = readContext();
if (existing?.user) {
  try { sessionStorage.setItem(AUTH_CONTEXT_KEY, JSON.stringify(compactContext(existing))); }
  catch { sessionStorage.removeItem(AUTH_CONTEXT_KEY); }
}

/** @param {object} context 后端返回的可信会话。 @returns {void} 写入最小标签页上下文，不保留整份岗位与管理员列表。 */
const writeContext = (context) => {
  if (!context?.user) return;
  sessionStorage.setItem(AUTH_CONTEXT_KEY, JSON.stringify(compactContext(context)));
  sessionStorage.setItem("companyId", context.company?.objectId || "");
  sessionStorage.setItem("systemTitle", context.company?.name || "");
  if (context.company?.name) document.title = context.company.name;
  clearLegacyRole();
  setCsrfToken(context.csrfToken);
  dispatchAuthContextUpdate();
};

/**
 * 接收 Axios 会话恢复后的脱敏上下文，更新本地用户资料但不接触 HttpOnly Cookie。
 * @param {CustomEvent} event 事件 detail 为 BFF `/auth/session` 返回的认证上下文。
 * @returns {void} 写入会话级上下文并通知已挂载组件；无效 detail 会被忽略。
 */
const handleRecoveredAuthContext = (event) => {
  if (event?.detail?.user) writeContext(event.detail);
};

if (typeof window !== "undefined") {
  window.addEventListener("shumian-auth-context-recovered", handleRecoveredAuthContext);
}

const clearContext = () => {
  sessionStorage.removeItem(AUTH_CONTEXT_KEY);
  sessionStorage.removeItem("companyId");
  sessionStorage.removeItem("systemTitle");
  clearLegacyRole();
  clearCsrfToken();
  dispatchAuthContextUpdate();
};

/**
 * 清除当前浏览器中的认证上下文，供路由守卫在会话恢复或权限装配失败时安全降级使用。
 * @returns {void} 仅移除当前应用的会话、租户、角色和 CSRF 缓存，不发起网络请求。
 */
export const clearCurrentAuthContext = () => clearContext();

/**
 * 返回当前已恢复的认证上下文，供动态路由等前端体验逻辑读取角色和管理员标记。
 * @returns {{user?: Record<string, unknown>, company?: Record<string, unknown>, role?: Record<string, unknown> | null, isAdmin?: boolean} | null} 仅包含 BFF 已脱敏返回的会话上下文；无会话或存储损坏时返回 null。
 */
export const getCurrentAuthContext = () => readContext();

class ParseObject {
  constructor(className, attributes = {}) {
    this.className = className;
    this.attributes = copy(attributes || {});
    this.id = this.attributes.objectId;
  }

  get(attribute) {
    return hydrate(this.attributes[attribute]);
  }

  set(attribute, value) {
    this.attributes[attribute] = dehydrate(value);
    return this;
  }

  setACL() {
    // ACL is assigned by the backend. Public ACLs are intentionally ignored.
    return this;
  }

  toJSON() {
    return copy(this.attributes);
  }

  _replace(attributes) {
    this.attributes = copy(attributes || {});
    this.id = this.attributes.objectId;
    return this;
  }

  /**
   * 保存当前对象的全部属性或指定字段，避免把认证上下文中的只读 Pointer 一并提交给 BFF。
   * @param {{fields?: string[],ifUpdatedAt?: string}} options 可选保存选项；fields 指定本次写入的属性名称集合。
   * @returns {Promise<ParseObject>} 服务端返回的规范化对象，并同步当前用户认证上下文。
   * @throws {Error} CSRF、权限、Schema、会话或网络请求失败时抛出统一错误。
   */
  async save(options = {}) {
    const sourceAttributes = copy(this.attributes);
    const requestedFields = Array.isArray(options.fields) ? new Set(options.fields) : null;
    const attributes = requestedFields
      ? Object.fromEntries(
          Object.entries(sourceAttributes).filter(([key]) => requestedFields.has(key))
        )
      : sourceAttributes;
    delete attributes.objectId;
    delete attributes.createdAt;
    delete attributes.updatedAt;
    const result = this.id
      ? await request({ method: "put", url: `/data/${encodeURIComponent(this.className)}/${encodeURIComponent(this.id)}`, data: { attributes, ifUpdatedAt: options.ifUpdatedAt } })
      : await request({ method: "post", url: `/data/${encodeURIComponent(this.className)}`, data: { attributes } });
    this._replace(result);
    if (this.className === "_User" && User.current()?.id === this.id) {
      const context = readContext();
      if (context) writeContext({ ...context, user: this.toJSON() });
    }
    return this;
  }

  /** @param {string} [ifUpdatedAt] 删除前的记录版本。 @returns {Promise<ParseObject>} 仅删除指定版本，权限或版本错误向上抛出。 */
  async destroy(ifUpdatedAt) {
    if (!this.id) return this;
    await request({ method: "delete", url: `/data/${encodeURIComponent(this.className)}/${encodeURIComponent(this.id)}`, data: ifUpdatedAt ? { ifUpdatedAt } : undefined });
    return this;
  }
}

class Query {
  constructor(className) {
    this.className = classNameFrom(className);
    this.filters = [];
    this.includePaths = [];
    this.selectedFields = [];
    this.limitValue = undefined;
    this.skipValue = undefined;
    this.descendingField = undefined;
    this.shouldIncludeAll = false;
  }

  equalTo(field, value) {
    this.filters.push({ field, operator: "equalTo", value: dehydrate(value) });
    return this;
  }

  /**
   * 添加日期或数值区间的包含下界条件，不在浏览器替代后端 Schema 与权限校验。
   * @param {string} field 必填，Date 或 Number 字段名。
   * @param {Date|number} value 必填，区间下界。
   * @returns {Query} 当前查询对象；仅更新查询条件。
   */
  greaterThanOrEqualTo(field, value) {
    this.filters.push({ field, operator: "greaterThanOrEqualTo", value: copy(value) });
    return this;
  }

  /**
   * 添加日期或数值区间的包含上界条件。
   * @param {string} field 必填，Date 或 Number 字段名。
   * @param {Date|number} value 必填，区间上界。
   * @returns {Query} 当前查询对象；仅更新查询条件。
   */
  lessThanOrEqualTo(field, value) {
    this.filters.push({ field, operator: "lessThanOrEqualTo", value: copy(value) });
    return this;
  }

  containedIn(field, values) {
    this.filters.push({ field, operator: "containedIn", value: dehydrate(values) });
    return this;
  }

  contains(field, value) {
    this.filters.push({ field, operator: "contains", value });
    return this;
  }

  /**
   * 选择用户指定的稳定排序，BFF 会根据真实 Schema 再次校验。
   * @param {{field:string,direction:"asc"|"desc"}} sort 已选字段与方向。
   * @returns {Query} 当前实例，只改变下次读取的参数。
   */
  orderBy(sort) {
    this.sort = { field: sort.field, direction: sort.direction };
    return this;
  }

  descending(field) {
    this.descendingField = field;
    return this;
  }

  includeAll() {
    this.shouldIncludeAll = true;
    return this;
  }

  include(paths) {
    this.includePaths.push(...(Array.isArray(paths) ? paths : [paths]));
    return this;
  }

  select(...fields) {
    this.selectedFields.push(...fields.flat());
    return this;
  }

  limit(value) {
    this.limitValue = value;
    return this;
  }

  skip(value) {
    this.skipValue = value;
    return this;
  }

  /**
   * 读取当前授权范围的数据。旧服务未确认排序时显式报错，避免错误排序的导出。
   * @param {{limit?:number,skip?:number,resultMode?:"rows"|"count"}} [overrides] 可选的单次分页覆盖值。
   * @param {AbortSignal} [signal] 只读翻页或检索被新请求替代时中止等待。
   * @returns {Promise<object>} BFF 数据与总数，网络、权限或排序不一致时拒绝。
   */
  async _execute(overrides = {}, signal) {
    const response = await request({
      signal,
      method: "post",
      url: "/data/query",
      data: {
        className: this.className,
        filters: this.filters,
        includeAll: this.shouldIncludeAll,
        include: this.includePaths,
        select: this.selectedFields,
        descending: this.descendingField,
        sort: this.sort,
        ...(overrides.resultMode ? { resultMode: overrides.resultMode } : {}),
        limit: overrides.limit ?? this.limitValue,
        skip: overrides.skip ?? this.skipValue,
      },
    });
    if (this.sort && (response.sort?.field !== this.sort.field || response.sort?.direction !== this.sort.direction)) {
      throw new Error("服务端未确认排序，请升级服务端或使用默认排序。");
    }
    return response;
  }

  /**
   * @param {AbortSignal} [signal] 页面切换或停止本轮检测时取消等待。
   * @returns {Promise<void>} 检查当前账号能否查询该类。不读业务列，兼容旧服务的常规最小列回包。
   * 只接受明确成功的探测或合法旧式列表响应。网络、权限和异常结构向上抛出。
   */
  async probe(signal) {
    const reply = await request({ signal, method: "post", url: "/data/query", data: {
      className: this.className, resultMode: "probe", select: ["objectId"], limit: 1,
    } });
    if (reply?.accessible === true || (reply?.accessible === undefined && Array.isArray(reply?.data) &&
        reply.data.length <= 1 && Number.isInteger(reply.count) && reply.count >= 0)) return;
    throw new Error("服务未能确认访问状态");
  }

  /** @returns {Promise<ParseObject[]>} 只读记录，不同时统计未使用的总数。 */
  async find() {
    const result = await this._execute({ resultMode: "rows" });
    return result.data.map((record) => new ParseObject(this.className, record));
  }

  /**
   * 一次请求读取记录与总数，避免列表为 count 再次查询造成竞态和重复开销。
   * @param {AbortSignal} [signal] 可选的读取取消信号。
   * @returns {Promise<{data: ParseObject[], count: number}>} 同一 BFF 响应的分页结果；请求失败向调用方抛出。
   */
  async findWithCount(signal) {
    const result = await this._execute({}, signal);
    return {
      data: result.data.map((record) => new ParseObject(this.className, record)),
      count: result.count,
    };
  }

  async first() {
    const result = await this._execute({ resultMode: "rows", limit: 1, skip: 0 });
    return result.data[0] ? new ParseObject(this.className, result.data[0]) : undefined;
  }

  async count() {
    const result = await this._execute({ resultMode: "count", limit: 1, skip: 0 });
    return result.count;
  }
}

class User extends ParseObject {
  constructor(attributes = {}) {
    super("_User", attributes);
  }

  static current() {
    const context = readContext();
    return context?.user ? new User(context.user) : null;
  }

  static async restore() {
    if (User.current()) return User.current();
    try {
      const context = await request({ method: "get", url: "/auth/session" });
      writeContext(context);
      return new User(context.user);
    } catch {
      clearContext();
      return null;
    }
  }

  static async logIn(username, password) {
    const context = await request({ method: "post", url: "/auth/login", data: { username, password } });
    writeContext(context);
    return new User(context.user);
  }

  static async logOut() {
    try {
      await request({ method: "post", url: "/auth/logout" });
    } finally {
      clearContext();
    }
  }

  static async loginOut() {
    return User.logOut();
  }
}

User.className = "_User";

class Schema {
  constructor(className) {
    this.className = className;
    this.addedFields = [];
    this.deletedFields = [];
    this.shouldPurge = false;
  }

  addField(name, type, options = {}) {
    this.addedFields.push({ name, type, options: copy(options) });
    return this;
  }

  addPointer(name, targetClass) {
    return this.addField(name, "Pointer", { targetClass });
  }

  deleteField(name) {
    this.deletedFields.push(name);
    return this;
  }

  setCLP() {
    // All class-level permissions are private; the BFF enforces authorization.
    return this;
  }

  async save() {
    await request({ method: "post", url: "/schema", data: { className: this.className, fields: this.addedFields } });
    return this;
  }

  async update() {
    await request({
      method: "patch",
      url: `/schema/${encodeURIComponent(this.className)}`,
      data: { addFields: this.addedFields, deleteFields: this.deletedFields },
    });
    return this;
  }

  async purge() {
    this.shouldPurge = true;
    return this;
  }

  async delete() {
    await request({
      method: "delete",
      url: `/schema/${encodeURIComponent(this.className)}?purge=${this.shouldPurge ? "true" : "false"}`,
    });
    return this;
  }

  static async all() {
    return request({ method: "get", url: "/schema/definitions" });
  }
}

class ACL {
  setPublicReadAccess() {}
  setPublicWriteAccess() {}
}

class CLP {
  setPublicCountAccess() {}
  setPublicGetAccess() {}
  setPublicFindAccess() {}
  setPublicDeleteAccess() {}
  setPublicUpdateAccess() {}
  setPublicAddFieldAccess() {}
  setPublicCreateAccess() {}
}

const Parse = {
  initialize: () => {},
  Object: {
    extend: (className) =>
      class extends ParseObject {
        constructor(attributes = {}) {
          super(className, attributes);
        }
      },
  },
  Query,
  User,
  Schema,
  ACL,
  CLP,
  Error: { INVALID_SESSION_TOKEN: 209 },
};

export { ParseObject, Query, User, Schema };
export default Parse;
