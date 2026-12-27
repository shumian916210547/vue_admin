<template>
  <el-button size="small" type="primary" plain @click="open">企业配置检查</el-button>
  <el-dialog v-model="shown" title="企业配置检查" width="min(900px, 95vw)" top="4vh"
    append-to-body destroy-on-close @close="clear">
    <section class="gov" :aria-busy="busy">
      <div class="gov__bar">
        <span v-if="report">检查于 {{ new Date(report.checkedAt).toLocaleString() }}</span>
        <el-button size="small" :loading="busy" @click="load()">重新检查</el-button>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
      <template v-if="report">
        <el-button size="small" text :aria-expanded="overview" @click="overview = !overview">{{ overview ? "收起" : "显示" }}配置概览</el-button>
        <div v-show="overview">
          <p>点击步骤进入管理页。数字为当前企业的配置数量，实际访问以服务端鉴权和组织范围为准。</p>
          <div class="gov__steps">
            <button v-for="step in steps" :key="step.area" type="button" @click="visit(step.area)">
              {{ step.name }} <b>{{ report.coverage[step.key] || '待配置' }}</b>
            </button>
          </div>
          <p>已分配查看权限的动态页 {{ report.coverage.assigned }} / {{ report.coverage.pages }}。
            {{ hint }}</p>
        </div>
        <div class="gov__bar">
          <el-button v-for="tab in tabs" :key="tab.id" size="small" :aria-pressed="section === tab.id"
            :type="section === tab.id ? 'primary' : 'default'" @click="choose(tab.id)">{{ tab.title }} {{ tab.count }}</el-button>
        </div>
        <p>{{ info[section] }}</p>
        <p v-if="index && !['changes', 'issues'].includes(section)">排除冻结普通成员 {{ report.continuity.frozen }} 人。序号仅用于本次区分同名配置。交接按动态页已选菜单和查看权限计算，不验证组织、登录或实际操作。</p>
        <div v-if="index && ['pair', 'handover'].includes(section)" class="gov__bar">
          <label>{{ section === "pair" ? "基准岗位" : "模拟暂离" }}
            <select v-model="first" :aria-label="section === 'pair' ? '基准岗位' : '模拟暂离'">
              <option :value="null">请选择</option>
              <option v-for="(role,i) in index.roles" :key="i" :value="i" :disabled="section === 'handover' && !role.members">{{ role.label }} · {{ role.members }} 人</option>
            </select>
          </label>
          <label v-if="section === 'pair'">对照岗位
            <select v-model="second" aria-label="对照岗位">
              <option :value="null">请选择</option>
              <option v-for="(role,i) in index.roles" :key="i" :value="i" :disabled="i === first">{{ role.label }} · {{ role.members }} 人</option>
            </select>
          </label>
        </div>
        <p v-if="notice" role="status">{{ notice }}</p>
        <div class="gov__bar">
          <el-input v-model.trim="search" clearable maxlength="80" placeholder="搜索名称或说明" aria-label="搜索检查结果" />
          <el-select v-model="kind" :empty-values="[null, undefined]" aria-label="检查类别">
            <el-option v-for="[value, name] in categories[section]" :key="value" :value="value" :label="name" />
          </el-select>
          <el-button :disabled="!results.length || busy" @click="download">导出当前结果</el-button>
        </div>
        <p role="status">共 {{ results.length }} 项<span v-if="section === 'changes' && compared">，新增 {{ added }} 项，消失 {{ changes.length - added }} 项</span></p>
        <div class="gov__list">
          <article v-for="(row, index) in results.slice((page - 1) * 12, page * 12)" :key="index">
            <el-tag :type="row.warning ? 'danger' : 'info'">{{ row.badge }}</el-tag>
            <div><strong>{{ row.title }}</strong><p>{{ row.note }}</p></div>
            <el-button v-if="row.area" type="primary" link @click="visit(row.area)">前往{{ names[row.area] }}</el-button>
          </article>
          <p v-if="section === 'pair' && (first == null || second == null || first === second)">请选择两个不同岗位。</p>
          <p v-else-if="section === 'handover' && first == null">请选择一个有启用成员的岗位。</p>
          <p v-else-if="!results.length">{{ section === 'changes' && !compared ? "重新检查后显示差异，关闭窗口将清除本次对比。" : "没有匹配项。可切换类别或清空关键词。" }}</p>
        </div>
        <el-pagination v-if="results.length > 12" v-model:current-page="page" small layout="prev, pager, next" :pager-count="5" :page-size="12" :total="results.length" />
      </template>
    </section>
  </el-dialog>
