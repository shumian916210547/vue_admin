<template>
  <section class="desk" aria-label="我的工作台">
    <div class="desk__heading">
      <h2>我的待办 <small v-if="state">{{ pending.length }} 项未完成</small></h2>
      <div class="desk__buttons">
        <el-button :loading="busy" size="small" @click="sync()">刷新工作台</el-button>
        <el-button type="primary" :disabled="!state || busy" size="small" @click="edit()">添加待办</el-button>
      </div>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="state">
      <div class="desk__buttons" aria-label="筛选待办">
        <el-button v-for="choice in filters" :key="choice.id" size="small" :type="filter === choice.id ? 'primary' : 'default'"
          :aria-pressed="filter === choice.id" @click="select(choice.id)">{{ choice.label }} {{ count(choice.id) }}</el-button>
        <el-button v-if="filter === 'done' && filtered.length" size="small" text type="danger" :disabled="busy" @click="remove()">清理已完成</el-button>
      </div>
      <p v-if="!filtered.length" class="desk__empty">{{ filter === "open" ? "没有未完成事项。可添加待办，关联下次要处理的页面。" : "此分类暂无事项。" }}</p>
      <article v-for="item in visible" :key="item.id" class="desk__row">
        <el-checkbox :model-value="item.done" :aria-label="(item.done ? '重新打开' : '完成') + item.title"
          :disabled="busy" @change="sync({ action: 'finish', id: item.id, enabled: $event })" />
        <div class="desk__note">
          <strong>{{ item.title }}</strong>
          <div class="desk__buttons">
            <el-tag v-if="item.priority === 'high'" type="warning" size="small">重要</el-tag>
            <span v-if="item.due" :class="{ 'is-late': !item.done && item.due < today }">
              {{ !item.done && item.due < today ? "已逾期 · " : "" }}{{ item.due }}
            </span>
            <el-button v-if="byId.has(item.page)" size="small" link type="primary" @click="visit(byId.get(item.page))">
              前往{{ byId.get(item.page).name }}
            </el-button>
          </div>
        </div>
        <el-button size="small" text :disabled="busy" @click="edit(item)">编辑</el-button>
        <el-button size="small" text type="danger" :disabled="busy" @click="remove(item)">删除</el-button>
      </article>
      <el-button v-if="filtered.length > 4" link type="primary" @click="expanded = !expanded">{{ expanded ? "折叠" : "显示全部事项" }}</el-button>
      <div class="desk__recent">
        <div class="desk__heading">
          <strong>最近访问</strong>
          <el-switch :model-value="state.tracking" :disabled="busy" aria-label="同步最近访问"
            active-text="跨设备同步" @change="tracking" />
        </div>
        <p v-if="!state.tracking">开启后仅记住最近 6 个菜单，不保存查询参数。关闭将清空记录。</p>
        <p v-else-if="!recent.length">访问一个业务页面后，可以从这里继续工作。</p>
        <div v-else class="desk__buttons">
          <el-button v-for="item in recent" :key="item.id" size="small" @click="visit(item)">{{ item.name }}</el-button>
          <el-button size="small" text :disabled="busy" @click="clearRecent">清空最近访问</el-button>
        </div>
      </div>
    </template>
    <el-dialog v-model="editing" :title="draft.id ? '编辑待办' : '添加待办'" width="min(480px, 94vw)" append-to-body destroy-on-close>
      <el-form label-position="top" @submit.prevent="save">
        <el-form-item label="事项标题" required>
          <el-input v-model="draft.title" maxlength="72" placeholder="例如复核新成员的岗位" show-word-limit />
        </el-form-item>
        <el-form-item label="关联页面">
          <el-select v-model="draft.page" filterable clearable placeholder="可选，仅列出已授权的页面">
            <el-option v-for="item in pages" :key="item.id" :label="item.group + ' / ' + item.name" :value="item.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="截止日期（本地日历）">
          <el-input v-model="draft.due" type="date" aria-label="截止日期" />
        </el-form-item>
        <el-form-item label="优先级">
          <el-radio-group v-model="draft.priority"><el-radio-button value="normal">普通</el-radio-button><el-radio-button value="high">重要</el-radio-button></el-radio-group>
        </el-form-item>
        <p>仅自己可见。请勿填写密钥或敏感业务信息。</p>
        <p v-if="error" role="alert">{{ error }} <el-button text @click="sync()">刷新工作台</el-button></p>
      </el-form>
      <template #footer>
        <el-button @click="editing = false">取消</el-button>
        <el-button type="primary" :disabled="!draft.title.trim() || !state" :loading="busy" @click="save">保存待办</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup>
