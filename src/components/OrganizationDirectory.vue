<template>
  <section class="catalog" aria-label="组织目录">
    <input type="search" v-model="term" maxlength="100" aria-label="查找组织名称或编码" placeholder="查找组织名称或编码" />
    <div class="catalog__controls">
      <select v-model="kind" aria-label="组织类型筛选">
        <option value="">全部类型</option>
        <option v-for="item in types" :key="item.value" :value="item.value">{{ item.label }}</option>
      </select>
      <select v-model="scope" aria-label="组织检查">
        <option value="">全部状态</option>
        <option value="inactive">本节点停用</option>
        <option value="inherited">自身启用但上级停用</option>
        <option value="noCode">缺少编码</option>
        <option value="duplicates">同名待辨</option>
      </select>
      <button type="button" @click="reset">重置目录</button>
    </div>
    <div v-if="selectedItem" class="catalog__path">
      <span>当前路径</span>
      <button type="button" v-for="item in chain(selectedItem)" :key="item.objectId"
        :disabled="selected === item.objectId" @click="emit('choose', item.objectId)">{{ item.name }}{{ item.isActive ? "" : "（停用）" }}</button>
      <button type="button" :disabled="!children.has(selected)" @click="within = selected">仅此分支</button>
    </div>
    <div v-if="within" class="catalog__controls">
      <span>限于 {{ index.get(within)?.name }} 及下级</span>
      <button type="button" @click="within = ''">退出分支</button>
    </div>
    <nav class="catalog__controls" aria-label="组织目录分页">
      <span role="status">共 {{ matches.length }} 项 · {{ page }} / {{ pages }}</span>
      <button type="button" :disabled="page === 1" @click="page--">上一页</button>
      <button type="button" :disabled="page === pages" @click="page++">下一页</button>
    </nav>
    <p v-if="selected && !visible.some(item => item.objectId === selected)">当前操作对象不在本页，请先核对详情标题。</p>
    <div class="catalog__list app-scrollbar" ref="list">
      <p v-if="!matches.length">没有匹配的组织，请调整条件。</p>
      <button v-for="item in visible" :key="item.objectId" type="button" :aria-pressed="item.objectId === selected"
        @click="emit('choose', item.objectId)">
        <strong>{{ item.name }} · {{ item.code || "缺少编码" }}</strong>
        <small>{{ pathLabel(item) }} · {{ item.isActive ? '启用' : '停用' }} · 直属 {{ children.get(item.objectId)?.length || 0 }}</small>
      </button>
    </div>
  </section>
</template>

<script setup>
import { computed, ref, watch } from "vue";

const props = defineProps({ records: Array, selected: String, types: Array });
const emit = defineEmits(["choose"]);
const term = ref("");
const kind = ref("");
const scope = ref("");
const within = ref("");
const page = ref(1);
const list = ref(null);
const size = 12;
const index = computed(() => new Map(props.records.map(record => [record.objectId, record])));
const selectedItem = computed(() => index.value.get(props.selected));
const children = computed(() => {
  const groups = new Map();
  for (const item of props.records) {
    if (!item.parentId) continue;
    if (!groups.has(item.parentId)) groups.set(item.parentId, []);
    groups.get(item.parentId).push(item);
  }
  return groups;
});

/**
 * @param {object[]} roots 当前企业范围内的起点。
 * @returns {Set<string>} 遍历已加载的下级，含起点。遇环不重复访问，不做数据权限推断。
 */
function collect(roots) {
  const stack = [...roots];
  const seen = new Set();
  while (stack.length) {
    const node = stack.pop();
    if (!node || seen.has(node.objectId)) continue;
    seen.add(node.objectId);
    stack.push(...(children.value.get(node.objectId) || []));
  }
  return seen;
}

/**
 * @param {object} item 目录内组织。
 * @returns {object[]} 从已知最高层到目标的路径。孤立或历史成环时停止向上，无额外查询。
 */
function chain(item) {
  const visited = new Set();
  const result = [];
  for (let row = item; row && !visited.has(row.objectId); row = index.value.get(row.parentId)) {
    visited.add(row.objectId);
    result.push(row);
  }
  return result.reverse();
}

/**
 * @param {object} item 当前行。
 * @returns {string} 上级路径及异常提示，避免同名且不同上级的组织难以辨认。
 */
function pathLabel(item) {
  const rows = chain(item);
  const labels = rows.slice(0, -1).map(row => row.name);
  if (rows[0]?.parentId) labels.unshift("路径不完整");
  return labels.join(" / ") || "根组织";
}

const inactive = computed(() => collect(props.records.filter(item => !item.isActive)));
const names = computed(() => {
  const counts = new Map();
  for (const item of props.records) counts.set(item.name, (counts.get(item.name) || 0) + 1);
  return counts;
});
const matches = computed(() => {
  const allowed = within.value ? collect([index.value.get(within.value)]) : null;
  const keyword = term.value.trim().toLowerCase();
  return props.records.filter(item => {
    if (allowed && !allowed.has(item.objectId) || kind.value && item.type !== kind.value) return false;
    if (!item.name.toLowerCase().includes(keyword) && !(item.code || "").toLowerCase().includes(keyword)) return false;
    if (scope.value === "inactive") return !item.isActive;
    if (scope.value === "inherited") return item.isActive && inactive.value.has(item.objectId);
    if (scope.value === "duplicates") return names.value.get(item.name) > 1;
    if (scope.value === "noCode") return !item.code;
    return true;
  });
});
const pages = computed(() => Math.max(1, Math.ceil(matches.value.length / size)));
const visible = computed(() => matches.value.slice((page.value - 1) * size, page.value * size));
watch([term, kind, scope, within], () => { page.value = 1; });
watch(() => props.records, () => {
  if (within.value && !index.value.has(within.value)) within.value = "";
  page.value = Math.min(page.value, pages.value);
});
watch(visible, () => { if (list.value) list.value.scrollTop = 0; });

/** @returns {void} 仅清除本页检索和分支，不改变选择及授权。 */
function reset() {
  term.value = kind.value = scope.value = within.value = "";
  page.value = 1;
}
defineExpose({ reset });
</script>

<style lang="scss" scoped>
.catalog {
  display: flex;
  flex-direction: column;
  min-height: 0;
  gap: 8px;
  overflow-wrap: anywhere;
  font-size: 13px;
  p { margin: 0; }
  input, select, button {
    font: inherit;
    padding: 6px 8px;
    min-width: 0;
    max-width: 100%;
    min-height: 34px;
    background: var(--app-surface);
    color: var(--app-ink);
    border: 1px solid var(--app-border-soft);
    border-radius: var(--app-radius-sm);
    &:focus-visible { outline: 2px solid var(--app-primary); outline-offset: -2px; }
  }
  button { cursor: pointer; overflow-wrap: anywhere; }
  button:disabled { cursor: default; opacity: .65; }
  &__controls, &__path { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  &__path { max-height: 96px; overflow: auto; }
  &__list {
    overflow: auto;
    min-height: 130px;
    max-height: 48vh;
    button {
      display: block;
      margin-bottom: 6px;
      text-align: left;
      width: 100%;
      line-height: 1.5;
      small { display: block; font-size: 12px; }
      &[aria-pressed="true"] { border-color: var(--app-primary); background: rgba(var(--app-primary-rgb), .1); }
    }
  }
}
</style>
