<template>
  <el-button size="small" :disabled="busy" @click="open">检索助手{{ dirty ? " · 待应用" : "" }}</el-button>
  <el-dialog v-model="opened" title="检索助手" width="min(560px,94vw)" append-to-body destroy-on-close>
    <section class="trail">
      <p role="status">{{ dirty ? "有未查询的输入。当前表格和导出仍按已应用的条件。" : "当前输入与查询结果一致。" }}</p>
      <div class="trail__line">
        <strong>已应用 · {{ query.total }} 条</strong>
        <el-button v-if="dirty" size="small" @click="use(active)">撤销未查询的输入</el-button>
      </div>
      <div v-for="key in Object.keys(active.where)" :key="key" class="trail__line">
        <span>{{ describe(key, active) }}</span>
        <el-button size="small" :aria-label="'移除条件' + title(key)" @click="remove(key)">移到草稿并移除此项</el-button>
      </div>
      <p v-if="!Object.keys(active.where).length">没有生效的筛选</p>
      <p>{{ orderText(active) }}</p>
      <template v-if="choices.length">
        <strong>用本页的值继续筛选</strong>
        <div class="trail__line">
          <select v-model="column" aria-label="取值字段" @change="selected = -1">
            <option value="">选择可筛选的可见列</option>
            <option v-for="key in choices" :key="key" :value="key">{{ title(key) }}</option>
          </select>
          <select v-model="selected" :disabled="!column" aria-label="本页取值">
            <option :value="-1">选择一个值</option>
            <option v-for="(v, index) in options" :key="index" :value="index">{{ label(v) }}</option>
          </select>
          <el-button size="small" :disabled="selected < 0 || !column" @click="narrow">带入精确值</el-button>
        </div>
      </template>
      <div class="trail__line">
        <strong>最近查询</strong>
        <el-button size="small" :disabled="!history.length" @click="history = []">清除历史</el-button>
      </div>
      <p>本页内最多保留 8 组条件。重查会替换草稿并按当前权限请求数据，沿用当前列布局。</p>
      <article v-for="(item, index) in history" :key="index">
        <div v-for="key in Object.keys(item.where)" :key="key">{{ describe(key, item) }}</div>
        <div class="trail__line">
          <span>{{ orderText(item) }} · 第 {{ item.pageNum }} 页</span>
          <el-button size="small" :disabled="!sortable(item) || busy" @click="use(item)">载入草稿</el-button>
          <el-button size="small" :disabled="busy || !sortable(item)" @click="use(item, true)">重新查询</el-button>
        </div>
        <p v-if="!sortable(item)">排序列已隐藏，请先恢复列。</p>
      </article>
      <p v-if="!history.length">暂无查询历史</p>
    </section>
  </el-dialog>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { deepClone } from "@/utils/utils";
import { checkpoint, identity, remember } from "@/utils/lookup";

const props = defineProps({
  query: Object, draft: Object, fields: Object, rows: Array, columns: Array, busy: Boolean,
});
const emit = defineEmits(["apply"]);
const opened = ref(false);
const history = ref([]);
const column = ref("");
const selected = ref(-1);
const active = computed(() => checkpoint(props.query));
const dirty = computed(() => identity(active.value) !== identity(checkpoint(props.draft)));
const visible = computed(() => props.columns.map((item) => item.key));
const choices = computed(() => visible.value.filter((key) => {
  const field = props.fields[key];
  return field?.isFilter && field.isTable && !sensitive(key) &&
    ["ElInput", "ElInputNumber", "ElSwitch"].includes(field.editComponent) && ["String", "Boolean", "Number"].includes(field.type);
}));
const options = computed(() => [...new Set(props.rows.map((row) => row[column.value]).filter((value) =>
  (typeof value === "string" && value.trim() && value.length <= 200 && !/[\r\n]/.test(value)) ||
  typeof value === "boolean" || Number.isFinite(value)))]);
