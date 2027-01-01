"use strict";

// 使用现有 Babel 编译器执行前端模块；所有 API 都在内存中模拟，不需要真实账号或数据库。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { transformSync } = require("@babel/core");

const sourceRoot = path.resolve(__dirname, "../src");

/**
 * 加载 ES 模块及其本地依赖，允许为 API/通知注入内存适配器。
 * @param {string} filename 必填，src 下相对文件路径。
 * @param {Record<string, object>} mocks 必填，import 标识到测试替身的映射。
 * @param {Map<string, object>} [cache] 可选，同一用例的模块缓存。
 * @returns {object} 模块导出；编译和断言异常直接抛出，不修改源文件。
 */
function loadSource(filename, mocks, cache = new Map()) {
  const absolute = path.resolve(sourceRoot, filename);
  if (cache.has(absolute)) return cache.get(absolute).exports;
  const module = { exports: {} };
  cache.set(absolute, module);
  const code = transformSync(fs.readFileSync(absolute, "utf8"), {
    babelrc: false,
    configFile: false,
    plugins: [require.resolve("@babel/plugin-transform-modules-commonjs")],
  }).code;
  /** @param {string} id 必填，import 标识。 @returns {object} 替身、本地模块或 Node 依赖。 */
  function resolveImport(id) {
    if (Object.prototype.hasOwnProperty.call(mocks, id)) return mocks[id];
    if (id.startsWith("@/") || id.startsWith(".")) {
      let target = id.startsWith("@/") ? path.resolve(sourceRoot, id.slice(2)) : path.resolve(path.dirname(absolute), id);
      if (!target.endsWith(".js")) target += ".js";
      return loadSource(path.relative(sourceRoot, target), mocks, cache);
    }
    return require(id);
  }
  new Function("require", "module", "exports", code)(resolveImport, module, module.exports);
  return module.exports;
}

/** @returns {void} 安装仅供本进程使用的内存浏览器环境；不访问磁盘或真实用户会话。 */
function installBrowser() {
  const values = new Map();
  global.sessionStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
  global.localStorage = global.sessionStorage;
  global.window = new EventTarget();
  window.__SHUMIAN_CONFIG__ = {};
  window.location = { href: "http://localhost/" };
  global.CustomEvent = class extends Event {
    /** @param {string} type 必填，事件名。 @param {object} [options] 可选，事件数据。 */
    constructor(type, options = {}) { super(type); this.detail = options.detail; }
  };
  global.document = { title: "回归测试" };
}

