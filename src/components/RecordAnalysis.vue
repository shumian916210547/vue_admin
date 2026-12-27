<template>
  <el-button v-if="fieldsShown.length" type="primary" plain size="small" :disabled="busy || !query" @click="open">数据核对</el-button>
  <el-dialog v-model="shown" title="数据核对" width="min(920px, 95vw)" top="4vh" append-to-body destroy-on-close @close="clear">
    <section class="check" :aria-busy="loading">
      <div class="check__bar">
        <strong v-if="snapshot">本次查询共 {{ rows.length }} 条 · {{ columns.length }} 列</strong>
        <el-button size="small" :disabled="loading" @click="pickFields">选择核对列</el-button>
        <el-button size="small" :loading="loading" :disabled="choosing" @click="refresh">重新读取</el-button>
        <el-button v-if="snapshot && !choosing" size="small" :loading="checking" @click="verify(false)">核验时效</el-button>
        <el-button v-if="rows.length && !choosing" size="small" :disabled="checking || !result.items.length" @click="verify(true)">导出核对结果</el-button>
      </div>
      <p>按最后一次成功提交的条件重新读取全部匹配行，限 500 行、24 个当前可见的文本、数值、日期或是非字段。不包含指针和未提交输入。</p>
      <section v-if="choosing" class="check__select">
        <p>只选择本次核对需要的字段，最多 24 列。应用后清除旧结果、行选择和粘贴的对账清单。个人视图不变。</p>
        <div class="check__bar">
          <el-button size="small" @click="chosenFields = []">清空核对列</el-button>
          <el-button size="small" type="primary" :disabled="loading || !chosenFields.length" @click="applyFields">读取所选 {{ chosenFields.length }} 列</el-button>
          <el-button v-if="snapshot" size="small" @click="choosing = false">返回原结果</el-button>
        </div>
        <div class="check__pick">
          <label v-for="field in fieldsShown" :key="field.key">
            <input type="checkbox" :value="field.key" v-model="chosenFields" :disabled="chosenFields.length >= 24 && !chosenFields.includes(field.key)">
            {{ field.title }} · {{ field.key }}
          </label>
        </div>
      </section>
      <p v-if="snapshot && !choosing" role="status">{{ checking ? "正在核验当前权限和有序结果…" : verified || "下载前将重新核验。核验一致时保留清单，数据变更或权限失效将清空结果和输入，请留好原件。" }}</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-else-if="snapshot && !rows.length" role="status">当前条件没有匹配记录，可返回列表调整筛选。</p>
      <template v-if="rows.length && !choosing">
        <div class="check__bar">
          <el-button v-for="[id, name] in Object.entries(modes)" :key="id" :type="state.mode === id ? 'primary' : 'default'"
            size="small" :aria-pressed="state.mode === id" @click="select(id)">{{ name }}</el-button>
        </div>
        <p>{{ descriptions[state.mode] }}</p>
        <div class="check__bar">
          <template v-if="state.mode === 'ledger'">
            <label>核对类型
              <select v-model="state.book" aria-label="流水核对类型">
                <option v-for="(label, id) in books" :key="id" :value="id">{{ label }}</option>
              </select>
            </label>
            <label>过账日
              <select v-model="state.dimension" aria-label="过账日">
                <option v-for="field in dimensions" :key="field.key" :value="field.index">{{ field.title }}</option>
              </select>
            </label>
            <label>变动量
              <select v-model="state.measure" aria-label="变动量">
                <option v-for="field in measures" :key="field.key" :value="field.index">{{ field.title }}</option>
              </select>
            </label>
            <label>期初数<input type="text" maxlength="40" aria-label="期初数" v-model="state.opening" placeholder="必须填写"></label>
            <template v-if="state.book === 'breaches'">
              <label>警戒线<input type="text" maxlength="40" aria-label="余额警戒线" v-model="state.floor"></label>
              <p>仅日终严格低于警戒线时计入。明细为区间内的变动。</p>
            </template>
            <p v-if="state.book === 'gaps'">无流水可能是休息日或当前筛选所致。明细为前后两个过账日的记录。</p>
            <label v-if="state.book === 'closing'">实结数<input type="text" maxlength="40" aria-label="实结数" v-model="state.closing"></label>
          </template>
          <template v-if="state.mode === 'diagnose'">
            <label>检查方式
              <select v-model="state.check" aria-label="专项检查方式" @change="select('diagnose')">
                <option v-for="(label, id) in checks" :key="id" :value="id">{{ label }}</option>
              </select>
            </label>
            <label v-if="['link','age','share','variants','invisible'].includes(state.check)">依据列
              <select v-model="state.dimension" aria-label="依据列">
                <option v-for="field in dimensions" :key="field.key" :value="field.index">{{ field.title }}</option>
              </select>
            </label>
            <label v-if="state.check === 'link'">对应列
              <select v-model="state.second" aria-label="对应列">
                <option v-for="field in columns" :key="field.key" :value="field.index">{{ field.title }}</option>
              </select>
            </label>
            <label v-if="['share','outliers','spread'].includes(state.check)">数值列
              <select v-model="state.measure" aria-label="数值列">
                <option v-for="field in measures" :key="field.key" :value="field.index">{{ field.title }}</option>
              </select>
            </label>
            <div v-if="state.check === 'missing'" class="check__pick">
              <label v-for="field in columns" :key="field.key">
                <input v-model="state.required" type="checkbox" :value="field.index">{{ field.title }}
              </label>
            </div>
            <p>{{ guide[state.check] }}</p>
          </template>
          <label v-if="['group', 'pivot', 'time', 'checklist', 'coverage'].includes(state.mode)">{{ state.mode === "time" ? "日期字段" : ["checklist","coverage"].includes(state.mode) ? "标识字段" : "分组字段" }}
            <select v-model="state.dimension">
              <option v-for="field in dimensions" :key="field.key" :value="field.index">{{ field.title }}</option>
            </select>
          </label>
          <label v-if="['group', 'range', 'time', 'checklist', 'coverage'].includes(state.mode) && measures.length">数值字段
            <select v-model="state.measure">
              <option v-for="field in measures" :key="field.key" :value="field.index">{{ field.title }}</option>
            </select>
          </label>
          <label v-if="state.mode === 'time'">统计周期
            <select v-model="state.period"><option value="day">按日</option><option value="month">按月</option></select>
          </label>
          <label v-if="state.mode === 'pivot'">列维度
            <select v-model="state.second">
              <option v-for="field in columns" :key="field.key" :value="field.index">{{ field.title }}</option>
            </select>
          </label>
          <template v-if="state.mode === 'range' && measures.length">
            <el-input v-model="state.low" aria-label="下限" placeholder="下限" maxlength="24" />
            <el-input v-model="state.high" aria-label="上限" placeholder="上限" maxlength="24" />
          </template>
          <el-checkbox-group v-if="state.mode === 'duplicate'" v-model="state.keys" :max="3" aria-label="判重字段">
            <el-checkbox v-for="field in columns" :key="field.key" :value="field.index">{{ field.title }}</el-checkbox>
          </el-checkbox-group>
          <template v-if="state.mode === 'compare'">
            <el-input v-model="needle" placeholder="搜索行号或内容" aria-label="搜索行号或内容" maxlength="100" clearable />
            <el-checkbox v-model="state.changed">仅看差异</el-checkbox>
            <el-button size="small" @click="state.chosen = []">清空所选 {{ state.chosen.length }} 行</el-button>
            <el-checkbox-group class="check__pick" v-model="state.chosen" :max="4" aria-label="选择两到四行">
              <el-checkbox v-for="choice in choices.slice((pickPage - 1) * 8, pickPage * 8)" :key="choice.index" :value="choice.index">{{ choice.label }}</el-checkbox>
            </el-checkbox-group>
            <el-pagination v-if="choices.length > 8" v-model:current-page="pickPage" small :page-size="8" :pager-count="5" layout="prev, pager, next" :total="choices.length" />
            <p v-if="!choices.length">没有匹配的记录，请调整关键词。</p>
          </template>
          <template v-if="state.mode === 'coverage'">
            <label>测算情景<select v-model="state.scenario" aria-label="测算情景">
              <option v-for="(label,code) in scenarios" :key="code" :value="code">{{ label }}</option>
            </select></label>
            <label>起算日<input type="date" v-model="state.basis" aria-label="库存起算日" /></label>
            <label v-if="state.scenario === 'delay'">延期天数<input type="number" min="1" max="365" v-model.number="state.delay" /></label>
            <p>{{ instructions[state.scenario] }}</p>
            <span>从表格粘贴五列，按标识、日耗、预留、在途、提前期天数排列，以制表符分隔。例如「垫片　2　1　10　3」。只需各列数值，不含单位。</span>
            <el-input v-model="state.plan" aria-label="库存假设" type="textarea" :rows="3" placeholder="每个文本标识一行，假设栏无数据请明确填 0" />
            <el-button size="small" @click="state.plan = ''">清空假设</el-button>
          </template>
          <template v-if="state.mode === 'checklist'">
            <el-input v-model="state.tolerance" aria-label="允许差额" placeholder="允许差额" maxlength="20">
              <template #prepend>容差</template>
            </el-input>
            <el-checkbox v-model="state.differences">仅看异常</el-checkbox>
            <el-checkbox v-model="state.varianceOrder">差额绝对值优先</el-checkbox>
            <el-checkbox v-model="state.combine">同标识分批合计</el-checkbox>
            <p v-if="state.combine">已合并双方相同标识的数值。只适用于同单位的分批明细，重复录入也会累加。台账组有缺失不算合计。</p>
            <el-input v-model="state.pasted" type="textarea" :rows="3" aria-label="实测清单" placeholder="粘贴两列，无表头，例如物料名称和实测库存" />
            <el-button size="small" @click="state.pasted = ''">清空实测清单</el-button>
          </template>
        </div>
        <p v-if="raw.totals" role="status">
          全部可比 {{ raw.totals.compared }} 项 · 未参与 {{ raw.totals.excluded }} 项 · 盘盈 {{ raw.totals.gain }} · 盘亏 {{ raw.totals.loss }} · 净差 {{ raw.totals.net }}
          （含容差内，不受结果筛选影响。实测行号从 1 开始。）
        </p>
        <div v-if="raw.items.length" class="check__bar">
          <el-input v-model="find" clearable placeholder="筛选结果" aria-label="筛选核对结果" maxlength="100" />
          <el-button size="small" :aria-pressed="reading" @click="reading = !reading">{{ reading ? "返回结果表" : "逐项阅读" }}</el-button>
          <label v-if="reading || marks.size">本次标记
            <select v-model="markFilter" aria-label="按核对标记筛选">
              <option value="">全部</option>
              <option v-for="tag in tags" :key="tag" :value="tag">{{ tag }}</option>
            </select>
          </label>
          <span role="status">匹配 {{ result.items.length }} / {{ raw.items.length }} 项，导出全部匹配项</span>
        </div>
        <p v-if="reading || marks.size" role="status">
          已标记 {{ marks.size }} 项 · 需跟进 {{ flagged }} 项。仅本次核对使用，非审批。更换方法、参数、重读或关闭时清空。
          <span v-if="marks.size">下载含匹配项的临时标记。</span>
        </p>
        <p v-if="result.hint" role="status">{{ result.hint }}</p>
        <p v-else-if="!result.items.length" role="status">没有符合本项核对条件的结果。</p>
        <template v-else>
          <div v-if="reading" ref="resultBox" class="check__reading" tabindex="0" role="region" aria-label="逐项阅读核对结果">
            <article v-for="row in visible" :key="rowNumbers.get(row)">
              <header>
                <strong>结果 {{ rowNumbers.get(row) }}</strong>
                <label>标记
                  <select :aria-label="'标记结果 ' + rowNumbers.get(row)" :value="labelFor(row)" @change="mark(row, $event.target.value)">
                    <option v-for="tag in tags" :key="tag" :value="tag">{{ tag }}</option>
                  </select>
                </label>
                <el-button size="small" :disabled="!row.source.length" @click="drill(row)">查看 {{ row.source.length }} 行</el-button>
              </header>
              <dl>
                <template v-for="(value,k) in row.cells" :key="k">
                  <dt>{{ result.headers[k] }}</dt><dd>{{ value }}</dd>
                </template>
              </dl>
            </article>
          </div>
          <div v-else ref="resultBox" class="check__scroll" tabindex="0" role="region" aria-label="核对结果">
            <table><thead><tr><th v-for="(title, index) in result.headers" :key="index">{{ title }}</th><th v-if="marks.size">本次标记</th><th>明细</th></tr></thead>
              <tbody><tr v-for="(row, index) in visible" :key="index">
                <td v-for="(cell, k) in row.cells" :key="k" :class="{ 'check__date':isDay(cell) }">{{ cell }}</td>
                <td v-if="marks.size">{{ labelFor(row) }}</td>
                <td><el-button link type="primary" :disabled="!row.source.length" @click="drill(row)">查看 {{ row.source.length }} 行</el-button></td>
              </tr></tbody>
            </table>
          </div>
          <el-pagination v-if="result.items.length > 10" v-model:current-page="page" small layout="prev, pager, next"
            :pager-count="5" :page-size="10" :total="result.items.length" />
        </template>
        <p>读取于 {{ new Date(snapshot.checkedAt).toLocaleString() }}。<template v-if="['checklist','coverage'].includes(state.mode)">按台账返回的数值与粘贴的十进制原文比较，无法恢复入库前精度。</template><template v-else>数值采用浮点运算，汇总一般显示至多六位小数，微小数与分位等近似值保留有效数字。</template>行号仅用于当前快照。</p>
        <el-dialog v-model="details" title="来源明细" width="min(820px, 94vw)" top="5vh" append-to-body destroy-on-close @closed="forgetDetails">
          <div class="check__bar">
            <label>检索<input type="search" v-model="detailWord" maxlength="160" aria-label="检索本组明细" placeholder="可见字段内容"></label>
            <label>排序
              <select v-model="detailSort" aria-label="明细排序">
                <option :value="-1">原顺序</option>
                <option v-for="field in columns" :key="field.key" :value="field.index">{{ field.title }}</option>
              </select>
            </label>
            <label v-if="detailSort >= 0"><input type="checkbox" v-model="detailDesc">降序</label>
            <label v-if="measures.length">小计
              <select v-model="detailMetric" aria-label="小计字段">
                <option :value="-1">不计算</option>
                <option v-for="field in measures" :key="field.key" :value="field.index">{{ field.title }}</option>
              </select>
            </label>
          </div>
          <p class="check__subtotal" role="status">本组匹配 {{ matched.length }} / {{ detailRows.length }} 行<span v-if="subtotal"> · 有效 {{ subtotal[0] }} · 合计 {{ subtotal[1] }} · 均值 {{ subtotal[2] }}</span></p>
          <p v-if="!matched.length">本组无匹配记录，请调整检索内容。</p>
          <div v-else class="check__scroll" role="region" tabindex="0" aria-label="来源明细表">
            <table><thead><tr><th>行号</th><th v-for="field in columns" :key="field.key">{{ field.title }}</th></tr></thead>
              <tbody><tr v-for="row in matched.slice((detailPage - 1) * 10, detailPage * 10)" :key="row.index">
                <td>{{ row.index + 1 }}</td><td v-for="(value, k) in row.values" :key="k" :class="{ 'check__date':columns[k]?.type === 'Date' }">{{ display(value) }}</td>
              </tr></tbody>
            </table>
          </div>
          <el-pagination v-if="matched.length > 10" v-model:current-page="detailPage" small layout="prev, pager, next"
            :pager-count="5" :page-size="10" :total="matched.length" />
        </el-dialog>
      </template>
    </section>
  </el-dialog>
