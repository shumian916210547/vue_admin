<template>
  <el-button size="small" :disabled="!query || busy" @click="open">记录夹与讨论</el-button>
  <el-dialog v-model="shown" title="记录夹与讨论" width="min(800px, 95vw)" top="5vh" append-to-body destroy-on-close
    :show-close="!waiting" :close-on-click-modal="false" :close-on-press-escape="!waiting" @closed="clear">
    <section class="folder" :aria-busy="waiting">
      <div class="folder__bar">
        <el-button size="small" :type="!chat ? 'primary' : 'default'" :disabled="waiting || !!note" @click="change(false)">个人记录夹</el-button>
        <el-button size="small" :type="chat ? 'primary' : 'default'" :disabled="waiting || !!note" @click="change(true)">逐行讨论</el-button>
        <el-button size="small" :loading="waiting" :disabled="!!note" @click="reload">刷新内容</el-button>
      </div>
      <p v-if="failure" role="alert">{{ failure }}</p>
      <fieldset :disabled="waiting">
        <label v-if="!chat || policy?.enabled">从当前页选择记录
          <select v-model="source" aria-label="选择本页行" :disabled="!!note" @change="select">
            <option value="">{{ rows.length ? '请选择一行' : '本页没有数据' }}</option>
            <option v-for="(row,i) in rows" :key="row.objectId" :value="row.objectId">{{ i + 1 }} · {{ describe(row) }}</option>
          </select>
        </label>
        <template v-if="!chat && folder">
          <div class="folder__bar">
            <input placeholder="填写新分组或已有分组" v-model="group" maxlength="32" aria-label="保存分组名">
            <el-button size="small" type="primary" :disabled="!chosen || !group.trim()" @click="pin">收入记录夹</el-button>
          </div>
          <details v-if="folder.tracking" class="folder__tools">
            <summary>批量收入本页记录</summary>
            <p>选择 1 至 20 行，已收入项不重复保存。目标分组使用上方分组名。</p>
            <div class="folder__candidates">
              <label v-for="(row, i) in rows" :key="row.objectId">
                <input type="checkbox" :value="row.objectId" v-model="candidates"
                  :disabled="pinned.has(row.objectId) || (candidates.length >= capacity && !candidates.includes(row.objectId))">
                第 {{ i+1 }} 行 · {{ describe(row) }} {{ pinned.has(row.objectId) ? '（已收入）' : '' }}
              </label>
            </div>
            <el-button size="small" :disabled="!chosenRows.length || !group.trim()" @click="capture">预览收入 {{ chosenRows.length }} 行</el-button>
          </details>
          <p>记录夹仅本人可见，最多 60 项。刷新时按原记录查看最新值，不受当前筛选和分页限制。仅显示当前可见的前 12 个可编辑基础字段，长文本只显示前 256 字。</p>
          <div v-if="folder.tracking" class="folder__search">
            <input type="search" v-model="search" aria-label="检索记录夹" placeholder="搜索备注、分组、已显示的值" maxlength="256" @input="resetList">
            <select v-model="state" aria-label="按跟进进度筛选" @change="resetList">
              <option value="">全部进度</option>
              <option v-for="label in states" :key="label" :value="label">{{ label }} · {{ total(label) }}</option>
            </select>
          </div>
          <div class="folder__bar">
            <select v-model="filter" aria-label="按分组筛选" @change="resetList">
              <option value="">全部分组</option>
              <option v-for="key in groups" :key="key" :value="key">{{ key }}</option>
            </select>
            <label><input type="checkbox" v-model="changed" @change="resetList">只看有更新</label>
            <span role="status">显示 {{ items.length }} / {{ folder.entries.length }} 项</span>
          </div>
          <p v-if="folder.tracking && folder.entries.length">进度按全夹统计 · 本机 {{ today }}，跨日请刷新。待跟进按日期由近到远，原行再更新会重开已完成项。</p>
          <div v-if="folder.tracking && items.length" class="folder__bar">
            <el-button v-if="missing.length" size="small" @click="organize('clean',missing)">清理本段失效引用（{{ missing.length }}）</el-button>
            <el-button v-if="available.length > 1" size="small" @click="organize('regroup',available)">本段合并到分组</el-button>
            <el-button v-if="updates.length > 1" size="small" @click="organize('acknowledge',updates)">核对本段更新（{{ updates.length }}）</el-button>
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
          <article v-for="item in segment" :key="item.id">
            <p v-if="item.unavailable">原记录不可用。可移除此引用，业务表不受影响。</p>
            <template v-else>
              <div class="folder__bar">
                <strong>{{ item.group }} · {{ item.changed ? "有更新" : "已核对" }}</strong>
                <label><input type="checkbox" v-model="selected" :value="item.id" :disabled="selected.length >= 4 && !selected.includes(item.id)">
                  加入对照 {{ selected.includes(item.id) ? selected.indexOf(item.id)+1 : "" }}</label>
              </div>
              <p>{{ item.rowId }} · 更新于 {{ time(item.version) }}</p>
              <template v-if="folder.tracking">
                <p v-if="item.note">个人备注 · {{ item.note }}</p>
                <p v-if="item.due" class="folder__date">
                  {{ progress(item, today) }} · {{ item.due }} {{ item.reopened ? '· 变更重开' : '' }}
                </p>
                <div class="folder__bar">
                  <el-button size="small" @click="edit(item)">编辑个人跟进</el-button>
                  <el-button size="small" v-if="item.due" @click="modify(item.finished ? 'resume' : 'finish',item)">
                    {{ item.finished ? '重开跟进' : '完成跟进' }}
                  </el-button>
                </div>
              </template>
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
          <el-button v-if="policy.admin" size="small" :disabled="!!note" @click="toggle">{{ policy.enabled ? "停用本表讨论" : "启用本表讨论" }}</el-button>
          <p v-if="!policy.enabled">本表尚未开放讨论</p>
          <template v-else-if="policy.digest">
            <el-button size="small" :disabled="!rows.length || !!note" @click="indexThreads">汇总本页讨论</el-button>
            <DiscussionIndex v-if="digest" :entries="digest" :records="rows" :describe="describe" :time="time" @open="enter" />
          </template>
          <template v-if="policy.enabled && thread">
            <h3>{{ thread.closed ? "已结清" : "讨论中" }} · {{ active }}</h3>
            <p>当前版本 {{ time(thread.version) }} · 共 {{ thread.posts.length }} 条</p>
            <div v-if="policy.digest && thread.posts.length" class="folder__bar">
              <el-button size="small" @click="mark">{{ thread.read ? "标为未读" : "标为已读" }}</el-button>
              <span>个人标记保留本表最近 200 行</span>
            </div>
            <p v-if="chosen && version(chosen) !== thread.version" role="alert">列表中的版本已发生变化。请刷新原表后再发言。</p>
            <template v-else-if="!thread.closed">
              <div v-if="reply" class="folder__bar">
                <span>回复留言 · {{ quote(reply) }}</span>
                <el-button size="small" @click="reply = ''">取消回复</el-button>
              </div>
              <input ref="composer" v-model="note" aria-label="记录留言" placeholder="说明问题或回复进展" maxlength="400">
              <p v-if="note">请先发送或清空输入再切换记录，关闭窗口会放弃草稿。</p>
              <el-button size="small" type="primary" :disabled="!note.trim()" @click="write('post')">{{ reply ? "发送回复" : "发布留言" }}</el-button>
            </template>
            <el-button size="small" v-if="policy.admin && thread.posts.length" :disabled="!!note" @click="write(thread.closed ? 'reopen' : 'resolve')">
              {{ thread.closed ? "重新打开讨论" : "结清讨论" }}
            </el-button>
            <div class="folder__search" v-if="thread.posts.length">
              <input type="search" v-model="term" aria-label="查找留言" placeholder="查找未撤回的原文" @input="part = 1">
              <select v-model="kind" aria-label="留言类型" @change="part = 1">
                <option value="">全部留言</option>
                <option value="mine">我的发言</option>
                <option value="reply">回复我的</option>
                <option value="latest">当前记录版本</option>
              </select>
            </div>
            <p role="status">匹配 {{ filtered.length }} 条留言</p>
            <article v-for="post in filtered.slice((part-1)*8,part*8)" :key="post.id">
              <p>{{ post.mine ? "我" : post.author }} · {{ time(post.at) }}</p>
              <p v-if="post.removed">已撤回 · {{ time(post.removed) }}</p>
              <template v-else>
                <p class="folder__compare" v-if="post.replyTo">回复{{ isMine(post.replyTo) ? "我" : "" }} · {{ quote(post.replyTo) }}</p>
                <p>{{ post.text }}</p>
                <p v-if="post.version !== thread.version">留言后原记录已更新</p>
                <div class="folder__bar">
                  <el-button v-if="policy.digest && !thread.closed && (!chosen || version(chosen) === thread.version)" size="small" @click="respond(post.id)">回复这条</el-button>
                  <el-button v-if="post.mine || policy.admin" size="small" :disabled="!!note" @click="write('redact', post.id)">撤回留言</el-button>
                </div>
              </template>
            </article>
            <div class="folder__bar" v-if="filtered.length > 8">
              <el-button size="small" :disabled="part === 1" @click="part--">较新留言</el-button>
              第 {{ part }} 段
              <el-button size="small" :disabled="part*8 >= filtered.length" @click="part++">较早留言</el-button>
            </div>
          </template>
        </template>
      </fieldset>
    </section>
  </el-dialog>
  <el-dialog v-model="editing" title="个人跟进" width="min(440px, 94vw)" append-to-body destroy-on-close
    :close-on-click-modal="false" @closed="draft = null">
    <form class="folder" v-if="draft" @submit.prevent="save">
      <p>{{ draft.title }}</p>
      <label>个人备注<input v-model="draft.note" maxlength="240" placeholder="仅本人可见，请勿记录敏感信息"></label>
      <label>跟进日<input type="date" min="1000-01-01" max="9999-12-31" v-model="draft.due"></label>
      <p>任一项可留空。清空后保存会移除该项，修改日期会重置进度。记录夹内查看，无外部通知。</p>
      <div class="folder__bar">
        <el-button native-type="submit" type="primary">保存跟进</el-button>
        <el-button @click="editing = false">取消编辑</el-button>
      </div>
    </form>
  </el-dialog>
