<template>
  <el-button size="small" :disabled="busy || !query" @click="open">岗位与指标</el-button>
  <el-dialog title="岗位与指标" v-model="shown" width="min(690px, 95vw)" top="6vh" append-to-body destroy-on-close
    :show-close="!working" :close-on-click-modal="false" :close-on-press-escape="!working" @closed="directoryReset">
    <section class="board" :aria-busy="working">
      <div class="board__row">
        <el-button size="small" :type="shared ? 'primary' : 'default'" :disabled="working" @click="switchTo(true)">岗位视图</el-button>
        <el-button size="small" :type="!shared ? 'primary' : 'default'" :disabled="working" @click="switchTo(false)">我的指标</el-button>
        <el-button size="small" :loading="working" @click="switchTo(shared)">刷新清单</el-button>
        <el-button size="small" v-if="shared && (page > 1 || scope || term || mode !== 'active' || !data)" :disabled="working"
          @click="directoryReset(); switchTo(true)">重置目录</el-button>
      </div>
      <p v-if="notice" role="status">{{ notice }}</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <fieldset v-if="data" :disabled="working">
        <template v-if="shared">
          <p>应用视图仍按本人实时授权查询，不改个人默认设置。归档清单仅显示发布信息。</p>
          <div class="board__row">
            <label>名称片段<input v-model.trim="term" aria-label="发布名称片段" maxlength="36" placeholder="按名称查找" @keyup.enter="search"></label>
            <label>发布状态<select v-model="mode" aria-label="发布状态">
              <option value="active">有效</option><option value="soon">七天内到期</option>
              <option v-if="data.admin" value="expired">已过期</option><option v-if="data.admin" value="withdrawn">已撤回</option>
            </select></label>
            <label v-if="data.admin">岗位筛选<select v-model="scope" aria-label="岗位筛选">
              <option value="">全部岗位</option>
              <option v-for="candidate in data.roles" :key="candidate.id" :value="candidate.id">{{ candidate.label }} · {{ candidate.id }}</option>
            </select></label>
            <el-button size="small" @click="search">查找发布</el-button>
          </div>
          <p role="status">当前结果 · {{ modes[applied.mode] }} · {{ applied.term || "全部名称" }} · {{ applied.roleId ? roleName(applied.roleId) : "全部可见岗位" }}</p>
          <div class="board__row">
            <el-button size="small" :disabled="page === 1" @click="go(page - 1)">上一页</el-button>第 {{ page }} 页
            <el-button size="small" :disabled="!data.more" @click="go(page + 1)">下一页</el-button>
            <el-button v-if="data.admin" size="small" :disabled="!items.length" @click="exportDirectory">导出当页目录</el-button>
            <el-button v-if="data.admin && !archive" type="danger" size="small" :disabled="!picked.length" @click="retire">撤回所选 {{ picked.length }} 项</el-button>
          </div>
        </template>
        <template v-else>
          <p>只在主动检查时读取匹配数据。单项上限 500 行，数值统计忽略空值。检查结果不保存，不发送通知。</p>
          <div class="board__row">
            <el-button size="small" type="primary" :disabled="!data.items.length" @click="measure">检查全部指标</el-button>
            <label v-if="checked"><input type="checkbox" v-model="alertOnly">只看超出范围</label>
            <el-button v-if="checked" size="small" :disabled="!items.length" @click="download">导出本次指标</el-button>
          </div>
        </template>
        <template v-if="!shared || (data.admin && !archive)">
          <el-button size="small" @click="clearEditor">{{ creating ? "收起编辑" : shared ? "发布当前视图" : "新建指标" }}</el-button>
          <section ref="editor" class="board__editor" tabindex="-1" v-if="creating">
            <p v-if="replacing" role="status">替换「{{ replacing.label }}」 · {{ roleName(replacing.role_id) }}。有效期将从现在起重新计算。对比原发布 · {{ differences(replacing.view) }}</p>
            <p>使用上一次查询成功的条件与布局。{{ shared ? "发布后目标岗位能看到下列条件，请确认不含敏感信息。" : "指标只对本人可见。" }}</p>
            <p>{{ criteria(view) }}</p>
            <p>显示列 · {{ view.columns.map(title).join("、") }}</p>
            <div class="board__row">
              <label>名称<input v-model="name" maxlength="36" aria-label="方案名称" placeholder="如待复核库存"></label>
              <template v-if="shared">
                <label>岗位<select v-model="role" :disabled="!!replacing" aria-label="接收岗位">
                  <option value="">请选择</option>
                  <option v-for="candidate in data.roles" :key="candidate.id" :value="candidate.id">{{ candidate.label }} · {{ candidate.id }}</option>
                </select></label>
                <label>有效天数<input v-model.number="days" type="number" min="1" max="90"></label>
              </template>
              <template v-else>
                <label>统计方式<select v-model="kind" aria-label="统计方式" @change="key = ''">
                  <option v-for="(label, code) in kinds" :key="code" :value="code">{{ label }}</option>
                </select></label>
                <label>字段<select v-model="key" aria-label="指标字段">
                  <option value="">请选择</option>
                  <option v-for="field in allowed" :key="field" :value="field">{{ title(field) }}</option>
                </select></label>
                <label>下限<input v-model="low" type="number" step="any" aria-label="指标下限" placeholder="可不设"></label>
                <label>上限<input v-model="high" type="number" step="any" aria-label="指标上限" placeholder="可不设"></label>
              </template>
            </div>
            <p v-if="shared && !data.roles.length">尚无分配此页的普通岗位。请管理员先核对页面权限。</p>
            <p v-else-if="!shared && !allowed.length">当前展示列不支持该统计方式，请检查字段类型。</p>
            <el-button size="small" type="primary" :disabled="!name.trim() || !(shared ? role : key)" @click="save">{{ replacing ? "确认替换" : shared ? "确认发布" : "保存指标" }}</el-button>
          </section>
        </template>
        <p v-if="!items.length">{{ alertOnly ? "本次没有超出范围的读数，另请核对无数据或失败项。" : "本页暂无可用项目" }}</p>
        <p v-if="shared && !items.length && data.more">可继续翻页查找有效项目。</p>
        <article v-for="row in items" :key="row.id">
          <label v-if="data.admin && !row.archived"><input type="checkbox" v-model="picked" :value="row.id" :aria-label="'选择发布' + row.label"> 选择</label>
          <strong>{{ row.label }}</strong>
          <p v-if="shared">发布于 {{ time(row.created_at) }}{{ data.admin ? " · " + row.author : "" }} · {{ row.id.slice(0,8) }}</p>
          <p v-if="row.withdrawn_at">撤回于 {{ time(row.withdrawn_at) }}</p>
          <p v-if="shared">岗位 {{ roleName(row.role_id) }} · 到期 {{ time(row.valid_until) }}</p>
          <p v-if="row.stale" role="alert">字段已变化，请移除此项并重新设置。</p>
          <template v-else-if="!row.archived">
            <p>{{ criteria(row.view) }}</p>
            <details v-if="shared"><summary>对照当前页面</summary><p>{{ differences(row.view) }}</p><p>当前 · {{ criteria(view) }}</p>
              <p>发布列 · {{ row.view.columns.map(title).join("、") }}</p><p>当前列 · {{ view.columns.map(title).join("、") }}</p>
            </details>
            <p v-if="row.definition">{{ kinds[row.definition.kind] }} · {{ title(row.definition.key) }} · 下限 {{ row.definition.low ?? '未设' }} · 上限 {{ row.definition.high ?? '未设' }}</p>
            <p v-if="row.result" role="status">
              <strong>{{ row.result.value ?? "—" }} · {{ states[row.result.state] }}</strong>
              · 样本 {{ row.result.samples }} / {{ row.result.count }} · {{ time(row.result.at) }}
            </p>
            <p v-if="row.error" role="alert">{{ row.error }}</p>
          </template>
          <div class="board__row" v-if="!row.archived">
            <el-button v-if="data.admin && !row.stale" size="small" @click="replace(row)">以当前视图替换</el-button>
            <el-button size="small" :disabled="row.stale" @click="use(row)">{{ shared ? "应用岗位视图" : "查看指标明细" }}</el-button>
            <el-button size="small" type="danger" text v-if="!shared || data.admin" @click="remove(row)">{{ shared ? "撤回发布" : "移除指标" }}</el-button>
          </div>
        </article>
      </fieldset>
    </section>
  </el-dialog>
