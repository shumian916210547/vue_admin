<template>
  <section ref="root" class="cards" aria-label="业务卡片">
    <p v-if="!rows.length" role="status">本页没有匹配记录，请调整查询条件。</p>
    <template v-else>
      <details class="cards__tools">
        <summary>本页查找与小计{{ active ? "（已应用）" : "" }}</summary>
        <p>仅处理本页可见列，翻页或重新查询后清空。导出仍按原查询范围。</p>
        <div class="cards__controls">
          <label>重点列
            <select v-model="key">
              <option value="">全部可查列</option>
              <option v-for="col in columnsToRead" :key="col.key" :value="col.key">{{ col.title }}</option>
            </select>
          </label>
          <label>本页关键词<input v-model="keyword" type="search" :disabled="missing || !columnsToRead.length"
            placeholder="文字、数值、是、否或日期" maxlength="100" /></label>
          <label v-if="focus"><input v-model="missing" type="checkbox" /> 只看重点列未填写</label>
          <label v-if="numeric">组内顺序
            <select v-model="order">
              <option value="">保留原序</option><option value="asc">从小到大</option><option value="desc">从大到小</option>
            </select>
          </label>
          <label>跳到本页原行<input v-model="line" type="number" min="1" :max="rows.length" step="1" placeholder="行号"
            @keydown.enter.prevent="jump" /></label>
          <button type="button" :disabled="!target" @click="jump">定位卡片</button>
        </div>
        <p v-if="line !== '' && !target" role="status">请输入本页匹配范围内的原行号。</p>
        <p v-if="numeric">小计仅含匹配行的有效数值。缺量排在最后，切换重点列可恢复原序。</p>
      </details>
      <div class="cards__controls">
        <p role="status">仅整理本页 {{ rows.length }} 行{{ layout.group ? " · " + sections.length + " 组" : "" }}{{ active ? " · 匹配 " + matched.length + " 行" : "" }}</p>
        <button v-if="active" type="button" @click="reset">恢复全部卡片</button>
        <template v-if="layout.group && sections.length > 1">
          <button type="button" :disabled="collapsed.size === sections.length" @click="fold">收起各组</button>
          <button type="button" :disabled="!collapsed.size" @click="collapsed.clear()">展开各组</button>
        </template>
      </div>
      <p v-if="!matched.length">当前页没有符合条件的卡片。试试更换重点列或清空关键词。</p>
      <section v-for="section in sections" :key="section.id" class="cards__section">
        <button v-if="layout.group" type="button" class="cards__toggle" :aria-expanded="!collapsed.has(section.id)"
          @click="toggle(section.id)">{{ collapsed.has(section.id) ? "展开" : "收起" }} · {{ section.title }} · {{ section.items.length }} 条</button>
        <p v-if="numeric" class="cards__sum">{{ focus.title }}小计 {{ section.sum }} · 有效 {{ section.count }}/{{ section.items.length }}</p>
        <div v-if="!collapsed.has(section.id)" class="cards__list">
          <article v-for="{ row, index } in section.items" :key="row.objectId" tabindex="0" :data-line="index + 1"
            :aria-label="'本页第 ' + (index + 1) + ' 行'" @keydown.self="navigate">
            <small>本页第 {{ index + 1 }} 行</small>
            <dl>
              <template v-for="col in primary" :key="col.key">
                <dt>{{ col.title }}</dt><dd><CommonFields :record="row" :fields="fields" :column="col" /></dd>
              </template>
            </dl>
            <details v-if="secondary.length" :open="expanded.has(row)" @toggle="detail($event, row)">
              <summary>其余 {{ secondary.length }} 列</summary>
              <dl v-if="expanded.has(row)">
                <template v-for="col in secondary" :key="col.key">
                  <dt>{{ col.title }}</dt><dd><CommonFields :record="row" :fields="fields" :column="col" /></dd>
                </template>
              </dl>
            </details>
            <slot name="actions" :row="row" />
            <button v-if="matched.length > 4" class="cards__back" type="button" @click="back">回到本页查找</button>
          </article>
        </div>
      </section>
      <p>聚焦卡片后可用上下方向键逐条移动，Home 和 End 跳到本页首尾。</p>
    </template>
  </section>
</template>

<script setup>
import { computed, nextTick, ref, watch } from "vue";
import { groupCards, readable, selectCards } from "@/utils/cardReading.mjs";
import { data_dict } from "@/utils/dataDict";
import CommonFields from "@/components/CommonFields.vue";

