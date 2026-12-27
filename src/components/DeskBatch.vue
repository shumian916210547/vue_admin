<template>
  <el-dialog :model-value="true" width="min(560px,94vw)" title="批量整理待办" append-to-body
    :close-on-click-modal="false" :show-close="!busy" :close-on-press-escape="!busy" @close="emit('close')">
    <section class="task-batch">
      <template v-if="blocked || !state || state.revision !== version">
        <p role="alert">{{ error || "工作台已变化或结果未确认，请重读并核对后再操作。" }}</p>
        <el-button size="small" :loading="busy" @click="reload">重新读取并退出</el-button>
      </template>
      <template v-else>
        <p>当前匹配 {{ items.length }} 项，含其他段。只处理手动勾选的事项，每次最多 20 项。</p>
        <div class="task-batch__fields">
          <label>操作<select aria-label="批量动作" v-model="operation" :disabled="preview">
            <template v-if="completed">
              <option value="reopen">重新打开</option>
              <option value="removeDone">永久删除所选已办</option>
            </template>
            <template v-else>
              <option value="priority">变更优先级</option><option value="route">更换关联页面</option>
              <option value="unschedule">退回待排期</option><option value="estimate">统一预计用时</option>
            </template>
          </select></label>
          <label v-if="operation === 'priority'">优先级<select aria-label="批量优先级" v-model="priority" :disabled="preview">
            <option value="high">重要</option><option value="normal">普通</option>
          </select></label>
          <label v-if="operation === 'route'">目标页面<select aria-label="批量关联页面" v-model="page" :disabled="preview">
            <option value="">选择目标</option><option value="none">解除关联</option>
            <option v-for="item in pages" :key="item.id" :value="'id:' + item.id">{{ item.group }} / {{ item.name }}</option>
          </select></label>
          <label v-if="operation === 'estimate'">每项预计分钟<input type="number" min="1" max="1440" step="1"
            aria-label="每项预计分钟" v-model.number="minutes" :disabled="preview" /></label>
        </div>
        <p v-if="operation === 'estimate'">每项 1 至 1440 分钟，覆盖原预计值，保留实耗。请另行核对排期容量。</p>
        <p v-if="operation === 'route'">只调整个人快捷关联，不移动业务数据或授予权限。</p>
        <p v-if="operation === 'removeDone'" role="alert">永久删除后，所选事项及其工时记录无法在工作台恢复。</p>
        <p role="status">{{ preview ? "提交前复核" : "选择事项" }} · 已选 {{ picked.length }} 项</p>
        <p v-if="warning" role="alert">{{ warning }}</p>
        <div class="task-batch__items" ref="list" tabindex="0" aria-label="批量明细">
          <label v-for="row in preview ? chosen : items" :key="row.id">
            <input v-if="!preview" type="checkbox" :aria-label="'选取' + row.title" :value="row.id" v-model="picked"
              :disabled="picked.length >= 20 && !picked.includes(row.id)" />
            <span><strong>{{ row.title }}</strong> · {{ row.due || "未排期" }} · {{ menu(row.page) }}
              <small v-if="preview">{{ change(row) }}</small>
            </span>
          </label>
        </div>
        <div class="task-batch__footer">
          <el-button size="small" :disabled="busy" @click="preview ? stage(false) : emit('close')">{{ preview ? "返回调整" : "取消" }}</el-button>
          <el-button v-if="!preview" size="small" type="primary" :disabled="!chosen.length || !!warning" @click="stage(true)">预览更改</el-button>
          <el-button v-else size="small" :type="operation === 'removeDone' ? 'danger' : 'primary'" :loading="busy"
            :disabled="!!warning" @click="submit">{{ operation === "removeDone" ? "确认永久删除" : "应用所选更改" }}</el-button>
        </div>
      </template>
    </section>
  </el-dialog>
</template>

<script setup>
import { computed, inject, nextTick, ref } from "vue";

