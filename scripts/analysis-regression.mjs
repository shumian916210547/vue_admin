import assert from "node:assert/strict";
import { summary, evaluate, missing } from "../src/utils/analysis.mjs";

const rows = [
  ["a", false, 0, "2026-01-01T00:00:00.000Z"],
  ["b", true, 10, "2026-02-01T00:00:00.000Z"],
  ["a", false, -4, "2026-02-02T00:00:00.000Z"],
  [" ", null, null, null],
];
const columns = ["String", "Boolean", "Number", "Date"].map((type) => ({ type, title: type }));
const check = (mode, options) => evaluate({ rows, columns, mode, dimension: 0, measure: 2, second: 1, ...options });
assert(!missing(0) && !missing(false) && missing("  "));
assert.deepEqual(summary(rows, 2), ["3", "6", "2", "0", "-4", "10"]);
assert.equal(summary([[0], [1]], 0)[3], "0.5");
assert.equal(summary([[null]], 0)[1], "—");
assert.equal(check("missing").items[1].cells[1], 1);
assert.deepEqual(check("group").items[0].cells, ["a", 2, "50.0%", "-4"]);
assert.deepEqual(check("pivot").items[0].cells, ["a", 2, 0, 0, 2]);
assert(check("pivot", { second: 0 }).hint);
assert(check("pivot", { rows: Array.from({ length: 13 }, (_, i) => ["a", i]) }).hint);
assert.equal(check("duplicate", { keys: [0, 1] }).items[0].source.length, 2);
assert.equal(check("duplicate", { keys: [0, 2] }).items.length, 0);
assert.equal(check("range", { low: "0", high: "10" }).items.length, 1);
assert.equal(check("range", { low: "", high: "0" }).items[0].cells[2], "高于上限");
assert(check("range", { low: "2", high: "1" }).hint);
assert(check("range", { low: "", high: "0x10" }).hint);
assert.equal(check("compare", { chosen: [0, 2], changed: true }).items.length, 2);
const period = check("time", { dimension: 3, period: "month" }).items;
assert.equal(period[1].cells.at(-1), 1);
assert.equal(period[2].cells.at(-1), "—");
assert.equal(check("time", { dimension: 3, period: "day" }).items.length, 4);
console.log("PASS 核对统计、分组与日期、透视、组合判重、缺失、阈值及行间差异");

import { reconcile } from "../src/utils/reconcile.mjs";
const compare = (pasted, tolerance = "0") => reconcile({
  rows: [["A", 0], ["B", 3], ["B", 5], ["C", null], ["D", 0.1], ["", 4]],
  dimension: 0, measure: 1, pasted, tolerance, differences: true,
  columns: [{ type: "String", title: "编号" }, { type: "Number", title: "库存" }],
});
const checked = compare("A\t0\r\nB\t5\r\nC\t10\r\nE\t1\r\nD\t0.2", "0.1");
assert.deepEqual(checked.items.map((row) => row.cells[1]), ["台账缺少标识", "重复标识，请核实", "台账缺少数值", "仅实测表"]);
assert.equal(compare("A\t1\nA\t2").items[1].cells[1], "重复标识，请核实");
for (const input of ["A\t0\nB\t=2", " A\t1", "A\t1\t2", "A\t1\n".repeat(501)]) assert(compare(input).hint);
assert(compare("A\t1", "-1").hint);
console.log("PASS 只读清单对账，双向缺失、重复与容差、超量和格式拒绝");
