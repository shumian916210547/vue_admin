<template>
  <el-dialog title="个人排期" :model-value="true" width="min(720px, 95vw)" top="5vh" append-to-body
    :show-close="!busy" :close-on-press-escape="!busy" :close-on-click-modal="false" @closed="emit('close')">
    <section class="agenda">
      <p v-if="error" role="alert">{{ error }} <el-button size="small" :disabled="busy" @click="sync()">重新读取</el-button></p>
      <p v-if="notice" role="status">{{ notice }}</p>
      <fieldset v-if="state?.planning" :disabled="busy">
        <details ref="maker">
          <summary>按周期创建</summary>
          <div class="agenda__form">
            <label>事项标题<input v-model="title" maxlength="72" placeholder="例如月底核账"></label>
            <label>关联页面<select aria-label="关联页面" v-model="page">
              <option value="">不关联</option>
              <option v-for="item in pages" :key="item.id" :value="item.id">{{ item.group }} / {{ item.name }}</option>
            </select></label>
            <label>{{ rhythm === "end" ? "首月参考日" : "首次日期" }}<input type="date" v-model="start" min="1000-01-01" max="9999-12-31"></label>
            <label>重复方式<select aria-label="重复方式" v-model="rhythm">
              <option value="weekly">每周</option><option value="monthly">每月同日</option>
              <option value="custom">每周指定几天</option><option value="end">每月最后一个周一至周五</option>
              <option value="daily">每天</option><option value="weekday">周一至周五</option>
            </select></label>
            <label>创建期数<input type="number" min="2" max="12" v-model.number="periods"></label>
            <label><input type="checkbox" v-model="important">全部标为重要</label>
          </div>
          <div class="agenda__bar" v-if="rhythm === 'custom'" role="group" aria-label="选择重复星期">
            <label v-for="(label, i) in weekLabels" :key="i"><input v-model="repeatDays" type="checkbox" :value="(i + 1) % 7">{{ label }}</label>
            <span>首次日期须在所选星期内。</span>
          </div>
          <p v-if="rhythm === 'end'">首月参考日只确定月份，首期可能早于参考日。月末遇周六、日回退至周五。</p>
          <p>仅本次创建 2 至 12 条独立事项，不会自动续期。短月按月末，周一至周五不含周末，未扣除节假日。请勿输入敏感信息。</p>
          <p v-if="dates.length">计划日期 · {{ dates.join("、") }}</p>
          <p v-else role="alert">请核对首次日期、工作日和期数。</p>
          <p v-if="seriesWarning" role="alert">{{ seriesWarning }}</p>
          <el-button size="small" type="primary" :disabled="!dates.length || !title.trim() || !!seriesWarning" @click="create">确认排期</el-button>
        </details>
        <h3>未完成安排</h3>
        <div class="agenda__bar">
          <el-button size="small" :disabled="!shift(anchor,-7)" @click="anchor = shift(anchor,-7)">前七天</el-button>
          <el-button size="small" @click="anchor = today">回到今天</el-button>
          <label>起始日<input type="date" v-model="anchor" min="1000-01-01" max="9999-12-25"></label>
          <el-button size="small" :disabled="!shift(anchor,13)" @click="anchor = shift(anchor,7)">后七天</el-button>
        </div>
        <p v-if="!days.length" role="alert">请选择可覆盖七个完整日历日的起始日。</p>
        <div class="agenda__week" v-else>
          <button v-for="item in days" :key="item.date" type="button" :aria-pressed="focus === item.date"
            :aria-label="item.date + ' 共 ' + item.total + ' 项'" @click="focus = item.date">
            {{ item.date.slice(5) }}<small>{{ item.weekday }}{{ item.date === today ? " · 今天" : "" }}</small><strong>{{ item.total }} 项</strong><small>重要 {{ item.high }}</small>
          </button>
        </div>
        <div class="agenda__form">
          <label>检索待办<input v-model="word" type="search" placeholder="标题或关联页面" maxlength="72"></label>
          <label>范围<select aria-label="范围" v-model="focus">
            <option value="">全部日期</option><option value="week" :disabled="days.length !== 7">以上七天</option>
            <option value="none">尚未排期</option><option v-for="item in days" :key="item.date">{{ item.date }}</option>
          </select></label>
        </div>
        <p role="status">日历按全部未完成事项统计。筛选后共 {{ listed.length }} 项，已选 {{ picked.length }} 项，最多选 20 项。</p>
        <div class="agenda__bar" v-if="listed.length">
          <el-button size="small" :disabled="listed.length > 20 || picked.length === listed.length" @click="picked = listed.map(row => row.id)">选中全部匹配</el-button>
          <span v-if="listed.length > 20">超出 20 项，请先缩小范围。</span>
          <el-button size="small" v-if="word || focus" @click="clear">清除范围与检索</el-button>
        </div>
        <el-button size="small" v-else-if="word || focus" @click="clear">清除范围与检索</el-button>
        <div class="agenda__list">
          <label v-for="item in listed" :key="item.id">
            <input type="checkbox" v-model="picked" :value="item.id" :disabled="picked.length >= 20 && !picked.includes(item.id)">
            <span>{{ item.title }} · {{ item.due || "未安排" }} {{ item.priority === "high" ? "· 重要" : "" }}
              {{ byId.get(item.page)?.name || "" }}{{ pending(item) ? " · 有步骤或跟进未处理" : "" }}</span>
          </label>
          <p v-if="!listed.length">当前没有匹配的未完成事项。</p>
        </div>
        <template v-if="selection.length">
          <div class="agenda__bar">
            <el-button size="small" @click="picked = []">取消选择</el-button>
            <el-button size="small" :disabled="!dated" @click="download">下载日历文件</el-button>
            <el-button size="small" :disabled="selection.some(pending)" @click="settle">完成所选</el-button>
            <span v-if="selection.some(pending)" role="alert">所选中还有步骤或跟进待处理，请先回首页处理。</span>
          </div>
          <p v-if="selection.some(item => item.slot)">调整截止日不会移动已安排的时段，修改后请核对时段计划。</p>
          <p>日历文件包含标题和日期，只能下载已排期项。重复导入可能重复创建，请妥善保管。</p>
          <div class="agenda__form">
            <label>调整方式<select aria-label="调整方式" v-model="adjust"><option value="delay">整体平移</option><option value="same">指定日期</option><option value="working" v-if="state.capacity">按个人出勤日平移</option></select></label>
            <label v-if="adjust !== 'same'">移动天数<input type="number" min="-90" max="90" v-model.number="delay"></label>
            <label v-else>改至日期<input type="date" min="1000-01-01" max="9999-12-31" v-model="date"></label>
          </div>
          <p v-if="adjust === 'working'">只计工时安排中可用分钟大于零的日期，含例外日。负数向前，最多查找 366 天，不自动检查剩余容量。</p>
          <p v-if="collision" role="alert">改期后同页同日将出现同名事项，请先区分。</p>
          <p v-else-if="!valid">平移适用于有日期的事项，最多前后 90 天。每项都需改到新的有效日期。</p>
          <p v-else v-for="item in plan" :key="item.id">{{ item.title }} · {{ item.previous || "未安排" }} → {{ item.due }}</p>
          <el-button size="small" type="primary" :disabled="!valid" @click="move">确认改期</el-button>
        </template>
      </fieldset>
    </section>
  </el-dialog>
