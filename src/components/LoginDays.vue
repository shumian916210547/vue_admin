<template>
  <section class="days" aria-label="本人登录明细">
    <p>UTC 自然日 · {{ days[0].date }} 至 {{ days.at(-1).date }} · 末日尚未结束</p>
    <p class="days__summary" role="status">
      近 7 天 {{ recent }} 次 · 前 7 天 {{ prior }} 次 · 相差 {{ recent > prior ? "+" : "" }}{{ recent - prior }} 次
    </p>
    <nav class="days__grid" aria-label="选择登录统计日期">
      <span v-for="label in weekdays" :key="label" aria-hidden="true">{{ label }}</span>
      <button v-for="(day, index) in days" :key="day.date" type="button"
        :class="{ 'has-login': day.count > 0 }" :style="index === 0 ? { gridColumnStart: startColumn } : null"
        :aria-pressed="day === selected" :aria-label="day.date + ' 登录 ' + day.count + ' 次'"
        :tabindex="day === selected ? 0 : -1" @click="choice = day.date" @keydown="move($event, index)">
        {{ day.date.slice(8) }}
        <span aria-hidden="true">{{ day.count ? "●" : "–" }}</span>
      </button>
    </nav>
    <div class="days__detail" aria-live="polite" aria-atomic="true">
      <strong>{{ selected.date }} · 登录 {{ selected.count }} 次</strong>
      <p v-if="selected.count">首次 {{ selected.firstAt.slice(11, 19) }} · 末次 {{ selected.lastAt.slice(11, 19) }} UTC</p>
      <p v-else>该日没有登记成功登录，已打开的会话可以跨日。</p>
    </div>
    <div class="days__actions">
      <button type="button" :disabled="!previous" @click="choice = previous.date">上个登录日</button>
      <button type="button" :disabled="!next" @click="choice = next.date">下个登录日</button>
      <button type="button" :disabled="selected === days.at(-1)" @click="choice = days.at(-1).date">回到今天</button>
    </div>
    <p>圆点表示有记录。可用方向键按天、周移动，Home 和 End 到两端。仅供本人核对登录记录，不能用于考勤。</p>
  </section>
</template>

<script setup>
import { computed, ref } from "vue";

// 仅接收当前会话的 30 个 UTC 自然日。无读写请求，不保存到浏览器。
const props = defineProps({ days: { type: Array, required: true } });
const weekdays = ["一", "二", "三", "四", "五", "六", "日"];
const choice = ref("");
const startColumn = computed(() => new Date(props.days[0].date + "T00:00:00Z").getUTCDay() || 7);
const selected = computed(() => props.days.find(day => day.date === choice.value) || props.days.at(-1));
const previous = computed(() => props.days.filter(day => day.date < selected.value.date && day.count).at(-1));
const next = computed(() => props.days.find(day => day.date > selected.value.date && day.count));
const recent = computed(() => props.days.slice(-7).reduce((sum, day) => sum + day.count, 0));
const prior = computed(() => props.days.slice(-14, -7).reduce((sum, day) => sum + day.count, 0));

/**
 * @param {KeyboardEvent} event 本网格内的按键，不占用输入法、组合键及 Tab。
 * @param {number} index 当前按键位置，从零起。
 * @returns {void} 只选择范围内的一天并移动焦点，边界外停在原处。
 */
function move(event, index) {
  if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
  const positions = {
    ArrowLeft: index - 1, ArrowRight: index + 1, ArrowUp: index - 7, ArrowDown: index + 7,
    Home: 0, End: props.days.length - 1,
  };
  if (!Object.hasOwn(positions, event.key)) return;
  event.preventDefault();
  const at = positions[event.key];
  if (!props.days[at]) return;
  choice.value = props.days[at].date;
  event.currentTarget.parentElement.querySelectorAll("button")[at].focus();
}
</script>

<style lang="scss" scoped>
.days {
  color: var(--app-text);
  font-size: 13px;
  line-height: 1.6;
  p { margin: 0; overflow-wrap: anywhere; }
  button {
    border: 1px solid var(--app-border);
    border-radius: var(--app-radius);
    background: transparent;
    padding: 4px 0;
    color: inherit;
    cursor: pointer;
    &:focus-visible { outline: 2px solid var(--app-primary); outline-offset: 1px; }
    &:disabled { opacity: .55; cursor: default; }
  }
  &__summary { font-weight: 600; }
  &__grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    max-width: 630px;
    margin: 12px auto;
    gap: 4px;
    text-align: center;
    button { min-height: 44px; }
    button span { display: block; line-height: 12px; font-size: 10px; }
    .has-login { font-weight: 700; background: rgba(var(--app-primary-rgb), .1); }
    [aria-pressed="true"] { border-color: var(--app-primary); box-shadow: inset 0 0 0 1px var(--app-primary); }
  }
  &__detail { min-height: 44px; }
  &__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 10px 0;
    button { padding: 5px 8px; min-height: 36px; }
  }
}
</style>
