<template>
  <el-button size="small" :disabled="!query || busy" @click="open">导入与质量</el-button>
  <el-dialog v-model="shown" title="导入与质量" top="4vh" width="min(860px, 95vw)" append-to-body destroy-on-close
    :close-on-click-modal="false" :close-on-press-escape="!working" :show-close="!working" @closed="reset">
    <div class="intake__notice" role="status">{{ notice }}</div>
    <section class="intake" :aria-busy="working">
      <p v-if="failure" role="alert">{{ failure }}</p>
      <el-button v-if="!info" :loading="working" @click="open">重新获取配置</el-button>
      <template v-else>
        <nav class="intake__tools">
          <el-button v-for="[key, name] in tabs" :key="key" size="small" :disabled="working"
            :type="tab === key ? 'primary' : 'default'" @click="choose(key)">{{ name }}</el-button>
        </nav>
        <p v-if="info.incompatible">存在无法批量导入的必填字段，请逐条新增。</p>
        <fieldset :disabled="working">
          <template v-if="tab === 'input'">
            <p>从表头开始粘贴表格，或选择 64 KiB 内的 UTF-8 CSV。最多 20 条、24 个映射字段。只新增，不覆盖原记录。仅预检和确认时发送所选列。</p>
            <div class="intake__tools">
              <el-button size="small" @click="template">下载空模板</el-button>
              <label>CSV 分隔符
                <select v-model="csvSeparator" aria-label="CSV 分隔符">
                  <option value=",">逗号</option><option value=";">分号</option>
                </select>
              </label>
              <input type="file" aria-label="读取 CSV" accept=".csv" @change="file">
              <label v-if="info.scoped">所属组织
                <select v-model="organization" aria-label="导入所属组织"><option value="">请选择</option>
                  <option v-for="org in info.organizations" :key="org.id" :value="org.id">{{ org.label }} · {{ org.id }}</option>
                </select>
              </label>
            </div>
            <el-input v-model="text" type="textarea" :rows="4" aria-label="源数据" placeholder="粘贴含表头的表格，列之间使用制表符" @input="invalidateSource" />
            <div class="intake__tools">
              <el-button size="small" @click="parse('\t')">解析粘贴表格</el-button>
              <el-button size="small" @click="parse(csvSeparator)">解析 CSV</el-button>
              <el-button size="small" text @click="empty">清空输入</el-button>
            </div>
            <template v-if="sheet">
              <p>源数据 {{ sheet.cells.length }} 条。忽略列的内容不会上传。可保存本人表头映射，勿在表头填写个人数据。</p>
              <div class="intake__mapping">
                <label v-for="(title, i) in sheet.headers" :key="title">{{ title }}
                  <select v-model="mapping[i]" :aria-label="'映射' + title">
                    <option value="">忽略</option>
                    <option v-for="col in info.columns" :key="col.key" :value="col.key">{{ col.label }} · {{ col.type }}{{ col.required ? ' *' : '' }}</option>
                  </select>
                </label>
              </div>
              <p v-for="(note, i) in notes" :key="i" role="alert">{{ note }}</p>
              <p v-if="!selection.lines.length" role="status">全部数据行已暂缓。请恢复至少一条再检查，或另存暂缓清单。</p>
              <IntakeRepair ref="repair" :key="sheetVersion" :cells="sheet.cells" :rows="rows" :headers="sheet.headers"
                :mapping="mapping" :types="types" :labels="labels" :valid="!!valid" @change="revise" />
              <div class="intake__tools">
                <el-button size="small" :disabled="!valid" @click="remember(false)">记住映射</el-button>
                <el-button size="small" v-if="info.mapping.content.keys" @click="remember(true)">忘记映射</el-button>
                <el-button size="small" type="primary" :disabled="!valid || !selection.lines.length || (info.scoped && !organization)" @click="preview">检查本批</el-button>
              </div>
              <p v-if="!valid">请选择 1 至 24 个不重复的业务字段。</p>
            </template>
            <template v-if="checked?.ticket">
              <p role="status">预检通过 {{ checked.rows.length }} 条。核对下列实际值，凭据 10 分钟有效。</p>
              <div class="intake__scroll" tabindex="0" role="region" aria-label="预检通过的实际值">
                <table><thead><tr><th>原数据行</th><th v-for="key in selected" :key="key">{{ labels[key] }}</th></tr></thead>
                  <tbody><tr v-for="(row,i) in checked.rows" :key="i"><td>{{ selection.lines[i] }}</td><td v-for="key in selected" :key="key">{{ row[key] ?? "（空）" }}</td></tr></tbody>
                </table>
              </div>
              <el-button type="primary" :loading="working" @click="submit">确认新增 {{ checked.rows.length }} 条</el-button>
            </template>
          </template>
          <PolicyHistory v-if="tab === 'historyRules' && info.admin" :query="query" :columns="info.columns"
            :current="info.policy" :choices="choices" @lock="working = $event" @saved="updated" />
          <template v-if="tab === 'rules'">
            <p>企业规则版本 {{ info.policy.revision }}。导入时执行，也可检查当前查询。单条编辑沿用原有校验。重复检查仅覆盖当前授权范围，不是数据库唯一约束。</p>
            <p v-if="info.businessRules">两列组合在两项均有值时查重，每表限一组。编码用 A 表示英文大写，9 表示数字，可带 - _ / . 分隔，最多 64 位。格式字符包含部分语言连接符。</p>
            <p v-if="info.extendedRules">零和否都是已填。比较只核对两列都有值的行。周一至周五按 UTC 判断，未扣除节假日。含新方式的规则请使用配套版本维护。</p>
            <div v-for="(row, index) in rules" :key="index" class="intake__tools">
              <select v-model="row.key" @change="changeColumn(row)" aria-label="规则字段" :disabled="!info.admin">
                <option v-for="col in info.columns" :key="col.key" :value="col.key">{{ col.label }} · {{ col.type }}</option>
              </select>
              <select v-model="row.kind" @change="row.value = ''" aria-label="检查方式" :disabled="!info.admin">
                <option v-for="[id, title] in allowedRules(row, info.columns, info.extendedRules, info.businessRules)" :key="id" :value="id">{{ title }}</option>
              </select>
              <select v-if="linkedRules.has(row.kind)" v-model="row.value" aria-label="关联字段" :disabled="!info.admin">
                <option value="">选择另一列</option>
                <option v-for="col in related(row, info.columns)" :key="col.key" :value="col.key">{{ col.label }} · {{ col.key }}</option>
              </select>
              <el-input v-else-if="!['required','unique','weekday','monthEnd','plainText'].includes(row.kind)" v-model="row.value" aria-label="规则参数" :disabled="!info.admin"
                :placeholder="row.kind === 'code' ? '如 AA-9999' : row.kind === 'oneOf' ? '用 | 分隔' : row.kind === 'prefix' ? '请输入字面前缀' : row.kind === 'step' ? '正数，如 0.25' : '请输入数值'" maxlength="160" />
              <el-button v-if="info.admin" size="small" text @click="rules.splice(index,1)">移除规则</el-button>
            </div>
            <div v-if="info.admin" class="intake__tools">
              <el-button size="small" :disabled="rules.length >= 12 || !info.columns.length" @click="add">添加规则</el-button>
              <el-button size="small" :disabled="!rules.length && !info.policy.rules.length" @click="simulate">试算当前查询</el-button>
              <el-button size="small" type="primary" @click="saveRules">保存企业规则</el-button>
              <el-button size="small" text @click="restore">放弃修改</el-button>
            </div>
            <aside v-if="info.admin && diagnoses.length" role="status">
              <strong>草稿冲突提示</strong>
              <p v-for="warning in diagnoses" :key="warning">{{ warning }}</p>
            </aside>
            <template v-if="trial">
              <p role="status">试算 {{ trial.total }} 条，新增 {{ trial.added }} 项，解除 {{ trial.resolved }} 项，持续 {{ trial.retained }} 项。未保存。</p>
              <p>对比当前版本与草稿。仅检查当前查询，最多 500 条。行号、字段和规则类型均相同计为持续。</p>
              <div v-if="trial.changes.length" class="intake__tools">
                <select v-model="subset" aria-label="试算变化方向"><option value="">全部变动</option><option value="added">新增</option><option value="resolved">解除</option></select>
                <el-button size="small" :disabled="!changes.length" @click="downloadChanges">导出变动清单</el-button>
              </div>
              <article v-for="item in changes.slice((position-1)*10, position*10)" :key="item.line + item.key + item.kind">
                {{ item.status === "added" ? "新增" : "解除" }} · 第 {{ item.line }} 条 · {{ labels[item.key] }} · {{ item.reason }}
              </article>
              <el-pagination v-if="changes.length > 10" v-model:current-page="position" small layout="prev, pager, next" :pager-count="5" :total="changes.length" />
            </template>
            <p v-if="!rules.length">暂未配置质量规则。</p>
          </template>
          <template v-if="tab === 'scan'">
            <p>按已提交条件和排序读取所有匹配行，最多 500 条。行号从 1 开始，空白与重复按当前匹配范围判断。检查使用已保存规则。</p>
            <el-button :disabled="!info.policy.rules.length" :loading="working" @click="scan">检查当前查询</el-button>
            <p v-if="!info.policy.rules.length">请先由企业管理员设置质量规则。</p>
            <p v-if="report" role="status">检查 {{ report.total }} 条，发现 {{ report.issues.length }} 项问题，规则版本 {{ report.revision }}</p>
          </template>
          <template v-if="tab === 'history'">
            <details v-if="references" open class="receipt">
              <summary>本次入账行号与记录标识</summary>
              <p>批次 {{ references.batch }}。仅保留到本次关闭或下次提交。请与授权人员核对原数据行后再转交标识。</p>
              <p v-for="row in references.items" :key="row.id">原数据行 {{ row.line }} · <code>{{ row.id }}</code></p>
            </details>
            <p>最近 30 批本人回执。处理中或待核实时，请先核对原表，禁止重复提交。</p>
            <el-button size="small" :loading="working" @click="history">刷新回执</el-button>
            <article v-for="row in receipts" :key="row.id">
              <strong>{{ states[row.state] }} · {{ row.quantity }} 条</strong> {{ new Date(row.changed_at).toLocaleString() }}
              <div>{{ row.id }}</div>
            </article>
            <p v-if="!working && !receipts.length">暂无回执</p>
          </template>
          <template v-if="issues.length">
            <div class="intake__tools">
              <strong role="status">{{ issues.length }} 项问题</strong>
              <el-button size="small" @click="exportIssues">下载问题清单</el-button>
              <select v-model="issueKey" aria-label="按问题字段筛选"><option value="">全部字段</option>
                <option v-for="key in issueFields" :key="key" :value="key">{{ labels[key] || key }}</option>
              </select>
            </div>
            <article v-for="(item, index) in filtered.slice((page-1)*10,page*10)" :key="index">
              第 {{ item.line }} 条 · {{ labels[item.key] || item.key || "整行" }} · {{ item.reason }}
              <el-button v-if="tab === 'input' && (!item.key || selected.includes(item.key))" size="small" @click="repair.locate(item.line, item.key)">定位修正</el-button>
              <span v-else-if="tab === 'input'">请先映射此字段</span>
            </article>
            <el-pagination v-if="filtered.length > 10" v-model:current-page="page" small layout="prev, pager, next" :pager-count="5" :total="filtered.length" />
          </template>
        </fieldset>
        <p v-if="working" role="status">处理中…</p>
      </template>
    </section>
  </el-dialog>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { ElMessageBox } from "element-plus";