/** @returns {Promise<void>} 验证空值复制、Date 编码、完整分页、筛选以及会话恢复；失败使进程退出非零。 */
async function main() {
  installBrowser();
  const metadata = [];
  let failMetadata = false;
  const { createSchema: createBusiness } = loadSource("service/schema.service.js", {
    "@/service/parse-client": { default: {}, __esModule: false,
      Schema: class {
        /** @returns {void} 仅记录测试契约，无网络写入。 */
        addPointer() {}
        /** @returns {Promise<void>} 模拟建表响应，不接触数据库。 */
        async save() {}
      },
      Object: { extend: () => class {
        /** @param {string} key 字段。 @param {unknown} value 元数据。 @returns {void} 只更新测试对象。 */
        set(key, value) { this[key] = value; }
        /** @param {string} key 字段。 @returns {unknown} 元数据。 */
        get(key) { return this[key]; }
        /** @returns {Promise<object>} 记录唯一一次完整保存，故障时拒绝。 */
        async save() {
          metadata.push(this.fields);
          if (failMetadata) throw new Error("metadata unavailable");
          return this;
        }
      } },
    },
    "@/service/service.config": { Capture: (promise) => promise },
    "element-plus": { ElNotification: { success() {} } },
  });
  await createBusiness({ className: "Ledger", nickName: "台账", organizationScoped: true });
  assert.equal(metadata.length, 1);
  assert.deepEqual(Object.keys(metadata[0]).sort(), ["company", "createdAt", "objectId", "organization", "updatedAt"]);
  assert.equal(metadata[0].organization.targetClass, "Organization");
  failMetadata = true;
  await assert.rejects(createBusiness({ className: "Manual", nickName: "待核对" }), /metadata unavailable/);
  assert.equal(metadata.length, 2);
  assert(!metadata[1].organization);
  console.log("PASS 默认字段整份保存，保留组织指针且元数据失败不自动删表");

  const { deepClone } = loadSource("utils/utils.js", {});
  const source = { empty: null, date: new Date("2026-11-01T12:00:00Z"), values: [false, 0], fn: () => 7 };
  source.self = source;
  const clone = deepClone(source);
  assert.equal(clone.empty, null);
  assert.equal(clone.date.toISOString(), source.date.toISOString());
  assert.notEqual(clone.date, source.date);
  assert.equal(clone.self, clone);
  assert.equal(clone.fn, source.fn);
  console.log("PASS 空值、日期和循环引用可安全复制，函数不执行字符串求值");
  const { data_dict } = loadSource("utils/dataDict.js", {});
  assert.equal(data_dict({ key: "value" }, { value: 0 }, { value: { type: "Number" } }), 0);
  assert.equal(data_dict({ key: "value" }, { value: null }, { value: { type: "Array" } }), "");
  assert.equal(data_dict({ key: "value" }, {}, { value: { type: "Date" } }), "");
  assert.equal(data_dict({ key: "value" }, { value: false }, { value: { type: "Boolean" } }), "否");
  for (const value of [{ __type: "Date" }, { __type: "Date", iso: [] }, {}, [], "2027-02-29", " "]) {
    assert.equal(data_dict({ key: "date" }, { date: value }, { date: { type: "Date" } }), "");
  }
  assert.match(data_dict({ key: "date" }, { date: 0 }, { date: { type: "Date" } }), /^(1969|1970)-/);
  for (const [value, label] of [[{}, ""], [{ name: "工作组" }, "工作组"], [{ objectId: "id" }, "id"], ["legacy", "legacy"]]) {
    assert.equal(data_dict({ key: "p" }, { p: value }, { p: { type: "Pointer" } }), label);
  }
  console.log("PASS 无效 Parse 日期不生成当前时刻，保留纪元，缺失关联标签不输出对象");
  assert.match(data_dict({ key: "value" }, { value: { __type: "Date", iso: source.date.toISOString() } }, { value: { type: "Date" } }), /^2026-11-01 /);
  console.log("PASS 列表/预览/CSV 保留数值零和否，空日期不显示当前时间，空数组不报错");

  const requests = [];
  let failQuery = false;
  let acknowledgeSort = true;
  let paginationError = "";
  /** @param {object} options 必填，API 请求。 @returns {Promise<object>} 内存分页或保存结果；模拟错误时拒绝。 */
  async function request(options) {
    requests.push(options);
    if (options.url !== "/data/query") return { objectId: "saved", ...options.data.attributes };
    if (failQuery) throw new Error("模拟网络失败");
    const { skip = 0, limit = 500 } = options.data;
    const data = Array.from({ length: Math.min(limit, Math.max(0, 1203 - skip)) }, (_, index) => ({ objectId: `row-${skip + index}` }));
    if (paginationError === "same-page") data[1].objectId = data[0].objectId;
    if (paginationError === "missing" && skip > 0) return { data: [], count: 1203 };
    if (paginationError === "changed" && skip > 0) return { data, count: 1204 };
    if (paginationError === "duplicate" && skip > 0) data[0].objectId = "row-0";
    if (paginationError === "invalid-id") delete data[0].objectId;
    return { data, count: paginationError === "invalid-count" ? null : 1203, sort: acknowledgeSort ? options.data.sort : undefined };
  }
  const noOp = () => {};
  const mocks = {
    "./api-client": { request, clearCsrfToken: noOp, setCsrfToken: noOp },
    "element-plus": { ElNotification: { error: noOp, success: noOp } },
  };
  const cache = new Map();
  localStorage.setItem("role","legacy");
  const expanded = { company:{ objectId:"c",name:"示例",admin:[{username:"admin-only"}] },
    user:{ objectId:"u",username:"reader",email:"sample",role:{objectId:"r",module:[{path:"old"}]},company:{admin:["old"]}},
    role:{ objectId:"r",name:"操作员",module:[{objectId:"p",className:"Route",path:"old"}]}, isAdmin:false };
  sessionStorage.setItem("shumian_admin_auth_context",JSON.stringify(expanded));
  const Parse = loadSource("service/parse-client.js", mocks, cache).default;
  assert.equal(localStorage.getItem("role"),null);
  assert.equal(Parse.User.current().get("role").id,"r");
  assert.equal(Parse.User.current().get("email"),"sample");
  const compact = JSON.parse(sessionStorage.getItem("shumian_admin_auth_context"));
  assert.deepEqual(compact.role.module,[{__type:"Pointer",className:"Route",objectId:"p"}]);
  assert(!JSON.stringify(compact).includes("admin-only") && !JSON.stringify(compact).includes("old"));
  sessionStorage.removeItem("shumian_admin_auth_context");
  console.log("PASS 升级清除旧持久岗位与展开资料，保留本人邮箱、岗位和授权路由标识");
  {
    const targets = ["A","B","B","C","D","E","F"];
    const requests = [];
    let peak = 0, count = 0, offline = true, close;
    const { useRelatedOptions } = loadSource("service/relatedOptions.js", {
      vue:{ ref:value => ({value}),onBeforeUnmount:fn => { close = fn; } },
      "@/utils/element":{ normalizeEditComponent:field => field },
      "@/service/base.service":{
        /** @param {string} name 合成候选表。 @param {*} where 默认范围。 @param {*} onPage 分页。 @param {object} options 取消信号。 @returns {Promise<object[]>} 模拟有界延迟与一个断线来源。 */
        async findAll(name,where,onPage,options) {
          requests.push({name,signal:options.signal});
          peak = Math.max(peak,++count);
          await new Promise(resolve => setImmediate(resolve));
          count--;
          if (offline && name === "C") throw new Error("offline");
          return [{ name }];
        },
      },
    });
    const choices = Object.create(null);
    const loader = useRelatedOptions(choices,() => targets.map(selectTable => ({componentOption:{selectTable}})));
    await loader.read();
    assert.equal(peak,3);
    assert.deepEqual(requests.map(r => r.name),["A","B","C","D","E","F"]);
    assert.equal(choices.C,undefined);
    assert.equal(loader.failed.value.length,1);
    offline = false;
    await loader.read(true);
    assert.equal(requests.length,7);
    assert.equal(choices.C[0].name,"C");
    const last = loader.read();
    close();
    await last;
    assert(requests.at(-1).signal.aborted);
    assert.equal(Object.keys(choices).length,0);
    assert.equal(requests.length,10);
    console.log("PASS 七个关联字段合并为六个来源，峰值三路，单项断连只重查一次，卸载丢弃在途结果及排队项");
  }
  const service = loadSource("service/base.service.js", mocks, cache);
  for (const error of ["missing","same-page","invalid-id","invalid-count"]) {
    paginationError = error;
    await assert.rejects(service.findList({className:"RegressionRecord",pageNum:2,pageSize:10}),{code:"PAGE_STALE"});
  }
  paginationError = "";
  const noSend = requests.length;
  await assert.rejects(service.findList({className:"RegressionRecord",pageNum:10002,pageSize:10}),/页码/);
  assert.equal(requests.length,noSend);
  console.log("PASS 异常分页不误报成功，超界页不发送请求");
  const narrow = new Parse.Query("RegressionRecord");
  await narrow.first();
  assert.equal(requests.at(-1).data.resultMode,"rows");
  assert.equal(requests.at(-1).data.limit,1);
  await narrow.find();
  assert.equal(requests.at(-1).data.resultMode,"rows");
  assert.equal(await narrow.count(),1203);
  assert.equal(requests.at(-1).data.resultMode,"count");
  assert.equal((await narrow.findWithCount()).count,1203);
  assert.equal(requests.at(-1).data.resultMode,undefined);
  await narrow.probe();
  assert.deepEqual(requests.at(-1).data,{ className:"RegressionRecord", resultMode:"probe", select:["objectId"], limit:1 });
  paginationError = "invalid-count";
  await assert.rejects(narrow.probe(),/访问状态/);
  paginationError = "";
  console.log("PASS 行与计数按需读取，分页仍有总数；访问探测兼容旧服务，异常结果不得标为正常");
  requests.length = 0;
  const Record = Parse.Object.extend("RegressionRecord");
  const record = new Record();
  record.set("at", source.date);
  record.set("nested", { values: [source.date, null] });
  await record.save();
  assert.deepEqual(requests.at(-1).data.attributes.at, { __type: "Date", iso: source.date.toISOString() });
  assert.deepEqual(requests.at(-1).data.attributes.nested.values[0], requests.at(-1).data.attributes.at);
  console.log("PASS 保存日期及嵌套日期沿用 Parse Date 编码");
  await service.InsertRow({ className: "RegressionRecord", fields: { at: { type: "Date" }, owner: { type: "Pointer", targetClass: "Team" } },
    params: { at: source.date.toISOString(), owner: "" } });
  assert.equal(requests.at(-1).data.attributes.owner, null);
  assert.equal(requests.at(-1).data.attributes.at.__type, "Date");
  await service.UpdateById({ className: "RegressionRecord", fields: { owner: { type: "Pointer", targetClass: "Team" } },
    params: { objectId: "row-0", owner: "" } });
  assert.deepEqual(requests.at(-1).data.attributes, { owner: null });
  console.log("PASS 未修改日期仍按 Date 保存，清空 Pointer 写 null，编辑只提交表单字段");

  await assert.rejects(service.InsertRow({ inline:true, className:"RegressionRecord", fields:{}, params:{} }), /有效的保存回执/);
  const beforeCheck = requests.length;
  const insertLookup = { className:"RegressionRecord", filterFilds:{name:{type:"String"}}, exact:{name:true} };
  for (const old of ["其他", ["其他"]]) {
    await assert.rejects(service.checkInsert({...insertLookup,where:{name:old}}, "name", "当前"), /不在原筛选/);
  }
  assert.equal(requests.length,beforeCheck);
  console.log("PASS 缺少保存版本不确认新增，冲突的精确或清单条件未发查询");
  const { transfer, differences } = loadSource("service/entry.js", {});
  const scalar = { isTable: true, type: "String", editComponent: "ElInput" };
  const fields = {
    status: scalar, token: scalar, hidden: { ...scalar, isTable: false }, masked: { ...scalar, editComponent: "ElInputPassword" },
    disabled: { ...scalar, componentOption: { disabled: true } }, organization: scalar, only: { ...scalar, isSole: true },
    count: { isTable: true, type: "Number", editComponent: "ElInputNumber" },
    active: { isTable: true, type: "Boolean", editComponent: "ElSwitch" },
    date: { isTable: true, type: "Date", editComponent: "ElDatePicker" },
  };
  const values = { ...Object.fromEntries(Object.keys(fields).map((key) => [key, "a"])), count: 0, active: false, date: source.date };
  assert.deepEqual(transfer(fields, values, Object.keys(values)), { status: "a", count: 0, active: false, date: source.date });
  assert.deepEqual(transfer(fields, { status: ["a"], active: 1, count: NaN, date: "invalid" }, Object.keys(fields)), {});
  const diff = differences(fields, ["status", "date", "count", "active"], values,
    { ...values, count: 1, status: "b", date: source.date.toISOString() }, { ...values, count: 1, status: "c", active: true });
  assert.deepEqual(diff.map((v) => [v.key, v.local, v.changed, v.conflict]),
    [["status", true, true, true], ["count", true, true, false], ["active", false, true, false]]);
  requests.length = 0;
  await service.UpdateById({ className: "RegressionRecord", fields, params: { objectId: "row-0", count: 0 }, ifUpdatedAt: source.date.toISOString() });
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].data, { attributes: { count: 0 }, ifUpdatedAt: source.date.toISOString() });
  console.log("PASS 表单复用白名单、同值合并、三方分歧识别和带版本的单请求修改");
  requests.length = 0;
  const lookup = loadSource("utils/lookup.js", {});
  const quarter = lookup.periodDates("priorQuarter", new Date(2026, 0, 31));
  assert.deepEqual(quarter.map(lookup.calendar), ["2025-10-01", "2025-12-31"]);
  assert.deepEqual(lookup.periodDates("priorWeek", new Date(2026, 0, 4)).map(lookup.calendar), ["2025-12-22", "2025-12-28"]);
  const span = lookup.monthWindow("2024-02");
  assert.deepEqual(lookup.spanInfo(span), { days: 29, weekends: 8 });
  assert.deepEqual(lookup.adjacentWindow(span, 1).map(lookup.calendar), ["2024-03-01", "2024-03-29"]);
  assert.equal(lookup.adjacentWindow(span, 1)[1].getMilliseconds(), 999);
  assert.deepEqual(lookup.adjacentWindow(lookup.adjacentWindow(span, 1), -1), span);
  assert.throws(() => lookup.adjacentWindow([null, span[1]], 1));
  assert.throws(() => lookup.adjacentWindow(lookup.monthWindow("9999-12"), 1));
  console.log("PASS 自然季度跨年、自然周、闰月周末、等长往返与超界保护");
  const leap = lookup.periodDates("previous", new Date(2024, 2, 31));
  assert.deepEqual(leap.map(lookup.calendar), ["2024-02-01", "2024-02-29"]);
  assert.equal(leap[1].getMilliseconds(), 999);
  assert.deepEqual(lookup.periodDates("week", new Date(2026, 0, 1)).map(lookup.calendar), ["2025-12-26", "2026-01-01"]);
  assert.throws(() => lookup.boundary("2026-02-29", 0));
  assert.deepEqual(lookup.lines("a\r\n a \r\na\n\n"), ["a", " a "]);
  let history = [];
  for (let i = 0; i < 12; i++) history = lookup.remember(history, { where: { n: i, enabled: false } });
  assert.equal(history.length, 8);
  history = lookup.remember(history, { where: { enabled: false, n: 5 }, pageNum: 4, data: ["private"] });
  assert.equal(history.length, 8);
  assert.equal(history[0].pageNum, 4);
  assert(!JSON.stringify(history).includes("private"));
  const compose = (text, opts = {}) => lookup.composeSelection(lookup.selectionGrid(text),
    ["A", "B"], { column: 0, mode: "replace", ...opts });
  assert.deepEqual(compose("编号\t号\r\n1\t B \r\n2\tC\r\n3\tC", { column: 1, header: true, trim: true, mode: "union" }).values, ["A", "B", "C"]);
  assert.deepEqual(compose("B\nC", { mode: "intersect" }).values, ["B"]);
  assert.deepEqual(compose("B\nC", { mode: "subtract" }).values, ["A"]);
  assert.deepEqual(compose(" A \n\n A ").duplicates, ["3→1"]);
  assert.deepEqual(compose(" A \nA").values, [" A ", "A"]);
  assert(compose("A\nB", { mode: "subtract" }).error);
  assert(compose("A\tB\nA").error);
  assert(compose("A\tB", { column: -1 }).error);
  assert(compose("A".repeat(201)).error);
  assert(compose("\n".repeat(500)).error);
  assert(compose(Array.from({ length: 31 }, (_, index) => String(index)).join("\n")).error);
  console.log("PASS 粘贴矩形选列、集合运算、原行诊断、空结果与错列和超量拒绝");
  const prior = lookup.checkpoint({ where: { n: 0, flag: false, text: "甲" }, exact: { text: true } });
  const draft = { where: { n: 3, text: "甲", raw: ["甲", "", "甲"] }, exact: {}, sort: null };
  assert.deepEqual(lookup.changedFilters(prior, lookup.checkpoint(draft)).sort(), ["flag", "n", "raw", "text"]);
  const restored = lookup.patchFilter(lookup.patchFilter(draft, "n", prior), "flag", prior);
  assert.equal(restored.where.flag, false);
  assert.equal(restored.where.n, 0);
  assert.deepEqual(restored.where.raw, ["甲", "", "甲"]);
  assert.equal(lookup.patchFilter(restored, "text", prior).exact.text, true);
  assert.equal(draft.where.n, 3);
  const totals = [0, 5, 2].reduce((log, total) => lookup.remember(log, { ...prior, total }), []);
  assert.equal(totals.length, 1);
  assert.equal(totals[0].delta, -3);
  assert.equal(lookup.remember(totals, { where: {}, total: 2 })[0].delta, undefined);
  console.log("PASS 筛选逐项差异、保留原始清单与零和否、同条件总数变化及跨条件隔离");
  const start = requests.length;
  const queryFields = { at: { type: "Date" }, name: { type: "String", editComponent: "ElInput" } };
  for (const where of [{ at: [leap[0], null] }, { at: [...leap].reverse() }, { name: [" "] }, { name: Array(31).fill("a") }]) {
    await assert.rejects(service.findList({ className: "RegressionRecord", filterFilds: queryFields, where }));
  }
  assert.equal(requests.length, start);
  console.log("PASS 跨月与闰日、自然日边界、历史去重与容量、不留行、部分区间和非法清单不发送请求");
  const handover = loadSource("utils/handover.js", {});
  const info = { code: { type: "String" }, stock: { type: "Number" }, valid: { type: "Boolean" }, other: { type: "Object" } };
  const outputCols = ["code", "stock", "valid"].map((key) => ({ key, title: key }));
  const settings = { masked: ["code"], aliases: { stock: "+盘点" } };
  const columnsOut = handover.headings(outputCols, settings);
  assert.throws(() => handover.headings(outputCols, { ...settings, aliases: { code: "stock" } }), /重复/);
  const sourceOut = [{ code: "abc尾号1234", stock: 0, valid: false, secret: "excluded" }];
  const typed = handover.artifact(sourceOut, columnsOut, info, "json").content;
  assert.deepEqual(JSON.parse(typed).rows, [["****1234", 0, false]]);
  assert(!typed.includes("excluded") && !typed.includes("abc"));
  assert(handover.artifact(sourceOut, columnsOut, info, "csv").content.includes("'+盘点"));
  assert.throws(() => handover.artifact(sourceOut, [{ key: "other" }], info, "json"));
  assert.throws(() => handover.artifact(sourceOut, [{ key: "stock", title: "=量" }, { key: "valid", title: "'=量" }], info, "csv"), /转义后的标题重复/);
  assert.doesNotThrow(() => handover.inspectDelivery(sourceOut, columnsOut, info, "json", ["stock", "valid"], ["code"]));
  assert.throws(() => handover.inspectDelivery([...sourceOut, { code: "其他尾号1234" }], columnsOut, info, "json", [], ["code"]), /标识重复/);
  assert.throws(() => handover.inspectDelivery([{ code: "   " }], columnsOut, info, "csv", ["code"], []), /第 1 行缺少/);
  assert.throws(() => handover.inspectDelivery([{ code: "=x" }, { code: "'=x" }], outputCols, info, "csv", [], ["code"]), /标识重复/);
  console.log("PASS 输出标识按遮盖、转义后的值判重，必填不误杀零和否，标题转义后冲突阻断");
  const versionCalls = [];
  const { verifyOutput } = loadSource("service/export-review.js", {
    "@/service/api-client": { request: async ({ data }) => {
      versionCalls.push(data);
      return { count: data.limit, data: data.filters[0].value.map((objectId) => ({ objectId, updatedAt: "v1" })) };
    } },
  });
  const sampleRows = Array.from({ length: 1001 }, (_, i) => ({ objectId: "r" + i, updatedAt: "v1", code: "nonsent" }));
  assert(await verifyOutput("Table", sampleRows, columnsOut, () => true));
  assert.deepEqual(versionCalls.map((item) => item.limit), [500, 500, 1]);
  assert(!JSON.stringify(versionCalls).includes("nonsent"));
  let checks = 0;
  assert.equal(await verifyOutput("Table", sampleRows, columnsOut, () => ++checks < 2), false);
  assert.equal(versionCalls.length, 4);
  await assert.rejects(verifyOutput("Table", [{ objectId: "r1", updatedAt: "changed" }], columnsOut, () => true), { code: "EXPORT_STALE" });
  console.log("PASS 导出字段投影、标题冲突、公式防护、标量类型与遮盖，1001 行分段、取消和过期中断");
  const all = await service.findAll("RegressionRecord", { active: false, rank: 0 });
  assert.equal(all.length, 1203);
  assert.equal(new Set(all.map((item) => item.objectId)).size, 1203);
  assert.deepEqual(requests.map((item) => item.data.skip), [0, 500, 1000]);
  assert(requests[0].data.filters.some((item) => item.field === "active" && item.value === false));
  assert(requests[0].data.filters.some((item) => item.field === "rank" && item.value === 0));
  console.log("PASS 超过 500 条的选项/导出完整分页，保留 false 与 0");
  const attempts = requests.length;
  const progress = [];
  await assert.rejects(service.findAll("RegressionRecord", {}, (rows, count) => {
    progress.push([rows, count]);
    return false;
  }), /已停止/);
  assert.deepEqual(progress, [[500, 1203]]);
  assert.equal(requests.length - attempts, 1);
  console.log("PASS 1203 条完整读取三页，停止一次只发首批请求，不返回部分数据");
  for (const mode of ["missing", "changed", "duplicate", "invalid-id", "invalid-count"]) {
    paginationError = mode;
    await assert.rejects(service.findAll("RegressionRecord"), /服务器返回|分页数据/);
  }
  paginationError = "";
  console.log("PASS 不完整、重复、总数变化、无效 ID 或总数的分页不会生成截断 CSV");
  const exportFields = { name: { type: "String" }, active: { type: "Boolean", chineseName: "启用状态" }, secret: { type: "String" } };
  const { getExportColumns, selectExportColumns, generateExportData, loadExportRows, selectExportRows } = loadSource("utils/exportColumns.js", {});
  const exportCols = getExportColumns([
    { key: "name", title: "名称" }, { dataIndex: "active" }, { key: "operation" },
    { key: "name", title: "重复" }, { key: "unknown" },
  ], exportFields);
  assert.deepEqual(exportCols.map(({ key, title }) => [key, title]), [["name", "名称"], ["active", "启用状态"]]);
  assert.deepEqual(selectExportColumns(exportCols, ["secret", "active", "name"]).map((column) => column.key), ["name", "active"]);
  assert.deepEqual(generateExportData([{ name: "测试", active: false, secret: "不应导出" }], selectExportColumns(exportCols, ["active"]), exportFields), {
    columns: ["启用状态"],
    columnData: [["否"]],
  });
  console.log("PASS 导出字段选择保持可见列顺序，预览和 CSV 一致，排除隐藏字段和虚拟操作列");
  const pageRows = [{ objectId: "p1", active: false }, { objectId: "p2", count: 0 }];
  const allRows = [...pageRows, { objectId: "p3" }];
  let fetchAllCalls = 0;
  /** @returns {Promise<Array<object>>} 模拟全部授权记录，并记录网络查询次数。 */
  const fetchAllRows = async () => { fetchAllCalls += 1; return allRows; };
  const pageExport = await loadExportRows("page", pageRows, fetchAllRows);
  assert.notEqual(pageExport, pageRows);
  assert.deepEqual(pageExport, pageRows);
  assert.equal(fetchAllCalls, 0);
  assert.deepEqual(await loadExportRows("page", [], fetchAllRows), []);
  assert.equal(fetchAllCalls, 0);
  assert.deepEqual(await loadExportRows("all", pageRows, fetchAllRows), allRows);
  assert.equal(fetchAllCalls, 1);
  await assert.rejects(loadExportRows("invalid", pageRows, fetchAllRows), /无效/);
  assert.equal(fetchAllCalls, 1);
  assert.deepEqual(selectExportRows([allRows[2], { objectId: "p2" }, { objectId: "p2" }], pageRows), [pageRows[1]]);
  assert.deepEqual(selectExportRows([allRows[2]], []), []);
  console.log("PASS 当前显示页无额外查询，全部授权数据须显式选择，切换范围拒绝旧记录选择");


  const { CsvSheet } = loadSource("utils/csv.js", {});
  const dangerousValues = ["=1", " +1", "\t@SUM(A1:A3)", "\r=1", "\uFEFF-1", "＋1", "＝1", "＠1", "－1"];
  const csv = new CsvSheet(["测试"], dangerousValues.map((value) => [value]));
  assert.deepEqual(csv.content.split("\r\n").slice(1), dangerousValues.map((value) => `"'${value}"`));
  assert.equal(new CsvSheet(["标题"], [[0], [false], [null], ['逗号,引号"']]).content, '"标题"\r\n"0"\r\n"false"\r\n""\r\n"逗号,引号"""');
  console.log("PASS CSV 处理前导空白、控制字符、全角公式前缀和字面零值/引号");

  const originalDocument = global.document;
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  const originalTimeout = global.setTimeout;
  const log = [];
  let revokeLater;
  try {
    URL.createObjectURL = () => "blob:fixture";
    URL.revokeObjectURL = (url) => { assert.equal(url, "blob:fixture"); log.push("revoked"); };
    global.setTimeout = (fn, wait) => { assert(wait > 0); revokeLater = fn; return 0; };
    global.document = {
      createElement: () => ({ click: () => log.push("clicked"), remove: () => log.push("removed") }),
      body: { appendChild: () => log.push("appended") },
    };
    csv.download("test.csv");
    assert.deepEqual(log, ["appended", "clicked", "removed"]);
    revokeLater();
    assert.deepEqual(log, ["appended", "clicked", "removed", "revoked"]);
  } finally {
    global.document = originalDocument;
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    global.setTimeout = originalTimeout;
  }
  console.log("PASS CSV 下载先触发点击并清理节点，延迟回收 Blob URL");

  requests.length = 0;
  await service.findList({ className: "RegressionRecord", pageNum: 3, pageSize: 10,
    where: { tags: [], at: ["2026-11-01T00:00:00Z", "2026-11-02T00:00:00Z"] },
    filterFilds: { tags: { type: "Array" }, at: { type: "Date" } },
  });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].data.skip, 20);
  assert(!requests[0].data.filters.some((item) => item.field === "tags"));
  assert.deepEqual(requests[0].data.filters.filter((item) => item.field === "at").map((item) => item.operator),
    ["greaterThanOrEqualTo", "lessThanOrEqualTo"]);
  const advanced = {
    className: "RegressionRecord", pageNum: 2, pageSize: 10, where: { amount: [-0.25, 0], title: "示例" },
    exact: { title: true }, sort: { field: "amount", direction: "asc" },
    filterFilds: { amount: { type: "Number" }, title: { type: "String" } },
  };
  await service.findList(advanced);
  const submitted = requests.at(-1).data;
  assert.deepEqual(submitted.sort, advanced.sort);
  assert.equal(submitted.descending, undefined);
  assert.deepEqual(submitted.filters.filter((item) => item.field !== "company"), [
    { field: "amount", operator: "greaterThanOrEqualTo", value: -0.25 },
    { field: "amount", operator: "lessThanOrEqualTo", value: 0 },
    { field: "title", operator: "equalTo", value: "示例" },
  ]);
  const matches = await service.findMatching(advanced);
  assert.equal(matches.length, 1203);
  assert.deepEqual(requests.slice(-3).map((item) => item.data.skip), [0, 500, 1000]);
  for (const { data } of requests.slice(-3)) {
    assert.deepEqual(data.filters, submitted.filters);
    assert.deepEqual(data.sort, submitted.sort);
  }
  await service.findList({ ...advanced, where: { amount: [null, 0] } });
  assert.deepEqual(requests.at(-1).data.filters.filter((item) => item.field === "amount"),
    [{ field: "amount", operator: "lessThanOrEqualTo", value: 0 }]);
  const previous = requests.length;
  await assert.rejects(service.findList({ ...advanced, where: { amount: [1, 0] } }), /最小值/);
  await assert.rejects(service.findMatching({ ...advanced, where: { amount: [0, Infinity] } }), /有效/);
  assert.equal(requests.length, previous);
  acknowledgeSort = false;
  await assert.rejects(service.findMatching(advanced), /未确认排序/);
  acknowledgeSort = true;
  console.log("PASS 数值范围、文本精确、跨页匹配导出一致，逆序或服务端未确认排序不导出");
  failQuery = true;
  await assert.rejects(service.findList({ className: "RegressionRecord" }), /模拟网络失败/);
  await assert.rejects(service.findAll("RegressionRecord"), /模拟网络失败/);
  console.log("PASS 分页只查询一次，空多选不筛选，日期区间有上下界，失败不会伪造空结果");

  const client = loadSource("service/api-client.js", {});
  const api = client.default;
  let expired = 0;
  let recoveryCalls = 0;
  let finalStatus = 403;
  let recoveryStatus = 200;
  window.addEventListener("shumian-auth-expired", () => { expired += 1; });
  /** @param {object} config 必填，Axios 配置。 @returns {Promise<object>} 模拟恢复成功和重试错误，不联网。 */
  api.defaults.adapter = async (config) => {
    if (config.url === "/auth/session") {
      recoveryCalls += 1;
      if (recoveryStatus !== 200) {
        throw Object.assign(new Error("模拟恢复服务错误"), { config, response: { status: recoveryStatus, data: {} } });
      }
      return { data: { data: { user: { objectId: "test" }, csrfToken: "test-only" } }, status: 200, config, headers: {} };
    }
    const status = config._authRetry ? finalStatus : 401;
    throw Object.assign(new Error("模拟 HTTP 错误"), { config, response: { status, data: { error: { message: "模拟拒绝" } } } });
  };
  await assert.rejects(api.get("/restricted"), (error) => error.status === 403);
  assert.equal(recoveryCalls, 1);
  assert.equal(expired, 0);
  finalStatus = 500;
  await assert.rejects(api.get("/unavailable"), (error) => error.status === 500);
  assert.equal(expired, 0);
  finalStatus = 401;
  await assert.rejects(api.get("/expired"), (error) => error.status === 401);
  assert.equal(expired, 1);
  recoveryStatus = 503;
  await assert.rejects(api.get("/recovery-unavailable"), (error) => error.status === 503);
  assert.equal(expired, 1);
  recoveryStatus = 401;
  await assert.rejects(api.get("/recovery-expired"), (error) => error.status === 401);
  assert.equal(expired, 2);
  console.log("PASS 会话恢复后的 403/500 保留登录，重试 401 才退出");
  let calls = 0, recoveries = 0, resumed = 0, pause;
  window.addEventListener("shumian-auth-context-recovered", () => { resumed++; });
  client.setCsrfToken("test-only");
  /** @param {object} config 合成请求。 @returns {Promise<object>} 模拟同一恢复期的并发拒绝和账号切换，无网络与真实用户。 */
  api.defaults.adapter = async config => {
    if (config.url === "/auth/session") {
      recoveries++;
      if (pause) await pause;
      return { data:{ data:{ user:{ objectId:"test" }, csrfToken:"test-only" } }, config, status:200 };
    }
    calls++;
    if (config._authRetry) return {data:{}, config, status:200};
    throw Object.assign(new Error("模拟认证中断"),{ config, response:{status:401} });
  };
  await Promise.all(["post","put","patch","delete"].map(method =>
    assert.rejects(api.request({ method, url:"/data/Test" }), error => error.code === "AUTH_REPLAY_BLOCKED")));
  assert.deepEqual([calls,recoveries,resumed],[4,1,1]);
  assert.equal((await api.get("/test")).status,200);
  assert.equal(calls,6);
  let resume;
  pause = new Promise(done => { resume = done; });
  const late = api.get("/late");
  await new Promise(done => setImmediate(done));
  assert.equal(recoveries,3);
  client.clearCsrfToken();
  client.setCsrfToken("another-test");
  resume();
  await assert.rejects(late, error => error.code === "SESSION_CHANGED");
  assert.deepEqual([calls,resumed,client.getCsrfToken()],[7,2,"another-test"]);
  await assert.rejects(api.get("/different"),error=>error.code === "SESSION_CHANGED");
  assert.equal(expired,3);
  assert.equal(resumed,2);
  assert.equal(client.getCsrfToken(),null);
  console.log("PASS 401 四种写法只发四次且共用一次恢复，GET 重试一次，迟到恢复不能覆盖新登录，令牌变化清理");
}

