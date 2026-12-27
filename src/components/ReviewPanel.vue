<template>
  <el-button size="small" :disabled="!query || busy" @click="open">业务复核</el-button>
  <el-dialog v-model="shown" title="业务复核" append-to-body destroy-on-close width="min(800px, 96vw)" top="5vh"
    :show-close="!working" :close-on-press-escape="!working" :close-on-click-modal="false" @closed="clear">
    <section class="review" :aria-busy="working">
      <nav v-if="info" class="review__bar">
        <el-button v-for="[key,label] in tabs" :key="key" :disabled="working" size="small"
          :type="tab === key ? 'primary' : 'default'" @click="choose(key)">{{ label }}</el-button>
      </nav>
      <p v-if="failure" role="alert">{{ failure }} <el-button v-if="!info" @click="open">重新读取</el-button></p>
      <fieldset v-if="info" :disabled="working">
        <template v-if="tab === 'configure'">
          <h3>开放范围与时限</h3>
          <p>开启后，有本表查看权限的成员可就自己能读取的记录提交说明，由另一位企业管理员处理。不会更改业务数据。关闭只停止新申请，不撤销在办单。</p>
          <label><input v-model="settings.enabled" type="checkbox"> 开放本表送审</label>
          <label>新申请时限（小时）<input v-model.number="settings.hours" type="number" min="1" max="720"></label>
          <p>到期后只提示逾期，不自动决定。当前配置版本 {{ info.policy.revision }}。</p>
          <el-button size="small" type="primary" @click="save">保存复核设置</el-button>
        </template>
        <template v-else-if="tab === 'submit'">
          <p>从当前页选行或使用入账回执中的记录标识，核对最新记录和版本。限 {{ info.policy.hours }} 小时处理。每人每条记录只能有一个待处理申请。</p>
          <div class="review__bar">
            <label>当前页记录
              <select v-model="rowId" aria-label="当前页记录" @change="preview">
                <option value="">请选择</option>
                <option v-if="rowId && !rows.some((row) => row.objectId === rowId)" :value="rowId">按标识 {{ rowId }}</option>
                <option v-for="(row,i) in rows" :key="row.objectId" :value="row.objectId">第 {{ i + 1 }} 行 · {{ describe(row) }}</option>
              </select>
            </label>
            <label>按记录标识定位
              <input v-model.trim="lookup" maxlength="64" aria-label="按记录标识定位" @keydown.enter.prevent="locate">
            </label>
            <el-button size="small" :disabled="!validLookup" @click="locate">读取授权记录</el-button>
            <label>复核主题<select v-model="topic" aria-label="复核主题">
              <option v-for="[value,name] in topics" :key="value" :value="value">{{ name }}</option>
            </select></label>
          </div>
          <p v-if="!rows.length">本页没有可选数据，可按记录标识读取或回到列表调整筛选。</p>
        </template>
        <template v-else-if="item">
          <el-button size="small" @click="back">返回清单</el-button>
          <h3>{{ labels[item.topic] }} · {{ labels[item.state] }}</h3>
          <p>单号 {{ item.id }}</p>
          <el-button v-if="item.mine && info.policy.enabled && ['returned','withdrawn'].includes(item.state)"
            size="small" @click="restart">按原记录重新送审</el-button>
          <el-button v-if="item.state === 'pending'" size="small" @click="refreshDetail">核对最新变动</el-button>
          <p v-if="compared" role="status">{{ compared }}</p>
          <ul v-if="changes.length" aria-label="本次打开以来的记录变化">
            <li v-for="delta in changes" :key="delta.key">{{ delta.label }} · {{ delta.before }} → {{ delta.after }}</li>
          </ul>
          <p>申请于 {{ time(item.created_at) }} · 截止 {{ time(item.deadline) }}</p>
          <p v-if="info.admin">申请人标识 {{ item.applicant }} <span v-if="item.closer"> · 处理人标识 {{ item.closer }}</span></p>
          <p>申请说明 · {{ item.reason }}</p>
          <p v-if="item.conclusion">处理说明 · {{ item.conclusion }} · {{ time(item.closed_at) }}</p>
          <p v-if="item.changed" role="alert">原记录在送审后发生变更。下方为最近读取的值，不可按旧版本同意。</p>
          <p v-if="item.mine && info.admin && item.state === 'pending'">请由其他管理员处理。不能审批本人申请。</p>
        </template>
        <template v-else>
          <p v-if="!info.policy.enabled">本表未开放新申请，已有单据仍可处理。</p>
          <div class="review__bar">
            <label>状态<select v-model="filters.state" aria-label="筛选状态">
              <option value="">全部</option>
              <option v-for="value in states" :key="value" :value="value">{{ labels[value] }}</option>
            </select></label>
            <label>主题<select v-model="filters.topic" aria-label="筛选主题">
              <option value="">全部</option>
              <option v-for="[key,name] in topics" :key="key" :value="key">{{ name }}</option>
            </select></label>
            <label>自（UTC）<input type="date" v-model="filters.from"></label>
            <label>至（UTC）<input type="date" v-model="filters.to"></label>
            <label>当前页原记录<select v-model="filters.rowId" aria-label="按原记录查询">
              <option value="">不限原记录</option>
              <option v-for="row in rows" :key="row.objectId" :value="row.objectId">{{ describe(row) }} · {{ row.objectId }}</option>
            </select></label>
            <label v-if="tab === 'queue'">送审人<select v-model="filters.assignment" aria-label="按送审人筛选">
              <option value="">所有申请</option><option value="others">排除本人</option><option value="mine">仅本人</option>
            </select></label>
            <label v-if="requests">办理期限<select v-model="filters.window" aria-label="办理期限" @change="deadline">
              <option value="">不限期限</option><option value="soon">24 小时内到期</option>
              <option value="late">已逾期待办</option><option value="breach">超时办结</option>
            </select></label>
            <el-button size="small" type="primary" @click="reload">查询清单</el-button>
            <el-button size="small" @click="choose(tab)">恢复默认</el-button>
          </div>
          <p v-if="dirty">筛选尚未应用，请先查询清单。</p>
          <template v-else-if="report">
            <div class="review__bar" v-if="report.total > 100">
              <el-button size="small" :disabled="report.part === 1" @click="segment(-1)">上一段</el-button>
              已授权 {{ report.total }} 项 · 第 {{ report.part }} 段
              <el-button size="small" :disabled="report.part * 100 >= report.total" @click="segment(1)">下一段</el-button>
              <p>每段最多 100 项。统计、关键词与下载只针对当前段。数据变化后请回到首段重新查询。</p>
            </div>
            <details v-if="requests && groups.length">
              <summary>按主题核对办理时效</summary>
              <p>限下方筛选后已同意或已退回的申请。撤回不计入。</p>
              <p v-for="group in groups" :key="group.topic">{{ labels[group.topic] }} · 办结 {{ group.count }} 项 · 超时 {{ group.late }} 项 · 中位用时 {{ group.median }} 分钟</p>
            </details>
            <div class="review__bar" v-if="tab === 'inbox' && listed.length">
              <label><input type="checkbox" :checked="picked.length === displayed.length" @change="pickPage">勾选本页通知</label>
              <select v-model="target" aria-label="消息批量状态">
                <option v-for="key in ['read','archived','new']" :key="key" :value="key">{{ labels[key] }}</option>
              </select>
              <el-button size="small" :disabled="!selected.length" @click="bulk">批量更新 {{ selected.length }} 条</el-button>
            </div>
            <section class="review__summary" role="status">
              <span>匹配 {{ report.items.length }} 项</span>
              <span v-if="tab === 'inbox'">其中未读 {{ stats.unread }}</span>
              <template v-else-if="tab !== 'audit'">
                <span>待处理 {{ stats.pending }}</span><span>逾期 {{ stats.overdue }}</span>
                <span v-if="stats.average !== null">已处理平均用时 {{ stats.average }} 分钟</span>
              </template>
              <span v-else>本表复核事件，按发生时间倒序</span>
            </section>
            <div class="review__bar">
              <el-input v-model="keyword" size="small" placeholder="查单号、操作人或说明" clearable />
              <label v-if="tab === 'queue' || tab === 'mine'"><input type="checkbox" v-model="urgent"> 只看逾期</label>
              <label v-if="requests"><input type="checkbox" v-model="changedOnly"> 仅送审后有变化的待办</label>
              <el-button v-if="requests" :disabled="!listed.length" size="small" @click="exportTasks">下载复核清单</el-button>
              <el-button v-if="tab === 'audit'" :disabled="!listed.length" size="small" @click="download">下载事件记录</el-button>
            </div>
            <p v-if="!listed.length">当前条件下暂无记录。可调整状态、主题或日期。</p>
            <article v-for="row in displayed" :key="row.serial_no || row.id">
              <div class="review__bar">
                <label v-if="row.mail"><input type="checkbox" v-model="picked" :value="row.id" :aria-label="'选择消息' + row.id">选择</label>
                <strong>{{ labels[row.kind || row.state] }}</strong>
                <span v-if="row.changed" class="review__late">送审后已变更</span>
                <strong v-if="row.mail">{{ labels[row.mail] }}</strong>
                <span v-if="row.topic">{{ labels[row.topic] }}</span>
                <span>{{ time(row.happened_at || row.sent_at || row.created_at) }}</span>
                <span v-if="late(row, report.asOf)" class="review__late">已逾期</span>
              </div>
              <p>{{ row.detail || (row.mail ? row.conclusion : row.reason) }}</p>
              <small v-if="row.id">单号 {{ row.id }}</small>
              <small v-if="row.actor"> · 操作人 {{ row.actor }}</small>
              <small v-if="row.state === 'pending'"> · 截止 {{ time(row.deadline) }}</small>
              <div v-if="row.id" class="review__bar">
                <el-button size="small" @click="inspect(row)">查看申请</el-button>
                <template v-if="row.mail">
                  <el-button v-if="row.mail !== 'read'" size="small" @click="mark(row,'read')">{{ row.mail === 'archived' ? '恢复到已读' : '标为已读' }}</el-button>
                  <el-button v-if="row.mail === 'read'" size="small" @click="mark(row,'new')">标为未读</el-button>
                  <el-button v-if="row.mail !== 'archived'" size="small" @click="mark(row,'archived')">归档消息</el-button>
                </template>
              </div>
            </article>
            <el-pagination v-if="listed.length > 6" v-model:current-page="page" :total="listed.length" :page-size="6" :pager-count="5" size="small" layout="prev, pager, next" />
          </template>
        </template>
        <template v-if="source">
          <p v-if="tab === 'submit' && rowId !== lookup" role="alert">定位标识已改动，请重新读取后提交。</p>
          <p>记录标识 <code>{{ item?.row_id || rowId }}</code></p>
          <p>当前记录 · {{ source.version }} · 最多显示 24 个基础字段</p>
          <dl><div v-for="field in source.values" :key="field.key"><dt>{{ field.label }}</dt><dd>{{ field.text || '（空）' }}{{ field.cut ? '…（已截断）' : '' }}</dd></div></dl>
          <template v-if="tab === 'submit' || item?.state === 'pending'">
            <el-input v-model="note" type="textarea" :rows="2" aria-label="复核说明" maxlength="320" show-word-limit placeholder="填写原因或结论，避免录入敏感信息" />
            <div class="review__bar">
              <el-button v-if="tab === 'submit'" size="small" type="primary" :disabled="!note.trim() || rowId !== lookup" @click="decide('submit')">提交复核</el-button>
              <el-button v-else-if="item.mine" size="small" :disabled="!note.trim()" @click="decide('withdrawn')">撤回申请</el-button>
              <template v-else-if="info.admin">
                <el-button type="primary" size="small" :disabled="item.changed || !note.trim()" @click="decide('approved')">同意复核</el-button>
                <el-button size="small" :disabled="!note.trim()" @click="decide('returned')">退回申请</el-button>
              </template>
            </div>
          </template>
        </template>
      </fieldset>
      <p role="status" v-if="working">正在核对权限和数据…</p>
    </section>
  </el-dialog>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { ElMessageBox, ElMessage } from "element-plus";
