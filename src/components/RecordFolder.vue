<template>
  <el-button size="small" :disabled="!query || busy" @click="open">记录夹与讨论</el-button>
  <el-dialog v-model="shown" title="记录夹与讨论" width="min(800px, 95vw)" top="5vh" append-to-body destroy-on-close
    :show-close="!waiting" :close-on-click-modal="false" :close-on-press-escape="!waiting" @closed="clear">
    <section class="folder" :aria-busy="waiting">
      <div class="folder__bar">
        <el-button size="small" :type="!chat ? 'primary' : 'default'" :disabled="waiting" @click="change(false)">个人记录夹</el-button>
        <el-button size="small" :type="chat ? 'primary' : 'default'" :disabled="waiting" @click="change(true)">逐行讨论</el-button>
        <el-button size="small" :loading="waiting" @click="reload">刷新内容</el-button>
      </div>
      <p v-if="failure" role="alert">{{ failure }}</p>
      <fieldset :disabled="waiting">
        <label v-if="!chat || policy?.enabled">从当前页选择记录
          <select v-model="source" aria-label="选择本页行" @change="select">
            <option value="">{{ rows.length ? '请选择一行' : '本页没有数据' }}</option>
            <option v-for="(row,i) in rows" :key="row.objectId" :value="row.objectId">{{ i + 1 }} · {{ describe(row) }}</option>
          </select>
        </label>
        <template v-if="!chat && folder">
          <div class="folder__bar">
            <input placeholder="填写新分组或已有分组" v-model="group" maxlength="32" aria-label="保存分组名">
            <el-button size="small" type="primary" :disabled="!chosen || !group.trim()" @click="pin">收入记录夹</el-button>
          </div>
          <p>记录夹仅本人可见，最多 60 项。刷新时按原记录查看最新值，不受当前筛选和分页限制。仅显示当前可见的前 12 个可编辑基础字段，长文本只显示前 256 字。</p>
          <div class="folder__bar">
            <select v-model="filter" aria-label="按分组筛选" @change="resetList">
              <option value="">全部分组</option>
              <option v-for="key in groups" :key="key" :value="key">{{ key }}</option>
            </select>
            <label><input type="checkbox" v-model="changed" @change="resetList">只看有更新</label>
            <span role="status">显示 {{ items.length }} / {{ folder.entries.length }} 项</span>
          </div>
          <p v-if="!items.length">当前没有匹配的记录。可调整分组或从本页收入记录。</p>
          <div v-if="compared.length >= 2" class="folder__compare">
            <div class="folder__bar">
              <strong>对照 {{ compared.length }} 项</strong>
              <label><input type="checkbox" v-model="different">只看差异</label>
              <el-button size="small" @click="selected = []">清空对照</el-button>
            </div>
            <p v-if="!matrix.length">没有可显示的字段差异</p>
            <article v-for="field in matrix" :key="field.key">
              <strong>{{ field.label }} · {{ field.state }}</strong>
              <p v-for="(cell, i) in field.cells" :key="i">记录 {{ i + 1 }} · {{ display(cell) }}</p>
            </article>
          </div>
          <article v-for="item in items.slice((page-1)*6,page*6)" :key="item.id">
            <p v-if="item.unavailable">原记录不可用。可移除此引用，业务表不受影响。</p>
            <template v-else>
              <div class="folder__bar">
                <strong>{{ item.group }} · {{ item.changed ? "有更新" : "已核对" }}</strong>
                <label><input type="checkbox" v-model="selected" :value="item.id" :disabled="selected.length >= 4 && !selected.includes(item.id)">
                  加入对照 {{ selected.includes(item.id) ? selected.indexOf(item.id)+1 : "" }}</label>
              </div>
              <p>{{ item.rowId }} · 更新于 {{ time(item.version) }}</p>
              <p v-for="(v, i) in item.values" :key="i">{{ folder.columns[i].label }} · {{ display(v) }}</p>
              <div class="folder__bar">
                <el-button v-if="item.changed" size="small" @click="modify('seen',item)">标记已核对</el-button>
                <el-button size="small" @click="modify('move',item)">移动分组</el-button>
                <el-button size="small" @click="discuss(item.rowId)">查看讨论</el-button>
              </div>
            </template>
            <el-button size="small" @click="modify('unpin',item)">移出记录夹</el-button>
          </article>
          <div v-if="items.length > 6" class="folder__bar">
            <el-button size="small" :disabled="page < 2" @click="page--">上一页</el-button>
            第 {{ page }} 页
            <el-button size="small" :disabled="page * 6 >= items.length" @click="page++">下一页</el-button>
          </div>
        </template>
        <template v-else-if="chat && policy">
          <p>讨论默认关闭。启用后，当前能读取该行且属于同一行组织范围的用户均可阅读和发言，包括后续加入的成员。不要写入隐私、凭据或无关数据。没有外部通知。</p>
          <el-button v-if="policy.admin" size="small" @click="toggle">{{ policy.enabled ? "停用本表讨论" : "启用本表讨论" }}</el-button>
          <p v-if="!policy.enabled">本表尚未开放讨论</p>
          <template v-else-if="thread">
            <h3>{{ thread.closed ? "已结清" : "讨论中" }} · {{ active }}</h3>
            <p>当前版本 {{ time(thread.version) }} · 共 {{ thread.posts.length }} 条</p>
            <p v-if="chosen && version(chosen) !== thread.version" role="alert">列表中的版本已发生变化。请刷新原表后再发言。</p>
            <template v-else-if="!thread.closed">
              <input v-model="note" aria-label="记录留言" placeholder="说明问题或回复进展" maxlength="400">
              <el-button size="small" type="primary" :disabled="!note.trim()" @click="write('post')">发布留言</el-button>
            </template>
            <el-button size="small" v-if="policy.admin && thread.posts.length" @click="write(thread.closed ? 'reopen' : 'resolve')">
              {{ thread.closed ? "重新打开讨论" : "结清讨论" }}
            </el-button>
            <article v-for="post in thread.posts.slice().reverse()" :key="post.id">
              <p>{{ post.mine ? "我" : post.author }} · {{ time(post.at) }}</p>
              <p v-if="post.removed">已撤回 · {{ time(post.removed) }}</p>
              <template v-else>
                <p>{{ post.text }}</p>
                <p v-if="post.version !== thread.version">留言后原记录已更新</p>
                <el-button v-if="post.mine || policy.admin" size="small" @click="write('redact', post.id)">撤回留言</el-button>
              </template>
            </article>
          </template>
        </template>
      </fieldset>
    </section>
  </el-dialog>
