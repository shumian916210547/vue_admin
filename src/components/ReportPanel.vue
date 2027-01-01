<template>
  <el-button v-if="numbers.length || dates.length >= 2" size="small" :disabled="busy || !query" @click="open">经营试算</el-button>
  <el-dialog v-model="opened" title="经营试算" width="min(800px, 95vw)" top="5vh" append-to-body destroy-on-close @close="reset">
    <section class="report" :aria-busy="loading">
      <p>使用最近查询的授权记录，最多 2000 行、100 组。试算不改变台账。请检查计量单位，结果不用于财务结算。</p>
      <div class="report__controls">
        <label>计算方式
          <select v-model="mode" aria-label="试算方式">
            <option v-for="(item, id) in availableModels" :key="id" :value="id" :disabled="unavailable(item)">{{ item.name }}</option>
          </select>
        </label>
        <label>按列分组
          <select v-model="group" aria-label="试算分组">
            <option value="">不分组</option>
            <option v-for="item in categories" :key="item.key" :value="item.key">{{ item.title }}</option>
          </select>
        </label>
        <label>{{ model.first }}
          <select v-model="first" :aria-label="model.date ? '第一日期列' : '第一数值列'">
            <option v-for="item in firstOptions" :key="item.key" :value="item.key">{{ item.title }}</option>
          </select>
        </label>
        <template v-if="mode === 'supply'">
          <label>低于此值补货<input v-model="floor" type="number" min="0" step="any" aria-label="补货警戒" /></label>
          <label>补足到<input v-model="target" type="number" min="0" step="any" aria-label="目标数量" /></label>
          <label>每包数量<input v-model="pack" type="number" min="0" step="any" aria-label="每包数量" /></label>
        </template>
        <label v-else-if="!model.single">{{ model.second }}
          <select v-model="second" :aria-label="model.pair ? '第二日期列' : '第二数值列'">
            <option v-for="item in secondOptions" :key="item.key" :value="item.key" :disabled="first === item.key">{{ item.title }}</option>
          </select>
        </label>
        <template v-if="mode === 'specification'">
          <label>规格下限<input type="number" v-model="low" step="any" aria-label="规格下限"></label>
          <label>规格上限<input type="number" v-model="high" step="any" aria-label="规格上限"></label>
        </template>
        <label v-if="mode === 'roundTrip'">绝对容限<input type="number" v-model="tolerance" step="any" min="0" aria-label="绝对容限"></label>
        <label v-if="model.day">{{ model.day }}（UTC）<input v-model="day" type="date" aria-label="核算日期" min="1000-01-01" max="9999-12-31" /></label>
        <label v-if="model.span">每期天数<input v-model="span" type="number" min="1" max="366" step="1" aria-label="每期天数" /></label>
      </div>
      <div class="report__bar">
        <label><input type="checkbox" v-model="eligibleOnly"> 仅显示可用方式</label>
        <el-button v-if="model.second && (!model.date || model.pair)" size="small" :disabled="loading" @click="swap">交换两列</el-button>
      </div>
      <p>{{ model.note }} {{ model.require || "缺值行不计入样本。" }}</p>
      <p v-if="!eligibleOnly && Object.values(models).some(unavailable)">灰色选项缺少可见列。数值配对需两个数值列，日期试算需日期与数字，或两个日期列。</p>
      <p v-if="warning" role="alert">{{ warning }}</p>
      <div class="report__bar">
        <el-button :disabled="!!warning" type="primary" size="small" :loading="loading" @click="calculate(false)">按当前查询试算</el-button>
        <el-button v-if="report" size="small" :disabled="loading" @click="calculate(true)">复验并下载汇总</el-button>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
      <template v-if="report">
        <p>核对时间 {{ report.checkedAt }} · 全部授权汇总不随下方分组筛选改变。</p>
        <p role="status">授权 {{ report.total.count }} 行 · 参与 {{ report.total.samples }} 行 · 缺值 {{ report.total.missing }} 行 · 不适用 {{ report.total.invalid }} 行</p>
        <div v-if="report.total.outputs" class="report__totals">
          <div v-for="(label, i) in model.labels" :key="label">{{ label }}<strong>{{ report.total.outputs[i] ?? "无基数" }}</strong></div>
        </div>
        <p v-else>没有可计算的样本</p>
        <template v-if="report.groups.length">
          <div class="report__bar">
            <strong role="status">匹配 {{ groups.length }} / {{ report.groups.length }} 组</strong>
            <el-input v-model="keyword" aria-label="查找分组" placeholder="查找分组" clearable />
            <select v-model="order" aria-label="试算结果排序">
              <option :value="-1">按样本数{{ ascending ? "升序" : "降序" }}</option>
              <option v-for="(label, i) in model.labels" :key="label" :value="i">{{ label }}{{ ascending ? "升序" : "降序" }}</option>
            </select>
            <button type="button" class="report__sort" @click="ascending = !ascending">改为{{ ascending ? "降序" : "升序" }}</button>
          </div>
          <details>
            <summary>筛选、排名与图表</summary>
            <div class="report__controls">
              <label>数据检查<select v-model="issue" aria-label="分组数据检查">
                <option value="">全部组</option><option value="excluded">含缺值或不适用</option><option value="empty">当前指标无基数</option>
              </select></label>
              <label>最低样本数<input v-model="minimum" type="number" min="0" max="2000" placeholder="不限"></label>
              <label>指标下限<input v-model="lower" type="number" step="any" placeholder="不限"></label>
              <label>指标上限<input v-model="upper" type="number" step="any" placeholder="不限"></label>
              <label>按排序取前几组<select v-model="top" aria-label="排名数量">
                <option :value="0">不限制</option><option v-for="n in [3, 5, 10, 20]" :key="n" :value="n">前 {{ n }} 组</option>
              </select></label>
              <label>显示方式<select v-model="layout" aria-label="分组显示方式">
                <option value="list">详细列表</option><option value="chart">指标条形图</option><option value="table">紧凑表格</option>
              </select></label>
            </div>
            <p>按「{{ metric }}」筛选和排名，包含边界，先筛后取前几组。同值保持原顺序。更换指标会清除上下限。</p>
            <el-button size="small" @click="resetGroups">还原分组范围</el-button>
          </details>
          <p v-if="groupWarning" role="alert">{{ groupWarning }}</p>
          <p v-else-if="!groups.length" role="status">没有符合条件的组，可还原范围或放宽筛选。</p>
          <div v-else-if="layout === 'chart'">
            <p>{{ metric }} · 条长按当前匹配组的绝对值比较，正负以数字为准。</p>
            <div v-for="item in groups" :key="JSON.stringify(item.label)" class="report__chart">
              <span>{{ labelOf(item.label) }}</span>
              <span class="report__track" aria-hidden="true"><i :class="{ negative: reading(item) < 0 }" :style="{ width: bar(item) }"></i></span>
              <strong>{{ reading(item) ?? "无基数" }}</strong>
            </div>
          </div>
          <div v-else-if="layout === 'table'" class="report__table" role="region" tabindex="0" aria-label="分组指标横向表格">
            <table>
              <caption>{{ model.name }} · 匹配组</caption>
              <thead><tr><th scope="col">分组</th><th scope="col">样本</th><th v-for="label in model.labels" :key="label" scope="col">{{ label }}</th></tr></thead>
              <tbody><tr v-for="item in groups" :key="JSON.stringify(item.label)">
                <th scope="row">{{ labelOf(item.label) }}</th><td>{{ item.samples }} / {{ item.count }}</td>
                <td v-for="(label, i) in model.labels" :key="label">{{ item.outputs?.[i] ?? "无基数" }}</td>
              </tr></tbody>
            </table>
          </div>
          <template v-else>
          <article v-for="item in groups" :key="JSON.stringify(item.label)">
            <strong>{{ labelOf(item.label) }}</strong>
            <small>参与 {{ item.samples }} / {{ item.count }} · 缺值 {{ item.missing }} · 不适用 {{ item.invalid }}</small>
            <div v-if="item.outputs" class="report__bar">
              <span v-for="(label, i) in model.labels" :key="i">{{ label }} {{ item.outputs[i] ?? "无基数" }}</span>
            </div>
            <span v-else>没有可计算的样本</span>
          </article>
          </template>
          <el-button size="small" :disabled="loading || !groups.length" @click="calculate(true, true)">复验并仅下载匹配组（{{ groups.length }}）</el-button>
          <p>下载汇总包含合计及全部组。仅下载匹配组时按当前查找与排序交付，不带全局合计或查找词。</p>
        </template>
      </template>
    </section>
  </el-dialog>
