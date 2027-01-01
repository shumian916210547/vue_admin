<template>
  <el-dialog title="时段计划" :model-value="true" width="min(750px, 95vw)" top="4vh" append-to-body
    :show-close="!busy" :close-on-press-escape="!busy" :close-on-click-modal="false" @closed="emit('close')">
    <section class="slots" :aria-busy="busy">
      <p v-if="error" role="alert">{{ error }} <button :disabled="busy" @click="sync()">重新读取</button></p>
      <p role="status">{{ notice }}</p>
      <fieldset v-if="state?.slotSupport" :disabled="busy">
        <legend>个人日程 · 设备当地钟表时间</legend>
        <p>每个待办一个时段，独立于截止日。仅核对本次可见事项，不读取外部日历。已完成的时段仍占用，可手动取消。</p>
        <div class="slots__bar">
          <label>计划日<input v-model="day" aria-label="计划日" type="date"></label>
          <button :disabled="!shift(day, -1)" @click="day = shift(day, -1)">前一天</button>
          <button @click="day = today">今天</button>
          <button :disabled="!shift(day, 1)" @click="day = shift(day, 1)">后一天</button>
        </div>
        <template v-if="shift(day, 0)">
          <p>当天 {{ agenda.length }} 段，占用 {{ occupied }} 分钟 · 日可用 {{ capacity }} 分钟。
            <strong v-if="occupied > capacity">超出设置 {{ occupied - capacity }} 分钟</strong>
            每日可用时间取自工时安排，仅供对照。</p>
          <div v-for="item in agenda" :key="item.id" class="slots__event">
            <strong>{{ timeText(item.slot.from) }}–{{ timeText(item.slot.to) }}</strong>
            <span>{{ item.title }} · {{ item.slot.to - item.slot.from }} 分
              {{ item.done ? "· 已完成" : "" }}{{ item.due && day > item.due ? " · 晚于截止" : "" }}
              <small v-if="item.journal?.[day]">当日实耗 {{ item.journal[day] }} 分，实耗减计划 {{ item.journal[day] - (item.slot.to - item.slot.from) }} 分</small>
            </span>
            <button v-if="!item.done" :aria-label="'调整时段 ' + item.title" @click="edit(item)">调整</button>
            <button :aria-label="'取消时段 ' + item.title" @click="cancel(item)">取消时段</button>
          </div>
          <div class="slots__bar" v-if="agenda.length">
            <button @click="download">下载当日日历</button>
            <button v-if="movable.length" @click="mode = 'shift'">整体挪动未完成时段</button>
          </div>
          <div class="slots__bar">
            <button :aria-pressed="mode === 'single'" @click="mode = 'single'">按事项安排</button>
            <button :aria-pressed="mode === 'fit'" @click="mode = 'fit'">按估时填入空档</button>
          </div>
          <template v-if="mode === 'single'">
            <label>待安排事项<select v-model="id" aria-label="时段事项" @change="restore">
              <option value="">选择未完成事项</option>
              <option v-for="(item, i) in open" :key="item.id" :value="item.id">{{ i + 1 }} · {{ item.title }} · {{ slotLabel(item.slot) }}</option>
            </select></label>
            <div class="slots__bar">
              <label>开始时刻<input type="time" v-model="start" aria-label="开始时刻"></label>
              <label>计划分钟<input type="number" min="1" max="1440" v-model="duration" aria-label="计划分钟"></label>
              <button v-if="selected?.estimate" @click="duration = selected.estimate">采用预计 {{ selected.estimate }} 分</button>
            </div>
            <div v-if="options.length" class="slots__bar">
              <span>可容纳的空档</span>
              <button v-for="slot in options" :key="slot.from" @click="start = timeText(slot.from)">{{ timeText(slot.from) }}–{{ timeText(slot.to) }}</button>
            </div>
          </template>
          <template v-else-if="mode === 'fit'">
            <div class="slots__bar">
              <label>窗口开始<input type="time" v-model="from" aria-label="窗口开始"></label>
              <label>窗口结束<input type="time" v-model="to" aria-label="窗口结束"></label>
              <label>间隔分钟<input v-model="buffer" type="number" min="0" max="120" aria-label="间隔分钟"></label>
            </div>
            <p>选择已估时且没有时段的待办，最多 20 项。重要优先，同级按截止日，每项完整放入最早空档。间隔留在相邻工作之间。</p>
            <div class="slots__choices">
              <label v-for="item in candidates" :key="item.id">
                <input type="checkbox" :value="item.id" v-model="picked" :disabled="picked.length >= 20 && !picked.includes(item.id)">
                {{ item.title }} · {{ item.estimate }} 分 {{ item.priority === "high" ? " · 重要" : "" }}
              </label>
              <span v-if="!candidates.length">暂无可试排项，请先在工时安排中填写预计分钟。</span>
            </div>
            <p v-if="plan.left.length">未容纳，不会保存 · {{ plan.left.map(item => item.title).join("、") }}</p>
          </template>
          <template v-else>
            <p>将本日全部未完成时段移到目标日，并统一前移或后移分钟数。保留彼此间隔，一次最多 20 项，已完成项不动。</p>
            <div class="slots__bar">
              <label>目标日期<input v-model="target" type="date" aria-label="时段目标日期"></label>
              <label>平移分钟<input v-model="offset" type="number" min="-1439" max="1439" aria-label="平移分钟"></label>
            </div>
          </template>
          <p v-if="warning" role="alert">{{ warning }}</p>
          <template v-else-if="changes.length">
            <h3>保存前核对</h3>
            <p v-for="row in changes" :key="row.id">
              {{ lookup.get(row.id).title }} · {{ slotLabel(lookup.get(row.id).slot) }} → {{ slotLabel(row.slot) }}
              <strong v-if="lookup.get(row.id).due && row.slot.day > lookup.get(row.id).due">晚于截止</strong>
            </p>
            <button @click="commit">保存 {{ changes.length }} 个时段</button>
          </template>
        </template>
        <p v-else role="alert">请选择完整的计划日。</p>
      </fieldset>
    </section>
  </el-dialog>