</template>
<script setup>
import { computed, ref, watch } from "vue";
import { ElMessageBox } from "element-plus";
import { localDay, progress, selectEntries } from "@/utils/followup.mjs";
import DiscussionIndex from "@/components/DiscussionIndex.vue";
import { request } from "@/service/api-client";

const props = defineProps({ query: Object, busy: Boolean, rows: Array, columns: Array, fields: Object });
const shown = ref(false), chat = ref(false), waiting = ref(false), failure = ref("");
const source = ref(""), group = ref("关注"), filter = ref(""), folder = ref(null);
const policy = ref(null), active = ref(""), thread = ref(null), note = ref("");
const digest = ref(null), reply = ref(""), composer = ref(null), term = ref(""), kind = ref(""), part = ref(1);
const originals = computed(() => new Map((thread.value?.posts || []).filter((post) => !post.removed).map((post) => [post.id, post])));
/** @param {string} id 原文标识。 @returns {boolean} 只关联仍然可读的本人原文。 */
function isMine(id) { return !!originals.value.get(id)?.mine; }
/** @param {string} id 原文标识。 @returns {string} 只在渲染时取当前原文，撤回后不保留旧摘要。 */
function quote(id) { return originals.value.get(id)?.text.slice(0, 80) || "原留言已撤回"; }
const filtered = computed(() => {
  const keyword = term.value.trim().toLowerCase();
  return (thread.value?.posts || []).filter((post) => {
    if (post.removed) return !keyword && !kind.value;
    if (kind.value === "mine" && !post.mine) return false;
    if (kind.value === "reply" && (post.mine || !isMine(post.replyTo))) return false;
    if (kind.value === "latest" && post.version !== thread.value.version) return false;
    return post.text.toLowerCase().includes(keyword);
  }).reverse();
});
/** @returns {void} 切换时清空内存中的原文、索引和输入上下文。 */
function resetDiscussion() {
  digest.value = thread.value = null;
  reply.value = term.value = kind.value = "";
  part.value = 1;
}
/** @param {string} id 当前可见目标。 @returns {void} 只设置引用，不把正文写入草稿。 */
function respond(id) {
  reply.value = id;
  composer.value?.focus();
}
/** @returns {void} 按当前可见行取讨论索引，旧服务不提供。 */
function indexThreads() {
  run(async () => {
    active.value = source.value = "";
    resetDiscussion();
    const result = await send("digest", { ids: props.rows.map((row) => row.objectId), policy: policy.value.revision });
    if (shown.value) digest.value = result.entries;
  });
}
/** @param {string} id 当前讨论索引中的原行。 @returns {void} 切换后按服务端最新策略重新鉴权。 */
function enter(id) {
  source.value = id;
  select();
}
/** @returns {void} 只更新本人的阅读进度，保留正在填写的内容。版本错误时隐藏原文。 */
function mark() {
  run(async () => {
    const current = thread.value;
    const result = await send(current.read ? "unreadThread" : "readThread", { rowId: active.value,
      revision: current.revision, policy: policy.value.revision, version: current.version });
    if (thread.value === current) current.read = result.read;
  });
}
/** @returns {Promise<void>} 当前服务端会重验策略和原行，无需对同一策略再次请求。 */
async function loadThread() {
  resetDiscussion();
  if (policy.value?.enabled && active.value) {
    const result = await send("discussion", { rowId: active.value, policy: policy.value.revision });
    if (shown.value) thread.value = result;
  }
}
const changed = ref(false), different = ref(false), page = ref(1), selected = ref([]);
const chosen = computed(() => props.rows.find((row) => row.objectId === source.value));
const keys = computed(() => props.columns.map((col) => col.dataIndex).filter((key) => {
  const field = props.fields[key];
  return field?.isTable && field.editComponent && ["String","Number","Boolean","Date"].includes(field.type)
    && !["objectId","createdAt","updatedAt","company","organization","ACL","operation","authData","sessionToken","password","constructor","prototype"].includes(key);
}).slice(0,12));
const groups = computed(() => [...new Set(folder.value.entries.filter((v) => !v.unavailable).map((v) => v.group))]);
const today = ref(localDay(new Date())), state = ref(""), search = ref("");
const editing = ref(false), draft = ref(null), candidates = ref([]);
const states = ["待跟进", "已逾期", "今天", "未来", "变更重开", "已完成", "未安排", "不可用"];
const pinned = computed(() => new Set(folder.value.entries.filter((v) => !v.unavailable).map((v) => v.rowId)));
const capacity = computed(() => Math.min(20, 60 - folder.value.entries.length));
const chosenRows = computed(() => props.rows.filter((row) => candidates.value.includes(row.objectId) && !pinned.value.has(row.objectId)));
const items = computed(() => selectEntries(folder.value.entries, today.value,
  { changed: changed.value, group: filter.value, search: search.value, state: state.value }));