/** @param {string} key 字段名。 @returns {boolean} 口令控件、关联或敏感命名不进入本页历史和取值。 */
function sensitive(key) {
  const field = props.fields[key];
  return !field || !["Number", "String", "Boolean", "Date"].includes(field.type) ||
    !["ElInput", "ElInputNumber", "ElSwitch", "ElDatePicker", "ElDateRangePicker"].includes(field.editComponent) ||
    /password|token|credential|secret|密码|口令|密钥/i.test(key + field.chineseName);
}
/** @param {object} query 最新查询成功记录。 @returns {void} 仅保存短标量条件，不复制行。 */
watch(() => props.query, (query) => {
  if (!Object.keys(query.where).some(sensitive)) history.value = remember(history.value, query);
  selected.value = -1;
}, { immediate: true });
/** @param {string} key 字段名。 @returns {string} 中文字段标签。 */
function title(key) { return props.fields[key]?.chineseName || key; }
/** @param {unknown} v 表单值。 @returns {string} 展示零值与否，空边界明确说明。 */
function label(v) {
  if (v == null) return "不限";
  if (typeof v === "boolean") return v ? "是" : "否";
  return String(v);
}
/** @param {string} key 条件键。 @param {object} item 查询快照。 @returns {string} 操作员可辨认的匹配规则和文本。 */
function describe(key, item) {
  if (sensitive(key)) return title(key) + " · 已设置";
  const value = item.where[key];
  const type = props.fields[key].type;
  const values = [value].flat().map((v) => type === "Date" && v ? new Date(v).toLocaleString("zh-CN", { hour12: false }) : label(v));
  const mode = type === "String" ? (Array.isArray(value) ? "任一" : item.exact[key] ? "等于" : "包含") : "";
  return [title(key), mode, values.join(type === "String" ? "、" : " 至 ")].filter(Boolean).join(" · ");
}
/** @param {object} item 查询快照。 @returns {string} 排序含义。 */
function orderText(item) {
  return item.sort ? title(item.sort.field) + (item.sort.direction === "asc" ? "升序" : "降序") : "默认排序";
}
/** @param {object} item 查询快照。 @returns {boolean} 确保重查的排序列仍然可见。 */
function sortable(item) { return !item.sort || visible.value.includes(item.sort.field); }
/** @returns {void} 打开助手时重置本页取值选择。 */
function open() { column.value = ""; selected.value = -1; opened.value = true; }
/** @param {object} item 查询快照。 @param {boolean} [execute] 是否立即重查。 @returns {void} 交给父表处理，不缓存结果行。 */
function use(item, execute = false) {
  if (!sortable(item)) return;
  emit("apply", deepClone(item), execute);
  opened.value = false;
}
/** @param {string} key 要移除的已应用条件。 @returns {void} 保留其他已应用条件进入草稿。 */
function remove(key) {
  const item = deepClone(active.value);
  delete item.where[key];
  delete item.exact[key];
  use(item);
}
/** @returns {void} 按已生效条件增加或覆盖一个本页精确值，仅写入草稿。 */
function narrow() {
  const value = options.value[selected.value];
  if (value === undefined || !choices.value.includes(column.value)) return;
  const item = deepClone(active.value);
  item.where[column.value] = value;
  if (typeof value === "string") item.exact[column.value] = true;
  use(item);
}
</script>

<style lang="scss" scoped>
.trail { display: grid; gap: 10px; max-height: 66dvh; overflow: auto; padding: 4px; overflow-wrap: anywhere; }
.trail__line { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.trail__line > span { flex: 1 0 130px; white-space: pre-wrap; }
.trail p { margin: 0; color: var(--app-text); }
.trail select { max-width: 100%; min-width: 0; padding: 5px; color: var(--app-ink); background: var(--app-surface); }
.trail article { border-top: 1px solid var(--app-border); padding-top: 8px; }
</style>