</template>
<script setup>
import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from "vue";
import { readAnalysis } from "@/service/base.service";
import { checks, guide, diagnose } from "@/utils/diagnose.mjs";
import { books, ledger } from "@/utils/ledger.mjs";
import { coverage, instructions, scenarios } from "@/utils/coverage.mjs";
import { reconcile } from "@/utils/reconcile.mjs";
import { display, evaluate, inspectRows, summary } from "@/utils/analysis.mjs";
import { getExportColumns } from "@/utils/exportColumns";
import { CsvSheet } from "@/utils/csv";

const props = defineProps({ fields: Object, columns: Array, query: Object, busy: Boolean });
const modes = {
  ledger:"流水核对", coverage:"库存保障", checklist: "清单对账", summary: "数值概览", group: "分组汇总", time: "日期趋势", pivot: "交叉表",
  diagnose: "专项诊断", missing: "缺失检查", duplicate: "组合判重", range: "阈值检查", compare: "记录对比",
};
const descriptions = {
  diagnose: "使用同一批已读取的记录，只生成待核实的线索。",
  ledger:"请先限定单账户、币种或物料。使用正入负出的变动量，勿选余额快照。按 UTC 日终累计，空档期间沿用上次日终，仅从首笔计算到末笔，不反映日内低点。",
  coverage:"按可见库存与本地规划假设逐项测算。单位须一致，固定日耗，UTC 自然日，不考虑节假日、分次到货或损耗。不写回、不下单，假设不上传。",
  checklist: "从电子表格粘贴两列，按文本唯一标识核对实测数与当前台账。仅在浏览器内计算，不上传、不写回。最多 500 行。",
  summary: "按已读取的数值计算，空值不参与。非整除均值为近似数。可查看参与计算的记录。",
  group: "按分组行数从多到少排列。占比以本次查询的全部行数为分母。",
  time: "按 UTC 自然日或月统计。只列有数据的周期，空日期不参与变化计算。",
  pivot: "按两列的组合统计行数。横向最多 12 种值，可滚动查看。",
  missing: "空值和空白文本计为缺失，零和否仍为有效数据。",
  duplicate: "勾选 1 至 3 列，列值全部相同且非空才算重复。区分大小写与空格。",
  range: "找出严格低于下限或高于上限的数值。允许只填一侧，空值另见缺失检查。",
  compare: "按当前查询顺序编号。可按内容检索，仅在本窗口比较，不修改原记录。",
};
const fieldsShown = computed(() => getExportColumns(props.columns, props.fields).filter(({ key }) =>
  ["String", "Number", "Date", "Boolean"].includes(props.fields[key].type) &&
  props.fields[key].editComponent !== "ElInputPassword" && !["company", "organization", "objectId", "ACL", "authData", "sessionToken", "password", "constructor", "prototype"].includes(key)));
