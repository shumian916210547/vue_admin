<template>
  <section class="cards" aria-label="业务卡片">
    <p v-if="!rows.length" role="status">本页没有匹配记录，请调整查询条件。</p>
    <template v-else>
      <p v-if="layout.group" role="status">仅整理本页 {{ rows.length }} 行 · {{ sections.length }} 组</p>
      <section v-for="section in sections" :key="section.id" class="cards__section">
        <button v-if="layout.group" type="button" class="cards__toggle" :aria-expanded="!collapsed.has(section.id)"
          @click="toggle(section.id)">{{ collapsed.has(section.id) ? "展开" : "收起" }} · {{ section.title }} · {{ section.items.length }} 条</button>
        <div v-if="!collapsed.has(section.id)" class="cards__list">
          <article v-for="{ row, index } in section.items" :key="row.objectId" tabindex="0"
            :aria-label="'本页第 ' + (index + 1) + ' 行'" @keydown.self="navigate">
            <dl>
              <template v-for="col in primary" :key="col.key">
                <dt>{{ col.title }}</dt><dd><CommonFields :record="row" :fields="fields" :column="col" /></dd>
              </template>
            </dl>
            <details v-if="secondary.length">
              <summary>其余 {{ secondary.length }} 列</summary>
              <dl>
                <template v-for="col in secondary" :key="col.key">
                  <dt>{{ col.title }}</dt><dd><CommonFields :record="row" :fields="fields" :column="col" /></dd>
                </template>
              </dl>
            </details>
            <slot name="actions" :row="row" />
          </article>
        </div>
      </section>
      <p>聚焦卡片后可用上下方向键逐条移动，Home 和 End 跳到本页首尾。</p>
    </template>
  </section>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import CommonFields from "@/components/CommonFields.vue";

const props = defineProps({ columns: Array, fields: Object, rows: Array, layout: Object });
const collapsed = ref(new Set());
const primary = computed(() => props.columns.slice(0, props.layout.brief || props.columns.length));
const secondary = computed(() => props.layout.brief ? props.columns.slice(props.layout.brief) : []);
/** 本页内按标量原值分组，保留原顺序。展示时区分空、否及同名字符串。 */
const sections = computed(() => {
  const sections = new Map();
  const key = props.layout.group;
  props.rows.forEach((row, index) => {
    const label = key ? row[key] ?? null : null;
    const title = label === null ? "未填写" : typeof label === "boolean" ? (label ? "是" : "否") : JSON.stringify(label);
    if (!sections.has(label)) sections.set(label, { id: sections.size, title, items: [] });
    sections.get(label).items.push({ row, index });
  });
  return [...sections.values()];
});
/** 新查询、更改布局后恢复所有分组，避免误以为没有记录。 */
watch(sections, () => collapsed.value.clear());
/** @param {number} id 本页分组序号。 @returns {void} 仅收起当前分组，不改变导出范围。 */
function toggle(id) {
  if (collapsed.value.has(id)) collapsed.value.delete(id);
  else collapsed.value.add(id);
}
/** @param {KeyboardEvent} event 仅处理卡片本身的方向键，不截获子控件。 @returns {void} 按当前可见顺序移动焦点。 */
function navigate(event) {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const cards = [...event.currentTarget.closest(".cards").querySelectorAll("article[tabindex]")];
  const index = cards.indexOf(event.currentTarget);
  const target = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: cards.length - 1 }[event.key];
  if (!Number.isInteger(target)) return;
  event.preventDefault();
  cards[target]?.focus();
}
</script>

<style lang="scss" scoped>
.cards { display: grid; min-width: 0; gap: 8px; padding: 4px; overflow-wrap: anywhere; }
.cards p, .cards :deep(dd p) { margin: 0; }
.cards__section { min-width: 0; }
.cards__toggle { width: 100%; margin: 0 0 6px; padding: 8px; cursor: pointer; text-align: left; background: var(--app-surface-muted); border: 1px solid var(--app-border); border-radius: var(--app-radius-sm); color: var(--app-ink); }
.cards__list { display: grid; gap: 8px; grid-template-columns: repeat(auto-fill,minmax(min(280px,100%),1fr)); align-items: start; }
.cards article { display: grid; min-width: 0; gap: 8px; padding: 10px; border: 1px solid var(--app-border); border-radius: var(--app-radius); }
.cards :is(article,summary,button):focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 1px; }
.cards dl { display: grid; grid-template-columns: minmax(0,28%) minmax(0,1fr); gap: 4px 8px; margin: 0; line-height: 1.5; }
.cards dd { margin: 0; color: var(--app-ink); }
.cards summary { color: var(--el-color-primary); cursor: pointer; padding-block: 4px; }
.cards :deep(.common-table__row-actions) { flex-wrap: wrap; min-width: 0; }
</style>
