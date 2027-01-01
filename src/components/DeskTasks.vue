<template>
  <section ref="desk" class="desk" aria-label="我的工作台">
    <div class="desk__heading">
      <h2 tabindex="-1">我的待办 <small v-if="state">{{ counts.open }} 项未完成</small></h2>
      <div class="desk__buttons">
        <el-button :loading="busy" size="small" @click="sync()">刷新工作台</el-button>
        <el-button v-if="state?.checklistSupport" size="small" :disabled="busy" @click="lists = true">清单模板</el-button>
        <el-button v-if="state?.journalSupport" size="small" :disabled="busy" @click="journal = true">记工簿</el-button>
        <el-button v-if="state?.capacity" size="small" :disabled="busy" @click="loadOpen = true">工时安排</el-button>
        <el-button v-if="state?.slotSupport" size="small" :disabled="busy" @click="slots = true">时段计划</el-button>
        <el-button v-if="state?.planning" size="small" :disabled="busy" @click="planning = true">个人排期</el-button>
        <el-button type="primary" :disabled="!state || busy" size="small" @click="edit()">添加待办</el-button>
      </div>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="state">
      <div class="desk__buttons" role="group" aria-label="筛选待办">
        <el-button v-for="choice in filters" :key="choice.id" size="small" :type="filter === choice.id ? 'primary' : 'default'"
          :aria-pressed="filter === choice.id" @click="select(choice.id)">{{ choice.label }} {{ counts[choice.id] }}</el-button>
        <el-button v-if="filter === 'done' && !word && !narrow && filtered.length" size="small" text type="danger" :disabled="busy" @click="remove()">清理已完成</el-button>
      </div>
      <div v-if="state.progressSupport && tasks.length" class="desk__buttons">
        <el-button v-if="followCount" size="small" :disabled="busy" @click="showDue">应跟进 {{ followCount }}</el-button>
        <el-button v-if="counts.open" size="small" :disabled="busy" @click="briefOpen = true">交接核对</el-button>
        <el-button v-if="counts.done" size="small" :disabled="busy" @click="recapOpen = true">完工回顾</el-button>
      </div>
      <div class="desk__buttons" v-if="tasks.length || word">
        <el-input v-model="word" type="search" maxlength="72" clearable size="small" aria-label="检索当前待办分类" placeholder="按标题或页面查找" style="max-width:230px" />
        <span role="status">匹配 {{ filtered.length }} 项</span>
      </div>
      <details v-if="tasks.length || narrow" class="desk__criteria">
        <summary>按页面、期限与工时筛选{{ narrow ? " · 已启用" : "" }}</summary>
        <div class="desk__inputs">
          <label>关联范围<select v-model="criteria.linked" aria-label="待办关联范围">
            <option value="">全部页面</option>
            <option value="none">未关联页面</option>
            <option v-for="item in available" :key="item.id" :value="'id:' + item.id">{{ item.group }} / {{ item.name }}</option>
            <option v-if="unavailable" :value="criteria.linked" disabled>原页面暂无可用事项</option>
          </select></label>
          <label>截止范围<select v-model="criteria.period" aria-label="待办截止范围">
            <option value="">不限日期</option><option value="none">待安排日期</option>
            <option value="week">含今天共七天</option><option value="range">指定起止日</option>
          </select></label>
          <template v-if="criteria.period === 'range'">
            <label>开始日<input type="date" v-model="criteria.start" aria-label="截止开始日" /></label>
            <label>结束日<input type="date" v-model="criteria.end" aria-label="截止结束日" /></label>
          </template>
          <label v-if="state.progressSupport">执行进度<select v-model="criteria.phase" aria-label="执行进度">
            <option value="">全部进度</option><option value="unfinished">步骤未完</option><option value="ready">步骤已齐且无跟进</option>
            <option value="allFollow">有跟进安排</option><option value="due">今天或之前应跟进</option><option value="repeated">延期两次及以上</option>
            <option v-for="(label, key) in kinds" :key="key" :value="key">{{ label }}</option>
          </select></label>
          <label>工时核查<select v-model="criteria.time" aria-label="待办工时核查">
            <option value="">不限工时</option><option value="missing">未估时</option>
            <option value="empty">未记实耗</option><option value="recorded">已记实耗（含零）</option><option value="over">实耗超出预计</option>
          </select></label>
          <label>排序<select v-model="criteria.rank" aria-label="待办顺序">
            <option value="">截止日优先</option><option value="priority">重要优先</option>
            <option v-if="state.progressSupport" value="follow">跟进日优先</option>
            <option value="short">预计用时短优先</option><option value="spent">实耗用时长优先</option><option value="over">超时多优先</option>
          </select></label>
        </div>
        <p v-if="summary" role="status" class="desk__totals">全部匹配共 {{ filtered.length }} 项，含其他段。已估 {{ summary.estimated }} 项共 {{ summary.estimate }} 分钟，
          已记 {{ summary.recorded }} 项共 {{ summary.spent }} 分钟。<span v-if="summary.comparable">同项可比 {{ summary.comparable }} 项，实耗减预计 {{ summary.delta }} 分钟。</span>
          <span v-else>暂无同项工时对照。</span>
        </p>
      </details>
      <div v-if="narrow || word" class="desk__buttons">
        <button v-for="chip in chips" :key="chip.key" type="button" class="desk__chip"
          :aria-label="'移除条件 ' + chip.text" @click="clearChip(chip.key)">{{ chip.text }} ×</button>
        <el-button size="small" @click="resetSearch">清除待办筛选</el-button>
        <span v-if="review.error" role="alert">{{ review.error }}</span>
      </div>
      <p v-if="(word || narrow) && !filtered.length && !review.error" class="desk__empty">当前分类没有匹配项，请调整关键词或条件。</p>
      <p v-else-if="review.error" class="desk__empty">补齐条件后可继续核对。</p>
      <p v-else-if="!filtered.length" class="desk__empty">{{ filter === "open" ? "没有未完成事项。可添加待办，关联下次要处理的页面。" : "此分类暂无事项。" }}</p>
      <div v-if="filtered.length" class="desk__buttons">
        <el-button size="small" :disabled="busy" @click="downloadTasks">下载匹配的待办 CSV（{{ filtered.length }} 项）</el-button>
        <span class="desk__export-help">包括所有匹配段，含个人标题及工时，文件请妥善保管。</span>
      </div>
      <p v-if="exportNotice" role="status" class="desk__export-help">{{ exportNotice }}</p>
      <el-button v-if="state.taskBatch && filtered.length" :disabled="busy" size="small" @click="batch = true">批量整理</el-button>
      <DeskBatch v-if="batch" :items="filtered" :completed="filter === 'done'" @close="batch = false" @applied="applied" />
      <p v-if="filtered.length > visible.length" class="desk__range">正在显示第 {{ part * 8 + 1 }}–{{ part * 8 + visible.length }} 项，共 {{ filtered.length }} 项</p>
      <article v-for="(item, index) in visible" :key="item.id" tabindex="-1" class="desk__row" :aria-label="item.title">
        <el-checkbox :model-value="item.done" :aria-label="(item.done ? '重新打开' : '完成') + item.title"
          :disabled="busy || (!item.done && pending(item))" @change="finish(item, $event, index)" />
        <div class="desk__note">
          <strong :id="labelId + index">{{ item.title }}</strong>
          <small v-if="item.slot" class="desk__minutes">计划 {{ slotLabel(item.slot) }}</small>
          <small v-if="item.steps || item.follow" class="desk__minutes">{{ statusLine(item, today) }}{{ pending(item) ? " · 请先处理再完成" : "" }}</small>
          <small v-if="item.follow" class="desk__minutes">下一步 · {{ item.follow.next }}</small>
          <small v-if="item.done && item.completedAt" class="desk__minutes">完成于 {{ finishedOn(item.completedAt) }}</small>
          <small v-if="narrow" class="desk__minutes">预计 {{ item.estimate ?? "未填" }} · 实耗 {{ item.spent ?? "未填" }}（分钟）</small>
          <div class="desk__buttons">
            <el-tag v-if="item.priority === 'high'" type="warning" size="small">重要</el-tag>
            <span v-if="item.due" :class="{ 'is-late': !item.done && item.due < today }">
              <span v-if="dueLabel(item, today)">{{ dueLabel(item, today) }} · </span><time :datetime="item.due">{{ item.due }}</time>
            </span>
            <el-button v-if="byId.has(item.page)" size="small" link type="primary" @click="visit(byId.get(item.page))">
              前往{{ byId.get(item.page).name }}
            </el-button>
          </div>
        </div>
        <el-button v-if="state.progressSupport && (!item.done || item.steps)" size="small" text :disabled="busy"
          :aria-label="'执行与跟进 ' + item.title" @click="progressId = item.id">执行</el-button>
        <el-button size="small" text :disabled="busy" :aria-describedby="labelId + index" @click="edit(item)">编辑</el-button>
        <el-button size="small" text type="danger" :disabled="busy" :aria-describedby="labelId + index" @click="remove(item, index)">删除</el-button>
      </article>
      <div v-if="filtered.length > 4" class="desk__buttons">
        <el-button link type="primary" @click="expand">{{ expanded ? "折叠" : "分段浏览" }}</el-button>
        <template v-if="expanded && filtered.length > 8">
          <el-button size="small" :disabled="part === 0" @click="goTo(part - 1)">上一段</el-button>
          <span role="status">第 {{ part + 1 }} / {{ Math.ceil(filtered.length / 8) }} 段</span>
          <label>跳至
            <select class="desk__jump" aria-label="跳到待办段" :value="part" @change="goTo(Number($event.target.value))">
              <option v-for="n in Math.ceil(filtered.length / 8)" :key="n" :value="n - 1">第 {{ n }} 段</option>
            </select>
          </label>
          <el-button size="small" :disabled="(part+1)*8 >= filtered.length" @click="goTo(part + 1)">下一段</el-button>
        </template>
      </div>
      <div class="desk__recent">
        <div class="desk__heading">
          <strong>最近访问</strong>
          <el-switch :model-value="state.tracking" :disabled="busy" aria-label="同步最近访问"
            active-text="跨设备同步" @change="tracking" />
        </div>
        <p v-if="!state.tracking">开启后仅记住最近 6 个菜单，不保存查询参数。关闭将清空记录。</p>
        <p v-else-if="!recent.length">访问一个业务页面后，可以从这里继续工作。</p>
        <div v-else class="desk__buttons">
          <el-button v-for="item in recent" :key="item.id" size="small" @click="visit(item)">{{ item.name }}</el-button>
          <el-button size="small" text :disabled="busy" @click="clearRecent">清空最近访问</el-button>
        </div>
      </div>
    </template>
    <DeskChecklists v-if="lists" :today="today" @close="lists = false" />
    <DeskSlots v-if="slots" :today="today" @close="slots = false" />
    <DeskProgress v-if="progressId" :id="progressId" :today="today" @close="progressId = ''" />
    <DeskBrief v-if="briefOpen" :today="today" @edit="reviewDeadline" @close="briefOpen = false" />
    <DeskRecap v-if="recapOpen" :today="today" @close="recapOpen = false" />
    <DeskJournal v-if="journal" :today="today" @close="journal = false" />
    <DeskLoad v-if="loadOpen" :today="today" @close="loadOpen = false" />
    <DeskAgenda v-if="planning" :today="today" @close="planning = false" />
    <el-dialog v-model="editing" :title="draft.id ? '编辑待办' : '添加待办'" width="min(480px, 94vw)" append-to-body destroy-on-close
      :close-on-click-modal="false" :show-close="!busy" :close-on-press-escape="!busy" :before-close="closeEditor">
      <el-form label-position="top" :disabled="busy" @submit.prevent="save">
        <el-form-item label="事项标题" required>
          <el-input v-model="draft.title" maxlength="72" placeholder="例如复核新成员的岗位" show-word-limit />
        </el-form-item>
        <el-form-item label="关联页面">
          <el-select v-model="draft.page" filterable clearable placeholder="可选，仅列出已授权的页面">
            <el-option v-for="item in pages" :key="item.id" :label="item.group + ' / ' + item.name" :value="item.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="截止日期（本地日历）">
          <el-input v-model="draft.due" type="date" aria-label="截止日期" />
        </el-form-item>
        <el-form-item label="优先级">
          <el-radio-group v-model="draft.priority"><el-radio-button value="normal">普通</el-radio-button><el-radio-button value="high">重要</el-radio-button></el-radio-group>
        </el-form-item>
        <section v-if="refreshed" role="status" class="desk__resolve">
          <p>已合并未冲突的修改，请核对后再保存。{{ conflicts.length ? "请处理下列分歧。" : "" }}</p>
          <div v-for="entry in conflicts" :key="entry.key">
            <strong>{{ labels[entry.key] }}有修改</strong>
            <p>当前草稿 · {{ display(entry.key, draft[entry.key]) }}</p>
            <p>另一端 · {{ display(entry.key, entry.remote) }}</p>
            <div class="desk__buttons">
              <el-button size="small" @click="resolve(entry, false)">保留当前{{ labels[entry.key] }}</el-button>
              <el-button size="small" @click="resolve(entry, true)">使用另一端{{ labels[entry.key] }}</el-button>
            </div>
          </div>
        </section>
        <p v-if="issue && (draft.title || tasks.length >= 60)" role="alert">{{ issue }}</p>
        <p v-if="similar" role="status">已有同标题、同截止日和同关联页面的未完成事项。请核对后决定是否保存。</p>
        <p>仅自己可见。请勿填写密钥或敏感业务信息。</p>
        <p v-if="error" role="alert">{{ error }} <el-button text @click="sync()">刷新工作台</el-button></p>
      </el-form>
      <template #footer>
        <el-button :disabled="busy" @click="closeEditor()">取消</el-button>
        <el-button type="primary" :disabled="!!issue || !state || !!conflicts.length" :loading="busy" @click="save">保存待办</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup>
