import assert from "node:assert/strict";
import { summary, evaluate, missing, inspectRows } from "../src/utils/analysis.mjs";

const rows = [
  ["a", false, 0, "2026-01-01T00:00:00.000Z"],
  ["b", true, 10, "2026-02-01T00:00:00.000Z"],
  ["a", false, -4, "2026-02-02T00:00:00.000Z"],
  [" ", null, null, null],
];
const columns = ["String", "Boolean", "Number", "Date"].map((type) => ({ type, title: type }));
const check = (mode, options) => evaluate({ rows, columns, mode, dimension: 0, measure: 2, second: 1, ...options });
assert(!missing(0) && !missing(false) && missing("  "));
assert.deepEqual(summary(rows, 2), ["3", "6", "2", "0", "-4", "10"]);
assert.equal(summary([[0], [1]], 0)[3], "0.5");
assert.equal(summary([[null]], 0)[1], "—");
assert.equal(check("missing").items[1].cells[1], 1);
assert.deepEqual(check("group").items[0].cells, ["a", 2, "50.0%", "-4"]);
assert.deepEqual(check("pivot").items[0].cells, ["a", 2, 0, 0, 2]);
assert(check("pivot", { second: 0 }).hint);
assert(check("pivot", { rows: Array.from({ length: 13 }, (_, i) => ["a", i]) }).hint);
assert.equal(check("duplicate", { keys: [0, 1] }).items[0].source.length, 2);
assert.equal(check("duplicate", { keys: [0, 2] }).items.length, 0);
assert.equal(check("range", { low: "0", high: "10" }).items.length, 1);
assert.equal(check("range", { low: "", high: "0" }).items[0].cells[2], "高于上限");
assert(check("range", { low: "2", high: "1" }).hint);
assert(check("range", { low: "", high: "0x10" }).hint);
assert.equal(check("compare", { chosen: [0, 2], changed: true }).items.length, 2);
const period = check("time", { dimension: 3, period: "month" }).items;
assert.equal(period[1].cells.at(-1), 1);
assert.equal(period[2].cells.at(-1), "—");
assert.equal(check("time", { dimension: 3, period: "day" }).items.length, 4);
console.log("PASS 核对统计、分组与日期、透视、组合判重、缺失、阈值及行间差异");

import { reconcile } from "../src/utils/reconcile.mjs";
const compare = (pasted, tolerance = "0") => reconcile({
  rows: [["A", 0], ["B", 3], ["B", 5], ["C", null], ["D", 0.1], ["", 4]],
  dimension: 0, measure: 1, pasted, tolerance, differences: true,
  columns: [{ type: "String", title: "编号" }, { type: "Number", title: "库存" }],
});
const checked = compare("A\t0\r\nB\t5\r\nC\t10\r\nE\t1\r\nD\t0.2", "0.1");
assert.deepEqual(checked.items.map((row) => row.cells[1]), ["台账缺少标识", "重复标识，请核实", "台账缺少数值", "仅实测表"]);
assert.equal(compare("A\t1\nA\t2").items[1].cells[1], "重复标识，请核实");
for (const input of ["A\t0\nB\t=2", " A\t1", "A\t1\t2", "A\t1\n".repeat(501)]) assert(compare(input).hint);
assert(compare("A\t1", "-1").hint);
console.log("PASS 只读清单对账，双向缺失、重复与容差、超量和格式拒绝");

import { diagnose } from "../src/utils/diagnose.mjs";
const cases = [
  ["Ａ", 0, false, "2026-11-30T23:58:00.000Z"], ["a", 1, false, "2026-12-30T22:00:00.000Z"],
  ["Ａ", 2, true, "2026-12-24T09:00:00.000Z"], ["Ａ", 3, true, "2026-12-31T00:00:00.000Z"],
  ["x\u200b", 100, null, "2027-01-01T00:00:00.000Z"], [" ", null, false, null],
];
const verify = (check, extra = {}) => diagnose({ rows: cases, check, columns: ["String", "Number", "Boolean", "Date"]
  .map((type) => ({ type, title: type })), checkedAt: "2026-12-31T00:00:01.000Z", dimension: 0, second: 2, measure: 1,
  keys: [0,1,2,3], ...extra });