main().catch((error) => { console.error(error); process.exitCode = 1; });

const { captureView } = loadSource("service/views.js", { "@/service/api-client": {} });
assert.deepEqual(captureView({
  className: "Ignored", current: 7, total: 100, pageSize: 20,
  where: { title: "已完成", count: [0, null], paid: false, blank: "", empty: [null, null] },
  exact: { title: true, blank: true },
}, ["count", "title"], "large"), {
  where: { title: "已完成", count: [0, null], paid: false },
  exact: { title: true }, columns: ["count", "title"], density: "large", pageSize: 20, sort: null,
});
console.log("PASS 个人视图保留零值、布尔及精确条件，排除空条件、页码和元数据");

const desk = loadSource("service/desk.js", { "@/service/api-client": {}, vue: {} });
const menu = { path: "ops", name: "业务", menu: true, children: [
  { menu: true, path: "member", objectId: "a", name: "成员" },
  { menu: false, path: "hidden", objectId: "b" },
  { menu: true, path: "../escape", objectId: "c" },
  { menu: true, path: "revoked", objectId: "d" },
] };
assert.deepEqual(desk.deskPages([menu], ["a", "b", "c"]), [{ id: "a", group: "业务", name: "成员", path: "/ops/member" }]);
assert.deepEqual(desk.deskPages([{ ...menu, menu: false }], null), []);
const agenda = [
  { title: "A", done: false, due: "2026-12-26", priority: "normal" },
  { title: "B", done: false, due: "2026-12-26", priority: "high" },
  { title: "C", done: true, due: "2026-12-01" },
  { title: "D", done: false, due: "" },
];
assert.deepEqual(desk.taskList(agenda, "2026-12-26", "today").map((item) => item.title), ["B", "A"]);
assert.equal(desk.taskList(agenda, "2026-12-26", "late").length, 0);
assert.equal(desk.taskList(agenda, "2026-12-27", "late").length, 2);
assert.equal(agenda[0].title, "A");
console.log("PASS 工作台隐藏菜单、错误路径、撤权、日期边界与优先级排序");

