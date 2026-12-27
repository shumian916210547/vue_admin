<template>
  <button type="button" class="header-action-icon" aria-label="搜索菜单" title="搜索菜单 Ctrl / ⌘ + K" @click="open">
    <el-icon><Search /></el-icon>
  </button>
  <el-dialog v-model="opened" title="搜索菜单" width="min(590px, 94vw)" append-to-body destroy-on-close @opened="focus" @closed="returnFocus">
    <div class="finder">
      <el-input ref="search" v-model="term" placeholder="输入菜单、模块或路径" clearable aria-label="检索授权菜单"
        maxlength="120" @keydown="navigate" />
      <div class="finder__filters">
        <select v-model="group" aria-label="限定菜单模块">
          <option value="">全部模块</option>
          <option v-for="name in groups" :key="name" :value="name">{{ name }}</option>
        </select>
        <select v-model="scope" aria-label="限定入口范围">
          <option value="">全部入口</option>
          <option value="pinned" :disabled="!state">仅固定</option>
          <option value="recent" :disabled="!state?.tracking">最近访问顺序</option>
          <option value="pending" :disabled="!state">有未完成待办</option>
        </select>
        <el-button size="small" :disabled="!term && !group && !scope" @click="clear">清除条件</el-button>
      </div>
      <div class="finder__meta">
        <span role="status">{{ results.length }} 个入口 · {{ results.length ? index + 1 : 0 }} · {{ results[index]?.name || "无结果" }}</span>
        <el-button size="small" :loading="busy" @click="sync()">刷新权限</el-button>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-if="!results.length">没有匹配的可用菜单，请调整条件或刷新权限。</p>
      <nav v-if="results.length > size" class="finder__meta" aria-label="菜单搜索分页">
        <el-button size="small" :disabled="!offset" @click="movePage(-1)">上一组</el-button>
        <span>第 {{ offset / size + 1 }} / {{ Math.ceil(results.length / size) }} 组</span>
        <el-button size="small" :disabled="offset + size >= results.length" @click="movePage(1)">下一组</el-button>
      </nav>
      <div ref="list" class="finder__list">
        <div v-for="(item, i) in visible" :key="item.id" class="finder__row" :class="{ 'is-current': index === offset + i }">
          <button type="button" class="finder__target" :aria-current="index === offset + i ? true : undefined" @click="go(item)">
            <strong>{{ item.name }}</strong>
            <small v-if="scope === 'pending'">{{ pending.get(item.id) }} 项未完成</small><small>{{ item.group }} · {{ item.path }}</small>
          </button>
          <template v-if="state">
            <el-button v-if="state.pins.includes(item.id) && state.pins[0] !== item.id" text size="small"
              :disabled="busy" @click="sync({ action: 'promote', page: item.id })">置顶</el-button>
            <el-button size="small" :disabled="busy" :aria-label="(state.pins.includes(item.id) ? '取消固定' : '固定') + item.name"
              @click="sync({ action: state.pins.includes(item.id) ? 'unpin' : 'pin', page: item.id })">
              {{ state.pins.includes(item.id) ? "取消固定" : "固定" }}
            </el-button>
          </template>
        </div>
      </div>
      <small>↑ ↓ 选择 · PageUp / PageDown 翻组 · Enter 打开 · Esc 关闭 · Ctrl / ⌘ + K 搜索</small>
    </div>
  </el-dialog>
</template>

<script setup>
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { Search } from "@element-plus/icons-vue";
import { Mixins } from "@/mixins";

const { toPage } = Mixins();
const { opened, state, busy, error, pages, pins, recent, sync } = inject("desk");
const search = ref();
const term = ref("");
const index = ref(0);
const list = ref();
let trigger;
const scope = ref(""), group = ref("");
const size = 8;
const groups = computed(() => [...new Set(pages.value.map(item => item.group).filter(Boolean))]);
const pending = computed(() => {
  const counts = new Map();
  for (const item of state.value?.tasks || []) {
    if (item.page && !item.done) counts.set(item.page, (counts.get(item.page) || 0) + 1);
  }
  return counts;
});
const candidates = computed(() => {
  const ids = new Set(pins.value.map(row => row.id));
  const sorted = scope.value === "pinned" ? pins.value : scope.value === "recent" ? recent.value :
    [...pins.value, ...pages.value.filter(page => !ids.has(page.id))];
  return sorted.filter(item => scope.value !== "pending" || pending.value.has(item.id))
    .map(item => ({ item, text: [item.name, item.group, item.path].join(" ").toLowerCase() }));
});
const results = computed(() => {
  const tokens = term.value.toLowerCase().split(/\s+/).filter(Boolean);
  return candidates.value.filter(row => (!group.value || row.item.group === group.value) &&
    tokens.every(token => row.text.includes(token))).map(row => row.item);
});
const offset = computed(() => Math.floor(index.value / size) * size);
const visible = computed(() => results.value.slice(offset.value, offset.value + size));

