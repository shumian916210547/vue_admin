import assert from "node:assert/strict";
import { groupCards, readable, selectCards } from "../src/utils/cardReading.mjs";
const fields = {
  name: { type: "String" }, count: { type: "Number" }, group: { type: "Boolean" },
  image: { type: "String" }, pass: { type: "String", editComponent: "ElInputPassword" },
  hidden: { type: "String" }, data: { type: "Object" },
};
const columns = readable(Object.keys(fields).filter(key => key !== "hidden").map(key => ({ key })), fields);
assert.deepEqual(columns.map(col => col.key), ["name", "count", "group"]);
const entries = [
  { name: "A", group: false, count: 0, pass: "private" }, { name: "b", group: null },
  { name: "C", group: false, count: 0.1 }, { name: "d", group: false, count: 0.2 },
  { name: "E", group: false, count: null, hidden: "private" }, { name: "F", group: "否", count: -1 },
].map((row, index) => ({ row, index }));
/** @param {object} options 只读筛选条件。 @returns {number[]} 匹配原下标。 */
function filtered(options) {
  return selectCards(entries, { columns, keyword: "", ...options }, (col, row) => row[col.key]).map(item => item.index);
}
assert.deepEqual(filtered({ keyword: "private" }), []);
assert.deepEqual(filtered({ keyword: " a ", focus: columns[0] }), [0]);
assert.deepEqual(filtered({ missing: true, focus: columns[1] }), [1, 4]);
assert.deepEqual(filtered({ missing: true, focus: columns[2] }), [1]);
const groups = groupCards(entries, "group", "count", "desc");
assert.deepEqual(groups.map(item => item.title), ["否", "未填写", '"否"']);
assert.deepEqual(groups.map(item => item.sum), ["0.3", "无样本", "-1"]);
assert.equal(groups[0].count, 3);
assert.deepEqual(groups[0].items.map(item => item.index), [3, 2, 0, 4]);
assert.deepEqual(groupCards(entries, "group", "count", "asc")[0].items.map(item => item.index), [0, 2, 3, 4]);
assert.deepEqual(entries.map(item => item.index), [0, 1, 2, 3, 4, 5]);
console.log("PASS 卡片可见标量、零与否、空值检索、分组小计精度、缺量末置与原行不变");