</template>

<script setup>
import { computed, ref, nextTick } from "vue";
import { ElMessageBox } from "element-plus";
import { request } from "@/service/api-client";
import { captureView } from "@/service/views";
import { CsvSheet } from "@/utils/csv";

const props = defineProps({ query: Object, columns: Array, fields: Object, density: String, busy: Boolean });
const emit = defineEmits(["apply"]);
const editor = ref(null), notice = ref("");
const shared = ref(true), shown = ref(false), working = ref(false), error = ref(""), data = ref(null), creating = ref(false);
const name = ref(""), role = ref(""), days = ref(30), key = ref(""), kind = ref("count"), low = ref(""), high = ref("");
const checked = ref(false), alertOnly = ref(false);
const kinds = { count: "行数", sum: "总和", average: "平均值", minimum: "最小值", maximum: "最大值" };
const states = { empty: "无数值", low: "低于下限", high: "高于上限", ok: "范围内" };
const view = computed(() => captureView(props.query, props.columns.filter((col) => col.key !== "operation").map((col) => col.key), props.density || "small"));
const allowed = computed(() => view.value.columns.filter((col) => kind.value === "count" ?
  ["Number", "String", "Boolean", "Date"].includes(props.fields[col]?.type) : props.fields[col]?.type === "Number"));