const drafts = loadSource("utils/schemaDraft.js", {});
const parsed = drafts.parseColumns("stock\t库存\t数字\nenabled\t启用\t是非");
assert.deepEqual(drafts.toDefinitions(parsed).map((item) => item.fieldOption.editComponent), ["ElInputNumber", "ElSwitch"]);
assert.throws(() => drafts.parseColumns("sku\t名称\t文本\nwrong"));
assert.throws(() => drafts.toDefinitions([drafts.draftField("organization", "所属组织")]));
assert.throws(() => drafts.readBlueprint('{"format":"admin-fields-v1","fields":[{"type":"__proto__"}]}'));
const safeDraft = drafts.readBlueprint(JSON.stringify({ format: "admin-fields-v1", fields: [{ ...parsed[0], editComponent: "ignored", companyId: "ignored" }] }));
assert.deepEqual(safeDraft, parsed.slice(0, 1));
assert.deepEqual(drafts.cloneColumns([
  { formState: { fieldName: "objectId", fieldType: "String" }, optionState: {} },
  { formState: { fieldName: "manager", fieldType: "Pointer" }, optionState: {} },
  { formState: { fieldName: "stock", fieldType: "Number" }, optionState: { chineseName: "库存", isTable: true, isFilter: true, defaultValue: 5 } },
]), parsed.slice(0, 1));
console.log("PASS 表格草稿类型、禁止保留键、排除关联和默认值、不导入任意组件");
const header = drafts.fromHeader("field1\t数量\tCompany\tsku\r\n", [{ key: "Field2" }]);
assert.deepEqual(header.map((row) => row.key), ["field1", "field3", "field4", "sku"]);
for (const text of ["a\ta", "x\nrow", "x\t", "\ta", "a\tb\n\n"]) assert.throws(() => drafts.fromHeader(text, []));
const overlay = drafts.compareColumns(header, [drafts.draftField("SKU", "编码"), drafts.draftField("ref", "外码")]);
assert.equal(overlay[0].picked, false);
assert.deepEqual(drafts.mergeColumns(header, overlay).map((row) => row.key), ["field1", "field3", "field4", "sku", "ref"]);
overlay[0].picked = true;
assert.equal(drafts.mergeColumns(header, overlay)[3].key, "SKU");
assert.equal(header[3].key, "sku");
assert.throws(() => drafts.compareColumns(header, [header[1], header[1]]));
assert.throws(() => drafts.mergeColumns(Array(32).fill(header[0]), overlay));
assert.deepEqual(drafts.arrange(header, [1, 3], "start").map((row) => row.key), ["field3", "sku", "field1", "field4"]);
assert.throws(() => drafts.arrange(header, [0, 1, 2, 3], "hidden"));
console.log("PASS 表头生成、字段冲突保留、显式采纳、容量与排序稳定性");