import { computed, inject, ref } from "vue";
import { ElMessageBox } from "element-plus";
import { Mixins } from "@/mixins";
import { taskList } from "@/service/desk";

const props = defineProps({ now: { type: Date, required: true } });
const { state, error, busy, pages, byId, recent, sync } = inject("desk");
const { toPage } = Mixins();
const filters = [
  { id: "open", label: "未完成" }, { id: "today", label: "今天" },
  { id: "late", label: "逾期" }, { id: "high", label: "重要" }, { id: "done", label: "已完成" },
];
const filter = ref("open");
const expanded = ref(false);
const editing = ref(false);
const draft = ref({});
const today = computed(() => {
  const now = props.now;
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
});
const tasks = computed(() => state.value?.tasks || []);
const pending = computed(() => tasks.value.filter((task) => !task.done));
const filtered = computed(() => taskList(tasks.value, today.value, filter.value));
const visible = computed(() => expanded.value ? filtered.value : filtered.value.slice(0, 4));

/** @param {string} key 分类。 @returns {number} 当前本人可见的任务数，无写入。 */
function count(key) { return taskList(tasks.value, today.value, key).length; }
/** @param {string} key 分类。 @returns {void} 切换列表并收起长列表。 */
function select(key) { filter.value = key; expanded.value = false; }
/** @param {object} item 当前授权页面。 @returns {void} 通过已注册的菜单和页签访问。 */
function visit(item) { if (item) toPage(item.path, "chil" + item.id, item.name); }
/** @param {object} [item] 省略创建新待办，传入时复制已保存数据。 @returns {void} 打开草稿，不写服务端。 */
function edit(item) {
  draft.value = item ? { ...item } : { title: "", page: null, priority: "normal", due: "" };
  editing.value = true;
}
/** @returns {Promise<void>} 保存本人事项，失败不丢失输入。 */
async function save() {
  const { id, title, due, priority, page } = draft.value;
  if (!title.trim() || busy.value) return;
  if (await sync({ action: id ? "edit" : "add", id, task: { title, due, priority, page: page || null } })) {
    editing.value = false;
    select(draft.value.done ? "done" : "open");
  }
}
/** @param {string} text 确认内容。 @returns {Promise<boolean>} 取消时为 false，无写入。 */
async function confirmAction(text) {
  try {
    await ElMessageBox.confirm(text, "请确认", { confirmButtonText: "确认", cancelButtonText: "取消" });
    return true;
  } catch { return false; }
}
/** @param {object} [item] 省略时只清理本人可见的已完成事项。 @returns {Promise<void>} 确认后删除，冲突保留当前列表。 */
async function remove(item) {
  if (await confirmAction(item ? `确认删除“${item.title}”？` : "确认永久删除所有已完成的可见事项？")) {
    await sync(item ? { action: "remove", id: item.id } : { action: "clearDone" });
  }
}
/** @param {boolean} enabled 跨设备同步开关。 @returns {Promise<void>} 关闭时先确认清空。 */
async function tracking(enabled) {
  if (enabled || await confirmAction("确认关闭并清空最近访问？")) await sync({ action: "tracking", enabled });
}
/** @returns {Promise<void>} 经本人确认后只清空历史，保留同步开关。 */
async function clearRecent() {
  if (await confirmAction("确认清空最近访问？")) await sync({ action: "clearRecent" });
}
</script>

<style scoped lang="scss">
.desk { padding: clamp(14px, 2vw, 24px); background: var(--app-surface); border: 1px solid var(--app-border-soft); border-radius: var(--app-radius); min-width: 0; }
.desk__heading, .desk__buttons, .desk__row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.desk__heading { justify-content: space-between; margin-bottom: 12px; }
.desk h2 { margin: 0; font-size: 18px; color: var(--app-ink); }
.desk small, .desk__empty, .desk__recent p, .desk__note > .desk__buttons > span:not(.el-tag) { color: var(--app-muted); font-size: 13px; font-weight: 400; line-height: 1.6; }
.desk__row { padding-block: 12px; border-bottom: 1px solid var(--app-border-soft); }
.desk__note { flex: 1; min-width: 90px; overflow-wrap: anywhere; }
.desk__note .is-late, .desk [role="alert"] { color: var(--el-color-danger); }
.desk :deep(.el-button + .el-button) { margin-left: 0; }
.desk__recent { margin-top: 18px; }
.desk__recent p { margin: 0; }
.desk__note :deep(.el-button), .desk__buttons :deep(.el-button) { max-width: 100%; height: auto; white-space: normal; overflow-wrap: anywhere; }
</style>
