<template>
  <el-button class="edit" size="small" :aria-label="title + '整理清单'" @click="open">整理清单</el-button>
  <el-dialog v-model="opened" append-to-body destroy-on-close :title="title + ' · 整理清单'" width="min(560px,94vw)" @closed="clear">
    <section class="selection">
      <p>编辑当前清单或粘贴制表符分列的矩形区域。请勿粘贴含单元格内换行的数据。仅所选列用于筛选。</p>
      <textarea :value="source" aria-label="待整理内容" rows="5" @input="replace" />
      <div class="options">
        <label v-if="grid.width > 1">取值列
          <select v-model="settings.column" aria-label="取值列">
            <option :value="-1">请选择</option>
            <option v-for="n in grid.width" :key="n" :value="n - 1">{{ n }} · {{ grid.parts[0][n - 1]?.slice(0, 24) }}</option>
          </select>
        </label>
        <label><input v-model="settings.header" type="checkbox" />排除首行标题</label>
        <label><input v-model="settings.trim" type="checkbox" />去除首尾空格</label>
      </div>
      <label>与原清单组合
        <select v-model="settings.mode" aria-label="组合方式">
          <option value="replace">替换</option>
          <option value="union">合并两份清单</option>
          <option value="intersect">仅保留两者共有</option>
          <option value="subtract">从原清单扣除</option>
        </select>
      </label>
      <p v-if="preview.error" role="alert">{{ preview.error }}</p>
      <template v-else>
        <div role="status">
          <strong>将写入草稿 {{ preview.values.length }} 项</strong>
          <p v-if="preview.duplicates.length">重复行 → 首次行 {{ preview.duplicates.join("、") }}</p>
          <p v-if="preview.blanks.length">跳过空行 {{ preview.blanks.join("、") }}</p>
          <p v-if="preview.padded.length">含首尾空格的行 {{ preview.padded.join("、") }}</p>
        </div>
        <ol aria-label="整理预览"><li v-for="value in preview.values" :key="value">{{ value }}</li></ol>
      </template>
    </section>
    <template #footer>
      <el-button @click="opened = false">取消</el-button>
      <el-button type="primary" :disabled="!!preview.error" @click="confirm">应用到清单草稿</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from "vue";
import { composeSelection, selectionGrid } from "@/utils/lookup";

const props = defineProps({ title: String, modelValue: Array });
const emit = defineEmits(["update:modelValue"]);
const opened = ref(false);
const source = ref("");
const grid = computed(() => selectionGrid(source.value));
const settings = reactive({ column: 0, header: false, trim: false, mode: "replace" });
const preview = computed(() => composeSelection(grid.value, props.modelValue, settings));

/** @returns {void} 关闭后释放粘贴内容，避免跨次显示其他列。 */
function clear() {
  if (opened.value) return;
  source.value = "";
  Object.assign(settings, { column: 0, header: false, trim: false, mode: "replace" });
}
/** @param {string} text 当前内容。 @returns {void} 多列每次重贴均须重新确认，避免沿用偏移。 */
function chooseSource(text) {
  source.value = text;
  settings.column = grid.value.width === 1 ? 0 : -1;
}
/** @param {Event} event 输入事件。 @returns {void} 只更新临时预览。 */
function replace(event) { chooseSource(event.target.value); }
/** @returns {void} 从当前草稿打开临时副本。 */
function open() {
  clear();
  chooseSource(props.modelValue.join("\n"));
  opened.value = true;
}
/** @returns {void} 只回填有效的所选列，保持原结果不变。 */
function confirm() {
  if (preview.value.error) return;
  emit("update:modelValue", preview.value.values.slice());
  opened.value = false;
}
/** @returns {void} 外部替换原稿时关闭，避免把过期合并结果带入。 */
watch(() => props.modelValue, () => { opened.value = false; });
</script>

<style scoped lang="scss">
.edit { margin-left: 8px; }
.selection {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  max-height: 58dvh;
  padding: 4px;
  overflow: auto;
  overflow-wrap: anywhere;
  p, ol { margin: 0; }
  li { white-space: pre-wrap; }
  label, textarea, select { max-width: 100%; min-width: 0; }
  textarea, select {
    box-sizing: border-box;
    padding: 6px;
    background: var(--app-surface);
    color: var(--app-ink);
    border: 1px solid var(--app-border);
    border-radius: var(--app-radius-xs);
  }
}
.options { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
</style>