</template>
<script setup>
import { ref, computed, watch } from "vue";
import { useRouter } from "vue-router";
import { request } from "@/service/api-client";
import { continuity, compare, handover } from "@/utils/continuity.mjs";
import { CsvSheet } from "@/utils/csv";

const router = useRouter();
const shown = ref(false);
const report = ref(null);
const busy = ref(false);
const error = ref("");
const notice = ref("");
const overview = ref(true);
const first = ref(null), second = ref(null);
const index = computed(() => continuity(report.value));
const extra = computed(() => {
  if (!index.value) return {};
  const { posts, coverage, twins } = index.value;
  return { posts, coverage, twins, pair: compare(index.value, first.value, second.value), handover: handover(index.value, first.value) };
});
const kind = ref("");
const search = ref("");
const page = ref(1);
const changes = ref([]);
const compared = ref(false);
const section = ref("issues");
let generation = 0;
const steps = [
  { name: "组织", key: "organizations", area: "organization" },
  { name: "业务表", key: "tables", area: "table" },
  { name: "动态页", key: "pages", area: "module" },
  { name: "普通岗位", key: "positions", area: "position" },
  { name: "启用成员", key: "members", area: "member" },
];
const names = Object.fromEntries(steps.map(({ area, name }) => [area, name]));
const hint = computed(() => {
  const missing = steps.find((step) => !report.value.coverage[step.key]);
  if (missing) return "建议先配置" + missing.name + "。";
  return report.value.coverage.assigned < report.value.coverage.pages ? "请核对未分配的岗位页面。" : "请继续查看下方问题。";
});
const tabs = computed(() => [
  { id: "issues", title: "配置问题", count: report.value.issues.length },
  { id: "matrix", title: "岗位授权", count: report.value.matrix.length },
  { id: "organizations", title: "组织覆盖", count: report.value.organizations.length },
  { id: "changes", title: "问题变化", count: changes.value.length },
  ...Object.entries({ posts: "岗位职责", coverage: "页面覆盖", twins: "相同配置", pair: "岗位对照", handover: "交接试算" })
    .filter(([id]) => extra.value[id]).map(([id, title]) => ({ id, title, count: extra.value[id].length })),
]);
const info = {
  posts: "各岗位的查看和写操作各覆盖多少个动态页。可筛出空岗、无查看配置和带删除的岗位。",
  coverage: "按页面查阅普通岗位分工，核对唯一查询岗或仅有一个在用岗能执行的写操作。菜单不可见时配置未必可达。",
  twins: "按动态页、勾选及四项权限逐项核对，排除没有关联的空白配置。相同结果不能直接作为合并或删岗依据。",
  pair: "在两个岗位有关联的页面上对照配置，区分单侧配置和共有页差异。没有成员的岗位也可以比较。",
  handover: "模拟一个岗位暂离后，各页还有哪些操作无人承接。仅作配置试算，不修改成员和权限。",
  issues: "优先处理阻塞项。此处只检查配置关系，不读取业务记录，也不会自动修复。",
  matrix: "仅列出与动态页有关联或授权的普通岗位。写权限为按钮配置，未选菜单时仍需核对历史授权。",
  organizations: "统计启用的普通成员。多组织分别去重，只计直接关联与显式范围，不展开下级或默认范围。",
  changes: "与本窗口上一次成功检查按名称、类别和说明对比。重命名或数量变化也会产生差异。",
};
const categories = {
  posts: [["", "全部职责"], ["empty", "没有成员"], ["none", "无查看配置"], ["remove", "可删除"]],
  coverage: [["", "全部页面"], ["none", "无在用岗"], ["single", "唯一查询岗"], ["critical", "写操作无备岗"], ["hidden", "菜单不可见"]],
  twins: [["", "所有同组"]],
  pair: [["", "全部对照"], ["diff", "有差异"], ["same", "相同"], ["left", "仅基准"], ["right", "仅对照"]],
  handover: [["", "全部试算"], ["lost", "待交接"], ["ok", "仍有配置"], ["query", "缺少查看"], ["remove", "缺少删除"]],
  issues: [["", "全部问题"], ["block", "阻塞"], ["review", "待核对"], ...Object.entries(names)],
  matrix: [["", "全部授权"], ["readonly", "只读"], ["write", "可写"], ["remove", "包含删除"], ["noQuery", "无查看"]],
  organizations: [["", "全部组织"], ["empty", "没有成员"], ["scope", "无显式范围"]],
  changes: [["", "全部变化"], ["new", "新增"], ["gone", "消失"]],
};
const added = computed(() => changes.value.filter((row) => row.change === "new").length);
const verbs = { insert: "新增", edit: "编辑", remove: "删除" };

