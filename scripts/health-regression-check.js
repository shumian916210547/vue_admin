"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { transformSync } = require("@babel/core");
const { parse, compileScript } = require("@vue/compiler-sfc");
const { createRenderer, h, nextTick } = require("vue");

/**
 * 在测试进程中执行 ES 模块，支持注入网络服务和组件替身。
 * @param {string} source 必填，ES 模块源码或 SFC 编译产物。
 * @param {Record<string, object>} [mocks] 可选，import 标识到替身的映射。
 * @returns {object} 编译后的模块导出；不联网，也不写源文件。
 */
function evaluate(source, mocks = {}) {
  const code = transformSync(source, {
    babelrc: false,
    configFile: false,
    plugins: [require.resolve("@babel/plugin-transform-modules-commonjs")],
  }).code;
  const module = { exports: {} };
  /** @param {string} id import 标识。 @returns {object} 已知替身或 Node 依赖。 */
  const importModule = (id) => Object.prototype.hasOwnProperty.call(mocks, id) ? mocks[id] : require(id);
  new Function("require", "module", "exports", code)(importModule, module, module.exports);
  return module.exports;
}

/**
 * 读取项目源码，用现有 Babel、Vue 编译器测试真实请求服务与 Vue 渲染逻辑。
 * @param {string} filename src 下相对路径。
 * @returns {string} UTF-8 文本。
 */
function readSource(filename) {
  return fs.readFileSync(path.join(__dirname, "../src", filename), "utf8");
}

/** @returns {Promise<void>} 模拟同源 HTTP 响应，验证诊断不会清理会话、泄露错误消息或报告虚假的健康状态。 */
async function testTransport() {
  const values = new Map([["shumian_admin_csrf", "test-session"]]);
  global.sessionStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
  global.window = new EventTarget();
  window.__SHUMIAN_CONFIG__ = {};
  let expired = 0;
  window.addEventListener("shumian-auth-expired", () => { expired += 1; });
  const client = evaluate(readSource("service/api-client.js"));
  const service = evaluate(readSource("service/readiness.service.js"), { "./api-client": client });
  let status = 200;
  let body = { data: { status: "ready" } };
  let requests = 0;
  const signal = new AbortController().signal;
  /** @param {object} config Axios 请求配置。 @returns {Promise<object>} 仅内存 HTTP 模拟数据。 */
  client.default.defaults.adapter = async (config) => {
    requests += 1;
    assert.equal(config.url, "/readiness");
    assert.equal(config.method, "get");
    assert.equal(config.timeout, 5_000);
    assert.equal(config.skipAuthRecovery, true);
    assert.equal(config.signal, signal);
    if (status === 200) return { status, data: body, headers: {}, config };
    throw Object.assign(new Error("内部私有错误"), {
      config,
      response: status ? { status, data: { error: { message: "内部私有错误" } } } : undefined,
    });
  };
  assert.equal(await service.getServiceReadiness(signal), "ready");
  body = { data: { status: "ok" } };
  assert.equal(await service.getServiceReadiness(signal), "unknown");
  body = null;
  assert.equal(await service.getServiceReadiness(signal), "unknown");
  status = 503;
  assert.equal(await service.getServiceReadiness(signal), "unavailable");
  status = 404;
  assert.equal(await service.getServiceReadiness(signal), "unsupported");
  for (const failure of [401, 403, 500, 0]) {
    status = failure;
    assert.equal(await service.getServiceReadiness(signal), "unknown");
  }
  assert.equal(requests, 9);
  assert.equal(expired, 0);
  assert.equal(values.get("shumian_admin_csrf"), "test-session");
  console.log("PASS 就绪检测分类、有限超时、旧版兼容、网络错误和会话隔离");
}

/**
 * 创建内存节点，提供 Vue renderer 所需的节点类型、属性及子节点。
 * @param {string} type 元素或文本节点类型。
 * @param {string} [text] 可选文本。
 * @returns {{type: string, text: string, props: object, children: Array, parent: object|null}} 模拟 DOM 节点。
 */
function node(type, text = "") {
  return { type, text, props: {}, children: [], parent: null };
}