</template>
<script setup>
import { ref, computed, inject, watch, nextTick } from "vue";
import { ElMessageBox } from "element-plus";
import { calendar, shift, sequence, weekdays, monthEnds, shiftWorking } from "@/utils/schedule.mjs";
import { pending } from "@/utils/progress.mjs";
import { taskList } from "@/service/desk";

const props = defineProps({ today: { type: String, required: true } });
const emit = defineEmits(["close"]);
const { state, busy, error, pages, byId, sync } = inject("desk");
const title = ref(""), page = ref(""), rhythm = ref("weekly"), periods = ref(3), important = ref(false);
const maker = ref(null), notice = ref(""), start = ref(props.today), anchor = ref(props.today);
const focus = ref(""), word = ref(""), picked = ref([]), adjust = ref("delay"), delay = ref(1), date = ref("");
const weekLabels = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const repeatDays = ref([]);
const dates = computed(() => {
  if (rhythm.value === "custom") return weekdays(start.value, periods.value, repeatDays.value);
  if (rhythm.value === "end") return monthEnds(start.value, periods.value);
  return sequence(start.value, rhythm.value, periods.value);
});
const seriesWarning = computed(() => {
  const all = state.value?.tasks || [];
  if (all.length + dates.value.length > 60) return "本次创建将超过 60 项，请先整理待办。";
  if (all.some(item => item.title === title.value.trim() && item.page === (page.value || null) && dates.value.includes(item.due))) {
    return "已有同页同日同名事项，请核对后调整。";
  }
  return "";
});
const open = computed(() => taskList(state.value?.tasks || [], props.today, "open"));
const days = computed(() => {
  const week = sequence(anchor.value, "daily", 7).map(date => ({
    date, total: 0, high: 0, weekday: weekLabels[(new Date(date).getUTCDay() + 6) % 7],
  }));
  const daysByDate = new Map(week.map(item => [item.date, item]));
  for (const item of open.value) {
    const summary = daysByDate.get(item.due);
    if (!summary) continue;
    summary.total++;
    if (item.priority === "high") summary.high++;
  }
  return week;
});
const term = computed(() => word.value.trim().toLowerCase());
const listed = computed(() => open.value.filter((row) => {
  if (term.value && ![row.title, byId.value.get(row.page)?.name].some((v) => v?.toLowerCase().includes(term.value))) return false;
  if (focus.value === "week") return days.value.some((item) => item.date === row.due);
  return !focus.value || (focus.value === "none" ? !row.due : row.due === focus.value);
}));
const selection = computed(() => listed.value.filter((row) => picked.value.includes(row.id)));
const dated = computed(() => selection.value.every((item) => item.due));
const plan = computed(() => selection.value.map((item) => ({ id: item.id, title: item.title, previous: item.due,
  due: adjust.value === "working" ? shiftWorking(item.due, delay.value, state.value?.capacity) :
    adjust.value === "same" ? shift(date.value, 0) : Math.abs(delay.value) <= 90 ? shift(item.due, delay.value) : "" })));
