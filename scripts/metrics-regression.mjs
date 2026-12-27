/** 使用静态样本验证查看范围、条件对照及修复提示，不请求接口。 */
import assert from "node:assert/strict";
import { issue, headroom, comparable, contrast } from "../src/utils/metrics.mjs";
const base = { id: "a", definition: { key: "stock", kind: "sum", low: 0, high: 3 }, result: { value: 3, count: 2, samples: 2 } };
const row = { ...base, id: "b", result: { value: 0, count: 1, samples: 1 } };
assert.equal(contrast(base, row), "差额 -3 · 相对变化 -100%");
assert.equal(contrast(row, base), "差额 3 · 基准非正，不计算百分比");
assert(!comparable(base, base));
assert(!comparable(base, { ...row, definition: { ...row.definition, key: "price" } }));
assert(!comparable(base, { ...row, definition: { ...row.definition, kind: "average" } }));
assert(!comparable(base, { ...row, result: { value: null } }));
assert.equal(headroom(base.definition, base.result), "高于或等于下限 3 · 上限余量 0");
assert.equal(headroom({ low: 0, high: null }, { value: -1 }), "距下限还差 1");
assert.equal(headroom({ low: 0, high: 3 }, { value: null }), "");
assert.equal(issue({ stale: true }), "配置失效");
assert.equal(issue({ error: "x" }), "检查失败");
assert.equal(issue({ result: { count: 0, samples: 0 } }), "没有匹配行");
assert.equal(issue({ result: { count: 3, samples: 2 } }), "缺少 1 个样本");
assert.equal(issue(row), "");
console.log("PASS 指标对照、基准零、同字段同统计限制、阈值差额、缺样和失效分流");

assert.equal(issue({ definition: { kind: "runway" }, result: { count: 3, samples: 3, value: null } }), "没有今天或未来的日期");
