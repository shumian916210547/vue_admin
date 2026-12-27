import { quantity, decimal } from "./quantity.mjs";

export const books = { days:"日结流水", breaches:"低余额区间", gaps:"无流水日", closing:"期末对账" };
const day = 86400000;

/** @param {number} ms UTC 零点。 @returns {string} ISO 自然日，用于在两个过账日之间标出连续空档。 */
function iso(ms) { return new Date(ms).toISOString().slice(0, 10); }

/**
 * @param {object} input 单个账户或物料的授权快照，指定日期与有符号变动量列、期初、警戒线和实结数。
 * @returns {object} 纯内存按 UTC 日归集。空日期、缺金额、无效参数时不给出部分余额。
 * 区间按日终余额延续到下次变动前一日，末日后不预测。时间和空间开销仅随行数增长。
 */
export function ledger({ rows, columns, dimension, measure, book, opening, floor, closing }) {
  const invalid = hint => ({ headers:[], items:[], hint });
  if (columns[dimension]?.type !== "Date" || columns[measure]?.type !== "Number") return invalid("请选择日期与有正负号的变动量。");
  const start = quantity(opening);
  if (start === null) return invalid("请输入首个过账日前的期初数，使用普通十进制。");
  const base = quantity(floor), actual = quantity(closing);
  if (book === "breaches" && base === null) return invalid("请输入有效的警戒线。");
  if (book === "closing" && actual === null) return invalid("请输入末个过账日的实结数。");
  const dates = new Map(), errors = [];
  for (const [index, values] of rows.entries()) {
    const raw = values[dimension], amount = values[measure];
    if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(raw) || !Number.isFinite(Date.parse(raw)) || !Number.isFinite(amount)) {
      errors.push(index + 1);
      continue;
    }
    const time = Date.parse(raw.slice(0,10));
    if (!dates.has(time)) dates.set(time, { time, source:[], plus:0n, minus:0n });
    const entry = dates.get(time);
    entry.source.push({ index, values });
    if (amount >= 0) entry.plus += quantity(amount);
    else entry.minus -= quantity(amount);
  }
  if (errors.length) return invalid("日期或变动量无效，共 " + errors.length + " 行。请核对原行号 " + errors.slice(0,8).join("、") + (errors.length > 8 ? " 等" : "") + "。未推算余额。");
  if (!dates.size) return invalid("没有可结算的流水。");
  const list = Array.from(dates.values()).sort((a,b) => a.time - b.time);
  const items = [];
  let plus = 0n, minus = 0n, balance = start, span;
  for (const [index, entry] of list.entries()) {
    const { time, source } = entry;
    const next = list[index+1];
    const net = entry.plus - entry.minus;
    plus += entry.plus;
    minus += entry.minus;
    balance += net;
    if (book === "days") items.push({ cells:[iso(time),source.length,...[balance-net,entry.plus,entry.minus,net,balance].map(decimal)],source });
    if (book === "gaps" && next && next.time - time > day) {
      items.push({ cells:[iso(time+day),iso(next.time-day),(next.time-time)/day-1,decimal(balance)],source:[...source,...next.source] });
    }
    if (book !== "breaches") continue;
    if (balance < base) {
      span ??= { from:time, minimum:balance, source:[] };
      if (balance < span.minimum) span.minimum = balance;
      span.source.push(...source);
      if (next) continue;
    }
    if (span) {
      const end = balance < base ? time : time - day;
      items.push({ cells:[iso(span.from),iso(end),(end-span.from)/day+1,decimal(span.minimum),decimal(base-span.minimum),
        balance < base ? "截至末日未恢复" : iso(time)],source:span.source });
      span = null;
    }
  }
  if (book === "closing") return {
    headers:["首个过账日","末个过账日","期初","总流入","总流出","账面期末","实结数","实结减账面","结论"],
    items:[{ cells:[iso(list[0].time),iso(list.at(-1).time),...[start,plus,minus,balance,actual,actual-balance].map(decimal),
      balance === actual ? "一致" : actual < balance ? "短少" : "多出"], source:list.flatMap(item => item.source) }],
  };
  const headers = {
    days:["过账日 UTC","笔数","日初","流入","流出","净变动","日终"],
    breaches:["起日","截至","连续天数","最低余额","最大缺口","恢复日"],
    gaps:["起日","截至","无流水天数","前次余额"],
  };
  return { headers:headers[book], items };
}