import { computed, defineAsyncComponent, inject, nextTick, onBeforeUnmount, ref, useId, watch } from "vue";
import { ElMessageBox, ElNotification } from "element-plus";
import { Mixins } from "@/mixins";
import { taskCounts, reconcile } from "@/utils/schedule.mjs";
import { slotLabel } from "@/utils/slots.mjs";
import { finishedOn, kinds, pending, statusLine } from "@/utils/progress.mjs";
import { taskCriteria, taskReview } from "@/utils/task-filter.mjs";
import { dueLabel, edited, similarTask, taskIssue } from "@/utils/task-editor.mjs";
import { taskList } from "@/service/desk";
import { CsvSheet } from "@/utils/csv";
import { taskExportColumns, taskExportRows } from "@/utils/task-export.mjs";

const DeskBatch = defineAsyncComponent(() => import("@/components/DeskBatch.vue"));
const batch = ref(false);
/** @param {number} count 已确认修改的事项数。@returns {void} 保持现有筛选，只在服务端成功后通知。 */
function applied(count) {
  batch.value = false;
  ElNotification.success({ title: "个人待办", message: "已处理 " + count + " 项，当前筛选仍保留" });
}
const DeskChecklists = defineAsyncComponent(() => import("@/components/DeskChecklists.vue"));
const lists = ref(false);
const DeskSlots = defineAsyncComponent(() => import("@/components/DeskSlots.vue"));
const slots = ref(false);
const DeskProgress = defineAsyncComponent(() => import("@/components/DeskProgress.vue"));
const DeskBrief = defineAsyncComponent(() => import("@/components/DeskBrief.vue"));
const briefOpen = ref(false);
/** @param {object} item 需要重新核对截止日的当前事项。 @returns {Promise<void>} 先关闭只读清单，再打开已有编辑器。 */
async function reviewDeadline(item) {
  briefOpen.value = false;
  await nextTick();
  const latest = state.value?.tasks.find(current => current.id === item.id && !current.done);
  if (mounted && latest) edit(latest);
}
const DeskRecap = defineAsyncComponent(() => import("@/components/DeskRecap.vue"));
const progressId = ref(""), recapOpen = ref(false);
const DeskJournal = defineAsyncComponent(() => import("@/components/DeskJournal.vue"));
const journal = ref(false);
const DeskLoad = defineAsyncComponent(() => import("@/components/DeskLoad.vue"));
const loadOpen = ref(false);
const DeskAgenda = defineAsyncComponent(() => import("@/components/DeskAgenda.vue"));
const planning = ref(false);
const props = defineProps({ now: { type: Date, required: true } });
const { state, error, denied, busy, pages, byId, recent, sync } = inject("desk");
const { toPage } = Mixins();
const filters = [
  { id: "open", label: "未完成" }, { id: "today", label: "今天" },
  { id: "late", label: "逾期" }, { id: "high", label: "重要" }, { id: "done", label: "已完成" },
];
const desk = ref(null);
const labelId = useId() + "-task-";
const filter = ref("open");
const expanded = ref(false);
const editing = ref(false);
const draft = ref({}), baseline = ref(null), conflicts = ref([]), refreshed = ref(false);
const labels = { title: "标题", due: "日期", priority: "优先级", page: "页面" };
const today = computed(() => {
  const now = props.now;
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
});
const tasks = computed(() => state.value?.tasks || []);
const issue = computed(() => taskIssue(draft.value, tasks.value));
const similar = computed(() => similarTask(draft.value, tasks.value));
const counts = computed(() => taskCounts(tasks.value, today.value));
// 保存返回或手动刷新均更新快照。失权、他端移除后关闭草稿。冲突刷新不能让旧字段覆盖刚读到的修改。
watch([state, denied], ([data, blocked]) => {
  if (!data || blocked) batch.value = false;
  if (!editing.value || !draft.value.id || (!data && !blocked)) return;
  const remote = data?.tasks.find((row) => row.id === draft.value.id);
  if (!remote) {
    editing.value = false;
    draft.value = {};
    conflicts.value = [];
    baseline.value = null;
    return;
  }
  const result = reconcile(baseline.value, draft.value, remote);
  baseline.value = { ...remote };
  draft.value = result.draft;
  conflicts.value = result.conflicts;
  refreshed.value = true;
});
/** @param {string} key 字段键。 @param {string|null} value 待核对值。 @returns {string} 仅展示当前可见的页面名称，不输出原标识。 */
function display(key, value) {
  if (key === "page" && value) return byId.value.get(value)?.name || "不可用";
  if (key === "priority") return value === "high" ? "重要" : "普通";
  return value || "未设置";
}
/** @param {object} item 当前分歧。 @param {boolean} remote 是否采用另一端值。 @returns {void} 只改本机未提交草稿。 */
function resolve(item, remote) {
  if (remote) draft.value[item.key] = item.remote;
  conflicts.value = conflicts.value.filter((entry) => entry.key !== item.key);
}
const part = ref(0), word = ref("");
const criteria = ref(taskCriteria());
const narrow = computed(() => {
  const { phase, linked, period, time, rank } = criteria.value;
  return Boolean(phase || linked || period || time || rank);
});
const followCount = computed(() => tasks.value.filter(item => !item.done && item.follow?.day <= today.value).length);
/** @returns {void} 从全部待办切到应跟进队列，按跟进日排序。 */
function showDue() {
  resetSearch();
  select("open");
  criteria.value.phase = "due";
  criteria.value.rank = "follow";
}
const available = computed(() => {
  const allowed = new Set(tasks.value.map(row => row.page));
  return pages.value.filter(item => allowed.has(item.id));
});
const unavailable = computed(() => criteria.value.linked.startsWith("id:") && !available.value.some(p => "id:" + p.id === criteria.value.linked));
const badges = {
  phase: { ...kinds, unfinished: "步骤未完", ready: "步骤已齐且无跟进", allFollow: "有跟进安排", due: "应跟进", repeated: "延期两次及以上" },
  time: { missing: "未估时", empty: "未记实耗", recorded: "已记实耗（含零）", over: "实耗超出预计" },
  rank: { short: "预计用时短优先", spent: "实耗用时长优先", priority: "重要优先", follow: "跟进日优先", over: "超时多优先" },
};
const chips = computed(() => {
  const { linked, period, start, end } = criteria.value;
  const result = [];
  if (linked) {
    const entry = byId.value.get(linked.slice(3));
    result.push({ key: "linked", text: linked === "none" ? "未关联页面" : entry ? entry.group + " / " + entry.name : "页面不可用" });
  }
  if (period) result.push({ key: "period", text: period === "week" ? "含今天共七天" :
    period === "none" ? "待安排日期" : (start || "未填") + " 至 " + (end || "未填") });
  for (const [key, options] of Object.entries(badges)) {
    if (criteria.value[key]) result.push({ key, text: options[criteria.value[key]] });
  }
  return result;
});
/** @param {string} key 已启用的筛选字段。 @returns {void} 只清除一项，保留其余条件和检索文字。 */
function clearChip(key) {
  criteria.value[key] = "";
  if (key === "period") criteria.value.start = criteria.value.end = "";
}
const review = computed(() => {
  const list = taskList(tasks.value, today.value, filter.value);
  const q = word.value.trim().toLowerCase();
  const match = !q ? list : list.filter((item) => [item.title, byId.value.get(item.page)?.name].some((v) => v?.toLowerCase().includes(q)));
  return taskReview(match, criteria.value, today.value);
});
const filtered = computed(() => review.value.rows);
const summary = computed(() => review.value.summary);
const exportNotice = ref("");
let mounted = true;
onBeforeUnmount(() => { mounted = false; });

