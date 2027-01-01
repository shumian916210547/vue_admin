import assert from "node:assert/strict";
import { monday, weekReport, weekRows, unassigned } from "../src/utils/journal.mjs";

const tasks = [
  { id: "1", title: "核对", page: "a", spent: 55, unallocated: 5, journal: { "2026-12-21": 10, "2027-01-01": 40 } },
  { id: "2", unallocated: null, title: "回查", page: "b", done: true, journal: { "2026-12-28": 5, "2027-01-01": 20 } },
  { id: "3", title: "通知", spent: 30 },
];
const calendar = { week: [5, 10, 0, 0, 99, 0, 0], overrides: [{ day: "2027-01-01", minutes: 0 }] };
const page = { name: "同名页面", group: "采购" };
const pages = new Map([["a", page], ["b", page]]);
assert.equal(monday("2027-01-03"), "2026-12-28");
const report = weekReport(tasks, calendar, monday("2027-01-01"), pages);
assert.equal(report.total, 65);
assert.equal(report.previous, 10);
assert.equal(report.capacity, 15);
assert.equal(report.days[4].difference, 60);
assert.deepEqual(report.groups.map(row => row.minutes), [40, 25]);
assert.deepEqual(weekRows(report)[2], ["2027-01-01", "回查", "采购 / 同名页面", 20]);
assert.deepEqual(tasks.map(unassigned), [5, null, 30]);
assert.equal(weekReport(tasks, calendar, "9999-12-27", pages), null);
assert.equal(weekReport(tasks, calendar, "2027-02-29", pages), null);
console.log("PASS 跨年周报、例外日、上周对照、同名页面分组、已完成与未分配");
