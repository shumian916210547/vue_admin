<template>
  <el-dialog title="工时安排" :model-value="true" width="min(740px, 95vw)" top="5vh" append-to-body
    :show-close="!busy" :close-on-press-escape="!busy" :close-on-click-modal="false" @closed="emit('close')">
    <section class="work" :aria-busy="busy">
      <p v-if="error" role="alert">{{ error }} <el-button size="small" :disabled="busy" @click="refresh">重新读取</el-button></p>
      <p v-if="notice" role="status">{{ notice }}</p>
      <template v-if="state?.capacity">
        <nav aria-label="工时工具">
          <button v-for="(label, key) in tabs" :key="key" type="button" :aria-pressed="tab === key" :disabled="busy" @click="change(key)">{{ label }}</button>
        </nav>
        <fieldset v-if="tab === 'effort'" :disabled="busy">
          <legend>按事项记录分钟数</legend>
          <p v-if="!tasks.length">请先在工作台添加待办。</p>
          <template v-else>
            <label>选择事项
              <select v-model="taskId" aria-label="工时事项" @change="setValues">
                <option v-for="(row, i) in tasks" :key="row.id" :value="row.id">{{ i + 1 }} · {{ describe(row) }}</option>
              </select>
            </label>
            <div class="work__line">
              <label>预计分钟<input v-model="estimate" aria-label="预计分钟" type="number" min="1" max="1440"></label>
              <label>累计实耗<input v-model="spent" :readonly="hasJournal" aria-label="累计实耗" type="number" min="0" max="100000"></label>
            </div>
            <p v-if="hasJournal">累计实耗包含日记录，只能在记工簿调整。仍可在此修改预计分钟。</p>
            <p v-else>留空会清除该项数值。实耗是累计数，不累加，不会改变完成状态。</p>
            <button type="button" @click="saveTime">保存工时</button>
          </template>
        </fieldset>
        <fieldset v-if="tab === 'capacity'" :disabled="busy">
          <legend>每周可用分钟</legend>
          <p>零表示不安排。指定日期会覆盖周设置。最多 30 个例外，保存时整组替换。</p>
          <div class="work__line">
            <label v-for="(name, i) in weekdays" :key="name">{{ name }}<input v-model="week[i]" :aria-label="name + '可用分钟'" type="number" min="0" max="1440"></label>
          </div>
          <div v-for="(item, i) in exceptions" :key="i" class="work__line">
            <label>例外日期<input v-model="item.day" type="date" :aria-label="'例外日期' + (i+1)"></label>
            <label>可用分钟<input v-model="item.minutes" type="number" min="0" max="1440" :aria-label="'例外分钟' + (i+1)"></label>
            <button type="button" @click="exceptions.splice(i, 1)">移除此日</button>
          </div>
          <button type="button" :disabled="exceptions.length >= 30" @click="exceptions.push({ day: '', minutes: 0 })">添加例外日</button>
          <button type="button" @click="saveWeek">保存可用时间</button>
        </fieldset>
        <fieldset v-if="tab === 'plan'" :disabled="busy">
          <legend>窗口内分配剩余时间</legend>
          <div class="work__line">
            <label>开始日期<input v-model="start" aria-label="安排起始" type="date"></label>
            <label>天数<input v-model="count" type="number" aria-label="安排天数" min="1" max="31"></label>
          </div>
          <p>可以不选事项直接查负荷。按截止日扣除未完成事项的全部估时。缺估时的日期暂停分配。</p>
          <p>最多选 20 项，重要优先，同级按原顺序。整项放入最早容纳的日期。</p>
          <p>无日期且未估时 {{ unpriced }} 项，需先记录预计分钟。</p>
          <div class="work__candidates">
            <label v-for="item in choices" :key="item.id">
              <input v-model="selected" type="checkbox" :value="item.id" :disabled="selected.length >= 20 && !selected.includes(item.id)">
              {{ item.priority === "high" ? "重要 · " : "" }}{{ describe(item) }} · {{ item.estimate }} 分
            </label>
          </div>
          <button type="button" @click="propose">查看负荷与建议</button>
          <template v-if="proposal">
            <p role="status">拟安排 {{ proposal.moves.length }} 项，放不下 {{ proposal.left.length }} 项</p>
            <ol class="work__days">
              <li v-for="item of proposal.days" :key="item.day">
                <strong>{{ item.day }}</strong>
                已排 {{ item.used }} · 新增 {{ item.added }} · 可用 {{ item.limit }}
                <strong v-if="item.used > item.limit">超出 {{ item.used - item.limit }} 分</strong>
                <span v-if="item.unknown">缺估时 {{ item.unknown }} 项</span>
                <span v-else-if="item.used <= item.limit">余 {{ item.limit - item.used - item.added }} 分</span>
              </li>
            </ol>
            <p v-for="move in proposal.moves" :key="move.id">{{ move.due }} ← {{ lookup(move.id) }}</p>
            <p v-for="id in proposal.left" :key="id">保持无日期 · {{ lookup(id) }}</p>
            <button v-if="proposal.moves.length" type="button" @click="commit">按建议设置截止日</button>
          </template>
        </fieldset>
        <section v-if="tab === 'review'">
          <p>已完成事项中，{{ paired.length }} 项有完整记录，{{ missing }} 项缺少估时或实耗。</p>
          <template v-if="paired.length">
            <p>预计 {{ total.estimate }} 分 · 实耗 {{ total.spent }} 分 · 超时 {{ total.over }} 分 · 节余 {{ total.saved }} 分</p>
            <p v-for="row in paired" :key="row.id">{{ describe(row) }} · 预计 {{ row.estimate }} · 实耗 {{ row.spent }} · 差额 {{ row.spent - row.estimate }}</p>
          </template>
          <p>仅统计目前保留且有权查看的已完成事项。清理待办将一并移除对应记录。</p>
        </section>
        <small>只用于本人的工作安排。每个页签请单独保存，切换会清除未保存的输入。不会通知他人。</small>
      </template>
    </section>
  </el-dialog>
