<template>
  <section ref="root" class="repair" aria-label="修正导入草稿">
    <div class="repair__bar">
      <el-button size="small" @click="open = !open" :aria-expanded="open">{{ open ? "收起修正" : "修正草稿" }}</el-button>
      <span role="status">本批 {{ rows.length - held }} 条 · 暂缓 {{ held }} 条 · 已改 {{ changes.length }} 格</span>
      <el-button v-if="held && valid" size="small" @click="download">另存暂缓清单</el-button>
    </div>
    <template v-if="open">
      <p>只改本页草稿。更换源数据、重新解析或关闭会清空修正。暂缓记录不会提交，可先另存已映射列，表格公式字符可能加保护前缀。</p>
      <details v-if="valid">
        <summary>本批列检查</summary>
        <p>按去掉首尾空白的原文区分，忽略暂缓行。点击行号可回到对应单元格。数值和日期会在预检时按实际类型核对。</p>
        <label>检查源列
          <select v-model="selected" aria-label="检查源列">
            <option v-for="i in fields" :key="i" :value="i">{{ headers[i] }}</option>
          </select>
        </label>
        <p role="status">本批 {{ stats.count }} 条 · 非空不同值 {{ stats.distinct }} 种 · 重复 {{ stats.repeats.length }} 组</p>
        <div v-for="group in buckets" :key="group.name" class="repair__bar">
          <span>{{ group.name }}（{{ group.lines.length }}）</span>
          <el-button v-for="line in group.lines" :key="line" size="small"
            :aria-label="group.name + ' 第 ' + line + ' 条'" @click="locate(line, mapping[selected])">第 {{ line }} 条</el-button>
        </div>
      </details>
      <div class="repair__bar">
        <label>定位原数据行
          <select v-model="index" aria-label="定位原数据行">
            <option v-for="(row,i) in rows" :key="row.line" :value="i">第 {{ row.line }} 条{{ row.held ? " · 暂缓" : "" }}</option>
          </select>
        </label>
        <el-button size="small" @click="patch([{ index, held: !current.held }])">{{ current.held ? "恢复本条" : "暂缓本条" }}</el-button>
        <el-button size="small" :disabled="!undo.length" @click="revert">撤销上一步</el-button>
        <el-button size="small" :disabled="!redo.length" @click="reapply">重做上一步</el-button>
        <el-button size="small" :disabled="!held && !changes.length" @click="reset">还原原稿</el-button>
      </div>
      <div class="repair__grid">
        <label v-for="i in fields" :key="i">
          <span>{{ headers[i] }} → {{ labels[mapping[i]] }}</span>
          <textarea rows="2" :value="current.values[i]" :aria-label="'修正' + headers[i]" :data-column="i"
            maxlength="512" @focus="editing = false" @input="edit(i, $event.target.value)" />
          <small :class="{ 'repair__over': current.values[i].length > 512 }">{{ current.values[i].length }}/512</small>
          <template v-if="current.values[i] !== cells[index][i]">
            <small>原值 {{ cells[index][i] || '（空）' }}</small>
            <el-button size="small" :aria-label="'还原原格 ' + headers[i]" @click="restoreCell(i)">还原原格</el-button>
          </template>
        </label>
      </div>
      <IntakePreparation v-if="valid" :headers="headers" :fields="fields" :rows="rows" :types="types" @apply="patch" />
      <details>
        <summary>按列替换或填空</summary>
        <div class="repair__grid">
          <label>目标源列<select v-model="column" aria-label="目标源列"><option v-for="i in fields" :key="i" :value="i">{{ headers[i] }}</option></select></label>
          <label>原文（留空匹配空白）<input v-model="from" maxlength="512" aria-label="精确查找"></label>
          <label>替换为<input v-model="to" maxlength="512" aria-label="替换为"></label>
        </div>
        <p role="status">本批精确匹配并更改 {{ matches.length }} 条{{ matches.length ? "，原数据行 " + matches.join("、") : "" }}。暂缓行除外。</p>
        <el-button size="small" :disabled="!matches.length" @click="replace">应用到匹配行</el-button>
      </details>
      <details v-if="changes.length">
        <summary>核对修改明细（{{ changes.length }} 格）</summary>
        <p v-for="cell in changes" :key="cell.id">第 {{ cell.line }} 条{{ cell.held ? "（暂缓）" : "" }} · {{ headers[cell.column] }}　{{ cell.before || "（空）" }} → {{ cell.after || "（空）" }}</p>
      </details>
    </template>
  </section>
</template>