assert.throws(() => drafts.readBlueprint(JSON.stringify({ format: "admin-fields-v1", fields: [{ ...parsed[0], type: ["Number"] }] })));
assert.throws(() => drafts.readBlueprint(JSON.stringify({ format: "admin-fields-v1", fields: [parsed[0]], ignored: "名".repeat(12000) })));
console.log("PASS 不接受数组型字段类型和超出 UTF-8 字节限制的 JSON");

{
  const { viewDiff } = loadSource("utils/viewDiff.mjs",{});
  const view = { where: { status: ["私密一","私密二"], q: [0,5] }, exact: {}, columns: ["a","b","c"], density: "small", pageSize: 10 };
  assert.deepEqual(viewDiff({ view },{ ...view, where: { ...view.where, status: ["私密二","私密一"] } }),["条件与布局一致"]);
  const diff = viewDiff({view},{ ...view, columns: ["c","d","a"], where: { q: [1,2], level: false } },{ mode: "cards" });
  assert.equal(diff.length,7);
  assert(!JSON.stringify(diff).includes("私密"));
  console.log("PASS 视图对照忽略清单顺序，辨认零与否、列增减、排序和卡片差异且不输出条件值");
}

{
  const { incoming, compareTables, indexFields } = loadSource("service/schemaCatalog.js",{});
  const tables = [
    { key:"Origin", fields:[{key:"owner",target:"Origin",label:"本表"},{key:"next",target:"Batch",label:"相邻表"}] },
    { key:"Batch", fields:[{key:"owner",target:"Origin",label:"上游表"}] },
    { key:"Stage", fields:[{key:"source",target:"Batch",label:"批次",required:true,disabled:true}] },
  ];
  assert.deepEqual(incoming(tables,"Origin").map(row => row.depth),[1,1,2,2]);
  assert.deepEqual(compareTables(tables[0],tables[0]),[]);
  assert.deepEqual(indexFields(tables).at(-1).hints,["必填但禁用"]);
  assert.deepEqual(incoming(tables,"Stage"),[]);
  console.log("PASS 字段目录自引用和环不重复遍历，与自身比较无差异，必填禁用可定位");
}