</template>

<script setup>
import { computed, inject, ref, watch } from "vue";
import { ElMessageBox } from "element-plus";
const props = defineProps({ today: String });
const emit = defineEmits(["close"]);
const { state, busy, error, sync, byId } = inject("desk");
const tabs = { effort: "事项工时", capacity: "可用时间", plan: "负荷试排", review: "完工复盘" };
const weekdays = ["周一","周二","周三","周四","周五","周六","周日"];
const tab = ref("effort"), notice = ref("");
const tasks = computed(() => state.value?.tasks || []);
const paired = computed(() => tasks.value.filter(item => item.done && item.estimate && item.spent != null));
const missing = computed(() => tasks.value.filter(item => item.done).length - paired.value.length);
/** 超耗和节余分开累计，零实耗也保留。 */
const total = computed(() => paired.value.reduce((sum, item) => {
  sum.spent += item.spent;
  sum.estimate += item.estimate;
  sum.over += Math.max(0, item.spent - item.estimate);
  sum.saved += Math.max(0, item.estimate - item.spent);
  return sum;
}, { spent: 0, estimate: 0, over: 0, saved: 0 }));
const choices = computed(() => tasks.value.filter(item => !item.done && !item.due && item.estimate));
const unpriced = computed(() => tasks.value.filter(item => !item.done && !item.due && !item.estimate).length);
const taskId = ref(""), estimate = ref(""), spent = ref(""), week = ref([]), exceptions = ref([]);
const hasJournal = computed(() => Boolean(tasks.value.find(row => row.id === taskId.value)?.journal));
const start = ref(props.today), count = ref(7), selected = ref([]), proposal = ref(null);
/** @param {object} item 当前可见事项。 @returns {string} 名称、所属页面与日期。 */
function describe(item) {
  return [item.title, byId.value.get(item.page)?.name, item.due, item.done ? "已完成" : ""].filter(Boolean).join(" · ");
}
/** @param {string} id 服务端已核对的本人事项。 @returns {string} 仅从当前可见集合显示标题。 */
function lookup(id) { return tasks.value.find(item => item.id === id)?.title || "不可用"; }
/** @returns {void} 切换事项后从当前快照填入工时。 */
function setValues() {
  const item = tasks.value.find(row => row.id === taskId.value);
  estimate.value = item?.estimate ?? "";
  spent.value = item?.spent ?? "";
  notice.value = "";
}
/** @param {string} target 当前页签。 @returns {void} 重置为已保存状态并丢弃旧试排。 */
function change(target) {
  tab.value = target;
  if (!tasks.value.some(item => item.id === taskId.value)) taskId.value = tasks.value[0]?.id || "";
  setValues();
  week.value = [...(state.value?.capacity?.week || [])];
  exceptions.value = (state.value?.capacity?.overrides || []).map(row => ({ ...row }));
  selected.value = [];
  proposal.value = null;
}
watch(() => [state.value?.revision, ...(state.value?.tasks || []).map(row => row.id)].join(","), () => change(tab.value), { immediate: true, flush: "sync" });
watch([selected, start, count], () => { proposal.value = null; notice.value = ""; }, { flush: "sync" });
/** @returns {Promise<void>} 用户主动重读，旧试排失效。 */
async function refresh() { await sync(); change(tab.value); }
/** @returns {Promise<void>} 版本化替换所选任务的工时，失败保留输入。 */
async function saveTime() {
  if (await sync({ action: "effort", id: taskId.value, estimate: estimate.value === "" ? null : estimate.value,
    spent: spent.value === "" ? null : spent.value })) notice.value = "工时已保存";
}
/** @returns {Promise<void>} 只保存个人容量日历，既有事项日期不变。 */
async function saveWeek() {
  if (await sync({ action: "calendar", week: week.value, overrides: exceptions.value })) notice.value = "可用时间已保存";
}
/** @returns {object} 试排及确认使用相同窗口和本人所选无日期事项。 */
function selection() { return { start: start.value, count: count.value, selected: [...selected.value] }; }
/** @returns {Promise<void>} 仅读取预览，不设置日期。 */
async function propose() {
  proposal.value = null;
  if (await sync({ action: "previewLoad", ...selection() })) proposal.value = state.value.proposal;
}
/** @returns {Promise<void>} 明确确认，若工作台刷新或预览失效，不继续原提交。 */
async function commit() {
  const current = proposal.value;
  if (!current?.moves.length) return;
  try { await ElMessageBox.confirm("只为预览中可容纳的 " + current.moves.length + " 项设置截止日，其他事项不变。", "确认个人安排",
    { confirmButtonText: "确认安排", cancelButtonText: "取消" }); }
  catch { return; }
  if (proposal.value !== current) return;
  if (await sync({ action: "scheduleLoad", ...selection(), proposal: current })) notice.value = "已按预览设置日期";
  else proposal.value = null;
}
</script>

