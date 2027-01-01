<template>
  <el-dialog title="执行与跟进" :model-value="true" width="min(670px, 95vw)" top="4vh" append-to-body
    :show-close="!busy" :close-on-press-escape="!busy" :close-on-click-modal="false" :before-close="beforeClose" @closed="emit('close')">
    <section class="progress" :aria-busy="busy">
      <p v-if="error" role="alert">{{ error }} <button :disabled="busy" @click="reload">放弃草稿并重读</button></p>
      <p role="status">{{ notice }}</p>
      <template v-if="task && state?.progressSupport">
        <h3>{{ task.title }}</h3>
        <p>{{ byId.get(task.page)?.name || "未关联页面" }} · {{ task.due || "未定截止日" }} · {{ statusLine(task, today) || "尚无步骤或跟进" }}</p>
        <nav class="progress__bar" aria-label="执行工具">
          <button :aria-pressed="!followTab" :disabled="busy" @click="followTab = false">执行步骤</button>
          <button :aria-pressed="followTab" :disabled="busy" @click="followTab = true">跟进安排</button>
        </nav>
        <p v-if="task.done">已完成事项仅可查看。需要修改时请先重新打开。</p>
        <fieldset v-show="!followTab" ref="editor" :disabled="busy || task.done || followChanged">
          <legend>逐项勾选，保存后同步</legend>
          <p>最多 12 步。全部完成后才能结单。拆为待办将移出当前步骤，沿用页面、优先级和截止日，不复制原工时。</p>
          <details v-if="sources.length">
            <summary>从其他可见事项复制步骤</summary>
            <label>来源事项<select v-model="source" aria-label="复制来源">
              <option value="">请选择</option>
              <option v-for="(item, i) in sources" :key="item.id" :value="item.id">{{ i + 1 }} · {{ item.title }} · {{ item.due || "未排期" }}</option>
            </select></label>
            <button :disabled="!selected || selected.steps.length + steps.length > 12" @click="copySteps">追加为未完成步骤</button>
          </details>
          <div v-for="(step, i) in steps" :key="step.key" class="progress__item">
            <div class="progress__edit">
              <input type="checkbox" v-model="step.done" :aria-label="'完成步骤 ' + (i + 1) + ' ' + step.title">
              <input v-model="step.title" :aria-label="'步骤名称 ' + (i + 1)" placeholder="例如核对发票号码" maxlength="60" @keydown.enter.prevent="add">
            </div>
            <div class="progress__bar">
              <button :disabled="i === 0" :aria-label="'上移步骤 ' + (i + 1)" @click="move(i, -1)">上移</button>
              <button :disabled="i === steps.length - 1" :aria-label="'下移步骤 ' + (i + 1)" @click="move(i, 1)">下移</button>
              <button :aria-label="'移除步骤 ' + (i + 1)" @click="remove(i)">移除</button>
              <button v-if="!step.done" :disabled="dirty" :aria-label="'拆为待办 ' + step.title" @click="promote(i)">拆为待办</button>
            </div>
          </div>
          <div class="progress__bar">
            <button :disabled="steps.length >= 12" @click="add">添加步骤</button>
            <button :disabled="!stepsChanged || !validSteps || followChanged" @click="saveSteps">保存步骤</button>
          </div>
          <p v-if="!validSteps" role="alert">名称不能为空或重复。</p>
          <p v-if="stepsChanged">请先保存步骤，再拆为独立待办。</p>
        </fieldset>
        <fieldset v-show="followTab" :disabled="busy || task.done || stepsChanged">
          <legend>私人跟进，不发送通知</legend>
          <div class="progress__bar">
            <label>跟进类型<select v-model="follow.kind" aria-label="跟进类型">
              <option v-for="(label, key) in kinds" :key="key" :value="key">{{ label }}</option>
            </select></label>
            <label>跟进日<input type="date" v-model="follow.day" aria-label="跟进日"></label>
          </div>
          <label>原因<input v-model="follow.reason" maxlength="60" aria-label="跟进原因" placeholder="例如数量有差异"></label>
          <label>下一步<input v-model="follow.next" maxlength="60" aria-label="下一步行动" placeholder="例如向仓库核实箱数"></label>
          <p>跟进日独立于截止日。延期请用下方顺延，编辑日期仅更正原计划。请勿输入敏感信息。</p>
          <p v-if="task.due && follow.day > task.due" role="alert">跟进日晚于任务截止日。</p>
          <button :disabled="stepsChanged || !followChanged || !validFollow" @click="saveFollow">保存跟进</button>
          <div v-if="task.follow" class="progress__bar">
            <label>延期至<input v-model="deferred" type="date" aria-label="延期至"></label>
            <button :disabled="dirty || !shift(deferred, 0) || deferred <= task.follow.day" @click="defer">顺延跟进</button>
            <button :disabled="dirty" @click="resolve">解决跟进</button>
          </div>
        </fieldset>
        <p v-if="dirty" role="status">请先保存{{ stepsChanged ? "执行步骤" : "跟进安排" }}，才能修改另一区域。</p>
        <button v-if="dirty" :disabled="busy" @click="discard">放弃本次修改</button>
        <button v-if="!task.done" :disabled="busy || dirty || pending(task)" @click="complete">完成此事项</button>
      </template>
      <p v-else-if="!error">事项已不可用，请关闭后刷新工作台。</p>
    </section>
  </el-dialog>
