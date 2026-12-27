import assert from "node:assert/strict";
import { continuity, compare, handover } from "../src/utils/continuity.mjs";
assert.equal(continuity({}),null);
const sample = {
  continuity: { roles: [2,1,0,4].map((members) => ({ name: "接班", members })), pages: [true,false].map((menu) => ({ name: "台账", menu })) },
  matrix: [
    { roleNo: 0, pageNo: 0, query: true, listed: true, write: ["edit"] },
    { roleNo: 1, pageNo: 0, query: true, listed: true, write: [] },
    { roleNo: 2, pageNo: 0, query: true, listed: true, write: ["edit"] },
    { roleNo: 3, pageNo: 0, query: false, listed: true, write: ["remove"] },
    { roleNo: 0, pageNo: 1, query: true, listed: false, write: ["edit"] },
    { roleNo: 2, pageNo: 1, query: true, listed: false, write: ["edit"] },
  ],
};
const snapshot = JSON.stringify(sample);
const data = continuity(sample);
assert.equal(data.twins.length,1);
assert.match(data.twins[0].title,/接班（岗1）.*接班（岗3）/);
assert.match(data.coverage[0].note,/3 人有查询配置.*编辑 1 岗.*删除 0 岗/);
assert(data.coverage[1].tags.includes("hidden") && data.coverage[1].tags.includes("none"));
assert.notEqual(data.coverage[0].title,data.coverage[1].title);
assert.deepEqual(compare(data,0,1).map((x) => x.badge), ["有差异","仅基准"]);
assert.deepEqual(compare(data,1,0).map((x) => x.badge), ["有差异","仅对照"]);
assert.deepEqual(compare(data,0,2).map((x) => x.badge), ["相同","相同"]);
assert.equal(handover(data,2).length,0);
assert.equal(handover(data,0).length,1);
assert(handover(data,0)[0].tags.includes("edit"));
assert(handover(data,1)[0].tags.includes("ok"));
assert.equal(JSON.stringify(sample),snapshot);
console.log("PASS 同名岗位与页面分离、单侧差异、空岗及历史权限排除、相同配置和暂离试算不改快照");