const segment = computed(() => items.value.slice((page.value - 1) * 6, page.value * 6));
const available = computed(() => segment.value.filter((v) => !v.unavailable));
const missing = computed(() => segment.value.filter((v) => v.unavailable));
const updates = computed(() => available.value.filter((v) => v.changed));

/** @param {string} label 进度。 @returns {number} 按全夹统计，独立于临时筛选。 */
function total(label) { return selectEntries(folder.value.entries, today.value, { state: label, search: "" }).length; }
/** @param {object} item 当前可见条目。 @returns {string} 仅为屏幕内核对提供标识与首个可见值。 */
function title(item) { return [item.rowId, item.values[0]?.text?.slice(0, 24)].filter(Boolean).join(" · "); }
/** @param {object} item 当前版本。 @returns {void} 在独立对话框编辑个人偏好，不影响业务字段。 */
function edit(item) {
  draft.value = { id: item.id, version: item.version, title: title(item), note: item.note, due: item.due };
  editing.value = true;
}
/** @returns {void} 仅提交显式的私有内容，原行失效时清空旧数据。 */
function save() {
  const { id, version, note, due } = draft.value;
  editing.value = false;
  run(async () => {
    await send("plan", { id, version, note, due, revision: folder.value.revision });
    await load();
  });
}
/** @returns {void} 批量收入前展示本次确切的选择，整批提交同一个记录夹版本。 */
function capture() {
  run(async () => {
    const rows = chosenRows.value.map((row) => ({ rowId: row.objectId, version: version(row) }));
    const destination = group.value.trim();
    const summary = chosenRows.value.map((row) => row.objectId + " · " + describe(row)).join("\n");
    if (!rows.length || !await confirm(`将以下 ${rows.length} 行收入「${destination}」？\n${summary}`)) return;
    await send("capture", { group: destination, rows, revision: folder.value.revision });
    resetOptions();
    await load();
  });
}
/** @param {string} action 整理动作。 @param {object[]} list 当前段可处理的条目。
 * @returns {void} 只提交预览中列出的引用，清理不携带失效项原信息。所有操作不写业务表。
 */
