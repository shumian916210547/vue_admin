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
  assert.match(data_dict({ key: "value" }, { value: { __type: "Date", iso: source.date.toISOString() } }, { value: { type: "Date" } }), /^2026-11-01 /);
  console.log("PASS 列表/预览/CSV 保留数值零和否，空日期不显示当前时间，空数组不报错");

  const requests = [];
  let failQuery = false;
  /** @param {object} options 必填，API 请求。 @returns {Promise<object>} 内存分页或保存结果；模拟错误时拒绝。 */
  async function request(options) {
    requests.push(options);
    if (options.url !== "/data/query") return { objectId: "saved", ...options.data.attributes };
    if (failQuery) throw new Error("模拟网络失败");
    const { skip = 0, limit = 500 } = options.data;
    return {
      data: Array.from({ length: Math.min(limit, Math.max(0, 1203 - skip)) }, (_, index) => ({ objectId: `row-${skip + index}` })),
      count: 1203,
    };
  }
  const noOp = () => {};
  const mocks = {
    "./api-client": { request, clearCsrfToken: noOp, setCsrfToken: noOp },
    "element-plus": { ElNotification: { error: noOp, success: noOp } },
  };
  const cache = new Map();
  const Parse = loadSource("service/parse-client.js", mocks, cache).default;
  const service = loadSource("service/base.service.js", mocks, cache);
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

  requests.length = 0;
  const all = await service.findAll("RegressionRecord", { active: false, rank: 0 });
  assert.equal(all.length, 1203);
  assert.equal(new Set(all.map((item) => item.objectId)).size, 1203);
  assert.deepEqual(requests.map((item) => item.data.skip), [0, 500, 1000]);
  assert(requests[0].data.filters.some((item) => item.field === "active" && item.value === false));
  assert(requests[0].data.filters.some((item) => item.field === "rank" && item.value === 0));
  console.log("PASS 超过 500 条的选项/导出完整分页，保留 false 与 0");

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
  failQuery = true;
  await assert.rejects(service.findList({ className: "RegressionRecord" }), /模拟网络失败/);
  await assert.rejects(service.findAll("RegressionRecord"), /模拟网络失败/);
  console.log("PASS 分页只查询一次，空多选不筛选，日期区间有上下界，失败不会伪造空结果");

  const api = loadSource("service/api-client.js", {}).default;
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
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
