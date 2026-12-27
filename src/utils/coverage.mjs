import { decimal, quantity } from "./quantity.mjs";
import { missing } from "./analysis.mjs";

export const scenarios = {
  reserved: "预留兑现",
  order: "最迟下单日",
  transit: "到货前缺口",
  delay: "延期影响",
};
export const instructions = {
  reserved: "只看当前库存能否覆盖已预留数量。预留不含后续日耗，在途量不提前算作可用。",
  order: "不计在途，按固定日耗推算首次无法满足整日用量的日期。减去提前期得到最迟下单日，按日初到货。",
  transit: "按先扣预留、再逐日消耗，经过提前期后日初一次到货。到货前缺口为需提前筹措的数量，余量可为负。",
  delay: "与准时到货比较。后延天数内仍按原日耗消耗，新增缺口只比较两种到货前的累计短缺，假定到货数量不变。",
};

/** @param {bigint} n 有符号库存或差值。 @returns {bigint} 非负计量。 */
const positive = n => n > 0n ? n : 0n;

/** @param {number} day UTC 基准日毫秒。 @param {number} offset 限定范围内的有符号天数。 @returns {string} UTC 日历日期。 */
function date(day, offset) {
  return new Date(day + offset * 86400000).toISOString().split("T")[0];
}

/**
 * @param {object} input 从已授权快照选择的标识和库存，浏览器本地五列假设及场景参数。
 * @returns {object} 每项只在两侧唯一、可比较时计算。输入中不发送给服务器的假设仅用于本地结果，绝不创建订单或扣减库存。
 */
export function coverage({ rows, columns, dimension, measure, plan, scenario, basis, delay }) {
  const error = hint => ({ hint, headers:[], items:[] });
  if (columns[dimension]?.type !== "String" || columns[measure]?.type !== "Number") return error("请选择文本标识和数值库存字段");
  const day = Date.parse(basis + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(basis) || !Number.isFinite(day) || date(day,0) !== basis ||
      basis < "1900-01-01" || basis > "9900-12-31") return error("请填写有效起算日");
  if (scenario === "delay" && (!Number.isInteger(delay) || delay < 1 || delay > 365)) return error("请填写 1 至 365 个延期自然日");
  if (!plan.trim()) return error("请粘贴五列库存假设，不含表头。");
  const lines = plan.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  if (lines.length > 500 || plan.length > 32768) return error("库存假设最多 500 行、32768 字符。");
  const planned = new Map(), records = new Map();
  for (const [index,line] of lines.entries()) {
    const cells = line.split("\t");
    const [id,usage,hold,due,days] = cells;
    if (cells.length !== 5 || missing(id) || id !== id.trim() || id.length > 200 ||
        ![usage,hold,due].every(value => /^\d+(?:\.\d+)?$/.test(value) && quantity(value) !== null) ||
        !/^\d{1,3}$/.test(days) || Number(days) > 365) {
      return error("第 " + (index + 1) + " 行需要原样文本键、非负日耗、预留量、在途量及 0 至 365 天的整数提前期。");
    }
    if (planned.has(id)) return error("第 " + (index + 1) + " 行重复，假设必须按标识唯一。");
    planned.set(id, { daily:quantity(usage), reserved:quantity(hold), incoming:quantity(due), lead:Number(days) });
  }
  rows.forEach((values,index) => {
    const key = values[dimension];
    if (!records.has(key)) records.set(key,[]);
    records.get(key).push({ index,values });
  });
  const titles = {
    reserved:["现存","预留","当前可分配","承诺缺口"],
    order:["完整可用天数","首缺日","提前期（天）","最迟下单日"],
    transit:["预计到货日","到货前缺口","在途","到货后净余"],
    delay:["延期后到货日","原缺口","延期后缺口","新增缺口","延期到货后净余"],
  }[scenario];
  if (!titles) return error("请选择测算情景");
  const items = [];
  for (const id of new Set([...planned.keys(),...records.keys()])) {
    const source = records.get(id) || [];
    const rule = planned.get(id);
    const stock = quantity(source[0]?.values[measure]);
    const reason = missing(id) ? "标识缺失" : !source.length ? "未匹配可见台账" : source.length > 1 ? "台账标识重复" :
      !rule ? "未提供假设" : stock === null ? "库存缺失" : "";
    if (reason) {
      items.push({ cells:[missing(id) ? "（空）" : id, reason,...titles.map(() => "—")], source });
      continue;
    }
    const {daily,reserved,incoming,lead} = rule;
    const free = stock - reserved;
    const net = free - daily * BigInt(lead);
    const gap = positive(-net);
    let result;
    if (scenario === "reserved") {
      result = [free < 0n ? "预留不足" : "可兑现", decimal(stock), decimal(reserved), decimal(positive(free)), decimal(positive(-free))];
    } else if (scenario === "order") {
      const days = daily > 0n ? positive(free) / daily : 0n;
      if (free < 0n) result = ["预留已短缺","0",basis,String(lead),"需先补缺"];
      else if (!daily) result = ["无日耗","—","—",String(lead),"—"];
      else if (days > 3650n) result = ["超过十年窗口",">3650","—",String(lead),"—"];
      else {
        const offset = Number(days) - lead;
        result = [offset < 0 ? "已过下单日" : offset === 0 ? "当日应下单" : "可按期安排",
          String(days),date(day,Number(days)),String(lead),date(day,offset)];
      }
    } else if (scenario === "transit") {
      result = [net + incoming < 0n ? "到货后仍不足" : gap ? "到货前短缺" : "到货前可覆盖",
        date(day,lead),decimal(gap),decimal(incoming),decimal(net + incoming)];
    } else {
      const later = net - daily * BigInt(delay);
      const extra = positive(-later) - gap;
      result = [extra ? "延期增加缺口" : "缺口未增加",date(day,lead + delay),decimal(gap),
        decimal(positive(-later)),decimal(extra),decimal(later + incoming)];
    }
    items.push({ cells:[id,...result],source });
  }
  return { headers:[columns[dimension].title,scenarios[scenario],...titles],items };
}