import { request } from "@/service/api-client";
import { CsvSheet } from "@/utils/csv";
import { late, selectRows, summary, turnaround } from "@/utils/review.mjs";

const props = defineProps({ query: Object, busy: Boolean, rows: Array, columns: Array });
const topics = [["accuracy", "数值核对"], ["missing", "信息缺失"], ["duplicate", "疑似重复"], ["other", "其他"]];
const labels = { ...Object.fromEntries(topics), pending: "待处理", approved: "已同意", returned: "已退回", withdrawn: "已撤回",
  opened: "发起申请", enabled: "开放送审", disabled: "停止送审", new: "未读", read: "已读", archived: "已归档" };
const shown = ref(false), info = ref(null), settings = ref({}), working = ref(false), failure = ref("");
const note = ref(""), rowId = ref(""), topic = ref("accuracy"), item = ref(null), source = ref(null);
const lookup = ref(""), compared = ref(""), changes = ref([]);
const validLookup = computed(() => /^[A-Za-z0-9_-]{1,64}$/.test(lookup.value));
const report = ref(null), tab = ref(""), keyword = ref(""), filters = ref({}), applied = ref(""), urgent = ref(false), page = ref(1);
const tabs = computed(() => [
  ...(info.value.policy.enabled ? [["submit", "发起复核"]] : []), ["mine", "我的申请"], ["inbox", "收件箱"],
  ...(info.value.admin ? [["queue", "待我处理"], ["audit", "复核事件"], ["configure", "设置"]] : []),
]);
const states = computed(() => tab.value === "audit" ? ["enabled", "disabled", "opened", "withdrawn", "approved", "returned"] :
  tab.value === "inbox" ? ["new", "read", "archived"] : ["pending", "withdrawn", "approved", "returned"]);