const props = defineProps({ columns: Array, fields: Object, rows: Array, layout: Object });
const collapsed = ref(new Set());
const root = ref(null);
const expanded = ref(new Set());
const key = ref("");
const keyword = ref("");
const line = ref("");
const missing = ref(false);
const order = ref("");
const columnsToRead = computed(() => readable(props.columns, props.fields));
const focus = computed(() => columnsToRead.value.find(col => col.key === key.value));
const numeric = computed(() => focus.value && props.fields[focus.value.key]?.type === "Number");
const active = computed(() => Boolean(focus.value || keyword.value.trim()));
// 重点列移到首屏最前，不修改个人视图，也不重复显示同一列。
const display = computed(() => focus.value ? [focus.value, ...props.columns.filter(col => col.key !== key.value)] : props.columns);
const primary = computed(() => display.value.slice(0, props.layout.brief || display.value.length));
const secondary = computed(() => props.layout.brief ? display.value.slice(props.layout.brief) : []);
const entries = computed(() => props.rows.map((row, index) => ({ row, index })));
const matched = computed(() => selectCards(entries.value, {
  columns: columnsToRead.value, focus: focus.value, keyword: keyword.value, missing: missing.value,
}, (col, row) => data_dict(col, row, props.fields)));
const sections = computed(() => groupCards(matched.value, props.layout.group, numeric.value ? key.value : "", order.value));
const target = computed(() => sections.value.find(section => section.items.some(item => item.index + 1 === line.value)));
/** @returns {void} 放弃当前页阅读条件，原查询与导出不变。 */
function reset() {
  key.value = keyword.value = order.value = line.value = "";
  missing.value = false;
  collapsed.value.clear();
}
watch([() => props.rows, () => props.layout, () => props.columns], reset);
watch(key, () => { missing.value = false; order.value = ""; });
watch(missing, value => { if (value) keyword.value = ""; });
watch(sections, () => collapsed.value.clear());
watch(entries, () => expanded.value.clear());
/** @param {Event} event 原生折叠事件。 @param {object} row 当前记录。 @returns {void} 仅在展开时挂载次要列。 */
function detail(event, row) {
  if (event.currentTarget.open) expanded.value.add(row);
  else expanded.value.delete(row);
}
/** @returns {void} 在本地一次收起全部组。 */
function fold() {
  collapsed.value = new Set(sections.value.map(section => section.id));
}
/** @returns {Promise<void>} 按原行号展开对应组并将键盘焦点交给该卡片，不改变排序。 */
async function jump() {
  if (!target.value) return;
  collapsed.value.delete(target.value.id);
  await nextTick();
  root.value?.querySelector('article[data-line="' + line.value + '"]')?.focus();
}
/** @returns {void} 长列表阅读后回到当前查找入口。 */
function back() {
  root.value?.querySelector(".cards__tools summary")?.focus();
}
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
.cards__section, .cards__tools, .cards__controls > * { min-width: 0; }
.cards__sum { padding-block: 4px; font-weight: 600; }
.cards__controls { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding-block: 4px; }
.cards__controls label { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; max-width: 100%; }
.cards__controls :is(button,input:not([type="checkbox"]),select), .cards__back {
  background: var(--app-surface); color: var(--app-ink); min-height: 36px; min-width: 0;
  max-width: 100%; border: 1px solid var(--app-border); border-radius: var(--app-radius-sm); padding: 4px 8px;
}
.cards__controls button, .cards__back { cursor: pointer; }
.cards__controls :disabled { opacity: .6; cursor: default; }
.cards__toggle { width: 100%; margin: 0 0 6px; padding: 8px; cursor: pointer; text-align: left; background: var(--app-surface-muted); border: 1px solid var(--app-border); border-radius: var(--app-radius-sm); color: var(--app-ink); }
.cards__list { display: grid; gap: 8px; grid-template-columns: repeat(auto-fill,minmax(min(280px,100%),1fr)); align-items: start; }
.cards article { display: grid; min-width: 0; gap: 8px; padding: 10px; border: 1px solid var(--app-border); border-radius: var(--app-radius); }
.cards :is(article,summary,button,select,input):focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 1px; }
.cards dl { display: grid; grid-template-columns: minmax(0,28%) minmax(0,1fr); gap: 4px 8px; margin: 0; line-height: 1.5; }
.cards dd { margin: 0; color: var(--app-ink); }
.cards summary { color: var(--el-color-primary); cursor: pointer; padding-block: 4px; }
.cards :deep(.common-table__row-actions) { flex-wrap: wrap; min-width: 0; }
</style>