/** @param {object} row 服务端当前配置行。 @returns {object} 统一展示与下载的纯文本，不渲染 HTML。 */
function describe(row) {
  if (section.value === "matrix") {
    const tags = [row.query ? !row.write.length && "readonly" : "noQuery", row.write.length && "write", ...row.write];
    const note = [row.listed ? "已选菜单" : "未选菜单", row.query ? "查看" : "无查看", ...row.write.map((key) => verbs[key]), row.members + " 人"].join(" · ");
    return { tags, title: row.role + " → " + row.page, badge: row.managed ? "岗位" : "历史", note, area: "position", warning: !row.listed || !row.query };
  }
  if (section.value === "organizations") {
    const tags = [!row.members && "empty", !row.scopes && "scope"];
    return { tags, title: row.name, badge: row.members + " 人", note: "显式范围覆盖 " + row.scopes + " 人", area: "member", warning: !row.members };
  }
  const badge = row.change ? (row.change === "new" ? "新增" : "消失") : (row.level === "block" ? "阻塞" : "待核对");
  return { tags: [row.level, row.area, row.change], title: row.name, badge, note: row.reason, area: row.area, warning: row.level === "block" && row.change !== "gone" };
}
const described = computed(() => {
  if (extra.value[section.value]) return extra.value[section.value];
  const rows = section.value === "changes" ? changes.value : report.value?.[section.value] || [];
  return rows.map(describe);
});
const results = computed(() => {
  const term = search.value.toLowerCase();
  return described.value.filter((row) => (!kind.value || row.tags.includes(kind.value)) &&
    (row.title + " " + row.note).toLowerCase().includes(term));
});
watch([first, second, search, kind], () => { page.value = 1; });

/** @param {string} id 固定标签。 @returns {void} 切换检查维度时清空旧条件，避免遮蔽结果。 */
function choose(id) {
  first.value = second.value = null;
  notice.value = "";
  section.value = id;
  overview.value = ["issues", "changes"].includes(id);
  search.value = "";
  kind.value = "";
  page.value = 1;
}
/** @param {object[]} left 当前问题。 @param {object[]} right 对照问题。 @param {string} change 变化类型。
 * @returns {object[]} 逐项抵消同名重复问题，按数量保留差集，不持久化。 */
