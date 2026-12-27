<template>
  <el-button v-if="fieldsShown.length" type="primary" plain size="small" :disabled="busy || !query" @click="open">数据核对</el-button>
  <el-dialog v-model="shown" title="数据核对" width="min(920px, 95vw)" top="4vh" append-to-body destroy-on-close @close="clear">
    <section class="check" :aria-busy="loading">
      <div class="check__bar">
        <strong v-if="snapshot">本次查询共 {{ rows.length }} 条 · {{ columns.length }} 列</strong>
        <el-button size="small" :loading="loading" @click="refresh">重新读取</el-button>
        <el-button v-if="rows.length" size="small" :disabled="!result.items.length" @click="download">导出核对结果</el-button>
      </div>
      <p>按最后一次成功提交的条件重新读取全部匹配行，限 500 行、24 个当前可见的文本、数值、日期或是非字段。不包含指针和未提交输入。</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-else-if="snapshot && !rows.length" role="status">当前条件没有匹配记录，可返回列表调整筛选。</p>
      <template v-if="rows.length">
        <div class="check__bar">
          <el-button v-for="[id, name] in Object.entries(modes)" :key="id" :type="state.mode === id ? 'primary' : 'default'"
            size="small" :aria-pressed="state.mode === id" @click="select(id)">{{ name }}</el-button>
        </div>
        <p>{{ descriptions[state.mode] }}</p>
        <div class="check__bar">
          <label v-if="['group', 'pivot', 'time', 'checklist'].includes(state.mode)">{{ state.mode === "time" ? "日期字段" : state.mode === "checklist" ? "标识字段" : "分组字段" }}
            <select v-model="state.dimension">
              <option v-for="field in dimensions" :key="field.key" :value="field.index">{{ field.title }}</option>
            </select>
          </label>
          <label v-if="['group', 'range', 'time', 'checklist'].includes(state.mode) && measures.length">数值字段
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
          <template v-if="state.mode === 'checklist'">
            <el-input v-model="state.tolerance" aria-label="允许差额" placeholder="允许差额" maxlength="20">
              <template #prepend>容差</template>
            </el-input>
            <el-checkbox v-model="state.differences">仅看异常</el-checkbox>
            <el-input v-model="state.pasted" type="textarea" :rows="3" aria-label="实测清单" placeholder="粘贴两列，无表头，例如物料名称和实测库存" />
            <el-button size="small" @click="state.pasted = ''">清空实测清单</el-button>
          </template>
        </div>
        <p v-if="result.hint" role="status">{{ result.hint }}</p>
        <p v-else-if="!result.items.length" role="status">没有符合本项核对条件的结果。</p>
        <template v-else>
          <div class="check__scroll" tabindex="0" role="region" aria-label="核对结果">
            <table><thead><tr><th v-for="(title, index) in result.headers" :key="index">{{ title }}</th><th>明细</th></tr></thead>
              <tbody><tr v-for="(row, index) in visible" :key="index">
                <td v-for="(cell, k) in row.cells" :key="k">{{ cell }}</td>
                <td><el-button link type="primary" :disabled="!row.source.length" @click="drill(row)">查看 {{ row.source.length }} 行</el-button></td>
              </tr></tbody>
            </table>
          </div>
          <el-pagination v-if="result.items.length > 10" v-model:current-page="page" small layout="prev, pager, next"
            :pager-count="5" :page-size="10" :total="result.items.length" />
        </template>
        <p>读取于 {{ new Date(snapshot.checkedAt).toLocaleString() }}。数值采用浮点运算，汇总最多显示六位小数。行号仅用于当前快照。</p>
        <el-dialog v-model="details" title="来源明细" width="min(820px, 94vw)" append-to-body destroy-on-close>
          <div class="check__scroll" role="region" tabindex="0" aria-label="来源明细表">
            <table><thead><tr><th>行号</th><th v-for="field in columns" :key="field.key">{{ field.title }}</th></tr></thead>
              <tbody><tr v-for="row in detailRows.slice((detailPage - 1) * 10, detailPage * 10)" :key="row.index">
                <td>{{ row.index + 1 }}</td><td v-for="(value, k) in row.values" :key="k">{{ display(value) }}</td>
              </tr></tbody>
            </table>
          </div>
          <el-pagination v-if="detailRows.length > 10" v-model:current-page="detailPage" small layout="prev, pager, next"
            :pager-count="5" :page-size="10" :total="detailRows.length" />
        </el-dialog>
      </template>
    </section>
  </el-dialog>