/** @returns {Promise<void>} 确认匹配范围并刷新工作台；清单变化时不下载。仅创建本机 CSV，不写服务端。 */
async function downloadTasks() {
  if (!state.value || busy.value || !filtered.value.length) return;
  exportNotice.value = "";
  const before = JSON.stringify({
    revision: state.value.revision, criteria: criteria.value, filter: filter.value, word: word.value,
    rows: taskExportRows(filtered.value, byId.value),
  });
  if (!await confirmAction("下载当前匹配的全部 " + filtered.value.length + " 项个人待办？文件包含标题、日期与工时。")) return;
  if (!mounted || !await sync() || !mounted) return;
  const rows = taskExportRows(filtered.value, byId.value);
  const after = JSON.stringify({
    revision: state.value?.revision, criteria: criteria.value, filter: filter.value, word: word.value,
    rows,
  });
  if (before !== after) {
    exportNotice.value = "待办或筛选已变化，请核对后重新下载。";
    return;
  }
  try {
    new CsvSheet(taskExportColumns, rows).download("个人待办-" + today.value + ".csv");
    exportNotice.value = "已发起 " + rows.length + " 项待办的下载。";
  } catch {
    exportNotice.value = "无法生成待办 CSV，请重试。";
  }
}

/** @returns {void} 保留当前分类，取消本地检索、排序及分页。 */
function resetSearch() {
  word.value = "";
  criteria.value = taskCriteria();
  part.value = 0;
}
watch(criteria, () => { part.value = 0; }, { deep: true });
watch(denied, (blocked) => { if (blocked) resetSearch(); });
const visible = computed(() => expanded.value ? filtered.value.slice(part.value * 8, part.value * 8 + 8) : filtered.value.slice(0, 4));
watch(word, () => { part.value = 0; });
watch([word, filter, criteria], () => { exportNotice.value = ""; }, { deep: true });
watch(filtered, (list) => { part.value = Math.min(part.value, Math.max(0, Math.ceil(list.length / 8) - 1)); });
/** @returns {void} 每次分段重回第一组，避免一次挂载全部 60 个编辑与删除入口。 */
function expand() { expanded.value = !expanded.value; part.value = 0; }