const shown = ref(false);
const loading = ref(false);
const error = ref("");
const snapshot = shallowRef(null);
const page = ref(1);
const detailPage = ref(1);
const details = ref(false);
const needle = ref("");
const pickPage = ref(1);
watch(needle, () => { pickPage.value = 1; });
const detailRows = shallowRef([]);
const detailWord = ref(""), detailSort = ref(-1), detailDesc = ref(false), detailMetric = ref(-1);
const matched = computed(() => inspectRows(detailRows.value, detailWord.value, detailSort.value, detailDesc.value));
const subtotal = computed(() => detailMetric.value < 0 ? null : summary(matched.value.map(row => row.values), detailMetric.value));
watch([detailWord, detailSort, detailDesc], () => { detailPage.value = 1; });
/** @returns {void} 明细只在本次下钻时有效，清除关键字和排序，不写入导出设置或视图。 */
function forgetDetails() {
  if (details.value) return;
  detailRows.value = [];
  detailWord.value = "";
  detailSort.value = detailMetric.value = -1;
  detailDesc.value = false;
  detailPage.value = 1;
}
const find = ref(""), choosing = ref(false), chosenFields = ref([]), projection = ref(null);
const state = reactive({ opening:"", floor:"0", closing:"", book:"days", scenario:"reserved", basis:"", delay:1, plan:"", check: "link", required: [], mode: "summary", dimension: 0, second: 1, measure: -1, keys: [], period: "day", low: "", high: "", chosen: [], pasted: "", combine: false, varianceOrder: false, differences: true, tolerance: "0", changed: true });
watch(() => [state.dimension, state.measure, state.mode], () => {
  state.combine = false;
  state.opening = state.closing = "";
  state.floor = "0";
});
watch(() => state.book, () => { if (state.mode === "ledger") find.value = ""; });
const rows = computed(() => snapshot.value?.rows || []);
const columns = computed(() => snapshot.value?.columns || []);
const measures = computed(() => columns.value.filter((item) => item.type === "Number"));
const dimensions = computed(() => {
  if (state.mode === "diagnose" && ["variants","invisible"].includes(state.check)) return columns.value.filter((item) => item.type === "String");
  if (["time","ledger"].includes(state.mode) || (state.mode === "diagnose" && state.check === "age")) return columns.value.filter((item) => item.type === "Date");
  if (["checklist","coverage"].includes(state.mode)) return columns.value.filter((item) => item.type === "String");
  return columns.value;
});
const choices = computed(() => {
  if (state.mode !== "compare") return [];
  const term = needle.value.trim().toLowerCase();
  return rows.value.flatMap((row, index) => {
    const names = row.map(display);
    const excerpt = names.map((v) => v.slice(0, 32)).join(" / ").slice(0, 140);
    const number = String(index + 1);
    const match = names.find((v) => v.toLowerCase().includes(term));
    if (term && !number.includes(term) && match === undefined) return [];
    const start = Math.max(0, (match?.toLowerCase().indexOf(term) ?? 0) - 8);
    const label = term && match && !excerpt.toLowerCase().includes(term) ? match.slice(start, start + 140) : excerpt;
    return [{ index, label: number + " · " + label }];
  });
});
const raw = computed(() => {
  if (!snapshot.value || !rows.value.length) return { items: [], headers: [] };
  const data = { ...state, columns: columns.value, rows: rows.value };
  if (state.mode === "ledger") return ledger(data);
  if (state.mode === "diagnose") return diagnose({ ...data, checkedAt: snapshot.value.checkedAt, keys: state.required });
  if (state.mode === "coverage") return coverage(data);
  return state.mode === "checklist" ? reconcile(data) : evaluate(data);
});
const tags = ["未标记", "需跟进", "已核对"];
const reading = ref(false);
const marks = shallowRef(new Map());
const markFilter = ref("");
const rowNumbers = computed(() => new Map(raw.value.items.map((item, i) => [item,i + 1])));
const flagged = computed(() => Array.from(marks.value.values()).filter(value => value === "需跟进").length);

