<template>
  <div class="calendar">
    <input v-for="edge in [0, 1]" :key="edge" type="date" :aria-label="title + (edge ? '截止日' : '起始日')"
      :value="calendar(modelValue[edge])" @change="change(edge, $event.target.value)" />
    <select :aria-label="title + '时间段'" @change="choose">
      <option value="">本地日期 · 含首尾日</option>
      <option value="today">今天</option>
      <option value="week">近七天（含今天）</option>
      <option value="month">本月至今</option>
      <option value="previous">上个自然月</option>
    </select>
  </div>
</template>

<script setup>
import { calendar, boundary, periodDates } from "@/utils/lookup";
const props = defineProps({ title: String, modelValue: Array });
const emit = defineEmits(["update:modelValue"]);
/** @param {number} edge 开始或截止下标。 @param {string} day 本地日历日期。 @returns {void} 仅设置所选边界。 */
function change(edge, day) {
  const next = [...props.modelValue];
  next[edge] = boundary(day, edge);
  emit("update:modelValue", next);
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
  select { grid-column: 1 / -1; }
}
</style>