/** @param {number} index 首选的可见行位置。 @returns {Promise<void>} 刷新后优先聚焦同一位置，尾行消失时回到上一行或标题。 */
async function focusRow(index) {
  await nextTick();
  if (!desk.value) return;
  const rows = desk.value.querySelectorAll(".desk__row");
  (rows[Math.min(index, rows.length - 1)] || desk.value.querySelector("h2"))?.focus();
}
/** @param {number} index 零起点段号。 @returns {void} 仅在匹配段内移动，焦点回到本段开头。 */
function goTo(index) {
  if (!Number.isInteger(index) || index < 0 || index * 8 >= filtered.value.length) return;
  part.value = index;
  focusRow(0);
}
/** @param {object} item 选中事项。 @param {boolean} enabled 完成或重开。 @param {number} index 当前行。
 * @returns {Promise<void>} 成功后恢复键盘阅读位置，用户已移到其他控件时不抢焦点。
 */
async function finish(item, enabled, index) {
  const previous = document.activeElement;
  if (!await sync({ action: "finish", id: item.id, enabled })) return;
  if (document.activeElement === document.body || document.activeElement === previous) await focusRow(index);
}
/** @param {string} key 分类。 @returns {void} 切换列表并收起长列表。 */
function select(key) { filter.value = key; expanded.value = false; part.value = 0; }
/** @param {object} item 当前授权页面。 @returns {void} 通过已注册的菜单和页签访问。 */
function visit(item) { if (item) toPage(item.path, "chil" + item.id, item.name); }
/** @param {object} [item] 省略创建新待办，传入时复制已保存数据。 @returns {void} 打开草稿，不写服务端。 */
function edit(item) {
  baseline.value = item ? { ...item } : null;
  conflicts.value = [];
  refreshed.value = false;
  draft.value = item ? { ...item } : { title: "", page: null, priority: "normal", due: "" };
  editing.value = true;
}
/** @returns {Promise<void>} 取消、关闭按钮和 Escape 共用草稿确认。保存中阻止关闭。 */
async function closeEditor() {
  if (busy.value || !editing.value) return;
  if (edited(draft.value, baseline.value) && !await confirmAction("放弃尚未保存的待办修改？")) return;
  if (mounted && !busy.value) editing.value = false;
}
/** @returns {Promise<void>} 保存本人事项，失败不丢失输入。 */
async function save() {
  const { id, title, due, priority, page } = draft.value;
  if (issue.value || !state.value || busy.value || conflicts.value.length) return;
  if (await sync({ action: id ? "edit" : "add", id, task: { title, due, priority, page: page || null } })) {
    editing.value = false;
    if (!id) { resetSearch(); select("open"); }
  }
}
/** @param {string} text 确认内容。 @returns {Promise<boolean>} 取消时为 false，无写入。 */
async function confirmAction(text) {
  try {
    await ElMessageBox.confirm(text, "请确认", { confirmButtonText: "确认", cancelButtonText: "取消" });
    return true;
  } catch { return false; }
}
/** @param {object} [item] 省略时只清理本人可见的已完成事项。 @param {number} [index] 删除前的可见位置。 @returns {Promise<void>} 确认后删除，冲突保留当前列表。 */
async function remove(item, index) {
  if (!item && (filter.value !== "done" || word.value || narrow.value)) return;
  if (await confirmAction(item ? `确认删除“${item.title}”及随附的步骤、跟进、时段和工时记录？` : "确认永久删除本人可见、含其他段在内的全部 " + counts.value.done + " 项已完成事项及随附的步骤、跟进、时段和工时记录？")) {
    const ok = await sync(item ? { action: "remove", id: item.id } : { action: "clearDone" });
    if (ok && (document.activeElement === document.body || desk.value?.contains(document.activeElement))) await focusRow(index ?? 0);
  }
}
/** @param {boolean} enabled 跨设备同步开关。 @returns {Promise<void>} 关闭时先确认清空。 */
async function tracking(enabled) {
  if (enabled || await confirmAction("确认关闭并清空最近访问？")) await sync({ action: "tracking", enabled });
}
/** @returns {Promise<void>} 经本人确认后只清空历史，保留同步开关。 */
async function clearRecent() {
  if (await confirmAction("确认清空最近访问？")) await sync({ action: "clearRecent" });
}
</script>

