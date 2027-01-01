import assert from "node:assert/strict";
import { profile, accounting, mappingNotes } from "../src/utils/inbound.mjs";
import { parseSheet } from "../src/utils/intake.mjs";
import { prepare } from "../src/utils/prepare.mjs";
import { draftRows } from "../src/utils/repairs.mjs";

assert.deepEqual(parseSheet('代码;备注\n"001";"a;b"\n002;"换\n行"', ";").cells, [["001", "a;b"], ["002", "换\n行"]]);
assert.throws(() => parseSheet("a;b\n0", ";"), /表头 2 列，该行 1 列/);
const columns = [{ label: "状态", key: "state", required: true }, { label: "编码", key: "code" }];
assert.deepEqual(mappingNotes(["code", "code"], ["货号", "商品"], columns), ["必填字段未映射 · 状态", "重复映射到编码 · 货号、商品"]);
const rows = draftRows([["０１", "X", "0.1%"], ["02", " X ", "(2.30)"], ["1234567", " ", "12%"], ["03", "Y", "25%"]]);
rows[3].held = true;
assert.deepEqual(profile(rows, 1), { count: 3, distinct: 1, gaps: [3], padded: [2, 3], long: [], repeats: [[1, 2]] });
assert.deepEqual(profile(draftRows([["测".repeat(513)]]), 0).long, [1]);
/** @param {string} mode 整理方式。 @param {object} [patch] 参数。 @returns {object} 预览，不修改源行。 */
function plan(mode, patch = {}) { return prepare(rows, [0, 1, 2], { column: 0, mode, ...patch }); }
assert.equal(plan("ascii").edits[0].value, "01");
assert.equal(prepare(draftRows([["Ａ！　①三"]]), [0], { column: 0, mode: "ascii" }).edits[0].value, "A! ①三");
assert.deepEqual(plan("pad", { width: 4 }).warnings, [1, 3]);
assert.equal(plan("pad", { width: 4 }).edits[0].value, "0002");
for (const width of [1, 65, 3.2, ""]) assert(plan("pad", { width }).error);
assert(plan("join", { other: 0, delimiter: "" }).error);
assert(plan("join", { other: 3, delimiter: "-" }).error);
assert.deepEqual(plan("join", { other: 1, delimiter: "-" }).edits.map(item => item.value), ["０１-X", "02- X "]);
assert.deepEqual(plan("percent", { column: 2 }).edits.map(item => item.value), ["0.001", "0.12"]);
assert.equal(plan("negative", { column: 2 }).edits[0].value, "-2.3");
assert.equal(accounting("(0)", "negative"), "0");
assert.equal(accounting("-0.25%", "percent"), "-0.0025");
assert.equal(accounting("(123)", "percent"), undefined);
for (const text of ["(1.2.3)", "(+3)", "(1,000)", "(9007199254740992)"]) assert.equal(accounting(text, "negative"), null);
for (const text of ["0.0000000000000000000000001.2%", "10%%", "0.1234567890123456789%"]) assert.equal(accounting(text, "percent"), null);
const dates = prepare(draftRows([["20280229"], ["20270229"]]), [0], { mode: "date", column: 0 });
assert.equal(dates.edits[0].value, "2028-02-29");
assert.deepEqual(dates.warnings, [2]);
assert.equal(rows[0].values[0], "０１");
console.log("PASS 分号与多行引号、映射纠错、列画像、整批编码、全角、拼接、百分数、会计负数、日期与精确回读");