</template>

<script setup>
import { operations, matchGroups, groupLabel as labelOf, groupError } from "@/utils/operations.mjs";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { readReport } from "@/service/base.service";
import { CsvSheet } from "@/utils/csv";

const props = defineProps({ fields: Object, columns: Array, query: Object, busy: Boolean });
const eligible = computed(() => props.columns.filter(({ key }) => props.fields[key]?.isTable &&
  !["operation","password","objectId","company","organization","ACL","sessionToken","authData","prototype","constructor"].includes(key) &&
  props.fields[key]?.editComponent !== "ElInputPassword"));
const numbers = computed(() => eligible.value.filter(({ key }) => props.fields[key].type === "Number"));
const dates = computed(() => eligible.value.filter(({ key }) => props.fields[key].type === "Date"));
const categories = computed(() => eligible.value.filter(({ key }) => ["String", "Boolean"].includes(props.fields[key].type)));
/** 输出顺序是服务端模型契约，标题同时用于屏幕和 CSV。 */
const models = {
  ...operations,
  supply: { name: "补货测算", first: "现有数量", labels: ["待补行数", "实际缺口", "按包装补货", "包装余量"], note: "仅针对严格低于警戒值的行，逐行补至目标并向上取整包。" },
  gap: { name: "计划与实际", first: "实际", second: "计划", labels: ["不足行数", "不足合计", "超出合计", "净差"], note: "不足与超出分别统计，净差为实际减计划。" },
  value: { name: "数量与单价", first: "数量", second: "单价", labels: ["数量合计", "金额合计"], note: "将每行数量乘以该行单价后加总，负数按原符号参与。" },
  weighted: { name: "加权均值", first: "观测值", second: "权重", labels: ["权重总和", "加权均值"], note: "观测值乘权重后求和，除以权重总和。非正权重不适用。" },
  ratio: { name: "整体达成率", first: "完成量", second: "目标量", labels: ["完成量", "目标量", "达成率（%）"], note: "完成合计除以目标合计再乘 100，非正目标不适用。" },
  gross: { name: "毛利与亏损行", first: "销售额", second: "销售成本", labels: ["销售合计","成本合计","毛利","整体毛利率（%）","亏损行"], note:"金额须同币种同口径。整体毛利率以销售合计为分母。负值不适用，零销售仍计成本，总销售为零时无毛利率。" },
  fill: { name:"订单满足率", first:"实交量", second:"需求量", labels:["满足行数","需求合计","有效交付","数量满足率（%）"], note:"按行封顶，多交不能抵消其他行欠交。实交负数、非正需求不适用。每行代表一项独立需求。" },
  accuracy: { name:"预测误差", first:"实际量", second:"预测量", labels:["预测减实际","绝对误差合计","平均绝对误差","WAPE（%）"], note:"按行取绝对误差。WAPE 为绝对误差合计除以实际合计再乘 100，负值不适用，实际合计为零时无百分比。" },
  aging: { name: "到期账龄", date: true, day: "核算日", first: "到期日", second: "未结金额", labels: ["未逾期", "逾期 1–30 天", "逾期 31–60 天", "逾期 61 天起"], note: "核算日到期算未逾期。请选用同一时点的未结余额，负金额不适用。" },
  forecast: { name: "到期资金计划", date: true, day: "起算日", first: "到期日", second: "计划金额", labels: ["此前已到期", "首 7 天", "第 8–30 天", "第 31 天起"], note: "从起算日当天开始分段累加，负金额不适用。不会生成付款。" },
  change: { name: "等长期间对比", date: true, day: "本期末日", span: true, first: "业务日", second: "发生量", labels: ["本期", "上期", "增减量", "增幅（%）"], note: "含末日，紧邻两期，区间外不适用。某期无样本不算差额，上期非正不算增幅。" },
  cycle: { name: "办理周期", date: true, pair: true, first: "开始日", second: "完成日", labels: ["平均天数", "中位天数", "九成办结天数", "最长天数"], note: "按 UTC 日差，同日为零。逆序不适用，九成办结取累计达到 90% 的最小天数。" },
  punctual: { name: "履约进度", date: true, pair: true, day: "截至日", first: "承诺日", second: "完成日", labels: ["按期完成", "逾期完成", "逾期未结", "未到期或当日未结"], note: "按截至日回看，晚于截至日完成或缺少完成日都算未结。", require: "仅缺承诺日的行不参与。" },
  load: { name: "排程重叠", date: true, pair: true, day: "窗口末日", span: true, first: "开始日", second: "结束日", labels: ["覆盖天数", "累计占用天", "单日峰值", "重叠天数"], note: "按日占用，含起止两天并裁到窗口。区间外或逆序不适用。可按资源分组。" },
};
const day = ref("");
const span = ref(7);
/** @param {object} item 预设模型。 @returns {boolean} 可见列不足时禁用，绝不调用接口猜列。 */
function unavailable(item) {
  if (item.pair) return dates.value.length < 2;
  if (item.date) return !dates.value.length || !numbers.value.length;
  return numbers.value.length < (item.second ? 2 : 1);
}
const eligibleOnly = ref(false);
const availableModels = computed(() => Object.fromEntries(Object.entries(models).filter(([, item]) => !eligibleOnly.value || !unavailable(item))));
const low = ref(""), high = ref(""), tolerance = ref(0);
const ascending = ref(false), issue = ref(""), minimum = ref(""), lower = ref(""), upper = ref(""), top = ref(0), layout = ref("list");
const opened = ref(false);
const mode = ref("supply");
const model = computed(() => models[mode.value]);
const firstOptions = computed(() => model.value.date ? dates.value : numbers.value);
const secondOptions = computed(() => model.value.pair ? dates.value : numbers.value);
const first = ref("");
const second = ref("");
const group = ref("");
const floor = ref("");
const target = ref("");
const pack = ref(1);
const report = ref(null);
const error = ref("");
const keyword = ref("");
const order = ref(-1);
const loading = ref(false);
let generation = 0;
let reader;
let selecting = false;
const command = computed(() => ({
  ...(model.value.day ? { day: day.value } : {}), ...(model.value.span ? { span: span.value } : {}),
  mode: mode.value, key: first.value, group: group.value || null,
  ...(mode.value === "supply" ? { floor: floor.value, target: target.value, pack: pack.value } : model.value.single ? {} : { second: second.value }),
  ...(mode.value === "specification" ? { low: low.value, high: high.value } : {}),
  ...(mode.value === "roundTrip" ? { tolerance: tolerance.value } : {}),
}));