{
  const { taskCriteria, taskReview } = loadSource("utils/task-filter.mjs", {});
  const tasks = [
    { title: "首日", due: "2028-02-29", page: "a", estimate: 5, spent: 0 },
    { title: "末日", due: "2028-03-06", page: null, estimate: 10, spent: 15 },
    { title: "次日", due: "2028-03-07", page: "b" },
    { title: "待安排", due: "", page: null, spent: 6 },
  ];
  /** @param {object} overrides 筛选输入。 @returns {object} 固定日历下的结果及可比工时。 */
  const review = (overrides) => taskReview(tasks, { ...taskCriteria(), ...overrides }, "2028-02-29");
  assert.deepEqual(review({ period: "week" }).rows, tasks.slice(0, 2));
  assert.deepEqual(review({ period: "none" }).rows, [tasks[3]]);
  assert.deepEqual(review({ period: "range", start: "2028-03-06", end: "2028-03-06" }).rows, [tasks[1]]);
  assert(review({ period: "range", start: "2027-02-29", end: "2028-03-06" }).error);
  assert.deepEqual(review({ linked: "none", rank: "short" }).rows, [tasks[1], tasks[3]]);
  assert.deepEqual(review({ rank: "over" }).rows, [tasks[1], tasks[0], tasks[2], tasks[3]]);
  assert.deepEqual(review({}).summary, { estimate: 15, spent: 21, estimated: 2, recorded: 3, comparable: 2, delta: 0 });
  assert.deepEqual(review({ time: "empty" }).rows, [tasks[2]]);
  assert.deepEqual(review({ time: "recorded", rank: "spent" }).rows, [tasks[1], tasks[3], tasks[0]]);
  assert.deepEqual(review({ rank: "spent" }).rows, [tasks[1], tasks[3], tasks[0], tasks[2]]);
  assert(review({ period: "range", start: "0000-01-01", end: "2028-03-06" }).error);
  assert.deepEqual(review({ linked: "id:b", time: "missing" }).rows, [tasks[2]]);
  console.log("PASS 待办筛选闰日七天、起止边界、无日期、空工时、零实耗、按可比项求差与稳定次序");
}