/** @param {unknown} value 当前单元格。 @returns {boolean} 短日期不在年份和月日中间折行，其他长文本仍可换行。 */
function isDay(value) { return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value); }

/** @param {object} row 当前快照的结果对象。 @returns {string} 按对象区分同名、同值的不同结果。 */
function labelFor(row) { return marks.value.get(row) || tags[0]; }

/** @param {object} row 当前结果。 @param {string} value 本地标记。 @returns {void} 不保存到视图和服务器。 */
function mark(row, value) {
  if (!tags.includes(value) || !rowNumbers.value.has(row)) return;
  const copy = new Map(marks.value);
  if (value === tags[0]) copy.delete(row);
  else copy.set(row,value);
  marks.value = copy;
  if (!copy.size && markFilter.value !== tags[0]) markFilter.value = "";
}

/** @returns {void} 清除本轮临时筛查进度和范围，不保留旧快照的行引用。 */
function forgetMarks() {
  marks.value = new Map();
  markFilter.value = "";
}
watch(raw, forgetMarks);
const result = computed(() => {
  const term = find.value.trim().toLowerCase();
  if (!raw.value.items.length || (!term && !markFilter.value)) return raw.value;
  const items = raw.value.items.filter(row => (!markFilter.value || labelFor(row) === markFilter.value) &&
    (!term || row.cells.some(cell => String(cell).toLowerCase().includes(term))));
  return { ...raw.value, items, hint: items.length ? "" : "无匹配结果，请检查关键词或标记。" };
});
watch([find,markFilter], () => { page.value = 1; });
watch(reading, (enabled) => { if (!enabled && !marks.value.size) markFilter.value = ""; });
const resultBox = ref(null);
// 窄屏从表尾下钻后，新的核对口径从起始行列阅读；同一结果内返回明细保留原位置。
watch([raw, page, find, markFilter], () => resultBox.value?.scrollTo(0,0), { flush:"post" });
const visible = computed(() => result.value.items.slice((page.value - 1) * 10, page.value * 10));
watch(state, () => { page.value = 1; find.value = ""; });
let version = 0;
let active;
const verified = ref("");
const checking = ref(false);
/** @returns {void} 模式或结果变化时取消导出，不让迟到的请求自动下载其他条件的文件。 */
function cancelVerification() {
  if (!checking.value) return;
  active?.abort();
  checking.value = false;
  verified.value = "操作已取消，请按当前条件重新核验";
}
watch([marks, markFilter], cancelVerification, { flush:"sync" });
watch([state, find, choosing], cancelVerification, { deep:true, flush:"sync" });
onBeforeUnmount(() => { version++; active?.abort(); });