/** @returns {void} 只清除本次搜索，不写入偏好或访问记录。 */
function clear() {
  term.value = scope.value = group.value = "";
  index.value = 0;
  focus();
}

/** @returns {void} 展示搜索。打开时重新请求当前权限，不加载业务数据。 */
function open() { opened.value = true; }
/** @returns {void} 对话框过渡结束后聚焦搜索框。 */
function focus() { search.value?.focus(); }
/** @returns {void} Esc 或关闭后尽可能回到原入口。 */
function returnFocus() { if (trigger?.isConnected) trigger.focus(); }
/** @param {KeyboardEvent} event 浏览器按键。 @returns {void} 避免打断输入法、编辑框和其他对话框。 */
function shortcut(event) {
  if (event.isComposing || event.repeat || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey) ||
    event.key.toLowerCase() !== "k" || event.target?.closest?.("input,textarea,[contenteditable=true],[role=dialog]")) return;
  event.preventDefault();
  open();
}
/** @param {number} next 目标在全部命中项中的下标。@returns {Promise<void>} 跨组挂载后再定位，避免引用旧行。 */
async function locate(next) {
  index.value = next;
  await nextTick();
  list.value?.children[index.value - offset.value]?.scrollIntoView({ block: "nearest" });
}
/** @param {number} delta 翻组方向。@returns {void} 聚焦新组第一项并保留搜索输入。 */
function movePage(delta) {
  const next = offset.value + size * delta;
  if (next >= 0 && next < results.value.length) {
    void locate(next);
    focus();
  }
}
/** @param {KeyboardEvent} event 输入框原生按键。@returns {void} 仅接管有结果时的导航，保留输入法与修饰键。 */
function navigate(event) {
  const count = results.value.length;
  if (event.isComposing || event.keyCode === 229 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || !count) return;
  if (!["ArrowDown", "ArrowUp", "PageUp", "PageDown", "Enter"].includes(event.key)) return;
  event.preventDefault();
  if (event.key === "Enter") go(results.value[index.value]);
  else if (event.key.startsWith("Page")) movePage(event.key === "PageDown" ? 1 : -1);
  else void locate((index.value + (event.key === "ArrowDown" ? 1 : -1) + count) % count);
}
/** @param {object} item 当前允许的菜单项。 @returns {void} 使用已有页签导航，忽略失效入口。 */
function go(item) {
  if (!item || !results.value.includes(item) || !pages.value.includes(item)) return;
  opened.value = false;
  toPage(item.path, "chil" + item.id, item.name);
}
/** @param {boolean} value 搜索框是否显示。 @returns {Promise<void>} 重置临时查询并刷新授权。 */
async function initialize(value) {
  if (!value) return;
  trigger = document.activeElement;
  clear();
  await nextTick();
  focus();
  await sync();
}
watch(opened, initialize);
// 条件变动回到首项，只有权限重读或固定顺序变化时按同一入口标识保持选择。
watch([results, term, group, scope], ([rows, ...query], [previous, ...old]) => {
  if (!opened.value) return;
  const same = old.every((value, at) => query[at] === value);
  const key = same ? previous?.[index.value]?.id : null;
  const next = rows.findIndex(item => item.id === key);
  void locate(Math.max(0, next));
});
onMounted(() => window.addEventListener("keydown", shortcut));
onUnmounted(() => window.removeEventListener("keydown", shortcut));
</script>

<style scoped lang="scss">
.finder { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; min-width: 0; overflow-wrap: anywhere; }
.finder__filters {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  select {
    min-width: 0;
    max-width: 100%;
    min-height: 32px;
    flex: 1 1 118px;
    color: var(--app-ink);
    background: var(--app-surface);
    border: 1px solid var(--app-border);
    border-radius: var(--app-radius-xs);
  }
}
.finder__meta, .finder__row { display: flex; align-items: center; gap: 4px; justify-content: space-between; min-width: 0; }
.finder__row { border-radius: var(--app-radius); padding: 6px 8px; border: 1px solid transparent; }
.finder__list { max-height: min(42dvh, 390px); overflow: auto; }
.finder__row.is-current, .finder__row:focus-within { border-color: var(--el-color-primary); background: var(--el-color-primary-light-9); }
.finder__target { flex: 1; color: var(--app-ink); background: none; border: 0; text-align: left; cursor: pointer; min-width: 0; overflow-wrap: anywhere; padding: 8px 4px; }
.finder small { display: block; color: var(--app-muted); margin-top: 4px; }
.finder__row :deep(.el-button + .el-button) { margin-left: 0; }
</style>