const dirty = computed(() => report.value && JSON.stringify(filters.value) !== applied.value);
const requests = computed(() => ["queue", "mine"].includes(tab.value));
const changedOnly = ref(false), picked = ref([]), target = ref("read");
const listed = computed(() => report.value ? selectRows(report.value, keyword.value, urgent.value)
  .filter((row) => !changedOnly.value || row.changed) : []);
const groups = computed(() => requests.value ? turnaround(listed.value) : []);
const displayed = computed(() => listed.value.slice((page.value - 1) * 6, page.value * 6));
const selected = computed(() => displayed.value.filter((row) => picked.value.includes(row.id) && row.mail !== target.value));
watch([page, keyword, urgent, changedOnly, dirty, report, item], () => { picked.value = []; });

/** @returns {void} 切换期限时同步状态，避免待办与已办条件互斥。 */
function deadline() {
  filters.value.state = !filters.value.window || filters.value.window === "breach" ? "" : "pending";
}
/** @param {number} offset 上段或下段。 @returns {void} 重新核验权限后加载新段。 */
function segment(offset) { run(() => load(report.value.part + offset)); }
/** @param {Event} event 本页勾选。 @returns {void} 仅对显示行设置选择。 */
function pickPage(event) { picked.value = event.target.checked ? displayed.value.map((row) => row.id) : []; }
/** @returns {Promise<void>} 明确确认后一次性递交所选通知的版本，不提交其他页和已在目标状态的项目。 */
async function bulk() {
  const messages = selected.value.map(({ id, revision }) => ({ id, revision }));
  const state = target.value;
  if (!messages.length || !await confirm("将本页选定的 " + messages.length + " 条通知改为" + labels[state] + "？不改变申请状态。")) return;
  run(async () => { await send("markMany", { messages, state }); await load(); });
}
/** @returns {void} 只导出已授权的当前段筛选结果，排除说明、人员和原记录内容。 */
function exportTasks() {
  new CsvSheet(["单号", "主题", "状态", "发起 UTC", "截止 UTC", "办结 UTC", "原记录变化"],
    listed.value.map((row) => [row.id, labels[row.topic], labels[row.state], row.created_at, row.deadline, row.closed_at,
      row.changed === undefined ? "" : row.changed ? "已变更" : "无变化"])).download("复核清单-第" + (report.value.part || 1) + "段.csv");
}