</template>

<script setup>
import { computed, inject, nextTick, ref, watch } from "vue";
import { ElMessageBox } from "element-plus";
import { shift } from "@/utils/schedule.mjs";
import { kinds, pending, statusLine } from "@/utils/progress.mjs";

const props = defineProps({ id: { type: String, required: true }, today: { type: String, required: true } });
const emit = defineEmits(["close"]);
const { state, busy, sync, error, byId } = inject("desk");
const tasks = computed(() => state.value?.tasks || []);
const task = computed(() => tasks.value.find(item => item.id === props.id));
const sources = computed(() => tasks.value.filter(item => item.id !== props.id && item.steps?.length));
const editor = ref(null);
const source = ref(""), selected = computed(() => sources.value.find(item => item.id === source.value));
const followTab = ref(Boolean(task.value?.follow)), notice = ref("");
const steps = ref([]), follow = ref({}), deferred = ref("");
const baseline = ref(""), initialFollow = ref("");
let key = 0;
const draftSteps = computed(() => steps.value.map(({ title, done }) => ({ title, done })));
const stepsChanged = computed(() => JSON.stringify(draftSteps.value) !== baseline.value);
const followChanged = computed(() => JSON.stringify(follow.value) !== initialFollow.value);
const dirty = computed(() => stepsChanged.value || followChanged.value);
const validSteps = computed(() => steps.value.every(step => step.title.trim()) &&
  new Set(steps.value.map(step => step.title.trim())).size === steps.value.length);
const validFollow = computed(() => shift(follow.value.day, 0) && follow.value.reason.trim() && follow.value.next.trim());