<style lang="scss" scoped>
.work { max-height: 70dvh; overflow: auto; padding: 5px; color: var(--app-text); line-height: 1.65; overflow-wrap: anywhere; }
.work fieldset { min-width: 0; border: 1px solid var(--app-border); margin: 8px 0; padding: 6px 10px; border-radius: var(--app-radius-sm); }
.work nav, .work__line { display: flex; flex-wrap: wrap; gap: 6px; margin-block: 6px; align-items: end; }
.work p { margin: 7px 0; }
.work [role=status] { font-weight: 600; color: var(--app-ink); padding-block: 5px; }
.work label { display: grid; min-width: 0; gap: 3px; }
.work button, .work input, .work select { min-width: 0; max-width: 100%; box-sizing: border-box; border: 1px solid var(--app-border); color: var(--app-ink); background: var(--app-surface); padding: 7px; border-radius: var(--app-radius-sm); font: inherit; }
.work button { margin-block: 3px; cursor: pointer; }
.work button[aria-pressed=true] { background: var(--el-color-primary); color: var(--el-color-white); }
.work input[type=number] { width: 100px; }
.work__candidates, .work__days { max-height: 210px; overflow: auto; padding: 4px; display: grid; gap: 5px; }
.work__candidates label { display: flex; align-items: center; min-height: 28px; }
.work__days li { display: grid; gap: 2px; border-top: 1px solid var(--app-border); padding-block: 5px; }
.work [role=alert] { color: var(--el-color-danger); }
</style>