const items = computed(() => data.value.items.filter((row) => !alertOnly.value || ["high", "low"].includes(row.result?.state)));

const modes = { active: "有效", soon: "七天内到期", expired: "已过期", withdrawn: "已撤回" };
const term = ref(""), mode = ref("active"), scope = ref(""), page = ref(1), picked = ref([]), replacing = ref(null);
const applied = ref({ mode: "active", term: "", roleId: "" });
const archive = computed(() => ["expired", "withdrawn"].includes(applied.value.mode));
/** @returns {void} 重置已提交和未提交的目录筛选，不保留跨表选择。 */
function directoryReset() {
  page.value = 1;
  term.value = scope.value = "";
  mode.value = "active";
  applied.value = { mode: "active", roleId: "", term: "" };
  clear();
}
/** @param {number} value 页号。 @returns {void} 分页使用已提交的筛选，清空勾选。 */
function go(value) { run(async () => { page.value = value; await load(); }); }
/** @returns {void} 明确提交搜索条件。 */
function search() {
  applied.value = { mode: mode.value, term: term.value, roleId: scope.value };
  go(1);
}
/** @param {object} row 目标发布。 @returns {Promise<void>} 固定接收岗位，并排核对当前查询与旧配置。 */
async function replace(row) {
  replacing.value = row;
  name.value = row.label;
  role.value = row.role_id;
  creating.value = true;
  await nextTick();
  editor.value?.focus();
}
/** @returns {Promise<void>} 按当页已勾选标识整体撤回，任何目标过期均不重试。 */
async function retire() {
  const selected = items.value.filter((row) => picked.value.includes(row.id));
  if (!selected.length || !await confirm("整批撤回下列发布？不能撤销，已看到的内容无法收回。" +
    selected.map((row) => row.label + "（" + roleName(row.role_id) + " · " + row.id.slice(0, 8) + "）").join("、"))) return;
  run(async () => {
    const result = await send("retire", { ids: selected.map((row) => row.id) });
    await load();
    notice.value = "已撤回 " + result.quantity + " 项";
  });
}
/** @returns {void} 仅导出管理员当前页所见元信息，不含筛选值或业务行。 */
function exportDirectory() {
  new CsvSheet(["标识", "名称", "岗位标识", "发布人标识", "发布 UTC", "到期 UTC", "撤回 UTC", "范围"],
    items.value.map((row) => [row.id, row.label, row.role_id, row.author, row.created_at, row.valid_until, row.withdrawn_at,
      modes[applied.value.mode]])).download("发布目录-" + page.value + ".csv");
}
/** @param {object} before 已发布视图。 @returns {string} 与当前已提交条件、排序和布局逐类对照，不发送额外请求。 */
function differences(before) {
  const next = view.value;
  const changes = [];
  for (const field of new Set([...Object.keys(before.where), ...Object.keys(next.where)])) {
    if (JSON.stringify(before.where[field]) !== JSON.stringify(next.where[field]) || !!before.exact[field] !== !!next.exact[field]) {
      changes.push("条件 " + title(field));
    }
  }
  if (JSON.stringify(before.columns) !== JSON.stringify(next.columns)) changes.push("展示列或次序");
  if (before.sort?.field !== next.sort?.field || before.sort?.direction !== next.sort?.direction) changes.push("排序");
  if (before.pageSize !== next.pageSize) changes.push("每页行数");
  if (before.density !== next.density) changes.push("行距");
  return changes.join("、") || "布局与条件相同";
}
/** @returns {void} 收起时清除替换目标，禁止下次新建意外覆盖。 */
function clearEditor() {
  creating.value = !creating.value;
  replacing.value = null;
  name.value = role.value = "";
  days.value = 30;
}