{
  const { taskExportColumns, taskExportRows } = loadSource("utils/task-export.mjs", {});
  const { CsvSheet } = loadSource("utils/csv.js", {});
  const tasks = [
    { id: "private-task", title: '=SUM(1,2)', page: "private-page", done: false, priority: "high", due: "2027-01-04", estimate: 10, spent: 0 },
    { id: "another-private", title: '带"引号"', page: "missing-page", done: true },
    { title: "没有关联", page: null, estimate: 0 },
  ];
  const pages = new Map([["private-page", {group: "运营", name: "台账", path: "/private/path"}]]);
  const result = taskExportRows(tasks, pages);
  assert.deepEqual(result, [
    ["=SUM(1,2)", "未完成", "重要", "2027-01-04", "运营", "台账", 10, 0],
    ['带"引号"', "已完成", "普通", "", "", "不可用", "", ""],
    ["没有关联", "未完成", "普通", "", "", "", 0, ""],
  ]);
  const csv = new CsvSheet(taskExportColumns, result).content;
  assert(csv.includes("\"'=SUM(1,2)\""));
  assert(csv.includes('"带""引号"""'));
  assert(!csv.includes("private") && !csv.includes("missing-page"));
  assert.equal(csv.split("\r\n").length, 4);
  assert.equal(tasks[0].page, "private-page");
  console.log("PASS 个人待办 CSV 有序匹配、空值与零、固定列、关联页面缺失与公式防护");
}