/** @param {string} mode 选定分析方法。 @returns {void} 按字段类型选择合适的初始维度。 */
function select(mode) {
  if (mode !== state.mode || mode === "checklist") state.combine = false;
  state.mode = mode;
  state.dimension = dimensions.value[0]?.index ?? -1;
  state.second = columns.value.find((field) => field.index !== state.dimension)?.index ?? -1;
  if (mode === "diagnose" && !state.required.length) state.required = columns.value.map((col) => col.index);
  find.value = "";
  page.value = 1;
}
/** @returns {void} 清空原始行、核对输入和明细，忽略已失效的异步结果。 */
function clear() {
  reading.value = false;
  forgetMarks();
  needle.value = find.value = "";
  pickPage.value = 1;
  version++;
  active?.abort();
  checking.value = false;
  verified.value = "";
  loading.value = false;
  snapshot.value = null;
  details.value = false;
  forgetDetails();
  Object.assign(state, { opening:"", floor:"0", closing:"", book:"days", scenario:"reserved", basis:"", delay:1, plan:"", check: "link", required: [], keys: [], low: "", high: "", chosen: [], pasted: "", combine: false, varianceOrder: false, differences: true, tolerance: "0", changed: true, period: "day" });
}
/** @returns {Promise<void>} 按提交条件重新鉴权读取，出错不回退旧数据或本页。 */
async function refresh() {
  clear();
  const ticket = version;
  loading.value = true;
  error.value = "";
  try {
    const requested = fieldsShown.value.filter((item) => !projection.value || projection.value.includes(item.key));
    if (!requested.length) { error.value = "请重新选择可用列。"; return; }
    if (requested.length > 24) {
      error.value = "当前可见字段超过 24 列，请选取部分字段核对。";
      pickFields();
      return;
    }
    active = new AbortController();
    const data = await readAnalysis(props.query, requested.map((item) => item.key), { signal:active.signal });
    if (ticket !== version) return;
    if (!Array.isArray(data?.rows) || data.columns?.length !== requested.length ||
      data.columns.some((field, index) => field.key !== requested[index].key || field.type !== props.fields[field.key].type)) throw new Error();
    snapshot.value = { ...data, columns: data.columns.map((field, index) => ({ ...field, index, title: requested[index].title })) };
    state.basis = data.checkedAt.slice(0,10);
    state.measure = measures.value[0]?.index ?? -1;
    select(measures.value.length ? "summary" : "group");
  } catch (err) {
    if (ticket === version) error.value = [400, 422].includes(err.status) ? err.message : "无法读取，请检查查询权限、网络及服务版本后重试。";
  } finally {
    if (ticket === version) loading.value = false;
  }
}
/** @returns {void} 明确点击后加载，避免普通查询额外消耗。 */
function open() { projection.value = null; choosing.value = false; shown.value = true; refresh(); }
/** @returns {void} 草稿只含目前可见的列，不保存到本人视图。 */
function pickFields() {
  chosenFields.value = projection.value ? [...projection.value] : fieldsShown.value.slice(0,24).map((item) => item.key);
  choosing.value = true;
}
/** @returns {void} 重新读取前清空旧快照，不借用旧有字段值。 */
function applyFields() {
  projection.value = [...chosenFields.value];
  choosing.value = false;
  refresh();
}
// 路由切换或显示列变化时立刻清掉旧快照与来源明细。
watch([() => props.query, () => JSON.stringify(fieldsShown.value.map(field => [field.key, field.title, props.fields[field.key].type]))], () => {
  if (shown.value) { clear(); shown.value = false; }
});
/** @param {object} row 分组或问题行。 @returns {void} 仅查看当前快照对应记录，不扩大范围。 */
function drill(row) {
  forgetDetails();
  detailRows.value = row.source;
  details.value = true;
}
/**
 * @param {boolean} exporting 核验通过后是否下载当前结果。旧接口无版本时重新比对同投影和顺序。
 * @returns {Promise<void>} 每次重新鉴权。漂移或失权清除旧数据，短暂断网保留输入并禁止交付。
 */
