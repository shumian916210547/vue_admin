<template>
  <el-dialog title="记工簿" :model-value="true" width="min(760px, 95vw)" top="5vh" append-to-body
    :show-close="!busy" :close-on-press-escape="!busy" :close-on-click-modal="false" @closed="emit('close')">
    <section class="journal" :aria-busy="busy">
      <p v-if="error" role="alert">{{ error }} <button :disabled="busy" @click="refresh">重新读取</button></p>
      <p role="status">{{ notice }}</p>
      <fieldset v-if="state?.journalSupport" :disabled="busy">
        <legend>本人可见事项 · 按工作日记分钟</legend>
        <nav aria-label="记工工具" class="journal__line">
          <button :aria-pressed="!weekly" @click="weekly = false">每日记工</button>
          <button :aria-pressed="weekly" @click="weekly = true">工时周报</button>
        </nav>
        <template v-if="weekly">
          <div class="journal__line">
            <label>周内任一天<input v-model="day" type="date" aria-label="周内任一天"></label>
            <button :disabled="!shift(day, -7)" @click="day = shift(day, -7)">上一周</button>
            <button @click="day = today">本周</button>
            <button :disabled="!shift(day, 7)" @click="day = shift(day, 7)">下一周</button>
          </div>
          <template v-if="report">
            <h3>{{ report.days[0].day }} 至 {{ report.days[6].day }}</h3>
            <p>本周已记 {{ report.total }} 分钟 · 可用 {{ report.capacity }} 分钟。
              <span v-if="report.previous !== null">上周已记 {{ report.previous }} 分钟，变化 {{ report.total - report.previous }} 分钟。</span>
              仅含保留的日记录，未分配的实耗不计入。未记工不代表没有工作。</p>
            <div v-for="(row, i) in report.days" :key="row.day" class="journal__day">
              <button @click="openDay(row.day)">周{{ weekdays[i] }} {{ row.day.slice(5) }}</button>
              <meter v-if="row.limit" min="0" :max="row.limit" :value="Math.min(row.actual, row.limit)" :aria-label="row.day + ' 已用可用时间'"></meter>
              <span v-else>未排班</span>
              <span>{{ row.actual || "未记" }} / {{ row.limit }} 分
                <strong v-if="row.difference > 0">超出 {{ row.difference }} 分</strong>
                <span v-else-if="row.limit && !row.actual">待核对</span>
              </span>
            </div>
            <h3>按关联页面汇总</h3>
            <p v-for="(group, i) in report.groups" :key="i">{{ group.name }} · {{ group.count }} 条 · {{ group.minutes }} 分钟</p>
            <p v-if="!report.rows.length">本周暂无日记录。选择上方日期可补记。</p>
            <template v-else>
              <button @click="download">下载本周记工明细 CSV</button>
              <details>
                <summary>核对 {{ report.rows.length }} 条记录</summary>
                <p v-for="row in report.rows" :key="row.day + row.id">
                  <button @click="openDay(row.day, row.id)">{{ row.day }} · {{ row.title }} · {{ row.value }} 分</button> {{ row.page }}
                </p>
              </details>
            </template>
          </template>
          <p v-else role="alert">请选择有效的完整自然周。</p>
        </template>
        <template v-else-if="task">
          <label>事项（包括已完成）
            <select v-model="id" aria-label="记工事项">
              <option v-for="(item, i) in tasks" :key="item.id" :value="item.id">{{ describe(item, i) }}</option>
            </select>
          </label>
          <p>{{ task.title }} · 累计 {{ task.spent ?? "未填" }} 分钟 · 未分配 {{ base ?? "未填" }} 分钟</p>
          <div class="journal__line">
            <label>工作日<input v-model="day" type="date" aria-label="记工日期"></label>
            <label>当日实耗（分钟）<input v-model="minutes" type="number" min="1" max="1440" placeholder="1 至 1440" aria-label="记工分钟"></label>
            <button :disabled="!valid" @click="submit('set')">{{ current ? "更新当日实耗" : "新增日记录" }}</button>
          </div>
          <p v-if="valid">按日替换后累计 {{ (task.spent ?? 0) - (current ?? 0) + minutes }} 分钟。</p>
          <p v-else>请选择有效的工作日，填写 1 至 1440 整分钟。每天每项只保留一个合计。</p>
          <template v-if="!current && base">
            <button :disabled="!valid || minutes > base" @click="submit('assign')">从未分配划入</button>
            划入只分配旧实耗，累计不变。
          </template>
          <template v-if="current">
            <div class="journal__line">
              <button @click="submit('remove')">撤销当日记工</button>
              <button :aria-expanded="moving" @click="moving = !moving">{{ moving ? "取消移记" : "移记到其他日期或事项" }}</button>
            </div>
            <div v-if="moving">
              <p>将已保存的 {{ current }} 分钟整笔移走。目标日须为空。</p>
              <label>目标事项<select v-model="target" aria-label="移记目标事项">
                <option v-for="(item, i) in tasks" :key="item.id" :value="item.id">{{ describe(item, i) }}</option>
              </select></label>
              <div class="journal__line">
                <label>目标工作日<input v-model="date" type="date" aria-label="目标工作日"></label>
                <button :disabled="!shift(date, 0) || !!destination?.journal?.[date]" @click="submit('move')">移记已存分钟</button>
              </div>
            </div>
          </template>
          <h3>本事项的日记录</h3>
          <div class="journal__line">
            <button v-for="key in dates" :key="key" :aria-pressed="key === day" @click="day = key">{{ key }} · {{ task.journal[key] }} 分</button>
            <span v-if="!dates.length">尚未按日记工</span>
          </div>
          <p>每项最多 31 天，全工作台 240 条。删除事项将同时删除记工。选其他事项或日期时会重新载入已保存值。</p>
        </template>
        <p v-else>请先在首页添加待办。</p>
      </fieldset>
    </section>
  </el-dialog>