<script setup>
import { computed, nextTick, ref, watch } from "vue";
import IntakePreparation from "@/components/IntakePreparation.vue";
import { profile } from "@/utils/inbound.mjs";
import { CsvSheet } from "@/utils/csv";
import { matchLines, project } from "@/utils/repairs.mjs";
const props = defineProps({ rows: Array, cells: Array, headers: Array, mapping: Array, labels: Object, types: Array, valid: Boolean });
const emit = defineEmits(["change"]);
const index = ref(0), open = ref(false), column = ref(null), from = ref(""), to = ref(""), undo = ref([]), redo = ref([]), editing = ref(false);
const current = computed(() => props.rows[index.value]);
const held = computed(() => props.rows.filter((row) => row.held).length);
const fields = computed(() => props.mapping.flatMap((key, i) => key ? [i] : []));
const selected = ref(null);
const stats = computed(() => profile(props.rows, selected.value));
const buckets = computed(() => [
  { name: "空白", lines: stats.value.gaps },
  { name: "首尾空白", lines: stats.value.padded },
  { name: "超过 512 字符", lines: stats.value.long },
  ...stats.value.repeats.map((lines, i) => ({ name: "重复组 " + (i + 1), lines })),
]);
const matches = computed(() => matchLines(props.rows, column.value, from.value, to.value));
const changes = computed(() => props.rows.flatMap(({ line, values, held }) => values.flatMap((after, i) => {
  const before = props.cells[line - 1][i];
  return before === after ? [] : [{ id: line + "/" + i, line, held, column: i, before, after }];
})));
watch(fields, (list) => { redo.value = []; selected.value = column.value = list[0]; from.value = to.value = ""; }, { immediate: true });
watch(index, () => { editing.value = false; });

/** @param {object[]} edits 修改的行和列或暂缓标记。 @param {boolean} [skip] 撤销和连续输入不创建新历史。 @returns {object[]} 返回反向编辑。每次替换为新草稿，保留最近 30 步反向操作。 */
function patch(edits, skip = false) {
  const rows = props.rows.slice(), reverse = [];
  for (const { index: i, column: col, value, held } of edits) {
    const row = rows[i];
    if (held !== undefined) {
      reverse.push({ index: i, held: row.held });
      rows[i] = { ...row, held };
    } else {
      reverse.push({ index: i, column: col, value: row.values[col] });
      const values = row.values.slice();
      values[col] = value;
      rows[i] = { ...row, values };
    }
  }
  if (!skip) {
    undo.value = [...undo.value.slice(-29), reverse];
    redo.value = [];
  }
  editing.value = false;
  emit("change", rows);
  return reverse;
}
/** @param {number} i 源列下标。 @param {string} value 新值。 @returns {void} 合并一次聚焦期间的连续输入。 */
function edit(i, value) { patch([{ index: index.value, column: i, value }], editing.value); editing.value = true; }
/** @param {number} i 当前行的映射源列。 @returns {void} 只还原该单元格，保留其他修改及撤销能力。 */
function restoreCell(i) {
  patch([{ index: index.value, column: i, value: props.cells[index.value][i] }]);
}
/** @returns {void} 应用已展示范围的精确替换。 */
function replace() { patch(matches.value.map((line) => ({ index: line - 1, column: column.value, value: to.value }))); }
/** @returns {void} 还原原始值和暂缓状态，仍支持撤销。 */
function reset() {
  const restore = changes.value.map(({ line, column, before }) => ({ index: line - 1, column, value: before }));
  patch([...restore, ...props.rows.filter((row) => row.held).map(({ line }) => ({ index: line - 1, held: false }))]);
}
/** @returns {void} 撤销最近的单格、整列或暂缓操作。 */
function revert() {
  const edits = undo.value.pop();
  index.value = edits[0].index;
  redo.value.push(patch(edits, true));
}
/** @returns {void} 恢复上一次撤销的整批改动，任何新编辑或映射变更后不再重放。 */
function reapply() {
  const edits = redo.value.pop();
  index.value = edits[0].index;
  undo.value.push(patch(edits, true));
}
/** @returns {void} 在本机另存暂缓记录，使用目标列标识并应用公式防护。 */
function download() { new CsvSheet(props.mapping.filter(Boolean), project(props.rows, props.mapping, true).cells).download("暂缓清单.csv"); }
/** @param {number} line 原始数据序号。 @param {string} key 问题字段。 @returns {Promise<void>} 定位并聚焦输入框。 */
async function locate(line, key) {
  index.value = line - 1;
  open.value = true;
  await nextTick();
  const i = key ? props.mapping.indexOf(key) : fields.value[0];
  const target = root.value.querySelector('[data-column="' + i + '"]');
  target?.focus();
  target?.scrollIntoView({ block: "center" });
}
const root = ref(null);
defineExpose({ locate });
</script>

<style scoped lang="scss">
.repair { border: 1px solid var(--app-border-soft); border-radius: 8px; padding: 10px; margin: 10px 0; }
.repair__bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.repair__bar :deep(.el-button) { margin: 0; }
.repair__grid { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(145px,100%),1fr)); gap: 10px; margin: 10px 0; }
label { display: grid; align-content: start; min-width: 0; gap: 6px; }
select, input, textarea { color: inherit; background: var(--app-surface); padding: 6px; border: 1px solid var(--app-border-soft); border-radius: 5px; min-width: 0; max-width: 100%; font: inherit; }
summary { cursor: pointer; padding: 8px 0; }
.repair__over { color: var(--el-color-danger); }
small, p { white-space: pre-wrap; line-height: 1.5; }
</style>
