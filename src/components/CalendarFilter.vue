<template>
  <div class="calendar">
    <input v-for="edge in [0, 1]" :key="edge" type="date" :aria-label="title + (edge ? '截止日' : '起始日')"
      :value="calendar(modelValue[edge])" min="1000-01-01" max="9999-12-31" @change="change(edge, $event.target)" />
    <select :aria-label="title + '时间段'" @change="choose">
      <option value="">本地日期 · 含首尾日</option>
      <option value="today">今天</option>
      <option value="week">近七天（含今天）</option>
      <option value="month">本月至今</option>
      <option value="previous">上个自然月</option>
      <option value="priorWeek">上个自然周（周一至周日）</option>
      <option value="quarter">本季度至今</option>
      <option value="priorQuarter">上个自然季度</option>
    </select>
    <details>
      <summary>按月或等长移动</summary>
      <label>整月 <input type="month" :aria-label="title + '整月'" min="1000-01" max="9999-12" @change="month" /></label>
      <div class="calendar__buttons">
        <el-button size="small" :disabled="!info.days" @click="move(-1)">前一期</el-button>
        <el-button size="small" :disabled="!info.days" @click="move(1)">后一期</el-button>
      </div>
      <small>移动相同天数，周末按周六日计算，未扣节假日。</small>
    </details>
    <span v-if="issue || info.error" role="alert">
      {{ issue || info.error }}
      <el-button v-if="!issue && modelValue.every(Boolean)" size="small" @click="reverse">交换起止日</el-button>
    </span>
    <span v-else-if="info.days" role="status">{{ info.days }} 天 · 含 {{ info.weekends }} 天周末</span>
  </div>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { calendar, boundary, periodDates, spanInfo, monthWindow, adjacentWindow } from "@/utils/lookup";
const props = defineProps({ title: String, modelValue: Array });
const emit = defineEmits(["update:modelValue"]);
const info = computed(() => spanInfo(props.modelValue));
const issue = ref("");
/** @returns {void} 替换草稿时移除旧校验消息。 */
watch(() => props.modelValue, () => { issue.value = ""; });
/** @param {number} edge 开始或截止下标。 @param {HTMLInputElement} input 选定的本地日期。 @returns {void} 仅改当前日期，超界提示并还原。 */
function change(edge, input) {
  const next = [...props.modelValue];
  if (!input.validity.valid) {
    issue.value = "日期不在可用范围内";
    input.value = calendar(next[edge]);
    return;
  }
  try {
    next[edge] = boundary(input.value, edge);
    emit("update:modelValue", next);
  } catch (error) {
    input.value = calendar(next[edge]);
    issue.value = error.message;
  }
}
/** @param {Event} event 选月事件。 @returns {void} 仅回填整个自然月，错误保留原范围。 */
function month(event) {
  if (!event.target.value) return;
  try { emit("update:modelValue", monthWindow(event.target.value)); }
  catch (error) { issue.value = error.message; }
  event.target.value = "";
}
/** @param {number} direction 移动方向。 @returns {void} 仅调整草稿，不查询，越界保留原值。 */
function move(direction) {
  try { emit("update:modelValue", adjacentWindow(props.modelValue, direction)); }
  catch (error) { issue.value = error.message; }
}
/** @returns {void} 只修复填反的区间，重新计算首日开始和末日结束。 */
function reverse() {
  if (!info.value.error || !props.modelValue.every(Boolean)) return;
  try {
    emit("update:modelValue", [boundary(calendar(props.modelValue[1]), 0), boundary(calendar(props.modelValue[0]), 1)]);
  } catch (error) { issue.value = error.message; }
}
/** @param {Event} event 选择快捷时间段。 @returns {void} 立即计算日期并把选择器恢复到提示项。 */
function choose(event) {
  if (event.target.value) emit("update:modelValue", periodDates(event.target.value));
  event.target.value = "";
}
</script>

<style lang="scss" scoped>
.calendar {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  width: min(270px, 100%);
  gap: 4px;
  select, input {
    min-width: 0;
    padding: 4px;
    color: var(--app-ink);
    border: 1px solid var(--app-border);
    background: var(--app-surface);
    border-radius: var(--app-radius-xs);
  }
  select, details, span { grid-column: 1 / -1; min-width: 0; }
  summary { cursor: pointer; color: var(--app-primary); padding: 3px; }
  details label { display: flex; gap: 6px; align-items: center; }
  span, small { line-height: 1.5; }
  &__buttons { display: flex; gap: 8px; margin-block: 6px; }
}
</style>