/** @returns {void} 交换同类列，原结果由命令监听器撤下。 */
function swap() { [first.value, second.value] = [second.value, first.value]; }
const warning = computed(() => {
  if (unavailable(model.value)) return "可见列不足，请更换计算方式。";
  if (mode.value === "specification" && (![low.value, high.value].every(Number.isFinite) || low.value > high.value)) return "请填写有效的规格上下限。";
  if (mode.value === "roundTrip" && (!Number.isFinite(tolerance.value) || tolerance.value < 0)) return "请输入非负绝对容限。";
  if (mode.value === "supply" && (![floor.value, target.value, pack.value].every(Number.isFinite) ||
    floor.value < 0 || target.value < floor.value || pack.value <= 0)) return "请填写非负警戒及不低于警戒的目标，包装量必须为正。";
  if (model.value.span && (!Number.isInteger(span.value) || span.value < 1 || span.value > 366)) return "每期天数为 1 至 366 的整数。";
  if (model.value.day && (!day.value || day.value < "1000-01-01" || day.value.length !== 10)) return "请选择有效的核算日期。";
  return "";
});
const range = computed(() => ({ keyword: keyword.value, order: order.value, ascending: ascending.value,
  minimum: minimum.value, issue: issue.value, top: top.value, lower: lower.value, upper: upper.value }));