assert.deepEqual(verify("variants").items[0].cells, ["a", 2, 4]);
assert.deepEqual(verify("invisible").items[0].cells, [5, 1, "U+200B"]);
assert.deepEqual(verify("missing").items.map((v) => v.cells[0]), [6,5]);
assert.deepEqual(verify("link").items[0].cells, ["Ａ", 2, 3]);
assert(verify("link", { second: 0 }).hint);
assert(verify("age").hint);
assert.deepEqual(verify("age", { dimension: 3 }).items.map((v) => v.cells),
  [["未来",1],["当日",1],["1–7 天",2],["31–90 天",1],["缺失",1]]);
assert.equal(verify("share").items.at(-1).cells[3], "100.00%");
for (const value of [0,-1,null]) assert(verify("share", { rows: [["A", value]] }).hint);
assert.deepEqual(verify("spread").items[0].cells, ["Number", 5, "0.4", "1", "2", "3", "61.2"]);
assert.deepEqual(verify("outliers").items[0].cells, [5,100,"偏高","-2","6"]);
assert(verify("outliers", { rows: cases.slice(0,3) }).hint);
assert(!verify("outliers", { rows: Array(500).fill(["x", 0]) }).items.length);
assert(verify("outliers", { rows: [-1e308, -1e308, 1e308, 1e308].map((v) => ["x", v]) }).hint);
assert.equal(summary([[0.0000004]], 0)[1], "4e-7");
assert.equal(summary([[-0.0000004]], 0)[3], "-4e-7");
assert(evaluate({ rows: [], columns, mode: "missing" }).hint);
console.log("PASS 写法和不可见字符、标识映射、真假与零、缺项、UTC 跨年分段、集中度、分位、界外、微小非零和空快照");

import { quantity, decimal } from "../src/utils/quantity.mjs";
const workbook = {
  rows:[["X",0.7],["Y",9007199254740992],["Z",1],["Z",0.75],["W",1],["W",null]],
  columns:[{type:"String",title:"名称"},{type:"Number",title:"库存"}], dimension:0,measure:1,
  pasted:"X\t0.8\nY\t9007199254740993\nZ\t1.1\nZ\t0.5\nW\t1", tolerance:"0.1",
};
const unique = reconcile(workbook);
assert.deepEqual(unique.items[0].cells.slice(1),["容差内","0.7","0.8","0.1","1"]);
assert.deepEqual(unique.items[1].cells.slice(3),["9007199254740993","1","2"]);
assert.equal(unique.items[2].cells[1],"重复标识，请核实");
const partial = reconcile({ ...workbook, combine:true, varianceOrder:true, differences:true });
assert.deepEqual(partial.items.map(row => row.cells[0]),["Y","Z","W"]);
assert.deepEqual(partial.items[1].cells,["Z","超出容差","1.75","1.6","-0.15","3、4"]);
assert.deepEqual(partial.totals,{ compared:3,excluded:1,gain:"1.1",loss:"0.15",net:"0.95" });
assert.equal(partial.items[2].cells[1],"台账缺少数值");
for (const value of [0,-1,0.1,1e-12,Number.MIN_VALUE,Number.MAX_VALUE]) assert.equal(Number(decimal(quantity(value))),value);
for (const value of ["0x01","1e3","NaN","Infinity"," ",null,"1".repeat(641)]) assert.equal(quantity(value),null);
console.log("PASS 0.8 减 0.7 等于 0.1 容差，相邻大整数差 1，分批盘点精确合计、缺量剔除、净差和原行号");

