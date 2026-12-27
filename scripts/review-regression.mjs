/** 无参离线回归。固定合成时间和已授权样例验证统计与本地检索。 */
import assert from "node:assert/strict";
import { summary, selectRows } from "../src/utils/review.mjs";
const start = "2026-12-26T00:00:00Z", end = "2026-12-26T00:20:00Z";
const sample = { asOf: end, items: [
  { id: "abc", state: "pending", deadline: start },
  { id: "xyz", state: "pending", deadline: end },
  { state: "approved", created_at: start, closed_at: end, mail: "new" },
  { state: "withdrawn", created_at: start, closed_at: start },
] };
assert.deepEqual(summary(sample), { pending: 2, unread: 1, overdue: 1, average: 20 });
assert.equal(selectRows(sample, "ABC", true).length, 1);
assert.equal(selectRows(sample, "XYZ", true).length, 0);
assert.equal(summary({ items: [] }).average, null);
console.log("PASS 复核未读、截止边界、排除撤回、处理时长、检索和空队列");
