<template>
  <button type="button" class="header-action-icon" aria-label="搜索菜单" title="搜索菜单 Ctrl / ⌘ + K" @click="open">
    <el-icon><Search /></el-icon>
  </button>
  <el-dialog v-model="opened" title="搜索菜单" width="min(590px, 94vw)" append-to-body destroy-on-close @opened="focus" @closed="returnFocus">
    <div class="finder">
      <el-input ref="search" v-model="term" placeholder="输入菜单、模块或路径" clearable aria-label="检索授权菜单"
        @keydown.down.prevent="step(1)" @keydown.up.prevent="step(-1)" @keydown.enter.prevent="choose" />
      <div class="finder__meta">
        <span aria-live="polite">{{ results.length }} 个入口 · {{ results[index]?.name || "无结果" }}</span>
        <el-button size="small" :loading="busy" @click="sync()">刷新权限</el-button>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-if="!results.length">没有匹配的可用菜单，请尝试模块名或清空搜索。</p>
      <div ref="list" class="finder__list">
        <div v-for="(item, i) in results" :key="item.id" class="finder__row" :class="{ 'is-current': index === i }">
          <button type="button" class="finder__target" @click="go(item)">
            <strong>{{ item.name }}</strong><small>{{ item.group }} · {{ item.path }}</small>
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
      <small>↑ ↓ 选择 · Enter 打开 · Esc 关闭 · Ctrl / ⌘ + K 搜索</small>
    </div>
  </el-dialog>
</template>

<script setup>
import { computed, inject, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { Search } from "@element-plus/icons-vue";
import { Mixins } from "@/mixins";

const { toPage } = Mixins();
const { opened, state, busy, error, pages, pins, sync } = inject("desk");
const search = ref();
const term = ref("");
const index = ref(0);
const list = ref();
let trigger;
const results = computed(() => {
  const tokens = term.value.toLowerCase().split(/\s+/).filter(Boolean);
  const sorted = [...pins.value, ...pages.value.filter((page) => !pins.value.includes(page))];
  return sorted.filter((item) => tokens.every((token) => [item.name, item.group, item.path].join(" ").toLowerCase().includes(token)));
});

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
/** @param {number} delta 上下键方向。 @returns {void} 循环选择并滚动到可见范围。 */
function step(delta) {
  const count = results.value.length;
  if (!count) return;
  index.value = (index.value + delta + count) % count;
  list.value?.children[index.value]?.scrollIntoView({ block: "nearest" });
}
/** @param {object} item 当前允许的菜单项。 @returns {void} 使用已有页签导航，忽略失效入口。 */
function go(item) {
  if (!item || !pages.value.includes(item)) return;
  opened.value = false;
  toPage(item.path, "chil" + item.id, item.name);
}
/** @param {KeyboardEvent} event 原生确认键。 @returns {void} 非输入法合成时打开当前项。 */
function choose(event) { if (!event.isComposing) go(results.value[index.value]); }
/** @param {boolean} value 搜索框是否显示。 @returns {Promise<void>} 重置临时查询并刷新授权。 */
async function initialize(value) {
  if (!value) return;
  trigger = document.activeElement;
  term.value = "";
  index.value = 0;
  await nextTick();
  focus();
  await sync();
}
watch(opened, initialize);
watch(results, () => { index.value = 0; if (list.value) list.value.scrollTop = 0; });
onMounted(() => window.addEventListener("keydown", shortcut));
onUnmounted(() => window.removeEventListener("keydown", shortcut));
</script>

<style scoped lang="scss">
.finder { display: grid; gap: 10px; min-width: 0; }
.finder__meta, .finder__row { display: flex; align-items: center; gap: 4px; justify-content: space-between; min-width: 0; }
.finder__row { border-radius: var(--app-radius); padding: 6px 8px; border: 1px solid transparent; }
.finder__list { max-height: 48dvh; overflow: auto; }
.finder__row.is-current, .finder__row:focus-within { border-color: var(--el-color-primary); background: var(--el-color-primary-light-9); }
.finder__target { flex: 1; color: var(--app-ink); background: none; border: 0; text-align: left; cursor: pointer; min-width: 0; overflow-wrap: anywhere; padding: 8px 4px; }
.finder small { display: block; color: var(--app-muted); margin-top: 4px; }
.finder__row :deep(.el-button + .el-button) { margin-left: 0; }
</style>
