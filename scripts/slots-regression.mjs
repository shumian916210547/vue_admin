import assert from "node:assert/strict";
import { booked, minute, timeText, gaps, fit, conflictMessage, timedCalendar } from "../src/utils/slots.mjs";

const day = "2026-12-31";
const rows = [
  { id: "a", title: "年末,回顾", slot: { day, from: 1320, to: 1440 } },
  { id: "b", title: "到货", slot: { day, from: 550, to: 600 } },
  { id: "c", estimate: 25 }, { id: "d", estimate: 45, priority: "high" }, { id: "e", estimate: 90 },
];
assert.equal(timeText(1440), "24:00");
assert.equal(minute("24:01"), -1);
assert.equal(minute("00:01"), 1);
assert.equal(minute("23:59"), 1439);
assert.deepEqual(gaps(rows, day, 540, 660, 5), [{ day, from: 540, to: 545 }, { day, from: 605, to: 660 }]);
const plan = fit(rows, ["c", "d", "e"], { day, from: 540, to: 680, buffer: 5 });
assert.deepEqual(plan.rows.map(row => row.slot.from), [605, 655]);
assert.deepEqual(plan.left.map(item => item.id), ["e"]);
assert.equal(conflictMessage(rows, plan.rows), "");
assert.match(conflictMessage(rows, [{ id: "c", slot: { day, from: 540, to: 551 } }]), /到货/);
const ics = timedCalendar(booked(rows, day), new Date());
assert(ics.includes("DTSTART:20261231T220000\r\nDTEND:20270101T000000"));
assert(ics.includes("年末\\,回顾"));
assert.throws(() => timedCalendar([{ title: "错误\n标题", slot: rows[0].slot }], new Date()));
console.log("PASS 日内空档裁剪、间隔试排、冲突与跨年午夜日历");

import { weekdays, monthEnds, shiftWorking } from "../src/utils/schedule.mjs";
assert.deepEqual(weekdays("2027-01-01", 4, [1, 5]), ["2027-01-01", "2027-01-04", "2027-01-08", "2027-01-11"]);
assert.deepEqual(weekdays("2027-01-01", 2, [0]), []);
assert.deepEqual(monthEnds("2027-01-31", 3), ["2027-01-29", "2027-02-26", "2027-03-31"]);
assert.deepEqual(monthEnds("9999-12-01", 2), []);
const capacity = { week: [480, 480, 480, 480, 480, 0, 0], overrides: [{ day: "2027-01-04", minutes: 0 }, { day: "2027-01-02", minutes: 90 }] };
assert.equal(shiftWorking("2027-01-01", 2, capacity), "2027-01-05");
assert.equal(shiftWorking("2027-01-05", -1, capacity), "2027-01-02");
assert.equal(shiftWorking("2027-01-01", 1, { week: Array(7).fill(0), overrides: [] }), "");
console.log("PASS 自选星期、月底周末回退、跨年越界、调休与加班日改期");
