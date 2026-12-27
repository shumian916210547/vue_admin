import assert from "node:assert/strict";
import { parseSheet, align } from "../src/utils/intake.mjs";
const raw = parseSheet('\uFEFF货品,库存,说明\r\n"铜,件",0,"双""引号\n跨行"\r\n乙,-1,', ",");
assert.deepEqual(raw.cells, [["铜,件", "0", '双"引号\n跨行'], ["乙", "-1", ""]]);
const columns = [{ key: "name", label: "名称" }, { key: "stock", label: "库存" }];
assert.deepEqual(align(raw.headers, columns, { headers: ["货品"], keys: ["name"] }), ["name", "stock", ""]);
assert.deepEqual(align(raw.headers, columns, { headers: ["库存"], keys: ["gone"] }), ["", "", ""]);
for (const broken of ["名,名\n甲,2", "名,数量\n甲", '名称\n"未闭合', '名称\n"甲"乙', "名\n" + "甲\n".repeat(21)]) assert.throws(() => parseSheet(broken, ","));
assert.deepEqual(parseSheet("名\t数\n甲\t0", "\t").cells, [["甲", "0"]]);
console.log("PASS CSV/TSV 引号换行与空值，列映射失效、超限及结构检查");

import { parsePolicy } from "../src/utils/policy.mjs";
const policy = { format: "admin-quality-v1", fields: [{ key: "stock", type: "Number" }], rules: [{ key: "stock", kind: "min", value: "0" }] };
assert.deepEqual(parsePolicy(JSON.stringify(policy)), policy);
assert.throws(() => parsePolicy(JSON.stringify({ ...policy, tenant: "x" })));
assert.throws(() => parsePolicy(JSON.stringify({ ...policy, fields: [{ key: "stock", type: "Pointer" }] })));
assert.throws(() => parsePolicy("x"));
console.log("PASS 规则包本地解析、额外属性、非法类型与非 JSON 拒绝");

import { draftRows, project, matchLines } from "../src/utils/repairs.mjs";
const source = [["忽略", "0", ""], ["私密", "0", " "], ["无", "01", "否"]];
const draft = draftRows(source);
draft[0].held = true;
draft[2].values[1] = "1";
assert.equal(source[2][1], "01");
assert.deepEqual(matchLines(draft, 2, "", "x"), [2]);
assert.deepEqual(matchLines(draft, 1, "0", "1"), [2]);
assert.deepEqual(matchLines(draft, 1, "0", "0"), []);
const map = ["", "qty", "state"];
assert.deepEqual(project(draft, map), { lines: [2, 3], cells: [["0", " "], ["1", "否"]] });
assert.deepEqual(project(draft, map, true), { lines: [1], cells: [["0", ""]] });
console.log("PASS 原稿隔离、暂缓分流、行号还原、空白填补、精确替换和忽略列剔除");

import { related, allowedRules } from "../src/utils/policy.mjs";
const fields = [{ key: "amount", type: "Number" }, { key: "target", type: "Number" }, { key: "state", type: "String" }];
const pair = { key: "amount", kind: "ceiling", value: "target" };
assert.deepEqual(related(pair, fields), [fields[1]]);
assert(allowedRules(pair, fields, true).some(([kind]) => kind === "ceiling"));
assert(!allowedRules(pair, fields, false).some(([kind]) => kind === "ceiling"));
assert(!allowedRules(pair, fields, true).some(([kind]) => kind === "oneOf"));
assert(!allowedRules(pair, [fields[0]], true).some(([kind]) => kind === "ceiling"));
const combined = { ...policy, fields: fields.slice(0, 2), rules: [pair] };
assert.deepEqual(parsePolicy(JSON.stringify(combined)), combined);
assert.throws(() => parsePolicy(JSON.stringify({ ...combined, fields: fields.slice(0, 1) })));
console.log("PASS 关联字段候选、分类型配置、旧版能力降级、移交遗漏第二列即阻止");