async function verify(exporting) {
  if (checking.value || !snapshot.value || choosing.value) return;
  const original = snapshot.value;
  const session = new AbortController();
  active = session;
  checking.value = true;
  verified.value = error.value = "";
  try {
    const keys = original.columns.map(field => field.key);
    const check = await readAnalysis(props.query, keys, { verifyRevision:original.revision, signal:session.signal });
    if (session.signal.aborted || snapshot.value !== original || !shown.value) return;
    const same = original.revision ? check.current === true :
      JSON.stringify(check.columns) === JSON.stringify(original.columns.map(({key,type}) => ({ key, type }))) &&
      JSON.stringify(check.rows) === JSON.stringify(original.rows);
    if (!same || !Number.isFinite(Date.parse(check.checkedAt))) {
      clear();
      error.value = "核对来源已变化，旧结果已撤下，请重新读取。";
      return;
    }
    verified.value = new Date(check.checkedAt).toLocaleString() + (original.revision ? " 权限与来源版本已核验" : " 已重读，显示值与顺序一致（无版本信息）");
    if (exporting) download();
  } catch (err) {
    if (session.signal.aborted) return;
    if (!err.status || err.status >= 500 || err.status === 429) {
      error.value = "核验未完成，暂不能下载，请稍后重试。";
    } else {
      clear();
      error.value = "无法确认当前权限与来源，旧结果已撤下，请重新读取。";
    }
  } finally {
    if (active === session) checking.value = false;
  }
}
/** @returns {void} 仅下载当前方法的结果，不后台附加原始行。 */
function download() {
  const context = state.mode === "ledger" ? books[state.book] + " · UTC · " + columns.value[state.dimension].title +
    " · " + columns.value[state.measure].title + " · 期初 " + state.opening + (state.book === "breaches" ? " · 警戒线 " + state.floor : "") :
    state.mode === "coverage" ? scenarios[state.scenario] + " · " + state.basis + " UTC · 库存列 " +
    columns.value[state.measure].title + (state.scenario === "delay" ? " · 延期 " + state.delay + " 天" : "") :
    state.mode === "diagnose" ? checks[state.check] : state.mode === "checklist" ? (state.combine ? "分批合计 · " : "唯一标识 · ") + "容差 " + state.tolerance : state.mode === "range" ? "下限 " + state.low + " 上限 " + state.high :
    state.mode === "time" ? (state.period === "month" ? "按月" : "按日") : modes[state.mode];
  const filtered = find.value.trim() || markFilter.value;
  new CsvSheet(["读取时间", "核对条件", ...result.value.headers, ...(marks.value.size ? ["本次标记（非审批）"] : [])], result.value.items.map((row) =>
    [snapshot.value.checkedAt, context + (filtered ? " · 已筛选" : ""), ...row.cells,
      ...(marks.value.size ? [labelFor(row)] : [])])).download(modes[state.mode] + ".csv");
}
</script>