import IntakeRepair from "@/components/IntakeRepair.vue";
import { draftRows, project } from "@/utils/repairs.mjs";
import PolicyHistory from "@/components/PolicyHistory.vue";
import { intakeRequest } from "@/service/base.service";
import { ruleChoices as choices, linkedRules, related, allowedRules, conflicts } from "@/utils/policy.mjs";
import { CsvSheet } from "@/utils/csv";
import { mappingNotes } from "@/utils/inbound.mjs";
import { align, parseSheet } from "@/utils/intake.mjs";

const props = defineProps({ query: Object, busy: Boolean });
const emit = defineEmits(["changed"]);
const states = { processing: "处理中", committed: "已入账", uncertain: "待核实" };
/** @param {object} row 当前规则草稿。 @returns {void} 换字段时清除旧参数及不兼容的检查方式。 */
function changeColumn(row) {
  row.value = "";
  if (!allowedRules(row, info.value.columns, info.value.extendedRules, info.value.businessRules).some(([kind]) => kind === row.kind)) row.kind = "required";
}
const notice = ref("");
const diagnoses = computed(() => conflicts(rules.value));
const references = ref(null);
const shown = ref(false), working = ref(false), failure = ref(""), info = ref(null), tab = ref("");
const text = ref(""), mapping = ref([]), organization = ref(""), sheet = ref(null), checked = ref(null);
const rows = ref([]), sheetVersion = ref(0), repair = ref(null);
const selection = computed(() => project(rows.value, mapping.value));
const trial = ref(null), subset = ref(""), position = ref(1);
const changes = computed(() => trial.value?.changes.filter((item) => !subset.value || item.status === subset.value) || []);
watch(subset, () => { position.value = 1; });
const rules = ref([]), report = ref(null), issueKey = ref(""), page = ref(1), receipts = ref([]);
const tabs = computed(() => [...(info.value.writable ? [["input", "批量新增"], ["history", "我的回执"]] : []),
  ["scan", "质量检查"], ["rules", "企业规则"], ...(info.value.admin ? [["historyRules", "版本与移交"]] : [])]);