</template>

<script setup>
import { computed, inject, onBeforeUnmount, ref, watch } from "vue";
import { ElMessageBox } from "element-plus";
import { shift } from "@/utils/schedule.mjs";
import { booked, minute, timeText, slotLabel, fit, conflictMessage, gaps, timedCalendar } from "@/utils/slots.mjs";

const props = defineProps({ today: { type: String, required: true } });
const emit = defineEmits(["close"]);
const { state, busy, error, sync } = inject("desk");
const day = ref(props.today), target = ref(props.today), offset = ref(0), notice = ref("");
const mode = ref("single"), id = ref(""), start = ref("09:00"), duration = ref(30);
const from = ref("09:00"), to = ref("17:00"), buffer = ref(0), picked = ref([]);
const tasks = computed(() => state.value?.tasks || []);
const lookup = computed(() => new Map(tasks.value.map(item => [item.id, item])));
const selected = computed(() => lookup.value.get(id.value));
const open = computed(() => tasks.value.filter(item => !item.done));
const candidates = computed(() => open.value.filter(item => !item.slot && item.estimate));
const agenda = computed(() => booked(tasks.value, day.value));
const occupied = computed(() => agenda.value.reduce((sum, item) => sum + item.slot.to - item.slot.from, 0));
const movable = computed(() => agenda.value.filter(item => !item.done));
const capacity = computed(() => {
  const calendar = state.value.capacity;
  return calendar.overrides.find(item => item.day === day.value)?.minutes ?? calendar.week[(new Date(day.value).getUTCDay() + 6) % 7];
});
const options = computed(() => gaps(tasks.value.filter(item => item.id !== id.value), day.value, 0, 1440)
  .filter(slot => Number.isInteger(duration.value) && duration.value > 0 && slot.to - slot.from >= duration.value));
const validWindow = computed(() => minute(from.value) >= 0 && minute(from.value) < minute(to.value) &&
  Number.isInteger(buffer.value) && buffer.value >= 0 && buffer.value <= 120);