</template>
<script setup>
import { computed, reactive, ref, shallowRef, watch } from "vue";
import { readAnalysis } from "@/service/base.service";
import { reconcile } from "@/utils/reconcile.mjs";
import { display, evaluate } from "@/utils/analysis.mjs";
import { getExportColumns } from "@/utils/exportColumns";
import { CsvSheet } from "@/utils/csv";

const props = defineProps({ fields: Object, columns: Array, query: Object, busy: Boolean });
const modes = {
  checklist: "清单对账", summary: "数值概览", group: "分组汇总", time: "日期趋势", pivot: "交叉表",
  missing: "缺失检查", duplicate: "组合判重", range: "阈值检查", compare: "记录对比",
};
const descriptions = {
  checklist: "从电子表格粘贴两列，按文本唯一标识核对实测数与当前台账。仅在浏览器内计算，不上传、不写回。最多 500 行。",
  summary: "空值不参与合计和平均。可从每个指标查看参与计算的记录。",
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
  !["company", "organization", "objectId", "ACL", "authData", "sessionToken", "password", "constructor", "prototype"].includes(key)));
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
const state = reactive({ mode: "summary", dimension: 0, second: 1, measure: -1, keys: [], period: "day", low: "", high: "", chosen: [], pasted: "", differences: true, tolerance: "0", changed: true });
const rows = computed(() => snapshot.value?.rows || []);
const columns = computed(() => snapshot.value?.columns || []);
const measures = computed(() => columns.value.filter((item) => item.type === "Number"));
const dimensions = computed(() => {
  if (state.mode === "time") return columns.value.filter((item) => item.type === "Date");
  if (state.mode === "checklist") return columns.value.filter((item) => item.type === "String");
  return columns.value;
});
const choices = computed(() => state.mode === "compare" ? rows.value.map((row, index) => ({
  index, label: (index + 1) + " · " + row.map((value) => display(value).slice(0, 32)).join(" / ").slice(0, 140),
})).filter((choice) => choice.label.toLowerCase().includes(needle.value.toLowerCase())) : []);
const result = computed(() => {
  const calculate = state.mode === "checklist" ? reconcile : evaluate;
  return calculate({ ...state, columns: columns.value, rows: rows.value });
});
const visible = computed(() => result.value.items.slice((page.value - 1) * 10, page.value * 10));
watch(state, () => { page.value = 1; });
let version = 0;

