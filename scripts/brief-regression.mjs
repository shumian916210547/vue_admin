import assert from "node:assert/strict";
import { lateActions, briefText } from "../src/utils/brief.mjs";
const day = "2028-02-28";
const first = {
  id: "hidden-id", page: "hidden-page", title: "上机前确认", due: day, priority: "high", spent: 622,
  follow: { kind: "blocked", reason: "私有说明", next: "补交批次", day: "2028-03-01" },
  steps: [{ title: "不导出", done: true }, { title: "安排复检", done: false }], slot: { day: "2028-02-29" },
};
const second = { title: "核实规格", steps: [{ title: "准备底稿", done: false }] };
assert.deepEqual(lateActions(first), ["跟进日 2028-03-01 晚于截止 2 天", "时段日 2028-02-29 晚于截止 1 天"]);
assert.deepEqual(lateActions({ ...first, done: true }), []);
assert.deepEqual(lateActions({ ...first, due: "2028-03-01" }), []);
assert.deepEqual(lateActions({ ...first, due: "" }), []);
const text = briefText([second, first], day, false);
for (const omitted of ["安排复检", "私有说明", "准备底稿", "补交批次", "622", "hidden-"]) assert(!text.includes(omitted));
assert(text.indexOf("上机前确认") < text.indexOf("核实规格"));
assert(text.includes("步骤 1/2"));
assert.equal(text.split("2028-03-01").length, 2);
const more = briefText([first, second], day, true);
assert(more.includes("补交批次") && more.includes("准备底稿") && !more.includes("私有说明") && !more.includes("安排复检"));
for (const items of [[], Array(21).fill(first), [{ ...first, done: true }]]) assert.equal(briefText(items, day, true), "");
console.log("PASS 跨闰日的跟进与时段核查、同日及无截止排除、交接分组与敏感说明省略");