<style scoped lang="scss">
.desk { padding: clamp(14px, 2vw, 24px); background: var(--app-surface); border: 1px solid var(--app-border-soft); border-radius: var(--app-radius); min-width: 0; }
.desk__criteria { margin: 10px 0; font-size: 13px; }
.desk__criteria summary { cursor: pointer; color: var(--app-ink); line-height: 2; }
.desk__inputs {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(155px, 100%), 1fr));
  gap: 10px;
  margin: 8px 0;
  label { min-width: 0; }
  input, select {
    display: block;
    margin-top: 4px;
    box-sizing: border-box;
    width: 100%;
    min-height: 34px;
    min-width: 0;
    padding-inline: 5px;
    color: var(--app-ink);
    background: var(--app-surface);
    border: 1px solid var(--app-border);
    border-radius: var(--app-radius-xs);
  }
}
.desk__minutes { display: block; }
.desk__chip, .desk__jump { background: var(--app-surface-muted); border: 1px solid var(--app-border); border-radius: var(--app-radius-sm); padding: 4px 8px; min-height: 32px; color: var(--app-ink); max-width: 100%; overflow-wrap: anywhere; cursor: pointer; }
.desk__range { color: var(--app-muted); font-size: 13px; margin-block: 8px 0; }
.desk :is(.desk__row, .desk__jump, .desk__chip, summary, h2):focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: 2px; }
@media (max-width: 640px) {
  .desk__row .desk__note { flex-basis: calc(100% - 36px); }
  .desk__row :deep(.el-button), .desk__row :deep(.el-checkbox), .desk__buttons :deep(.el-button), .desk__chip, .desk__jump { min-height: 36px; }
  .desk :deep(.el-button) { max-width: 100%; height: auto; white-space: normal; overflow-wrap: anywhere; }
}
.desk__export-help { font-size: 13px; color: var(--app-muted); overflow-wrap: anywhere; }
.desk__totals { font-variant-numeric: tabular-nums; line-height: 1.7; color: var(--app-muted); }
.desk__heading, .desk__buttons, .desk__row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.desk__heading { justify-content: space-between; margin-bottom: 12px; }
.desk h2 { margin: 0; font-size: 18px; color: var(--app-ink); }
.desk small, .desk__empty, .desk__recent p, .desk__note > .desk__buttons > span:not(.el-tag) { color: var(--app-muted); font-size: 13px; font-weight: 400; line-height: 1.6; }
.desk__row { padding-block: 12px; border-bottom: 1px solid var(--app-border-soft); }
.desk__note { flex: 1; min-width: 90px; overflow-wrap: anywhere; }
.desk__note .is-late, .desk [role="alert"] { color: var(--el-color-danger); }
.desk :deep(.el-button + .el-button) { margin-left: 0; }
.desk__recent { margin-top: 18px; }
.desk__recent p { margin: 0; }
.desk__note :deep(.el-button), .desk__buttons :deep(.el-button) { max-width: 100%; height: auto; white-space: normal; overflow-wrap: anywhere; }
.desk__resolve { overflow-wrap: anywhere; background: var(--el-fill-color-light); border-radius: 8px; padding: 12px; }
</style>