/** @param {object} target 有子节点的内存节点。 @returns {string} 递归提取用户可见文本。 */
function textOf(target) {
  return target.text + target.children.map(textOf).join(" ");
}

/** @param {object} target 内存节点。 @param {string} type 元素标签。 @returns {object|undefined} 第一个匹配的节点。 */
function find(target, type) {
  if (target.type === type) return target;
  for (const child of target.children) {
    const result = find(child, type);
    if (result) return result;
  }
}

/** @returns {Promise<void>} 实际编译并渲染 Vue 组件，验证手动刷新、竞态、状态文案和卸载取消。 */
async function testComponent() {
  let resolve;
  let calls = 0;
  let signal;
  /** @param {AbortSignal} value 请求取消信号。 @returns {Promise<string>} 由测试控制结果及完成时机的请求。 */
  const getServiceReadiness = (value) => {
    calls += 1;
    signal = value;
    return new Promise((settle) => { resolve = settle; });
  };
  const { descriptor } = parse(readSource("components/SystemHealthCard.vue"));
  const compiled = compileScript(descriptor, { id: "health-regression", inlineTemplate: true });
  const component = evaluate(compiled.content, {
    "@/service/readiness.service": { getServiceReadiness },
    "@element-plus/icons-vue": { Refresh: { render: () => h("i") } },
  }).default;

  /** @param {object} child 子节点。 @returns {void} 从父节点移除子节点。 */
  const remove = (child) => {
    if (!child.parent) return;
    child.parent.children = child.parent.children.filter((item) => item !== child);
    child.parent = null;
  };
  const renderer = createRenderer({
    createElement: node,
    createText: (text) => node("#text", text),
    createComment: () => node("#comment"),
    patchProp: (el, key, previous, value) => { el.props[key] = value; },
    insert: (el, target, anchor = null) => {
      remove(el);
      el.parent = target;
      const index = anchor ? target.children.indexOf(anchor) : -1;
      if (index < 0) target.children.push(el);
      else target.children.splice(index, 0, el);
    },
    remove,
    setText: (el, text) => { el.text = text; },
    setElementText: (el, text) => { el.text = text; el.children = []; },
    parentNode: (el) => el.parent,
    nextSibling: (el) => el.parent?.children[el.parent.children.indexOf(el) + 1] || null,
  });
  const root = node("root");
  const app = renderer.createApp(component);
  app.component("el-button", {
    props: ["loading", "disabled"],
    render() { return h("button", { disabled: this.disabled }, this.$slots.default?.()); },
  });
  app.component("el-icon", { render() { return h("span", this.$slots.default?.()); } });
  const exposed = app.mount(root);
  await nextTick();
  assert.equal(calls, 1);
  assert.match(textOf(root), /检测中/);
  const pending = exposed.refresh();
  assert.equal(calls, 1);
  resolve("ready");
  await pending;
  await nextTick();
  assert.match(textOf(root), /基础服务就绪/);
  assert.match(textOf(root), /最近检测/);
  assert.ok(find(root, "time").props.datetime);

  find(root, "button").props.onClick();
  assert.equal(calls, 2);
  const second = exposed.refresh();
  await nextTick();
  assert.match(textOf(root), /检测中/);
  assert.equal(find(root, "button").props.disabled, true);
  resolve("unsupported");
  await second;
  await nextTick();
  assert.match(textOf(root), /服务器暂不支持检测/);
  assert.doesNotMatch(textOf(root), /基础服务就绪/);

  const third = exposed.refresh();
  resolve("unavailable");
  await third;
  await nextTick();
  assert.match(textOf(root), /基础服务暂未就绪/);
  const fourth = exposed.refresh();
  resolve("unknown");
  await fourth;
  await nextTick();
  assert.match(textOf(root), /状态未知/);

  const last = exposed.refresh();
  app.unmount();
  assert.equal(signal.aborted, true);
  resolve("ready");
  await last;
  await nextTick();
  assert.equal(root.children.length, 0);
  console.log("PASS 系统健康组件真实 Vue 渲染、刷新去重、加载、重试、时间戳和卸载取消");
}

/** @returns {Promise<void>} 执行所有新增回归测试，失败由入口设置非零退出码。 */
async function main() {
  await testTransport();
  await testComponent();
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