const emit = defineEmits(["close", "applied"]);
const props = defineProps({ items: { type: Array, required: true }, completed: Boolean });
const { state, byId, busy, error, sync, pages } = inject("desk");
const version = state.value?.revision;
const operation = ref(props.completed ? "reopen" : "priority");
const page = ref(""), priority = ref("high"), minutes = ref("");
const picked = ref([]), preview = ref(false), blocked = ref(false), list = ref(null);
const chosen = computed(() => props.items.filter(row => picked.value.includes(row.id)));
const value = computed(() => {
  if (operation.value === "estimate") return minutes.value;
  if (operation.value === "priority") return priority.value;
  if (operation.value === "route" && page.value.startsWith("id:")) return page.value.slice(3);
  return null;
});
const warning = computed(() => {
  if (chosen.value.length !== picked.value.length) return "匹配范围已改变，请退出重新选择。";
  const op = operation.value, val = value.value;
  if (op === "route" && (!page.value || (val && !byId.value.has(val)))) return "请选择可用页面或解除关联。";
  if (op === "estimate" && (!Number.isInteger(val) || val < 1 || val > 1440)) return "请输入有效分钟数。";
  const key = { route: "page", priority: "priority", unschedule: "due", estimate: "estimate" }[op];
  if (key && chosen.value.some(item => item[key] === (op === "unschedule" ? "" : val))) return "请选择需要修改的事项，移除没有变化的项。";
  return "";
});
/** @param {string | null} id 本人任务的页面键。@returns {string} 仅展示仍可用的页面名称，隐藏标识。 */
function menu(id) {
  if (!id) return "未关联";
  const target = byId.value.get(id);
  return target ? target.group + " / " + target.name : "不可用";
}
/** @param {object} row 选中的本人事项。@returns {string} 说明当前值和提交后的值，不改变业务数据。 */
function change(row) {
  switch (operation.value) {
    case "route": return menu(row.page) + " → " + menu(value.value);
    case "priority": return row.priority === "high" ? "重要 → 普通" : "普通 → 重要";
    case "estimate": return "预计 " + (row.estimate ?? "未填") + " → " + value.value + " 分钟";
    case "unschedule": return row.due + " → 未排期";
    case "reopen": return "已完成 → 未完成";
    default: return "永久删除";
  }
}
/** @param {boolean} enabled 是否进入核对步骤。@returns {Promise<void>} 切换时回到清单首项并恢复键盘焦点。 */
async function stage(enabled) {
  preview.value = enabled;
  await nextTick();
  list.value?.scrollTo(0, 0);
  list.value?.focus();
}
/** @returns {Promise<void>} 仅重新读取，失败也不自动重放原写入。 */
async function reload() {
  await sync();
  emit("close");
}
/** @returns {Promise<void>} 复核快照和完整选择，失败后锁定本次批次直到重读或退出。 */
async function submit() {
  if (!preview.value || busy.value || blocked.value || version !== state.value?.revision || warning.value || !chosen.value.length) return;
  const count = chosen.value.length;
  if (await sync({ action: "taskBatch", operation: operation.value, value: value.value, selected: [...picked.value] })) {
    emit("applied", count);
  } else blocked.value = true;
}
</script>

<style lang="scss" scoped>
.task-batch { overflow-wrap: anywhere; font-size: 14px; line-height: 1.5; }
.task-batch__fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
  gap: 8px;
  label { min-width: 0; }
  select, input {
    display: block;
    min-height: 34px;
    margin-top: 4px;
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
    border: 1px solid var(--app-border);
    border-radius: var(--app-radius-xs);
    background: var(--app-surface);
    color: var(--app-ink);
  }
}
.task-batch__items {
  max-height: 35vh;
  overflow: auto;
  label { display: flex; align-items: flex-start; gap: 8px; padding-block: 8px; border-bottom: 1px solid var(--app-border-soft); }
  small { display: block; color: var(--el-color-primary); }
}
.task-batch__footer { display: flex; flex-wrap: wrap; gap: 6px; justify-content: flex-end; padding-top: 14px; }
.task-batch [role="alert"] { color: var(--el-color-danger); }
</style>