const plan = computed(() => validWindow.value ? fit(tasks.value, picked.value, {
  day: day.value, from: minute(from.value), to: minute(to.value), buffer: buffer.value,
}) : { left: [], rows: [] });
const changes = computed(() => {
  if (mode.value === "fit") return plan.value.rows;
  if (mode.value === "shift") return movable.value.map(item => ({ id: item.id, slot: {
    day: target.value, from: item.slot.from + offset.value, to: item.slot.to + offset.value,
  } }));
  if (!selected.value || selected.value.done) return [];
  const first = minute(start.value);
  return [{ id: id.value, slot: { day: day.value, from: first, to: first + duration.value } }];
});
const warning = computed(() => {
  if (mode.value === "shift") {
    if (changes.value.length > 20) return "时段超过 20 个，请分项调整。";
    if (!Number.isInteger(offset.value) || (!offset.value && day.value === target.value)) return "请指定新的日期或非零整数平移分钟。";
  }
  if (mode.value === "fit" && !validWindow.value) return "请选择递增的起止时刻及 0 至 120 分钟的整数间隔。";
  if (mode.value === "single" && (!Number.isInteger(duration.value) || duration.value <= 0)) return "请填写正整数计划分钟。";
  return conflictMessage(tasks.value, changes.value);
});
let alive = true;
onBeforeUnmount(() => { alive = false; });
/** @returns {void} 选项变化时加载原时段，保留计划日以便跨日安排。 */
function restore() {
  start.value = timeText(selected.value?.slot?.from ?? 540);
  const slot = selected.value?.slot;
  duration.value = slot ? slot.to - slot.from : selected.value?.estimate || 30;
  notice.value = "";
}
/** @param {object} item 当天事项。@returns {void} 选择并填充现有起止值。 */
function edit(item) { mode.value = "single"; id.value = item.id; restore(); }
watch([day, tasks], () => {
  target.value = day.value;
  picked.value = [];
  if (!selected.value || selected.value.done) id.value = "";
  restore();
}, { flush: "sync" });
/** @param {string} message 变动说明。@returns {Promise<boolean>} 仅在确认且快照未变化时继续。 */
async function approve(message) {
  const previous = state.value;
  try {
    await ElMessageBox.confirm(message, "确认时段", { confirmButtonText: "确认", cancelButtonText: "取消" });
    return alive && previous === state.value && !busy.value;
  } catch { return false; }
}
/** @returns {Promise<void>} 保存已预览变动，不改截止日期和工时。 */
async function commit() {
  const rows = changes.value;
  if (warning.value || !rows.length || !await approve("确认保存预览中的 " + rows.length + " 个时段？已有时段将被替换。")) return;
  if (rows !== changes.value || !await sync({ action: "slots", rows })) return;
  day.value = rows[0].slot.day;
  mode.value = "single";
  id.value = "";
  notice.value = "时段已保存";
}
/** @param {object} item 当天任务。@returns {Promise<void>} 确认后只移除该时段。 */
async function cancel(item) {
  if (await approve("确认取消“" + item.title + "”的时段？待办和工时保留。") &&
      await sync({ action: "slots", rows: [{ id: item.id, slot: null }] })) notice.value = "时段已取消";
}
/** @returns {Promise<void>} 复验当日全部授权时段后下载私有浮动时间 ICS，不向第三方发送。 */
async function download() {
  const before = JSON.stringify(agenda.value), revision = state.value.revision;
  if (!await approve("下载当日全部可见时段，含已完成事项的标题和起止时刻？按当地时间导入，重复导入可能重复创建。")) return;
  if (!await sync() || !alive) return;
  if (state.value.revision !== revision || JSON.stringify(agenda.value) !== before) {
    notice.value = "日程已有变化，请核对后重新下载。";
    return;
  }
  try {
    const content = timedCalendar(agenda.value, new Date());
    const url = URL.createObjectURL(new Blob([content], { type: "text/calendar;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "时段计划-" + day.value + ".ics";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notice.value = "已发起日历下载";
  } catch { notice.value = "无法生成日历，请核对后重试。"; }
}
</script>

<style lang="scss" scoped>
.slots {
  max-height: 72dvh; overflow: auto; padding: 4px; overflow-wrap: anywhere; line-height: 1.6;
  fieldset { min-width: 0; border: 0; padding: 0; margin: 0; }
  button, select, input:not([type=checkbox]) {
    min-width: 0; max-width: 100%; min-height: 36px; box-sizing: border-box; padding: 7px 9px;
    color: var(--app-ink); background: var(--app-surface); border: 1px solid var(--app-border); border-radius: var(--app-radius-sm); font: inherit;
  }
  input[type=number] { width: 110px; }
  label { display: grid; gap: 3px; min-width: 0; }
  button { cursor: pointer; }
  button[aria-pressed=true] { font-weight: 600; border-color: var(--el-color-primary); }
  button:disabled { cursor: default; opacity: .6; }
  p, h3 { margin: 8px 0; }
  strong, legend { color: var(--app-ink); }
  [role=alert] { color: var(--el-color-danger); }
  [role=status] { font-weight: 600; }
}
.slots__bar, .slots__event { display: flex; flex-wrap: wrap; gap: 8px; align-items: end; margin-block: 8px; }
.slots__event { border-block-start: 1px solid var(--app-border-soft); padding-top: 8px; align-items: center; }
.slots__event span { flex: 1 1 130px; }
.slots__event small { display: block; }
.slots__choices { display: grid; gap: 6px; max-height: 180px; overflow: auto; }
.slots__choices label { display: block; padding-block: 5px; }
</style>