/** @param {string} code 字段标识。 @returns {string} 标题或标识。 */
function title(code) { return props.fields[code]?.chineseName || code; }
/** @param {string} id 岗位标识。 @returns {string} 管理员显示岗位名称，成员只见本人岗位。 */
function roleName(id) { return data.value.roles.find((row) => row.id === id)?.label || id; }
/** @param {object} config 有效视图。 @returns {string} 本地显示完整条件，不将其拼入网址。 */
function criteria(config) {
  return Object.entries(config.where).map(([field, value]) =>
    title(field) + (config.exact[field] ? " 精确 " : " ") + JSON.stringify(value)).join(" · ") || "无业务筛选";
}
/** @param {string} at 服务端 UTC 时间。 @returns {string} 浏览器本地时间。 */
function time(at) { return new Date(at).toLocaleString("zh-CN"); }
/** @param {string} action 工作区操作。 @param {object} [body] 配置数据。 @returns {Promise<object>} 请求失败上抛。 */
function send(action, body = {}) {
  return request({ method: "POST", url: "/boards", data: { className: props.query.className, ...body, action }, timeout: action === "measure" ? 20000 : 8000 });
}
/** @param {Function} job 一项操作。 @returns {Promise<void>} 锁定重入，失败不进行写重试。 */
async function run(job) {
  if (working.value) return;
  working.value = true;
  notice.value = "";
  error.value = "";
  try { await job(); }
  catch (e) { error.value = [400, 409, 422].includes(e.status) ? e.message : "未能确认结果，请检查版本、权限和网络后刷新清单。"; }
  finally { working.value = false; }
}
/** @returns {void} 关闭时清除查询结果及输入。 */
function clear() {
  notice.value = "";
  picked.value = [];
  replacing.value = null;
  creating.value = checked.value = alertOnly.value = false;
  name.value = key.value = role.value = low.value = high.value = error.value = "";
  days.value = 30;
  kind.value = "count";
  data.value = null;
}
/** @param {boolean} [measure] 是否读取最新业务指标。 @returns {Promise<void>} 仅展示本次成功返回的数据。 */
async function load(measure = false) {
  clear();
  const result = shared.value ? await send("catalog", { ...applied.value, pageNumber: page.value }) : await send(measure ? "measure" : "metrics");
  if (!Array.isArray(result?.items)) throw new Error("unsupported");
  data.value = result;
  checked.value = measure;
}
/** @param {boolean} flag 是否岗位视图。 @returns {void} 只加载配置。 */
function switchTo(flag) { if (shared.value !== flag) directoryReset(); shared.value = flag; run(() => load()); }
/** @returns {void} 打开时先读当前岗位范围。 */
function open() { shown.value = true; switchTo(true); }
/** @returns {void} 用服务端当前权限按项汇总。 */
function measure() { run(() => load(true)); }
/** @param {string} message 确认信息。 @returns {Promise<boolean>} 主动确认才可修改。 */
async function confirm(message) {
  try { await ElMessageBox.confirm(message, "核对设置", { confirmButtonText: "继续执行", cancelButtonText: "取消" }); return true; }
  catch { return false; }
}
/** @returns {Promise<void>} 发布使用最后已提交条件，指标仅写本人配置。 */
async function save() {
  if (shared.value && !await confirm(replacing.value ? "撤回原发布并将当前条件和布局公开给原岗位？生效后需重新发布才能恢复旧条件。" : "确认将条件和布局公开给所选岗位？撤回不能清除已经看到的内容。")) return;
  run(async () => {
    const pay = { label: name.value, view: view.value };
    if (shared.value) {
      await send(replacing.value ? "replace" : "publish", { ...pay, days: days.value, role: role.value, id: replacing.value?.id });
      directoryReset();
    }
    else await send("add", { ...pay, revision: data.value.revision, kind: kind.value, key: key.value,
      low: low.value === "" ? null : Number(low.value), high: high.value === "" ? null : Number(high.value) });
    await load();
    notice.value = "已保存";
  });
}
/** @param {object} row 当前项目。 @returns {Promise<void>} 撤回仅影响岗位目录，删除指标仅更新本人配置。 */
async function remove(row) {
  if (!await confirm("确认移除“" + row.label + "”？")) return;
  run(async () => { await send(shared.value ? "withdraw" : "remove", { id: row.id, revision: data.value.revision }); await load(); });
}
/** @param {object} row 已选项目。 @returns {void} 复查目录与配置后交给原页面按本人的实时数据范围重新查询。 */
function use(row) {
  run(async () => {
    const target = shared.value ? await send("resolve", { id: row.id }) : (await send("metrics")).items.find((item) => item.id === row.id && !item.stale);
    if (!target) { clear(); error.value = "此项已失效，请刷新清单。"; return; }
    emit("apply", target);
    shown.value = false;
  });
}
/** @returns {void} 按当前筛选导出读数，不含个人筛选值或业务行。 */
function download() {
  new CsvSheet(["名称", "统计", "读数", "有效样本", "状态", "检查时间"],
    items.value.map((row) => [row.label, kinds[row.definition?.kind] || "", row.result?.value ?? "", row.result?.samples ?? "",
      states[row.result?.state] || "无法计算", row.result?.at || ""])).download("本次指标.csv");
}
</script>

<style scoped lang="scss">
.board { max-height: 72vh; overflow: auto; overflow-wrap: anywhere; line-height: 1.65; color: var(--app-ink); }
.board fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
.board fieldset:disabled { pointer-events: none; }
.board__row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-block: 8px; }
.board__row :deep(.el-button) { margin-left: 0; }
.board article, .board__editor { margin-block: 10px; padding: 12px; border: 1px solid var(--app-border-soft); border-radius: var(--app-radius); }
.board p { margin-block: 6px; }
.board label { min-width: 0; max-width: 100%; }
.board summary { cursor: pointer; color: var(--el-color-primary); }
.board__editor:focus-visible { outline: 2px solid var(--el-color-primary); }
.board input:not([type="checkbox"]), .board select { display: block; box-sizing: border-box; max-width: 100%; padding: 6px; border: 1px solid var(--app-border-soft); border-radius: 5px; color: var(--app-ink); background: var(--app-surface); }
.board [role="alert"] { color: var(--el-color-danger); }
</style>
