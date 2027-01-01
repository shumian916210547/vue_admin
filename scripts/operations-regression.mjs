import assert from "node:assert/strict";
import { operations, groupLabel, matchGroups, groupError } from "../src/utils/operations.mjs";

const rows = [
  { label: false, outputs: [0], samples: 2, missing: 0, invalid: 1 },
  { label: true, outputs: [-3], samples: 3, missing: 0, invalid: 0 },
  { label: null, outputs: null, samples: 0, missing: 1, invalid: 0 },
  { label: "", outputs: [null], samples: 1, missing: 0, invalid: 0 },
  { label: "华东", outputs: [9], samples: 5, missing: 1, invalid: 1 },
];
const original = structuredClone(rows);
const range = { keyword: "", order: 0, ascending: false, issue: "", minimum: "", top: 0, lower: "", upper: "" };
/** @param {object} overrides 指标及范围。@returns {unknown[]} 匹配的原始标签，无副作用。 */
const list = overrides => matchGroups(rows, { ...range, ...overrides }).map(row => row.label);
assert.equal(new Set(rows.map(row => groupLabel(row.label))).size, 5);
assert.deepEqual(list({ ascending: true }), [true, false, "华东", null, ""]);
assert.deepEqual(list({ lower: 0, upper: 0 }), [false]);
assert.deepEqual(list({ issue: "empty" }), [null, ""]);
assert.deepEqual(list({ issue: "excluded", minimum: 1, top: 1 }), ["华东"]);
assert.deepEqual(list({ order: -1, top: 3 }), ["华东", true, false]);
assert.deepEqual(list({ keyword: "未填写" }), [null]);
assert.deepEqual(rows, original);
assert(groupError({ ...range, lower: 5, upper: 0 }));
assert(groupError({ ...range, minimum: 0.1 }));
assert.equal(groupError(range), "");
assert.equal(Object.keys(operations).length, 9);
console.log("PASS 分组异常、样本门槛、零边界、负数排名、缺基数末置与假值标签");