const labels = computed(() => Object.fromEntries(info.value.columns.map((col) => [col.key, col.label])));
const types = computed(() => mapping.value.map((key) => info.value.columns.find((col) => col.key === key)?.type));
const csvSeparator = ref(",");
const notes = computed(() => sheet.value && info.value ? mappingNotes(mapping.value, sheet.value.headers, info.value.columns) : []);
const selected = computed(() => mapping.value.filter(Boolean));
const valid = computed(() => selected.value.length && selected.value.length <= 24 && selected.value.length === new Set(selected.value).size);
const issues = computed(() => (tab.value === "input" ? checked.value : tab.value === "scan" ? report.value : null)?.issues || []);
const issueFields = computed(() => [...new Set(issues.value.map((issue) => issue.key).filter(Boolean))]);
const filtered = computed(() => issues.value.filter((item) => !issueKey.value || item.key === issueKey.value));
watch(rules, () => { trial.value = null; }, { deep: true });
watch([mapping, organization], () => { checked.value = null; }, { deep: true });
watch(issues, () => { issueKey.value = ""; page.value = 1; });
watch(issueKey, () => { page.value = 1; });

/** @param {Function} action 按键操作。 @returns {Promise<void>} 串行执行，禁止双击，失败保留源输入并提示。 */
async function run(action) {
  if (working.value) return;
  working.value = true;
  notice.value = "";
  failure.value = "";
  try { await action(); }
  catch (error) {
    if ([401, 403, 404].includes(error.status)) { references.value = null; receipts.value = []; }
    failure.value = error.normalized && [400, 409, 422, 503].includes(error.status) ? error.message :
      error.normalized ? "未能确认结果，请核对权限、服务版本和回执后再操作。" : error.message;
  } finally { working.value = false; }
}
/** @returns {void} 显式打开并重新读取权限、企业规则及本人映射。 */
function open() {
  shown.value = true;
  run(async () => {
    const data = await intakeRequest(props.query, "options");
    if (!data?.columns) throw new Error("当前服务不支持导入，请升级服务端。");
    info.value = data;
    tab.value = data.writable ? "input" : "scan";
    restore();
  });
}
/** @returns {void} 销毁输入、预览、最近结果和敏感内容。 */
function reset() { csvSeparator.value = ","; references.value = null; notice.value = ""; info.value = null; rules.value = []; receipts.value = []; report.value = null; empty(); organization.value = ""; }
/** @param {string} value 标签名。 @returns {void} 不自动发送源数据。 */
function choose(value) { notice.value = ""; failure.value = ""; tab.value = value; if (value === "history") history(); }
/** @returns {void} 清空文本和关联映射。 */
function empty() { text.value = ""; invalidateSource(); }
/** @returns {void} 更改输入后立即使原预检失效。 */
function invalidateSource() { rows.value = []; sheet.value = null; mapping.value = []; checked.value = null; }
/** @param {string} input 源文本。 @param {string} delimiter 分隔符。 @returns {void} 成功解析后才替换原有修正；失败保留草稿并撤销旧提交凭据。 */
function replaceSource(input, delimiter) {
  checked.value = null;
  const source = parseSheet(input, delimiter);
  const next = align(source.headers, info.value.columns, info.value.mapping.content);
  text.value = input;
  rows.value = draftRows(source.cells);
  sheetVersion.value++;
  sheet.value = source;
  mapping.value = next;
}
/** @param {string} delimiter 分隔符。 @returns {void} 仅解析本地文本。 */
function parse(delimiter) {
  failure.value = "";
  try { replaceSource(text.value, delimiter); }
  catch (error) { failure.value = error.message; }
}
/** @param {Event} event 文件选择事件。 @returns {void} 仅接受小型 UTF-8 CSV。读入失败不得默默丢失或提交上批草稿。 */
function file(event) {
  const source = event.target.files?.[0];
  event.target.value = "";
  if (!source) return;
  run(async () => {
    checked.value = null;
    try {
      if (source.size > 65536 || !/\.csv$/i.test(source.name)) throw new Error("仅支持 64 KiB 以内的 CSV 文件");
      let input;
      try { input = new TextDecoder("utf-8", { fatal: true }).decode(await source.arrayBuffer()); }
      catch { throw new Error("无法读取，请检查 UTF-8 编码"); }
      replaceSource(input, csvSeparator.value);
    } catch (error) {
      if (sheet.value) throw new Error(error.message + "。仍保留上一批草稿，请核对来源后重新检查。");
      throw error;
    }
  });
}
/** @returns {void} 仅导出准确的字段标识，无业务记录。 */
function template() { new CsvSheet(info.value.columns.map((col) => col.key), []).download("新增模板.csv"); }
/** @param {boolean} forget 是否清除。 @returns {void} 保存或遗忘本人表头映射，不发送单元格。 */
function remember(forget) {
  run(async () => {
    info.value.mapping = await intakeRequest(props.query, "map", {
      headers: sheet.value.headers, keys: forget ? mapping.value.map(() => "") : mapping.value, revision: info.value.mapping.revision,
    });
    notice.value = forget ? "已清除映射" : "已保存映射";
  });
}
/** @returns {object} 按照映射投影源列，忽略未选择的列。 */
function payload() {
  return { organization: organization.value, keys: selected.value,
    cells: selection.value.cells };
}
/** @returns {void} 仅请求服务端预检，未获得一次性凭据不得提交。 */
function preview() {
  checked.value = null;
  run(async () => {
    const { lines } = selection.value;
    const data = await intakeRequest(props.query, "preview", payload());
    checked.value = { ...data, issues: data.issues.map((item) => ({ ...item, line: lines[item.line - 1] })) };
  });
}
/** @param {string} message 中文操作说明。 @returns {Promise<boolean>} 只有明确确认才执行写操作。 */
async function confirm(message) {
  try { await ElMessageBox.confirm(message, "请核对", { confirmButtonText: "确认执行", cancelButtonText: "返回", type: "warning" }); return true; }
  catch { return false; }
}
/** @returns {Promise<void>} 二次确认后提交一次，不因请求失败自动重发，成功刷新列表及回执。 */
async function submit() {
  const count = selection.value.lines.length;
  const ticket = checked.value?.ticket;
  if (!await confirm("确认新增 " + count + " 条，暂缓 " + (rows.value.length - count) + " 条？提交成功后清空草稿，暂缓项请先另存。没有批量撤销。")) return;
  if (ticket !== checked.value?.ticket) return;
  if (!checked.value?.ticket) return;
  run(async () => {
    const lines = [...selection.value.lines];
    references.value = null;
    const body = { ...payload(), ticket: checked.value.ticket };
    checked.value = null;
    const receipt = await intakeRequest(props.query, "commit", body);
    if (receipt.state === "committed" && Array.isArray(receipt.rowIds) && receipt.rowIds.length === lines.length) {
      references.value = { batch: receipt.id, items: receipt.rowIds.map((id, i) => ({ id, line: lines[i] })) };
    }
    empty();
    emit("changed");
    notice.value = "已新增 " + receipt.quantity + " 条";
    tab.value = "history";
    receipts.value = (await intakeRequest(props.query, "history")).items;
  });
}
/** @returns {void} 只加载本人历史。 */
function history() { receipts.value = []; run(async () => { receipts.value = (await intakeRequest(props.query, "history")).items; }); }
/** @param {object} policy 已保存规则。 @returns {void} 重建规则草稿，使上一次检查和凭据失效。 */
function updated(policy) {
  notice.value = "规则已更新为版本 " + policy.revision;
  info.value.policy = policy;
  checked.value = report.value = null;
  restore();
}
/** @returns {void} 放弃本地草稿，不写服务。 */
function restore() { rules.value = info.value.policy.rules.map((row) => ({ ...row })); }
/** @returns {void} 向草稿增加一项。 */
function add() { rules.value.push({ key: info.value.columns[0].key, kind: "required", value: "" }); }
/** @returns {Promise<void>} 只有管理员可提交版本化的企业规则替换。 */
async function saveRules() {
  if (!await confirm("保存将替换本表的企业检查规则，并使原预检失效。")) return;
  run(async () => {
    info.value.policy = await intakeRequest(props.query, "policy", { revision: info.value.policy.revision, rules: rules.value });
    checked.value = report.value = null;
    restore();
    notice.value = "企业规则已保存";
  });
}
/** @param {object[]} next 更新后的本地草稿。 @returns {void} 每次修正都立即使旧凭据与问题清单失效。 */
function revise(next) { checked.value = null; rows.value = next; }
/** @returns {void} 只按同一授权查询试算企业草稿，无规则写入。 */
function simulate() {
  trial.value = null;
  subset.value = "";
  position.value = 1;
  run(async () => { trial.value = await intakeRequest(props.query, "trial", { revision: info.value.policy.revision, rules: rules.value }); });
}
/** @returns {void} 只导出筛选后的问题差异和序号，不包含业务值。 */
function downloadChanges() {
  new CsvSheet(["变化", "数据行号", "字段", "规则", "问题"], changes.value.map((row) =>
    [row.status === "added" ? "新增" : "解除", row.line, labels.value[row.key], row.kind, row.reason])).download("规则试算.csv");
}
/** @returns {void} 按已提交查询执行检查。 */
function scan() { report.value = null; run(async () => { report.value = await intakeRequest(props.query, "scan"); }); }
/** @returns {void} 仅导出当前筛选的行号、字段和问题，复用公式防护。 */
function exportIssues() {
  new CsvSheet(["数据行号", "字段", "问题"], filtered.value.map((row) => [row.line, labels.value[row.key] || "整行", row.reason])).download("问题清单.csv");
}
</script>