import { coverage } from "../src/utils/coverage.mjs";
const runway = {
  basis:"2026-12-31", scenario:"order", plan:"X\t0.1\t0.2\t1\t2\nY\t0\t0\t0\t1\nZ\t3\t0\t2\t3\nW\t1\t0\t0\t0",
  rows:[["X",0.5],["Y",0],["Z",8],["Z",4],["W",null],["余",0]], columns:workbook.columns, dimension:0, measure:1,
};
const forecast = coverage(runway);
assert.deepEqual(forecast.items[0].cells, ["X","可按期安排","3","2027-01-03","2","2027-01-01"]);
assert.deepEqual(forecast.items.slice(1).map(r => r.cells[1]), ["无日耗","台账标识重复","库存缺失","未提供假设"]);
assert.deepEqual(coverage({...runway,scenario:"delay",delay:3}).items[0].cells,["X","延期增加缺口","2027-01-05","0","0.2","0.2","0.8"]);
for (const bad of [{basis:"2026-02-29"},{scenario:"delay",delay:0},{plan:"X\t-1\t0\t1\t0"},{plan:"X\t0\t0\t0\t366"},{plan:runway.plan+"\n"+runway.plan}]) assert(coverage({...runway,...bad}).hint);
console.log("PASS 库存保障小数与跨年下单日、零日耗、空值、重复键、缺少假设及非法日期和提前期");

assert.deepEqual(summary([[-1e16], [1], [1e16]],0).slice(1,3),["1","0.333333"]);
assert.deepEqual(summary([[1e308],[1e308]],0).slice(1,3),["2"+"0".repeat(308),"1e+308"]);
assert.equal(summary([[Number.MIN_VALUE],[Number.MIN_VALUE]],0)[3],"5e-324");
assert.equal(summary([[0],[Number.MIN_VALUE]],0)[3],"0."+"0".repeat(323)+"25");
assert.equal(summary([[1.1e-6],[2.2e-6]],0)[1],"0.0000033");
assert.equal(summary([[0.1],[0.2]],0)[3],"0.15");
const itemsToInspect = [null,0,2,12,2].map((n,index) => ({index,values:["Item"+index,n,index===0]}));
assert.deepEqual(inspectRows(itemsToInspect,"iTEM",1,true).map(r=>r.index),[3,2,4,1,0]);
assert.deepEqual(inspectRows(itemsToInspect,"",1,false).map(r=>r.index),[1,2,4,3,0]);
assert.deepEqual(inspectRows(itemsToInspect,"是",-1,false),[itemsToInspect[0]]);
assert.equal(itemsToInspect[0].values[1],null);
console.log("PASS 大额正负抵消后合计 1，均值未溢出，最小正数中位不归零，排序空值置底且保留行号");

import { ledger } from "../src/utils/ledger.mjs";
const move = (date,amount) => [date+"T00:00:00.000Z",amount];
const tx = [move("2028-03-02",4),move("2028-02-28",-5.1),move("2028-02-28",0.1),move("2028-03-03",-8)];
const ledgerCheck = (book,rows=tx) => ledger({columns:[{type:"Date"},{type:"Number"}],dimension:0,measure:1,rows,book,opening:"3",closing:"-6.1",floor:"2"});
assert.deepEqual(ledgerCheck("days").items[0].cells,["2028-02-28",2,"3","0.1","5.1","-5","-2"]);
assert.deepEqual(ledgerCheck("gaps").items[0].cells,["2028-02-29","2028-03-01",2,"-2"]);
assert.deepEqual(ledgerCheck("breaches").items.map(item=>item.cells),[
  ["2028-02-28","2028-03-01",3,"-2","4","2028-03-02"],
  ["2028-03-03","2028-03-03",1,"-6","8","截至末日未恢复"]]);
assert.deepEqual(ledgerCheck("closing").items[0].cells.slice(-4),["-6","-6.1","-0.1","短少"]);
assert.match(ledgerCheck("closing",[[null,2],move("2028-03-01",null)]).hint,/原行号 1、2/);
assert.equal(ledgerCheck("gaps",[move("0001-01-01",1),move("9999-12-31",1)]).items.length,1);
console.log("PASS 闰日无流水、低余额持续与恢复、未恢复、期末差额精确、缺失阻断，跨万年只记录一个空档");