const stats = computed(() => summary(report.value));
watch([keyword, urgent, changedOnly], () => { page.value = 1; });

/** @param {string} value 时间戳。 @returns {string} 按当前浏览器时区显示。 */
function time(value) { return new Date(value).toLocaleString("zh-CN", { hour12: false }); }
/** @param {object} row 本页列表行。 @returns {string} 只用当前可见的首个基础值作为提示，未配置时显示标识。 */
function describe(row) {
  const value = props.columns.map((col) => row[col.dataIndex]).find((v) => ["string", "number"].includes(typeof v));
  return String(value ?? row.objectId).slice(0, 40);
}
/** @param {string} action 受控操作名。 @param {object} [data] 参数。 @returns {Promise<object>} 仅同源 BFF，不将访问凭证写入业务体。 */
function send(action, data = {}) {
  return request({ method: "POST", url: "/review", data: { ...data, action, className: props.query.className } });
}
/** @param {Function} job 串行执行的请求。 @returns {Promise<void>} 失败保留当前输入，不盲目重发。 */
async function run(job) {
  if (working.value) return;
  working.value = true;
  failure.value = "";
  try { await job(); }
  catch (error) {
    if ([401, 403, 404].includes(error.status)) clear();
    failure.value = [400, 422, 409].includes(error.status) ? error.message : "无法确认结果，请核对权限、版本、迁移和原记录后刷新。";
  } finally { working.value = false; }
}
/** @returns {void} 清除当前单据信息，不改动筛选。 */
function back() { compared.value = ""; changes.value = []; item.value = source.value = null; note.value = failure.value = ""; }
/** @returns {void} 销毁工作区中的临时数据，后续重新拉取。 */
function clear() { back(); report.value = info.value = null; keyword.value = lookup.value = rowId.value = ""; filters.value = {}; }
/** @param {number} [part] 1 至 20 的清单段号。 @returns {Promise<void>} 封存当前查询条件，仅展示服务器成功返回的本次结果。 */
async function load(part = 1) {
  report.value = null;
  const key = JSON.stringify(filters.value);
  const result = await send(tab.value, { ...filters.value, part });
  if (!Array.isArray(result?.items)) throw new Error("unsupported");
  report.value = result;
  applied.value = key;
  page.value = 1;
}
/** @returns {void} 重查指定条件。 */
function reload() { run(load); }
/** @param {string} key 页面内工作区。 @returns {Promise<void>} 切换后重置草稿和结果，收件箱默认查询未读。 */
async function switchTab(key) {
  back();
  tab.value = key;
  lookup.value = rowId.value = keyword.value = "";
  topic.value = "accuracy";
  target.value = "read";
  urgent.value = changedOnly.value = false;
  report.value = null;
  settings.value = { ...info.value.policy };
  filters.value = { state: key === "inbox" ? "new" : key === "queue" ? "pending" : "", topic: "", from: "", to: "", rowId: "", window: "", assignment: "" };
  if (!["configure", "submit"].includes(key)) await load();
}
/** @param {string} key 目标页。 @returns {void} 仅在无待处理请求时切换。 */
function choose(key) { run(() => switchTab(key)); }
/** @returns {void} 打开时读取管理员配置和本人队列。 */
function open() {
  shown.value = true;
  run(async () => {
    const data = await send("info");
    if (!data?.policy) throw new Error("unsupported");
    info.value = data;
    await switchTab(data.admin ? "queue" : "mine");
  });
}
/** @param {string} id 业务行标识。 @returns {Promise<void>} 清空上一行理由，重读同表授权和原行。 */
async function readRow(id) {
  source.value = null;
  note.value = "";
  lookup.value = rowId.value = id;
  if (id) source.value = await send("source", { rowId: id });
}
/** @returns {void} 选行后仅按记录标识读取。 */
function preview() { run(() => readRow(rowId.value)); }
/** @returns {void} 接收回执标识，服务端核验可读范围，不按列表下标推断。 */
function locate() { if (validLookup.value) run(() => readRow(lookup.value)); }
/** @returns {void} 从本人的退回或撤回单发起新申请草稿，保留主题，重新核对版本并填写新说明。 */
function restart() {
  const { row_id, topic: previous } = item.value;
  run(async () => {
    await switchTab("submit");
    topic.value = previous;
    await readRow(row_id);
  });
}
/** @returns {void} 仅比较本次打开后两次授权均可见的字段，截断值不作差异推断；不存储业务历史。 */
function refreshDetail() {
  run(async () => {
    const latest = await send("detail", { id: item.value.id });
    changes.value = [];
    for (const field of latest.source.values) {
      const before = source.value.values.find((prior) => prior.key === field.key);
      if (before && !before.cut && !field.cut && before.text !== field.text) {
        changes.value.push({ key: field.key, label: field.label, before: before.text || "（空）", after: field.text || "（空）" });
      }
    }
    compared.value = "与上次读取相比，完整显示值变化 " + changes.value.length + " 项。仅比较两次均可见、未截断的字段。";
    if (latest.state !== "pending" || latest.source.version !== source.value.version) note.value = "";
    item.value = latest;
    source.value = latest.source;
  });
}
/** @param {object} row 已授权申请。 @returns {void} 查看实时业务行与申请时刻，隐藏已失效数据。 */
function inspect(row) {
  run(async () => {
    item.value = await send("detail", { id: row.id });
    source.value = item.value.source;
  });
}
/** @param {object} row 本人通知。 @param {string} state 目标状态。 @returns {void} 仅修改本人通知状态并重新加载。 */
function mark(row, state) {
  run(async () => { await send("mark", { id: row.id, revision: row.revision, state }); await load(); });
}
/** @param {string} message 操作提示。 @returns {Promise<boolean>} 明确确认后才提交。 */
async function confirm(message) {
  try { await ElMessageBox.confirm(message, "请确认", { confirmButtonText: "确认操作", cancelButtonText: "返回" }); return true; }
  catch { return false; }
}
/** @returns {Promise<void>} 管理员保存开关与整小时时限；并发变更要求重读。 */
async function save() {
  if (!await confirm("更改本表复核设置？既有申请不受影响。")) return;
  run(async () => {
    info.value.policy = await send("configure", settings.value);
    settings.value = { ...info.value.policy };
    ElMessage.success("复核设置已更新");
  });
}
/** @param {string} action 申请、同意、退回或撤回。 @returns {Promise<void>} 提交当前版本与说明，成功后返回队列。 */
async function decide(action) {
  if (action === "submit" && rowId.value !== lookup.value) return;
  const verb = { submit: "提交", withdrawn: "撤回", approved: "同意", returned: "退回" }[action];
  if (!await confirm("确认" + verb + "这项复核？只记录申请或结论，不会修改业务数据。")) return;
  run(async () => {
    await send(action, { id: item.value?.id, version: source.value.version, text: note.value, topic: topic.value,
      rowId: rowId.value, revision: info.value.policy.revision });
    ElMessage.success("已" + verb);
    await switchTab(action === "submit" ? "mine" : tab.value);
  });
}
/** @returns {void} 按当前已筛选的复核事件导出，使用统一公式注入防护，无业务快照。 */
function download() {
  new CsvSheet(["序号", "单号", "UTC 时间", "动作", "操作人标识", "主题", "说明"],
    listed.value.map((r) => [r.serial_no, r.id || "", r.happened_at, labels[r.kind], r.actor, labels[r.topic] || "", r.detail])).download("复核事件-第" + (report.value.part || 1) + "段.csv");
}
</script>

