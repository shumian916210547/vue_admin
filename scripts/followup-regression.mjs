/** 只使用本地合成日历，不读机器当前时间。验证可读筛选、截断值、隐藏项及跟进状态。 */
import assert from "node:assert/strict";
import { localDay, progress, selectEntries } from "../src/utils/followup.mjs";
const today = localDay(new Date(2026, 0, 1, 0, 4));
assert.equal(today, "2026-01-01");
const base = { group: "包装", values: [{ text: "0" }, { text: null }, { text: "ABC", partial: true }] };
const rows = [
  { ...base, due: "2026-01-02" }, { ...base, due: today, note: "[A]", changed: true, reopened: true },
  { ...base, due: "2025-12-31" }, { ...base, due: "2025-01-01", finished: true },
  { unavailable: true }, { ...base, due: "" },
];
assert.deepEqual(rows.map((row) => progress(row, today)), ["未来", "今天", "已逾期", "已完成", "不可用", "未安排"]);
assert.deepEqual(selectEntries(rows, today, { state: "待跟进", search: "0" }), [rows[2], rows[1], rows[0]]);
assert.deepEqual(selectEntries(rows, today, { state: "变更重开", search: "[a]", changed: true, group: "包装" }), [rows[1]]);
assert.deepEqual(selectEntries(rows, today, { search: "abc" }), rows.filter((row) => !row.unavailable));
assert.deepEqual(selectEntries(rows, today, { search: "null" }), []);
assert.deepEqual(selectEntries(rows, today, { state: "不可用", search: "包装" }), []);
assert.deepEqual(selectEntries(rows, today, { state: "已完成", search: "", group: "另一组" }), []);
console.log("PASS 个人跟进日历边界、逾期优先、变更重开、字面检索、零值、无效引用及组合筛选");
