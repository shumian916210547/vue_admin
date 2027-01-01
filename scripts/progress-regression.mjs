import assert from "node:assert/strict";
import { pending, finishedOn, statusLine, recap } from "../src/utils/progress.mjs";
import { taskReview, taskCriteria } from "../src/utils/task-filter.mjs";

const day = "2027-01-01";
const open = { title: "补齐", follow: { kind: "waiting", day, deferrals: 2 }, steps: [{ done: true }] };
const a = { done: true, completedAt: new Date(2027, 0, 1, 1).toISOString(), due: "2026-12-30" };
assert.equal(finishedOn(a.completedAt), day);
assert.equal(pending(open), true);
assert.equal(pending(a), false);
assert.equal(statusLine(open, day), "步骤 1/1 · 等待回音 · 应跟进 2027-01-01 · 已延期 2 次");
const report = recap([open, a, { ...a, due: day }, { ...a, due: "" }, { done: true }], day, day);
assert.equal(report.rate, 50);
assert.equal(report.rows[0].lag, 2);
assert.equal(report.noDue, 1);
assert.equal(report.unknown, 1);
assert.equal(recap([a], day, "2026-12-31"), null);
assert.equal(recap([a], "2027-01-02", "2027-02-01").rate, null);
const rows = [open, { title: "核对", steps: [{ done: false }] }, { follow: { day: "2027-01-02", kind: "blocked" } }];
for (const [phase, expected] of [["due", open], ["unfinished", rows[1]], ["blocked", rows[2]], ["repeated", open]]) {
  assert.deepEqual(taskReview(rows, { ...taskCriteria(), phase }, day).rows, [expected]);
}
console.log("PASS 步骤、跟进筛选、完工日期与准时率分母");