<style scoped lang="scss">
.review { max-height: 74vh; overflow-y: auto; color: var(--app-ink); line-height: 1.6; overflow-wrap: anywhere; }
.review ul { padding-inline-start: 22px; margin-block: 8px; }
.review code { user-select: all; }
.review summary { color: var(--el-color-primary); cursor: pointer; padding-block: 7px; }
.review__bar label { min-width: 0; max-width: 100%; }
.review__bar select { box-sizing: border-box; max-width: 100%; }
.review__bar, .review__summary { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-block: 8px; }
.review__summary { padding: 10px; background: var(--app-surface); border: 1px solid var(--app-border-soft); border-radius: 8px; }
.review__bar :deep(.el-button) { margin-left: 0; }
.review__bar :deep(.el-input) { max-width: 200px; }
.review [role="alert"], .review__late { color: var(--el-color-danger); }
.review label { display: block; max-width: 100%; }
.review input, .review select { max-width: 100%; border: 1px solid var(--app-border-soft); padding: 6px; border-radius: 6px; background: var(--app-surface); color: var(--app-ink); }
.review fieldset { border: none; min-width: 0; padding: 0; margin: 0; }
.review fieldset:disabled { pointer-events: none; }
.review article { padding: 10px 0; border-bottom: 1px solid var(--app-border-soft); }
.review p { margin-block: 6px; }
.review dl { display: grid; gap: 6px; grid-template-columns: repeat(auto-fit,minmax(145px,1fr)); }
.review dt, .review small { color: var(--app-muted); }
.review dd { margin: 0; }
</style>
