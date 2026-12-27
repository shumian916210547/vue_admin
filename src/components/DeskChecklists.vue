<template>
  <el-dialog title="清单模板" :model-value="true" width="min(730px, 95vw)" append-to-body top="5vh"
    :close-on-click-modal="false" :close-on-press-escape="!busy" :show-close="!busy" :before-close="leave" @closed="emit('close')">
    <section class="kits" :aria-busy="busy">
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-if="notice" role="status">{{ notice }}</p>
      <fieldset :disabled="busy" v-if="catalog">
        <template v-if="draft">
          <h3>{{ draft.id ? "编辑个人模板" : "新建个人模板" }}</h3>
          <label>模板名称<input v-model="draft.name" maxlength="36"></label>
          <p>每步从起始日向后数 0 至 365 个自然日，最多 10 步。请勿录入敏感信息。保存模板不会创建待办。</p>
          <div v-for="(step,index) in draft.steps" :key="index" class="kits__step">
            <label>步骤 {{ index + 1 }}<input v-model="step.title" maxlength="72"></label>
            <label>延后天数<input v-model.number="step.offset" type="number" min="0" max="365" :aria-label="'步骤' + (index+1) + '天数'"></label>
            <label>关联页面<select v-model="step.page" :aria-label="'步骤' + (index+1) + '页面'">
              <option :value="null">不关联</option>
              <option v-for="p in pages" :key="p.id" :value="p.id">{{ p.group }} / {{ p.name }}</option>
            </select></label>
            <div class="kits__bar">
              <label><input type="checkbox" v-model="step.priority" true-value="high" false-value="normal">重要</label>
              <el-button size="small" text :disabled="draft.steps.length <= 2" @click="draft.steps.splice(index,1)">移除</el-button>
            </div>
          </div>
          <div class="kits__bar">
            <el-button size="small" :disabled="draft.steps.length >= 10" @click="draft.steps.push(blank())">增加步骤</el-button>
            <el-button size="small" type="primary" :disabled="!valid" @click="save">保存模板</el-button>
            <el-button size="small" @click="draft = null">放弃草稿</el-button>
          </div>
        </template>
        <template v-else-if="chosen">
          <h3>启动清单 · {{ chosen.name }}</h3>
          <div class="kits__bar">
            <label>起始日期<input v-model="start" type="date" min="1000-01-01" max="9999-12-31"></label>
            <label><input v-model="defer" type="checkbox">周末顺延到周一</label>
          </div>
          <p>只将周六和周日顺延，不扣除节假日。生成独立待办，不自动执行步骤或改动权限。</p>
          <ol><li v-for="(step,i) in preview" :key="i">
            {{ step.title }} · {{ step.due || "日期越界" }} · {{ caption(step.page) }} {{ step.priority === "high" ? "· 重要" : "" }}
            <strong v-if="step.clash">同页同日重名</strong>
          </li></ol>
          <p v-if="collision" role="alert">日期无效或有重复。整批未创建，请修改日期或返回编辑模板。</p>
          <div class="kits__bar">
            <el-button size="small" type="primary" :disabled="collision" @click="launch">创建 {{ preview.length }} 项待办</el-button>
            <el-button size="small" @click="selected = ''">返回模板</el-button>
          </div>
        </template>
        <template v-else>
          <p>仅本人可见，最多 8 套。任一关联页面失去访问权时整套模板隐藏。模板变更不影响已生成待办。</p>
          <el-button type="primary" size="small" @click="edit()">新建模板</el-button>
          <details v-if="dated.length >= 2">
            <summary>从已有待办提取步骤</summary>
            <p>选择 2 至 10 条有日期的待办，跨度不超过 365 天。最早日期作为第零天，已完成状态不会复制。</p>
            <label v-for="task in dated" :key="task.id">
              <input type="checkbox" v-model="picked" :value="task.id" :disabled="picked.length >= 10 && !picked.includes(task.id)">
              {{ task.due }} · {{ task.title }} · {{ caption(task.page) }}
            </label>
            <el-button size="small" :disabled="!extracted" @click="edit(null, extracted)">提取为草稿</el-button>
          </details>
          <article v-for="entry in catalog" :key="entry.id">
            <h3>{{ entry.name }} · {{ entry.steps.length }} 步</h3>
            <div class="kits__bar">
              <el-button size="small" @click="choose(entry)">预览排期</el-button>
              <el-button size="small" @click="edit(entry)">编辑模板</el-button>
              <el-button size="small" text type="danger" @click="drop(entry)">删除模板</el-button>
            </div>
          </article>
          <h3 v-if="runs.length">批次进度</h3>
          <p v-if="runs.length">只统计尚未删除、当前可见的待办。清理已完成事项会改变统计。</p>
          <details v-for="run in runs" :key="run[0].batch">
            <summary>{{ run[0].title }} · {{ run[0].due || "未安排" }} · 已完成 {{ run.filter((item) => item.done).length }} / {{ run.length }}</summary>
            <p v-for="task in run" :key="task.id">{{ task.title }} · {{ task.due || "未安排" }} · {{ task.done ? "已完成" : "未完成" }}</p>
          </details>
        </template>
      </fieldset>
      <el-button v-if="!busy && state && error" size="small" @click="reload">重新获取模板</el-button>
    </section>
  </el-dialog>