function difference(left, right, change) {
  const counts = new Map();
  for (const row of right) {
    const key = JSON.stringify(row);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return left.filter((row) => {
    const key = JSON.stringify(row);
    if (!counts.get(key)) return true;
    counts.set(key, counts.get(key) - 1);
    return false;
  }).map((row) => ({ ...row, change }));
}
/** @param {boolean} [exporting=false] 是否进行下载前复核。 @returns {Promise<boolean|undefined>} 仅最新管理员快照未变化才允许下载。关闭时忽略迟到响应，鉴权失败立即清空。 */
async function load(exporting = false) {
  notice.value = "";
  const ticket = ++generation;
  busy.value = true;
  error.value = "";
  try {
    const next = await request({ url: "/governance/report" });
    if (ticket !== generation) return;
    if (!next?.coverage || ![next.matrix, next.organizations, next.issues].every(Array.isArray)) throw new Error();
    if (exporting && report.value && signature(next) === signature(report.value)) {
      report.value = next;
      return true;
    }
    if (report.value) {
      const before = report.value.issues;
      changes.value = [...difference(next.issues, before, "new"), ...difference(before, next.issues, "gone")];
      compared.value = true;
    }
    report.value = next;
    first.value = second.value = null;
    if (!next.continuity && !["issues","matrix","changes","organizations"].includes(section.value)) choose("issues");
    if (exporting) notice.value = "检查结果已变化，未生成文件。请核对最新内容再导出。";
    page.value = 1;
  } catch (cause) {
    if (ticket === generation) {
      first.value = second.value = null;
      report.value = null;
      changes.value = [];
      compared.value = false;
      error.value = cause.status === 422 ? cause.message : "无法生成完整报告，请核对管理员权限、配置规模及服务版本后重试。";
    }
  } finally {
    if (ticket === generation) busy.value = false;
  }
}
/** @returns {void} 用户点击后才发起读取，避免增加首页首屏请求。 */
function open() { shown.value = true; choose("issues"); load(); }
/** @returns {void} 清除内存快照并作废在途响应。 */
function clear() { generation++; busy.value = false; report.value = null; changes.value = []; compared.value = false; }
/** @param {string} area 固定入口。 @returns {void} 仅允许跳转到已知后台页面，仍由路由守卫校验。 */
function visit(area) {
  if (!Object.hasOwn(names, area)) return;
  shown.value = false;
  router.push("/system/" + area);
}
/** @param {object} data 同一企业的授权快照。 @returns {string} 忽略检查时间，核对结果及顺序，不写入缓存。 */
function signature(data) {
  return JSON.stringify([data.coverage, data.matrix, data.issues, data.organizations, data.continuity]);
}
/** @returns {Promise<void>} 重新校验权限、快照和选择后才按当前过滤范围下载所有匹配行，复用现有 CSV 公式防护，不附加成员信息。 */
async function download() {
  const selection = JSON.stringify([section.value, kind.value, search.value, first.value, second.value]);
  if (busy.value || !results.value.length || !await load(true)) return;
  if (selection !== JSON.stringify([section.value, kind.value, search.value, first.value, second.value])) {
    notice.value = "筛选已变化，请重新导出。";
    return;
  }
  new CsvSheet(["检查时间", "标记", "配置项", "说明"], results.value.map((row) =>
    [report.value.checkedAt, row.badge, row.title, row.note])).download("企业配置-" + section.value + ".csv");
}
</script>
<style scoped lang="scss">
.gov { max-height: 78vh; overflow-y: auto; overflow-wrap: anywhere; color: var(--app-ink); }
.gov p { margin: 8px 0; line-height: 1.6; color: var(--app-muted); }
.gov__steps { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(104px, 1fr)); }
.gov__steps button { display: grid; gap: 4px; padding: 10px; text-align: left; color: var(--app-ink); background: var(--app-surface); border: 1px solid var(--app-border-soft); cursor: pointer; border-radius: var(--app-radius); }
.gov__steps button:hover, .gov__steps button:focus-visible { border-color: var(--el-color-primary); }
.gov__steps b { color: var(--el-color-primary); font-size: 16px; }
.gov__bar, article { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.gov__bar label { min-width: 0; max-width: 100%; flex: 1 1 230px; }
.gov__bar select { display: block; box-sizing: border-box; width: 100%; padding: 8px; color: inherit; background: var(--app-surface); border: 1px solid var(--app-border-soft); border-radius: 6px; }
.gov__bar :deep(.el-button) { margin: 0; }
.gov__bar :deep(.el-input) { max-width: 240px; }
.gov__bar :deep(.el-select) { width: 142px; }
article { border-top: 1px solid var(--app-border-soft); padding: 10px 0; }
article div { flex: 1 1 150px; min-width: 0; }
.gov article p { margin-bottom: 0; }
</style>