const groupWarning = computed(() => groupError(range.value));
const groups = computed(() => groupWarning.value ? [] : matchGroups(report.value?.groups || [], range.value));
const metric = computed(() => order.value < 0 ? "样本数" : model.value.labels[order.value]);
/** @param {object} item 单个汇总。@returns {number|null} 当前指标，缺失保持空。 */
function reading(item) { return order.value < 0 ? item.samples : item.outputs?.[order.value] ?? null; }
const peak = computed(() => Math.max(0, ...groups.value.map(item => Math.abs(reading(item) ?? 0))));
/** @param {object} item 当前组。@returns {string} 先做归一化再转百分比，避免极值溢出。 */
function bar(item) { return (peak.value ? Math.abs(reading(item) ?? 0) / peak.value * 100 : 0) + "%"; }
/** @returns {void} 清除全部本地选项，保留服务端结果。 */
function resetGroups() {
  keyword.value = issue.value = minimum.value = lower.value = upper.value = "";
  top.value = 0;
  order.value = -1;
  ascending.value = false;
  layout.value = "list";
}
watch(order, () => { lower.value = upper.value = ""; }, { flush: "sync" });

/** @returns {void} 关闭、修改输入和切换查询都取消旧响应，避免复用过期试算。 */
function reset() {
  generation++;
  reader?.abort();
  selecting = false;
  loading.value = false;
  report.value = null;
  error.value = "";
  resetGroups();
}
watch(range, () => {
  if (!selecting || !loading.value) return;
  generation++;
  reader?.abort();
  selecting = loading.value = false;
  error.value = "匹配范围已调整，请重新确认后下载";
}, { flush:"sync" });
watch([command, () => props.query, eligible], reset, { flush: "sync" });
/** @returns {void} 仅在原列不适用于新模型时重选，保留可复用的输入。 */
function ensureColumns() {
  if (!firstOptions.value.some((item) => item.key === first.value)) first.value = firstOptions.value[0]?.key || "";
  if (first.value === second.value || !secondOptions.value.some((item) => item.key === second.value)) {
    second.value = secondOptions.value.find((item) => item.key !== first.value)?.key || "";
  }
}
watch([mode, first, eligible], ensureColumns);
onBeforeUnmount(reset);
/** @returns {void} 打开时不发送请求，按当前可见列初始化输入。 */
function open() {
  reset();
  first.value = second.value = "";
  day.value = new Date().toISOString().slice(0, 10);
  span.value = 7;
  group.value = "";
  low.value = high.value = "";
  tolerance.value = 0;
  eligibleOnly.value = false;
  floor.value = target.value = "";
  pack.value = 1;
  mode.value = numbers.value.length ? "supply" : "cycle";
  ensureColumns();
  opened.value = true;
}
/** @param {object} data 最新复验通过的结果。 @param {object[]} [matched] 需要单独交接的分组。 @returns {void} 只交付确认范围及依据，不包含原始行和筛选词。 */
function download(data, matched) {
  const details = mode.value === "supply" ? `${first.value} < ${floor.value}，补足到 ${target.value}，每包 ${pack.value}` : [first.value, model.value.second && second.value,
    mode.value === "specification" && "规格 " + low.value + " 至 " + high.value,
    mode.value === "roundTrip" && "绝对容限 " + tolerance.value, model.value.day && day.value + " UTC", model.value.span && span.value + " 天"].filter(Boolean).join(" / ");
  const headings = ["核对时间", "计算方式", "列与参数", "分组列", "分组", "总行数", "样本数", "缺值", "不适用", ...model.value.labels];
  const values = (matched || [data.total, ...data.groups]).map((item, index) => [
    data.checkedAt, model.value.name, details, group.value, matched || index ? labelOf(item.label) : "合计",
    item.count, item.samples, item.missing, item.invalid, ...(item.outputs || model.value.labels.map(() => "")),
  ]);
  new CsvSheet(headings, values).download(props.query.className + (matched ? "-groups.csv" : "-report.csv"));
}
/** @param {object} a 旧汇总。 @param {object} b 新汇总。 @returns {boolean} 不将组出现顺序变化误报为数值变动。 */
function sameSummary(a, b) {
  if (a.groups.length !== b.groups.length || JSON.stringify(a.total) !== JSON.stringify(b.total)) return false;
  const prior = new Map(a.groups.map((item) => [item.label, JSON.stringify(item)]));
  return b.groups.every((item) => prior.get(item.label) === JSON.stringify(item));
}
/** @param {boolean} save 是否在总计及所有分组复验一致后下载。 @param {boolean} [partial] 只交接匹配组。 @returns {Promise<void>} 错误时清除上次结果，迟到响应丢弃。 */
async function calculate(save, partial = false) {
  if (loading.value || props.busy || warning.value || (save && !report.value) || (partial && !groups.value.length)) return;
  const version = ++generation;
  error.value = "";
  loading.value = true;
  try {
    selecting = partial;
    const matched = partial ? [...groups.value] : undefined;
    reader = new AbortController();
    const fresh = await readReport(props.query, command.value, reader.signal);
    if (version !== generation || !opened.value) return;
    if (!fresh?.total || !Array.isArray(fresh.groups)) throw new Error("请检查配套 API 版本");
    const prior = report.value;
    report.value = fresh;
    if (save) {
      if (sameSummary(prior, fresh)) download(fresh, matched);
      else error.value = "数据已变动，请核对新汇总后再下载";
    }
  } catch (err) {
    if (version !== generation) return;
    report.value = null;
    error.value = err.status === 403 ? "当前没有查询权限" : err.status === 404 ? "请核对业务配置及配套 API 版本" : err.message;
  } finally {
    if (version === generation) { loading.value = false; selecting = false; }
  }
}
</script>