<style scoped lang="scss">
.check { max-height: 76vh; overflow-y: auto; color: var(--app-ink); }
.check__subtotal { overflow-wrap: anywhere; line-height: 1.6; margin: 0 0 12px; color: var(--app-ink); }
.check__select { padding: 10px; border: 1px solid var(--app-border-soft); border-radius: 8px; overflow-wrap: anywhere; }
.check p { overflow-wrap: anywhere; margin: 10px 0; line-height: 1.6; color: var(--app-muted); }
.check [role="alert"] { color: var(--el-color-danger); }
.check__bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
.check__bar :deep(.el-button) { margin: 0; }
.check__bar :deep(.el-input) { width: 120px; }
.check__pick { display: grid; gap: 6px; flex: 1 0 100%; min-width: 0; max-height: 180px; overflow: auto; }
.check__pick :deep(.el-checkbox) { margin: 0; min-height: 32px; height: auto; white-space: normal; overflow-wrap: anywhere; }
.check__bar :deep(.el-input-group) { width: 180px; }
.check__bar label { display: inline-flex; gap: 8px; align-items: center; max-width: 100%; }
.check__bar input[type="number"] { width: 6em; }
.check__bar > label > input:not([type="checkbox"]) { max-width: 100%; padding: 4px; color: inherit; background: var(--app-surface); border: 1px solid var(--app-border-soft); }
.check__bar select { max-width: 180px; height: 32px; background: var(--app-surface); color: var(--app-ink); border: 1px solid var(--app-border-soft); border-radius: 6px; }
.check__scroll { overflow: auto; max-height: 48vh; border-radius: var(--app-radius); border: 1px solid var(--app-border-soft); }
.check__scroll table { border-spacing: 0; width: 100%; color: var(--app-ink); text-align: left; font-variant-numeric: tabular-nums; }
.check__scroll th, .check__scroll td { padding: 10px; border-bottom: 1px solid var(--app-border-soft); min-width: 64px; max-width: 300px; overflow-wrap: anywhere; }
.check__scroll td.check__date { white-space: nowrap; }
.check__reading { display: grid; gap: 12px; max-height: 48vh; overflow: auto; }
.check__reading article { min-width: 0; border: 1px solid var(--app-border-soft); border-radius: var(--app-radius); padding: 10px; }
.check__reading header, .check__reading label { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
.check__reading select { color: var(--app-ink); background: var(--app-surface); border: 1px solid var(--app-border-soft); border-radius: 6px; min-height: 34px; }
.check__reading dl { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); gap: 8px; margin: 12px 0 0; overflow-wrap: anywhere; }
.check__reading dt { color: var(--app-muted); }
.check__reading dd { margin: 0; font-variant-numeric: tabular-nums; }
.check__scroll th { position: sticky; top: 0; background: var(--app-surface); white-space: nowrap; z-index: 1; }
.check__scroll tr:hover { background: var(--el-fill-color-light); }
@media (max-width: 480px) {
  .check__scroll th, .check__scroll td { min-width: 40px; padding: 9px 5px; }
  .check__scroll td:last-child { white-space: nowrap; }
  .check__bar :deep(.el-input:not(.el-input-group)) { width: calc(50% - 4px); }
}
</style>