</template>

<script setup>
import { computed, inject, onBeforeUnmount, ref, watch } from "vue";
import { ElMessageBox } from "element-plus";
import { shift } from "@/utils/schedule.mjs";
import { monday, unassigned, weekReport, weekRows } from "@/utils/journal.mjs";
import { CsvSheet } from "@/utils/csv";

const props = defineProps({ today: { type: String, required: true } });
const emit = defineEmits(["close"]);
const { state, busy, error, sync, byId } = inject("desk");
const weekdays = "一二三四五六日";
const tasks = computed(() => state.value?.tasks || []);
const id = ref(tasks.value[0]?.id || ""), day = ref(props.today), minutes = ref("");
const target = ref(""), date = ref(""), moving = ref(false), weekly = ref(false), notice = ref("");
const task = computed(() => tasks.value.find(item => item.id === id.value));
const destination = computed(() => tasks.value.find(item => item.id === target.value));
const base = computed(() => task.value ? unassigned(task.value) : null);
const current = computed(() => task.value?.journal?.[day.value]);
const dates = computed(() => Object.keys(task.value?.journal || {}).sort().reverse());
const valid = computed(() => Boolean(shift(day.value, 0)) && Number.isInteger(minutes.value) && minutes.value >= 1 && minutes.value <= 1440);
const report = computed(() => state.value?.capacity && weekReport(tasks.value, state.value.capacity, monday(day.value), byId.value));
let alive = true;
onBeforeUnmount(() => { alive = false; });