const collision = computed(() => {
  const moves = new Map(plan.value.map(item => [item.id, item.due]));
  const seen = new Map();
  for (const task of state.value?.tasks || []) {
    const due = moves.get(task.id) || task.due;
    const key = JSON.stringify([task.page, task.title, due]);
    if (seen.has(key) && (moves.has(task.id) || seen.get(key))) return true;
    seen.set(key, moves.has(task.id));
  }
  return false;
});
const valid = computed(() => !collision.value && plan.value.length && plan.value.every((row) => row.due && row.due !== row.previous));
watch([word, focus, () => state.value?.revision], () => { picked.value = []; });
watch(anchor, () => { focus.value = "week"; picked.value = []; });
/** @returns {void} 恢复全部未完成事项并清除选取。 */
function clear() { focus.value = word.value = ""; picked.value = []; }

/** @param {string} message 预览确认。 @returns {Promise<boolean>} 取消或数据变化时不写入。 */
async function approve(message) {
  notice.value = "";
  const before = state.value;
  try { await ElMessageBox.confirm(message, "核对个人安排", { confirmButtonText: "继续保存", cancelButtonText: "取消" }); }
  catch { return false; }
  if (before !== state.value || busy.value) { notice.value = "清单已变化，请重新确认。"; return false; }
  return true;
}
/** @returns {Promise<void>} 只写本次明确预览的日期，不创建后台任务。 */
async function create() {
  if (!dates.value.length || seriesWarning.value || !await approve("创建「" + title.value + "」共 " + dates.value.length + " 项？")) return;
  const task = { title: title.value, priority: important.value ? "high" : "normal", due: dates.value[0], page: page.value || null };
  if (await sync({ action: "series", task, dates: dates.value })) {
    notice.value = "已创建 " + dates.value.length + " 项";
    maker.value.open = false;
    anchor.value = dates.value[0];
    await nextTick();
    title.value = word.value = focus.value = page.value = "";
    important.value = false;
  }
}
/** @returns {Promise<void>} 统一按当前版本改期。未选或当前不可见的项不发送。 */
async function move() {
  if (!valid.value || !await approve("确认按预览修改 " + plan.value.length + " 项的日期？")) return;
  if (await sync({ action: "reschedule", rows: plan.value.map(({ id, due }) => ({ id, due })) })) notice.value = "已按预览改期";
}
/** @returns {Promise<void>} 强制确认，原单项重新打开入口保留。 */
async function settle() {
  if (!await approve("将选中的 " + selection.value.length + " 项标记为已完成？")) return;
  if (await sync({ action: "settle", rows: selection.value.map(({ id }) => ({ id })) })) notice.value = "已完成所选事项";
}
/** @returns {Promise<void>} 下载前重新请求本人权限和最新版本，只写本机文件，不向外部服务发送任何内容。 */
async function download() {
  const version = state.value.revision, ids = selection.value.map((row) => row.id);
  if (!dated.value || !ids.length || !await sync()) return;
  const current = open.value.filter((item) => ids.includes(item.id));
  if (version !== state.value?.revision || current.length !== ids.length) {
    notice.value = "清单或权限已变化，请重新选择。";
    picked.value = [];
    return;
  }
  try {
    const content = calendar(current, new Date());
    const url = URL.createObjectURL(new Blob([content], { type: "text/calendar;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "个人排期.ics";
    link.click();
    notice.value = "已发起 " + current.length + " 项全天日历的下载。";
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch { notice.value = "无法生成日历，请检查所选事项和日期。"; }
}
</script>
<style scoped lang="scss">
.agenda { max-height: 72vh; overflow: auto; color: var(--app-ink); overflow-wrap: anywhere; line-height: 1.55; }
.agenda fieldset { border: 0; min-width: 0; padding: 0; margin: 0; }
.agenda details { border: 1px solid var(--app-border-soft); border-radius: 10px; padding: 12px; }
.agenda summary { cursor: pointer; color: var(--el-color-primary); }
.agenda p, .agenda h3 { margin: 10px 0; }
.agenda__bar { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.agenda__bar .el-button { margin-left: 0; }
.agenda__week, .agenda__form { display: grid; gap: 8px; margin-block: 10px; grid-template-columns: repeat(7,minmax(0,1fr)); }
.agenda__week button {
  display: grid; gap: 4px; cursor: pointer; background: var(--app-surface); border: 1px solid var(--app-border-soft);
  color: inherit; padding: 8px 2px; border-radius: 8px;
  &[aria-pressed=true] { border-color: var(--el-color-primary); outline: 1px solid var(--el-color-primary); }
}
.agenda__form { grid-template-columns: repeat(2,minmax(0,1fr)); }
.agenda__list { display: grid; gap: 4px; overflow: auto; max-height: 180px; }
.agenda__list label { display: flex; gap: 8px; align-items: center; padding-block: 6px; }
.agenda input:not([type=checkbox]), .agenda select {
  display: block; color: inherit; background: var(--app-surface); padding: 6px; border-radius: 6px;
  width: 100%; min-width: 0; box-sizing: border-box; border: 1px solid var(--app-border-soft);
}
.agenda [role=alert] { color: var(--el-color-danger); }
@media (max-width: 570px) {
  .agenda__week { grid-template-columns: repeat(4,minmax(0,1fr)); }
  .agenda__form { grid-template-columns: minmax(0,1fr); }
}
</style>