import { prepare } from "../src/utils/prepare.mjs";
/** @param {string} mode 动作。 @param {string[][]} cells 原始格。 @param {object} [extra] 附加参数。 @returns {object} 拟修改项目。 */
function plan(mode, cells, extra = {}) {
  return prepare(draftRows(cells), [0, 1], { mode, column: 0, ...extra });
}
const grouped = plan("grouped", [["-1,234.50"], ["0,01"], ["9,007,199,254,740,990.5"], ["1.234,00"]]);
assert.deepEqual(grouped.edits.map((e) => e.value), ["-1234.50", "9007199254740990.5"]);
assert.deepEqual(grouped.warnings, [2, 4]);
const dates = plan("date", [["2024年2月29日"], ["2025/2/29"], ["1.2.2025"], ["2026-12-26"], ["2026/1.1"]]);
assert.deepEqual(dates.edits.map((e) => e.value), ["2024-02-29"]);
assert.deepEqual(dates.warnings, [2, 3, 5]);
assert(plan("map", [["甲"]], { source: "甲\t乙\n甲\t丙" }).error);
const swaps = plan("map", [["甲"], ["乙"], ["丙"]], { source: "甲\t乙\n乙\t甲" });
assert.deepEqual(swaps.edits.map((e) => e.value), ["乙", "甲"]);
assert.deepEqual(swaps.warnings, [3]);
assert(plan("split", [["甲/乙", ""]], { other: 2, delimiter: "/" }).error);
const split = plan("split", [["甲/乙", "已有值"], ["甲/乙", ""], ["丙/丁/戊", ""]], { other: 1, delimiter: "/" });
assert.deepEqual(split.warnings, [1, 3]);
assert.deepEqual(split.edits.map((e) => e.value), ["乙", "甲"]);
const filled = draftRows([["0", "1"], ["", "2"], ["暂缓", "3"], ["", "4"], ["A", ""], ["", ""], ["", "5"]]);
filled[2].held = true;
const carry = prepare(filled, [0, 1], { mode: "carry", column: 0 });
assert.deepEqual(carry.edits.map((e) => e.value), ["0"]);
assert.deepEqual(carry.warnings, [4, 6, 7]);
assert.equal(filled[1].values[0], "");
const repeats = plan("repeat", [["x", "1", "a"], ["x", "1", "b"], ["x", "2"], ["", ""]]);
assert.deepEqual(repeats.edits, [{ index: 1, held: true, first: 1 }]);
assert.deepEqual(repeats.warnings, [4]);
assert.throws(() => parseSheet("名\n" + "甲".repeat(22000), ","));
assert.equal(parseSheet("名\n" + "甲".repeat(21844), ",").cells.length, 1);
console.log("PASS 草稿整理的空行与暂缓断点、零值、文本千分位、实际日历、转码冲突与交换、分列保护、重复行和多字节边界");

{
  const current = [...fields, { key: "active", type: "Boolean" }];
  assert(!allowedRules(pair,current,true).some(([kind]) => kind === "pairUnique"));
  assert(allowedRules(pair,current,true,true).some(([kind]) => kind === "pairUnique"));
  assert.deepEqual(related({ key: "amount", kind: "whenTrue" },current), [current[3]]);
  assert.deepEqual(related({ key: "amount", kind: "same" },current), [current[1]]);
  assert(!allowedRules(pair,current,true,true).some(([kind]) => kind === "code"));
  const changed = { ...combined, rules: [{ ...pair, kind: "pairUnique" }] };
  assert.deepEqual(parsePolicy(JSON.stringify(changed)),changed);
  assert.throws(() => parsePolicy(JSON.stringify({ ...changed, fields: fields.slice(0,1) })));
  console.log("PASS 业务规则能力协商、组合包引用、同型确认与是非条件选列");
}
import { conflicts } from "../src/utils/policy.mjs";
assert.equal(conflicts([{ key: "x",kind: "same",value: "y" }, { key: "y",kind: "different",value: "x" }]).length,1);
assert.equal(conflicts([{ key: "x",kind: "exclusive",value: "y" }, { key: "y",kind: "requiredWith",value: "x" }]).length,1);
assert.deepEqual(conflicts([{ key: "x",kind: "prefix",value: "P" }, { key: "x",kind: "oneOf",value: "PA|XB" }]),[]);
assert.equal(conflicts([{ key: "x",kind: "prefix",value: "P" }, { key: "x",kind: "oneOf",value: "A|XB" }]).length,1);
console.log("PASS 规则草稿反向矛盾、条件必填与互斥、枚举前缀交集");