/** @returns {void} 从本次授权响应重建独立草稿。key 仅用于保持输入焦点，不写服务端。 */
function reset() {
  steps.value = (task.value?.steps || []).map(step => ({ ...step, key: ++key }));
  baseline.value = JSON.stringify(draftSteps.value);
  const current = task.value?.follow;
  follow.value = { kind: current?.kind || "waiting", day: current?.day || props.today, reason: current?.reason || "", next: current?.next || "" };
  initialFollow.value = JSON.stringify(follow.value);
  deferred.value = shift(current?.day || props.today, 1);
  source.value = "";
  notice.value = "";
}
watch(task, reset, { immediate: true, flush: "sync" });
/** @param {string} message 中文提示。@returns {Promise<boolean>} 取消或快照变化均不操作。 */
async function confirm(message) {
  const current = state.value;
  try {
    await ElMessageBox.confirm(message, "请确认", { confirmButtonText: "确认", cancelButtonText: "取消" });
    return current === state.value && !busy.value;
  } catch { return false; }
}
/** @param {Function} done 弹窗关闭回调。@returns {Promise<void>} 有未保存内容时先确认。 */
async function beforeClose(done) {
  if (!busy.value && (!dirty.value || await confirm("放弃未保存的执行内容并关闭？"))) done();
}
/** @returns {Promise<void>} 明确确认后撤回未提交的改动。 */
async function discard() { if (await confirm("放弃本次未保存的修改？")) reset(); }
/** @returns {Promise<void>} 错误后重新读取。 */
async function reload() { if (!dirty.value || await confirm("放弃草稿并读取当前工作台？")) await sync(); }
/** @returns {void} 复制未完成的步骤草稿，不复用源状态或关联页面。 */
function copySteps() {
  if (selected.value) for (const step of selected.value.steps) steps.value.push({ title: step.title, done: false, key: ++key });
}
/** @returns {Promise<void>} 末尾添加空白草稿并定位输入框。 */
async function add() {
  if (steps.value.length >= 12) return;
  steps.value.push({ title: "", done: false, key: ++key });
  await nextTick();
  editor.value?.querySelectorAll(".progress__edit input:not([type])").item(steps.value.length - 1)?.focus();
}
/** @param {number} i 原序号。@param {number} by 偏移。@returns {void} 只调整草稿顺序。 */
function move(i, by) { steps.value.splice(i + by, 0, ...steps.value.splice(i, 1)); }
/** @param {number} i 步骤序号。@returns {Promise<void>} 仅在确认后移出草稿。 */
async function remove(i) {
  if (await confirm("从清单中移除步骤“" + steps.value[i].title + "”？保存步骤后生效。")) steps.value.splice(i, 1);
}
/** @param {object} command 已核对的操作。@param {string} message 成功反馈。@returns {Promise<void>} 按工作台版本写入，失败保留输入。 */
async function apply(command, message) {
  notice.value = "";
  if (await sync({ ...command, id: props.id })) notice.value = message;
}
/** @returns {Promise<void>} 保存当前有序步骤。 */
async function saveSteps() { await apply({ action: "steps", steps: draftSteps.value }, "步骤已保存"); }
/** @param {number} index 已保存的步骤位置。@returns {Promise<void>} 确认后原子移出步骤并创建独立事项。 */
async function promote(index) {
  if (!dirty.value && await confirm("将“" + steps.value[index].title + "”拆为独立待办，并移出原清单？")) {
    await apply({ action: "promoteStep", index }, "已拆为独立待办");
  }
}
/** @returns {Promise<void>} 新增或更正当前跟进。 */
async function saveFollow() { await apply({ action: "follow", ...follow.value }, "跟进已保存"); }
/** @returns {Promise<void>} 顺延跟进日并累计延期次数。 */
async function defer() { await apply({ action: "deferFollow", day: deferred.value }, "跟进已顺延"); }
/** @returns {Promise<void>} 确认后清除现有跟进，待办仍保留。 */
async function resolve() {
  if (await confirm("确认已解决并清除跟进说明与延期次数？待办仍保留。")) await apply({ action: "resolveFollow" }, "跟进已解决");
}
/** @returns {Promise<void>} 完成可结单的当前事项。 */
async function complete() { await apply({ action: "finish", enabled: true }, "事项已完成"); }
</script>

<style lang="scss" scoped>
.progress {
  max-height: 72dvh; overflow: auto; padding: 4px; overflow-wrap: anywhere; line-height: 1.6;
  fieldset { border: 0; padding: 0; min-width: 0; }
  h3, legend { color: var(--app-ink); font-size: 16px; font-weight: 600; }
  p, h3, details { margin: 8px 0; }
  button, input, select {
    min-width: 0; max-width: 100%; min-height: 36px; padding: 6px 8px; box-sizing: border-box;
    border: 1px solid var(--app-border); border-radius: var(--app-radius-sm);
    background: var(--app-surface); color: var(--app-ink); font: inherit;
  }
  label { display: grid; min-width: 0; gap: 4px; margin-block: 6px; }
  button, summary { cursor: pointer; }
  button[aria-pressed=true] { font-weight: 600; border-color: var(--el-color-primary); }
  button:disabled { cursor: default; opacity: .6; }
  [role=alert] { color: var(--el-color-danger); }
  [role=status] { font-weight: 600; }
}
.progress__bar { display: flex; flex-wrap: wrap; gap: 6px; align-items: end; margin-block: 8px; }
.progress__item { border-top: 1px solid var(--app-border); padding-top: 8px; }
.progress__edit { display: grid; grid-template-columns: 24px minmax(0, 1fr); gap: 6px; align-items: center; }
</style>