<style scoped lang="scss">
.intake__notice:not(:empty) { padding-bottom: 6px; color: var(--app-ink); }
.intake { max-height: 76vh; overflow: auto; color: var(--app-ink); overflow-wrap: anywhere; }
fieldset { border: 0; padding: 0; margin: 0; min-width: 0; }
fieldset:disabled { pointer-events: none; }
.intake p { line-height: 1.6; color: var(--app-muted); }
.intake [role="alert"] { color: var(--el-color-danger); }
.intake__tools { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin: 8px 0; }
.intake__tools :deep(.el-button) { margin: 0; }
.intake__tools :deep(.el-input) { width: 150px; }
.intake__mapping { display: grid; gap: 10px; grid-template-columns: repeat(auto-fit, minmax(155px,1fr)); }
label { display: grid; gap: 5px; min-width: 0; max-width: 100%; }
select { padding: 6px; color: var(--app-ink); background: var(--app-surface); border: 1px solid var(--app-border-soft); border-radius: 6px; max-width: 100%; min-width: 0; }
input { max-width: 100%; }
article { padding: 10px 0; border-bottom: 1px solid var(--app-border-soft); }
.intake__scroll { overflow: auto; max-height: 32vh; margin-bottom: 12px; }
table { border-collapse: collapse; width: 100%; }
.intake__scroll thead th { position: sticky; top: 0; background: var(--app-surface-muted); z-index: 1; }
.intake__scroll tr > :first-child { position: sticky; left: 0; background: var(--app-surface); }
.intake__scroll thead th:first-child { z-index: 2; }
th, td { min-width: 85px; text-align: left; padding: 7px; border: 1px solid var(--app-border-soft); }
.receipt { margin-block: 8px; padding: 10px; border: 1px solid var(--app-border); border-radius: var(--app-radius-sm); overflow-wrap: anywhere; }
.receipt p { margin-block: 6px; }
.receipt summary { cursor: pointer; color: var(--app-ink); }
.receipt code { user-select: all; }
</style>
