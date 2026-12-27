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