</template>
<script setup>
import { computed, ref } from "vue";
import { ElMessageBox } from "element-plus";
import { request } from "@/service/api-client";

const props = defineProps({ query: Object, busy: Boolean, rows: Array, columns: Array, fields: Object });
const shown = ref(false), chat = ref(false), waiting = ref(false), failure = ref("");
const source = ref(""), group = ref("关注"), filter = ref(""), folder = ref(null);
const policy = ref(null), active = ref(""), thread = ref(null), note = ref("");
const changed = ref(false), different = ref(false), page = ref(1), selected = ref([]);
const chosen = computed(() => props.rows.find((row) => row.objectId === source.value));
const keys = computed(() => props.columns.map((col) => col.dataIndex).filter((key) => {
  const field = props.fields[key];
  return field?.isTable && field.editComponent && ["String","Number","Boolean","Date"].includes(field.type)
    && !["objectId","createdAt","updatedAt","company","organization","ACL","operation","authData","sessionToken","password","constructor","prototype"].includes(key);
}).slice(0,12));
const groups = computed(() => [...new Set(folder.value.entries.filter((v) => !v.unavailable).map((v) => v.group))]);
const items = computed(() => folder.value.entries.filter((item) => (!changed.value || item.changed) && (!filter.value || item.group === filter.value)));
const compared = computed(() => selected.value.map((id) => items.value.find((row) => row.id === id)).filter(Boolean));
const matrix = computed(() => folder.value.columns.map((col, index) => {
  const cells = compared.value.map((item) => item.values[index]);
  const state = cells.some((cell) => cell.partial) ? "文本截断，需复核" :
    new Set(cells.map((cell) => cell.text)).size > 1 ? "有差异" : "相同";
  return { ...col, state, cells };
}).filter((field) => !different.value || field.state !== "相同"));

