<template>
  <el-button size="small" type="primary" plain @click="open">企业配置检查</el-button>
  <el-dialog v-model="shown" title="企业配置检查" width="min(900px, 95vw)" top="4vh"
    append-to-body destroy-on-close @close="clear">
    <section class="gov" :aria-busy="busy">
      <div class="gov__bar">
        <span v-if="report">检查于 {{ new Date(report.checkedAt).toLocaleString() }}</span>
        <el-button size="small" :loading="busy" @click="load">重新检查</el-button>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
      <template v-if="report">
        <p>点击步骤进入管理页。数字为当前企业的配置数量，实际访问以服务端鉴权和组织范围为准。</p>
        <div class="gov__steps">
          <button v-for="step in steps" :key="step.area" type="button" @click="visit(step.area)">
            {{ step.name }} <b>{{ report.coverage[step.key] || '待配置' }}</b>
          </button>
        </div>
        <p>已分配查看权限的动态页 {{ report.coverage.assigned }} / {{ report.coverage.pages }}。
          {{ hint }}</p>
        <div class="gov__bar">
          <el-button v-for="tab in tabs" :key="tab.id" size="small" :aria-pressed="section === tab.id"
            :type="section === tab.id ? 'primary' : 'default'" @click="choose(tab.id)">{{ tab.title }} {{ tab.count }}</el-button>
        </div>
        <p>{{ info[section] }}</p>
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
          <p v-if="!results.length">{{ section === 'changes' && !compared ? "重新检查后显示差异，关闭窗口将清除本次对比。" : "没有匹配项。可切换类别或清空关键词。" }}</p>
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
import { CsvSheet } from "@/utils/csv";

const router = useRouter();
const shown = ref(false);
const report = ref(null);
const busy = ref(false);
const error = ref("");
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
]);
const info = {
  issues: "优先处理阻塞项。此处只检查配置关系，不读取业务记录，也不会自动修复。",
  matrix: "仅列出与动态页有关联或授权的普通岗位。写权限为按钮配置，未选菜单时仍需核对历史授权。",
  organizations: "统计启用的普通成员。多组织分别去重，只计直接关联与显式范围，不展开下级或默认范围。",
  changes: "与本窗口上一次成功检查按名称、类别和说明对比。重命名或数量变化也会产生差异。",
};
const categories = {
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
const results = computed(() => {
  const rows = section.value === "changes" ? changes.value : report.value?.[section.value] || [];
  return rows.map(describe).filter((row) => (!kind.value || row.tags.includes(kind.value)) &&
    (row.title + row.note).toLowerCase().includes(search.value.toLowerCase()));
});
watch([search, kind], () => { page.value = 1; });

/** @param {string} id 固定标签。 @returns {void} 切换检查维度时清空旧条件，避免遮蔽结果。 */
function choose(id) {
  section.value = id;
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
/** @returns {Promise<void>} 仅管理员手动读取当前企业的报告，关闭后忽略迟到响应，鉴权失败立即清空结果。 */
async function load() {
  const ticket = ++generation;
  busy.value = true;
  error.value = "";
  try {
    const next = await request({ url: "/governance/report" });
    if (ticket !== generation) return;
    if (!next?.coverage || ![next.matrix, next.organizations, next.issues].every(Array.isArray)) throw new Error();
    if (report.value) {
      const before = report.value.issues;
      changes.value = [...difference(next.issues, before, "new"), ...difference(before, next.issues, "gone")];
      compared.value = true;
    }
    report.value = next;
    page.value = 1;
  } catch {
    if (ticket === generation) {
      report.value = null;
      changes.value = [];
      compared.value = false;
      error.value = "无法生成完整报告，请核对管理员权限、配置规模及服务版本后重试。";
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
/** @returns {void} 按当前过滤范围下载所有匹配行，复用现有 CSV 公式防护，不附加成员信息。 */
function download() {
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
.gov__bar :deep(.el-button) { margin: 0; }
.gov__bar :deep(.el-input) { max-width: 240px; }
.gov__bar :deep(.el-select) { width: 142px; }
article { border-top: 1px solid var(--app-border-soft); padding: 10px 0; }
article div { flex: 1 1 150px; min-width: 0; }
.gov article p { margin-bottom: 0; }
</style>