<style lang="scss" scoped>
.report { display: grid; gap: 12px; padding: 4px; max-height: 70dvh; overflow: auto; color: var(--app-text); overflow-wrap: anywhere; }
.report p { margin: 0; }
.report__controls, .report__totals { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(175px, 100%), 1fr)); gap: 10px; }
.report__controls label { display: grid; min-width: 0; gap: 4px; }
.report__controls input, .report select { color: var(--app-ink); border: 1px solid var(--app-border); background: var(--app-surface); padding: 7px; max-width: 100%; box-sizing: border-box; border-radius: var(--app-radius-sm); min-width: 0; }
.report__totals > div { padding: 10px; background: var(--app-surface-muted); border-radius: var(--app-radius); }
.report__totals strong { display: block; color: var(--app-ink); font-size: 20px; }
.report__bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
.report__bar .el-input { width: 160px; }
.report > * { min-width: 0; }
.report summary, .report__sort { cursor: pointer; }
.report__sort { background: var(--app-surface); border: 1px solid var(--app-border); border-radius: var(--app-radius-sm); color: inherit; padding: 6px; }
.report details > * { margin-block: 6px; }
.report__chart { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) minmax(0, 1fr); gap: 10px; align-items: center; margin-block: 12px; }
.report__track { background: var(--app-surface-muted); height: 12px; border-radius: var(--app-radius-sm); }
.report__track i { display: block; height: 100%; background: var(--el-color-primary); }
.report__track i.negative { background: var(--el-color-warning); }
.report__table { overflow: auto; max-height: 40dvh; font-variant-numeric: tabular-nums; }
.report__table table { width: 100%; border-spacing: 0; }
.report__table th, .report__table td { padding: 8px; min-width: 90px; text-align: right; border-bottom: 1px solid var(--app-border-soft); }
.report__table th { position: sticky; background: var(--app-surface); color: var(--app-ink); }
.report__table thead th { top: 0; z-index: 1; }
.report__table th:first-child { left: 0; text-align: left; max-width: 160px; }
.report__table thead th:first-child { z-index: 2; }
.report article { display: grid; gap: 4px; border-top: 1px solid var(--app-border); padding-top: 8px; }
</style>