/** @param {object} cell 当前授权的业务标量。 @returns {string} 区分 0、空字符串和缺失。 */
function display(cell) { return cell.text === null ? "未填" : cell.text === "" ? "空文本" : cell.text + (cell.partial ? "…" : ""); }
/** @param {string} iso 接口时间。 @returns {string} 本机时间。 */
function time(iso) { return new Date(iso).toLocaleString("zh-CN"); }
/** @param {object} row 原表行。 @returns {string} 业务版本。 */
function version(row) { return row.updatedAt?.iso || row.updatedAt; }
/** @param {object} row 本页记录。 @returns {string} 用已显示的值辅助定位行。 */
function describe(row) {
  return keys.value.map((key) => row[key]).filter((v) => ["number","string"].includes(typeof v))
    .slice(0, 3).join(" · ").slice(0, 64) || row.objectId;
}
/** @param {string} action 操作名。 @param {object} [body] 当前身份下的目标。 @returns {Promise<object>} 主动载入，不轮询。 */
function send(action, body = {}) {
  return request({ method: "POST", url: "/records", data: { ...body, action, className: props.query.className,
    keys: action === "folder" ? keys.value : [] }, timeout: 12000 });
}
/** @param {Function} job 串行操作。 @returns {Promise<void>} 出错隐藏旧内容，不自动重试。 */
async function run(job) {
  if (waiting.value) return;
  waiting.value = true;
  failure.value = "";
  try { await job(); }
  catch (e) {
    folder.value = thread.value = null;
    failure.value = [400, 409, 403].includes(e.status) ? e.message : "无法确认结果，请检查授权和原记录后刷新。";
  } finally { waiting.value = false; }
}
/** @returns {void} 切换筛选不保留不可见项。 */
function resetList() { page.value = 1; selected.value = []; different.value = false; }
/** @returns {void} 关闭时清除输入。 */
function clear() {
  resetList();
  source.value = filter.value = active.value = note.value = failure.value = "";
  group.value = "关注";
  changed.value = false;
  folder.value = policy.value = thread.value = null;
}
/** @returns {Promise<void>} 只对可见的组织与表取最新内容。 */
async function load() {
  if (!chat.value) {
    resetList();
    folder.value = await send("folder");
    if (!groups.value.includes(filter.value)) filter.value = "";
    return;
  }
  thread.value = null;
  policy.value = await send("policy");
  if (policy.value.enabled && active.value) thread.value = await send("discussion", { rowId: active.value, policy: policy.value.revision });
}
/** @returns {void} 手动刷新。 */
function reload() { run(load); }
/** @param {boolean} showChat 查看讨论。 @returns {void} 重置当前页签。 */
function change(showChat) { clear(); chat.value = showChat; reload(); }
/** @returns {void} 初始只读私有记录夹。 */
function open() { shown.value = true; change(false); }
/** @param {string} id 记录夹中的原行。 @returns {void} 跨页查看当前获授权的讨论。 */
function discuss(id) {
  clear();
  chat.value = true;
  active.value = id;
  if (props.rows.some((row) => row.objectId === id)) source.value = id;
  reload();
}
/** @returns {void} 切换讨论行时清除输入。 */
function select() { if (chat.value) { active.value = source.value; note.value = ""; reload(); } }
/** @returns {void} 固定当前看到的记录版本。 */
function pin() {
  run(async () => {
    await send("pin", { rowId: source.value, group: group.value, version: version(chosen.value), revision: folder.value.revision });
    source.value = filter.value = "";
    changed.value = false;
    await load();
  });
}
/** @param {string} prompt 提示内容。 @returns {Promise<boolean>} 仅明确确认才提交。 */
async function confirm(prompt) {
  try { await ElMessageBox.confirm(prompt, "确认操作", { confirmButtonText: "确定操作", cancelButtonText: "取消" }); return true; }
  catch { return false; }
}
/** @param {string} action 单条操作。 @param {object} item 个人夹当前项。 @returns {void} 移除只清除本人引用。 */
function modify(action, item) {
  run(async () => {
    let value;
    if (action === "move") {
      try {
        value = (await ElMessageBox.prompt("填写目标分组名称", "移动分组", { inputValue: item.group,
          inputValidator: (v) => Boolean(v?.trim() && v.length <= 32) || "请填写 1 到 32 字", confirmButtonText: "确认移动" })).value;
      } catch { return; }
    }
    if (action === "unpin" && !await confirm("仅移除个人记录夹中的引用，原记录不变。")) return;
    await send(action, { id: item.id, version: item.version, group: value, revision: folder.value.revision });
    filter.value = "";
    await load();
  });
}
/** @returns {void} 由管理员显式切换本表讨论。 */
function toggle() {
  run(async () => {
    if (!await confirm(policy.value.enabled ? "停用后不会删除讨论。再次启用时同范围可见。" : "允许能读取该行的用户查看同组织下该行讨论并发言？")) return;
    await send("toggle", { enabled: !policy.value.enabled, revision: policy.value.revision });
    note.value = "";
    await load();
  });
}
/** @param {string} action 留言、撤回、结清或重开。 @param {string} [id] 留言标识。 @returns {void} 拒绝旧版提交。 */
function write(action, id) {
  run(async () => {
    if (action === "redact" && !await confirm("撤回后正文无法从此处恢复。")) return;
    await send(action, { id, rowId: active.value, revision: thread.value.revision, policy: policy.value.revision,
      version: thread.value.version, text: action === "post" ? note.value : undefined });
    note.value = "";
    await load();
  });
}
</script>
<style scoped>
.folder, .folder fieldset, .folder article, .folder__compare { display: grid; gap: 10px; min-width: 0; overflow-wrap: anywhere; line-height: 1.5; }
.folder fieldset { border: 0; padding: 0; margin: 0; }
.folder article { border: 1px solid var(--el-border-color); border-radius: 10px; padding: 12px; }
.folder__compare { border-left: 3px solid var(--el-color-primary); padding-left: 10px; }
.folder__bar { display: flex; align-items: center; gap: 9px; flex-wrap: wrap; min-width: 0; }
.folder :is(p, h3, .el-button) { margin: 0; }
.folder label { min-width: 0; }
.folder select, .folder input:not([type=checkbox]) { width: 100%; min-width: 0; border: 1px solid var(--el-border-color); border-radius: 6px; background: var(--el-bg-color); color: inherit; padding: 8px; box-sizing: border-box; }
.folder [role="alert"] { color: var(--el-color-danger); }
</style>