</template>

<script setup>
import { computed, inject, onMounted, ref, watch } from "vue";
import { ElMessageBox } from "element-plus";
import { shift } from "@/utils/schedule.mjs";
const props = defineProps({ today: String });
const emit = defineEmits(["close"]);
const { state, error, busy, pages, byId, sync } = inject("desk");
const selected = ref(""), draft = ref(null), notice = ref(""), start = ref(""), defer = ref(false), picked = ref([]);
const loaded = ref(false);
const catalog = computed(() => loaded.value ? state.value?.checklists : null);
const chosen = computed(() => catalog.value?.find((item) => item.id === selected.value));
const valid = computed(() => draft.value?.name.trim() && draft.value.steps.every((step) =>
  step.title.trim() && Number.isInteger(step.offset) && step.offset >= 0 && step.offset <= 365));
const dated = computed(() => (state.value?.tasks || []).filter((item) => shift(item.due, 0)).sort((a,b) => a.due.localeCompare(b.due)));
const extracted = computed(() => {
  const rows = dated.value.filter((task) => picked.value.includes(task.id));
  if (rows.length < 2 || rows.length > 10) return null;
  const steps = rows.map(({ title, page, priority, due }) => ({ title, page, priority, offset: (Date.parse(due) - Date.parse(rows[0].due)) / 86400000 }));
  return steps.at(-1).offset <= 365 ? steps : null;
});
const runs = computed(() => {
  const groups = new Map();
  for (const item of state.value?.tasks || []) {
    if (!item.batch) continue;
    if (!groups.has(item.batch)) groups.set(item.batch, []);
    groups.get(item.batch).push(item);
  }
  return [...groups.values()].reverse();
});
const preview = computed(() => {
  const existing = new Set((state.value?.tasks || []).map(key));
  return (chosen.value?.steps || []).map((step) => {
    let due = shift(start.value, step.offset);
    const day = new Date(due).getUTCDay();
    if (defer.value && (day === 6 || day === 0)) due = shift(due, day === 6 ? 2 : 1);
    const token = key({ ...step, due });
    const clash = existing.has(token);
    existing.add(token);
    return { ...step, due, clash };
  });
});
const collision = computed(() => !preview.value.length || preview.value.some((step) => !step.due || step.clash));
/** @param {object} task 已授权步骤。 @returns {string} 仅在当前预览中比对完整标题、页面及日期。 */
function key(task) { return JSON.stringify([task.page, task.title, task.due]); }
/** @param {string|null} id 站内页标识。 @returns {string} 只用当前授权菜单名称。 */
function caption(id) { return id ? byId.value.get(id)?.name || "页面不可用" : "不关联"; }
/** @returns {object} 独立的空白步骤。 */
function blank() { return { title: "", offset: 0, page: null, priority: "normal" }; }
/** @param {string} message 明确变更内容。 @returns {Promise<boolean>} 取消保留原状。 */
async function confirm(message) {
  try { await ElMessageBox.confirm(message, "请核对", { confirmButtonText: "确认操作", cancelButtonText: "取消" }); return true; }
  catch { return false; }
}
/** @param {Function} done 对话框退出。 @returns {Promise<void>} 有草稿需明确放弃。 */
async function leave(done) { if (!busy.value && (!draft.value || await confirm("放弃未保存的模板？"))) done(); }
/** @returns {Promise<void>} 重新读取最新授权目录，冲突后不自动重放。 */
async function reload() {
  if (draft.value && !await confirm("重新读取会清空模板草稿，继续吗？")) return;
  if (await sync({ action: "checklists" })) { loaded.value = true; draft.value = null; selected.value = notice.value = ""; picked.value = []; }
}
watch(catalog, (next) => { if (!next) { draft.value = null; selected.value = notice.value = ""; picked.value = []; } });
onMounted(reload);
/** @param {object} [entry] 已保存的个人清单。 @param {object[]} [steps] 经本人选择的事项。 @returns {void} 只建立可编辑副本。 */
function edit(entry, steps) {
  notice.value = "";
  draft.value = { id: entry?.id || null, name: entry?.name || "", steps: (steps || entry?.steps || [blank(), blank()]).map((step) => ({ ...step })) };
  picked.value = [];
}
/** @param {object} entry 当前模板。 @returns {void} 新的启动预览，默认今天。 */
function choose(entry) { selected.value = entry.id; start.value = props.today; defer.value = false; notice.value = ""; }
/** @returns {Promise<void>} 只保存本人模板，不生成待办。 */
async function save() {
  const { id, name, steps } = draft.value;
  if (valid.value && await sync({ action: "saveChecklist", id, template: { name, steps } })) { draft.value = null; notice.value = "模板已保存"; }
}
/** @param {object} item 选中的模板。 @returns {Promise<void>} 删除只影响本人模板。 */
async function drop(item) {
  if (await confirm("删除模板“" + item.name + "”？已生成的待办保留。") && await sync({ action: "dropChecklist", id: item.id })) notice.value = "模板已移除";
}
/** @returns {Promise<void>} 提交本人已预览日期，不在浏览器生成或传递服务端任务标识。 */
async function launch() {
  if (collision.value || !await confirm("按预览创建 " + preview.value.length + " 条待办？")) return;
  if (await sync({ action: "runChecklist", id: selected.value, start: start.value, defer: defer.value, dates: preview.value.map((step) => step.due) })) {
    notice.value = "已生成本批待办";
    selected.value = "";
  }
}
</script>
<style scoped>
.kits { max-height: 72vh; overflow: auto; line-height: 1.6; overflow-wrap: anywhere; color: var(--app-ink); }
fieldset { border: 0; padding: 0 4px; margin: 0; min-width: 0; }
fieldset:disabled { pointer-events: none; }
h3, p { margin: 6px 0; }
article, details { padding-block: 8px; border-bottom: 1px solid var(--app-border-soft); }
summary { cursor: pointer; color: var(--el-color-primary); }
label { display: block; min-width: 0; margin-block: 4px; }
input:not([type=checkbox]), select { display: block; color: inherit; font: inherit; background: var(--app-surface); padding: 5px; border: 1px solid var(--app-border); border-radius: 4px; width: 100%; min-width: 0; box-sizing: border-box; }
.kits__step { display: grid; gap: 4px 12px; grid-template-columns: repeat(auto-fit,minmax(min(132px,100%),1fr)); border-bottom: 1px solid var(--app-border-soft); }
.kits__bar { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.kits__bar :deep(.el-button) { margin: 0; }
strong, [role=alert] { color: var(--el-color-danger); }
</style>