function organize(action, list) {
  run(async () => {
    const rows = list.map(({ id, version }) => ({ id, version }));
    const destination = action === "regroup" ? await askGroup(group.value) : undefined;
    if (action === "regroup" && !destination) return;
    const text = action === "regroup" ? `移动至「${destination}」` : "标记为已核对，跟进进度不变";
    const summary = action === "clean" ? `移除本段 ${rows.length} 条当前不可用的私人引用及备注？此操作无法撤销。`
      : `以下 ${rows.length} 条将${text}，确认继续？\n${list.map(title).join("\n")}`;
    if (!await confirm(summary)) return;
    await send(action, { rows, group: destination, revision: folder.value.revision });
    if (action === "regroup") filter.value = "";
    await load();
  });
}
/** @param {string} current 初始分组。 @returns {Promise<string>} 取消返回空串。 */
async function askGroup(current) {
  try {
    return (await ElMessageBox.prompt("填写目标分组名称", "移动分组", { inputValue: current,
      inputValidator: (v) => Boolean(v?.trim() && v.length <= 32) || "请填写 1 到 32 字", confirmButtonText: "确认移动" })).value.trim();
  } catch { return ""; }
}
/** @returns {void} 关闭、切表或收入后清除筛选及暂存项。 */
function resetOptions() {
  state.value = search.value = source.value = filter.value = "";
  changed.value = false;
  candidates.value = [];
  editing.value = false;
  draft.value = null;
}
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
    resetOptions();
    resetDiscussion();
    folder.value = policy.value = null;
    note.value = "";
    failure.value = [400, 409, 403].includes(e.status) ? e.message : "无法确认结果，请检查授权和原记录后刷新。";
  } finally { waiting.value = false; }
}
/** @returns {void} 切换筛选不保留不可见项。 */
function resetList() { page.value = 1; selected.value = []; different.value = false; }
/** @returns {void} 关闭时清除输入。 */
function clear() {
  resetList();
  resetOptions();
  active.value = note.value = failure.value = "";
  group.value = "关注";
  resetDiscussion();
  folder.value = policy.value = null;
}
/** @returns {Promise<void>} 只对可见的组织与表取最新内容。 */
async function load() {
  if (!chat.value) {
    resetList();
    candidates.value = [];
    const value = await send("folder");
    if (!shown.value) return;
    today.value = localDay(new Date());
    folder.value = value;
    if (!groups.value.includes(filter.value)) filter.value = "";
    return;
  }
  resetDiscussion();
  const policyResult = await send("policy");
  if (!shown.value) return;
  policy.value = policyResult;
  await loadThread();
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
function select() { if (chat.value) { active.value = source.value; note.value = ""; run(loadThread); } }
/** @returns {void} 固定当前看到的记录版本。 */
function pin() {
  run(async () => {
    await send("pin", { rowId: source.value, group: group.value, version: version(chosen.value), revision: folder.value.revision });
    resetOptions();
    await load();
  });
}
/** @param {string} prompt 提示内容。 @returns {Promise<boolean>} 仅明确确认才提交。 */
async function confirm(prompt) {
  try { await ElMessageBox.confirm(prompt, "确认操作", { customClass: "folder-confirm", confirmButtonText: "确定操作", cancelButtonText: "取消" }); return true; }
  catch { return false; }
}
/** @param {string} action 单条操作。 @param {object} item 个人夹当前项。 @returns {void} 移除只清除本人引用。 */
function modify(action, item) {
  run(async () => {
    let value;
    if (action === "move") {
      value = await askGroup(item.group);
      if (!value) return;
    }
    if (action === "unpin" && !await confirm("将移除个人引用及备注、跟进计划，原记录不变。")) return;
    await send(action, { id: item.id, version: item.version, group: value, revision: folder.value.revision });
    if (action === "move") filter.value = "";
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
      version: thread.value.version, text: action === "post" ? note.value : undefined,
      replyTo: action === "post" && reply.value ? reply.value : undefined });
    if (!shown.value) return;
    note.value = "";
    await loadThread();
  });
}
// 切表或更改可见列时立即关闭原记录夹，避免显示上次查询值。
watch(() => [props.query?.className, ...keys.value].join("|"), () => {
  if (shown.value) { shown.value = false; clear(); }
});
</script>
<style lang="scss" scoped>
.folder__tools {
  min-width: 0;
  summary { cursor: pointer; color: var(--el-color-primary); padding-block: 6px; }
}
.folder__candidates { display: grid; gap: 5px; max-height: 192px; overflow: auto; margin-block: 10px; }
.folder__search { display: grid; grid-template-columns: 1fr minmax(140px, 34%); gap: 8px; min-width: 0; }
.folder__date { font-weight: 600; }
:global(.folder-confirm .el-message-box__message) { white-space: pre-line; overflow-wrap: anywhere; max-height: 45vh; overflow-y: auto; }
@media (max-width: 520px) {
  .folder__search { grid-template-columns: minmax(0,1fr); }
  .folder__bar .el-button { min-height: 32px; }
}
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