/** @param {string} mode 选定分析方法。 @returns {void} 按字段类型选择合适的初始维度。 */
function select(mode) {
  state.mode = mode;
  state.dimension = dimensions.value[0]?.index ?? -1;
  state.second = columns.value[1]?.index ?? -1;
  page.value = 1;
}
/** @returns {void} 清空原始行、核对输入和明细，忽略已失效的异步结果。 */
function clear() {
  needle.value = "";
  pickPage.value = 1;
  version++;
  loading.value = false;
  snapshot.value = null;
  details.value = false;
  detailRows.value = [];
  Object.assign(state, { keys: [], low: "", high: "", chosen: [], pasted: "", differences: true, tolerance: "0", changed: true, period: "day" });
}
/** @returns {Promise<void>} 按提交条件重新鉴权读取，出错不回退旧数据或本页。 */
async function refresh() {
  clear();
  const ticket = version;
  loading.value = true;
  error.value = "";
  try {
    const requested = fieldsShown.value;
    if (requested.length > 24) {
      error.value = "当前可见字段超过 24 列，请在个人视图减少显示列。";
      return;
    }
    const data = await readAnalysis(props.query, requested.map((item) => item.key));
    if (ticket !== version) return;
    if (!Array.isArray(data?.rows) || data.columns?.length !== requested.length ||
      data.columns.some((field, index) => field.key !== requested[index].key || field.type !== props.fields[field.key].type)) throw new Error();
    snapshot.value = { ...data, columns: data.columns.map((field, index) => ({ ...field, index, title: requested[index].title })) };
    state.measure = measures.value[0]?.index ?? -1;
    select(measures.value.length ? "summary" : "group");
  } catch (err) {
    if (ticket === version) error.value = [400, 422].includes(err.status) ? err.message : "无法读取，请检查查询权限、网络及服务版本后重试。";
  } finally {
    if (ticket === version) loading.value = false;
  }
}
/** @returns {void} 明确点击后加载，避免普通查询额外消耗。 */
function open() { shown.value = true; refresh(); }
/** @param {object} row 分组或问题行。 @returns {void} 仅查看当前快照对应记录，不扩大范围。 */
function drill(row) { detailPage.value = 1; detailRows.value = row.source; details.value = true; }
/** @returns {void} 仅下载当前方法的结果，不后台附加原始行。 */
function download() {
  const context = state.mode === "checklist" ? "容差 " + state.tolerance : state.mode === "range" ? "下限 " + state.low + " 上限 " + state.high :
    state.mode === "time" ? (state.period === "month" ? "按月" : "按日") : modes[state.mode];
  new CsvSheet(["读取时间", "核对条件", ...result.value.headers], result.value.items.map((row) =>
    [snapshot.value.checkedAt, context, ...row.cells])).download(modes[state.mode] + ".csv");
}
</script>

<style scoped lang="scss">
.check { max-height: 76vh; overflow-y: auto; color: var(--app-ink); }
.check p { margin: 10px 0; line-height: 1.6; color: var(--app-muted); }
.check [role="alert"] { color: var(--el-color-danger); }
.check__bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 12px; }
.check__bar :deep(.el-button) { margin: 0; }
.check__bar :deep(.el-input) { width: 120px; }
.check__pick { display: grid; gap: 6px; flex: 1 0 100%; min-width: 0; max-height: 180px; overflow: auto; }
.check__pick :deep(.el-checkbox) { margin: 0; min-height: 32px; height: auto; white-space: normal; overflow-wrap: anywhere; }
.check__bar :deep(.el-input-group) { width: 180px; }
.check__bar label { display: inline-flex; gap: 8px; align-items: center; max-width: 100%; }
.check__bar select { max-width: 180px; height: 32px; background: var(--app-surface); color: var(--app-ink); border: 1px solid var(--app-border-soft); border-radius: 6px; }
.check__scroll { overflow: auto; max-height: 48vh; border-radius: var(--app-radius); border: 1px solid var(--app-border-soft); }
.check__scroll table { border-spacing: 0; width: 100%; color: var(--app-ink); text-align: left; font-variant-numeric: tabular-nums; }
.check__scroll th, .check__scroll td { padding: 10px; border-bottom: 1px solid var(--app-border-soft); min-width: 64px; max-width: 300px; overflow-wrap: anywhere; }
.check__scroll th { position: sticky; top: 0; background: var(--app-surface); white-space: nowrap; z-index: 1; }
.check__scroll tr:hover { background: var(--el-fill-color-light); }
@media (max-width: 480px) {
  .check__scroll th, .check__scroll td { min-width: 40px; padding: 9px 5px; }
  .check__scroll td:last-child { white-space: nowrap; }
  .check__bar :deep(.el-input:not(.el-input-group)) { width: calc(50% - 4px); }
}
</style>