/** @param {object} item 已授权任务。@param {number} i 位置。@returns {string} 序号区分同名任务。 */
function describe(item, i) {
  return [i + 1, item.title, byId.value.get(item.page)?.name, item.due, item.done ? "已完成" : ""].filter(Boolean).join(" · ");
}
/** @returns {void} 选中另一条记录时恢复已保存的数值和默认移记目标。 */
function reset() {
  minutes.value = current.value ?? "";
  target.value = id.value;
  date.value = day.value;
  moving.value = false;
  notice.value = "";
}
/** 切换工具时移除与新操作无关的旧成功提示。 */
watch(weekly, () => { notice.value = ""; });
watch([day, id, task], reset, { immediate: true, flush: "sync" });
/** @param {string} value 日期。@param {string} [key] 事项。@returns {void} 从周报回到对应日记录。 */
function openDay(value, key) {
  day.value = value;
  if (key) id.value = key;
  reset();
  weekly.value = false;
}
/** @returns {Promise<void>} 读取新版，若原任务已移除则回到第一项。 */
async function refresh() {
  if (await sync() && !task.value) id.value = tasks.value[0]?.id || "";
}
/** @param {string} message 本次操作说明。@returns {Promise<boolean>} 取消返回 false。 */
async function confirmAction(message) {
  try {
    await ElMessageBox.confirm(message, "确认记工", { confirmButtonText: "确认", cancelButtonText: "取消" });
    return true;
  } catch { return false; }
}
/** @param {string} operation 记工操作。@returns {Promise<void>} 按已核对版本保存，其他操作或错误不改日记录。 */
async function submit(operation) {
  if (!task.value || busy.value) return;
  const snapshot = state.value;
  const command = { action: "journal", operation, id: id.value, day: day.value };
  if (operation === "move") Object.assign(command, { target: target.value, date: date.value });
  else if (operation !== "remove") command.minutes = minutes.value;
  const label = task.value.title + " · " + day.value;
  const prompts = {
    move: label + " 的 " + current.value + " 分钟移至 " + destination.value?.title + " · " + date.value + "？",
    remove: "确认撤销 " + label + " 的 " + current.value + " 分钟并扣减累计？",
    set: label + " 从 " + current.value + " 分钟改为 " + minutes.value + " 分钟？",
  };
  if (current.value && !await confirmAction(prompts[operation])) return;
  if (!alive || state.value !== snapshot) return;
  notice.value = "";
  if (await sync(command)) {
    if (operation === "move") openDay(command.date, command.target);
    notice.value = "记工已保存";
  }
}
/** @returns {Promise<void>} 经确认重新读取，工作区或范围变化则取消导出，无网络上传。 */
async function download() {
  if (!report.value?.rows.length || busy.value) return;
  const revision = state.value.revision, start = report.value.days[0].day;
  const before = JSON.stringify(weekRows(report.value));
  if (!await confirmAction("下载 " + start + " 起七天的个人事项、页面和记工分钟？请妥善保管。")) return;
  if (!alive || !await sync() || !alive) return;
  if (state.value.revision !== revision || !report.value || start !== report.value.days[0].day ||
      JSON.stringify(weekRows(report.value)) !== before) {
    notice.value = "周报已有变化，请核对后重试。";
    return;
  }
  try {
    new CsvSheet(["工作日", "事项", "关联页面", "实耗分钟"], weekRows(report.value)).download("记工周报-" + start + ".csv");
    notice.value = "已发起记工明细下载";
  } catch { notice.value = "无法下载，请重试。"; }
}
</script>

<style scoped lang="scss">
.journal {
  max-height: 70dvh; overflow: auto; padding: 4px; line-height: 1.6; overflow-wrap: anywhere;
  fieldset { min-width: 0; border: 0; padding: 0; margin: 0; }
  legend, h3 { font-size: 15px; color: var(--app-ink); font-weight: 600; }
  p, h3 { margin: 9px 0; }
  label { display: grid; min-width: 0; gap: 4px; }
  button, select, input {
    min-width: 0; max-width: 100%; box-sizing: border-box; padding: 7px 10px; min-height: 36px;
    font: inherit; border: 1px solid var(--app-border); border-radius: var(--app-radius-sm);
    color: var(--app-ink); background: var(--app-surface);
  }
  button, summary { cursor: pointer; }
  button:disabled { opacity: .6; cursor: default; }
  button[aria-pressed=true] { border-color: var(--el-color-primary); background: var(--el-color-primary-light-9); font-weight: 600; }
  [role=alert], strong { color: var(--el-color-danger); }
  [role=status] { font-weight: 600; }
  meter { width: 100%; height: 18px; }
}
.journal__line { display: flex; align-items: end; flex-wrap: wrap; gap: 8px; margin-block: 10px; }
.journal__day { display: grid; grid-template-columns: 122px 1fr 200px; gap: 10px; align-items: center; margin: 5px 0; font-variant-numeric: tabular-nums; }
@media (max-width: 580px) {
  .journal__day { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 4px; border-bottom: 1px solid var(--app-border-soft); }
  .journal__day > :last-child { grid-column: 1 / -1; }
}
</style>
