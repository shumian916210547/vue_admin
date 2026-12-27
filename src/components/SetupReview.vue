<template>
  <details class="arrival" @toggle="onToggle">
    <summary>交接核对 · 比对本页成员</summary>
    <p>选择同一职责的成员，逐一核对有效配置。预期动作只用于比较，不会授予或收回权限。</p>
    <fieldset :disabled="loading || blocked">
      <legend>预期动作</legend>
      <label><input checked disabled type="checkbox">查看</label>
      <label v-for="[code, title] in rights.slice(1)" :key="code">
        <input v-model="expected" type="checkbox" :value="code">{{ title }}
      </label>
    </fieldset>
    <fieldset :disabled="loading || blocked">
      <legend>本页成员 · 已选 {{ selected.length }} / 8</legend>
      <div class="arrival__people">
        <label v-for="item in members" :key="item.objectId">
          <input v-model="selected" type="checkbox" :value="item.objectId"
            :disabled="selected.length >= 8 && !selected.includes(item.objectId)">
          {{ item.name }} · {{ item.username }}
        </label>
      </div>
    </fieldset>
    <fieldset v-if="page.areaReview && areas.length" :disabled="loading || blocked">
      <legend>核对实际组织 · 已选 {{ target.length }} / 30</legend>
      <p>勾选期望覆盖的每个启用组织，含所需下级。留空只检查是否有范围。此处不更改授权。</p>
      <input v-model="areaSearch" aria-label="查找预期组织" placeholder="名称或编码">
      <div class="arrival__people">
        <label v-for="org in filteredAreas" :key="org.objectId">
          <input v-model="target" type="checkbox" :value="org.objectId" :disabled="target.length >= 30 && !target.includes(org.objectId)">
          {{ display(org.objectId) }}
        </label>
        <span v-if="!filteredAreas.length">没有匹配的启用组织</span>
      </div>
      <p v-if="target.length">核对范围 · {{ target.map(display).join("、") }}</p>
    </fieldset>
    <el-button size="small" :disabled="!selected.length || blocked" :loading="loading" @click="review(false)">核查所选成员</el-button>
    <el-button v-if="ready" size="small" :disabled="loading || blocked" @click="review(true)">复验并下载交接说明</el-button>
    <p role="alert" v-if="error">{{ error }}</p>
    <template v-if="snapshot">
      <p role="status">符合 {{ results.filter(row => row.match).length }} / {{ results.length }} · {{ snapshot.time }}</p>
      <section v-if="target.length" aria-label="可承接人员">
        <p>按选中成员的实际配置统计，具备全部预期动作且覆盖该组织的人数，包含有额外授权的人员。未核验实际登录。</p>
        <p v-for="line in coverage" :key="line.id">{{ display(line.id) }} · {{ line.count }} 人可承接 · {{ line.count < 1 ? '无人覆盖' : line.count === 1 ? '仅一人' : '多人覆盖' }}</p>
      </section>
      <article v-for="row in results" :key="row.id">
        <strong>{{ row.name }}</strong>
        <p>{{ row.note }}</p>
        <p v-if="row.area">{{ row.area }}</p>
      </article>
      <small>{{ target.length ? "已检查具体范围。额外组织最多列出三十个。" : "仅检查范围是否可用及组织数量。" }}全部符合才能下载共用说明，文件只含站内路径、允许的动作和核对时间。请成员本人登录验证。</small>
    </template>
  </details>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { request } from "@/service/api-client";
const props = defineProps({ page: Object, revision: Number, members: Array, organizations: Array, blocked: Boolean });
const rights = [["query","查看"],["insert","新增"],["edit","编辑"],["remove","删除"]];
const selected = ref([]), expected = ref(["query"]), loading = ref(false), error = ref(""), snapshot = ref(null);
const target = ref([]), areaSearch = ref("");
const areas = computed(() => (props.organizations || []).filter(row => row.isActive !== false));
const names = computed(() => new Map(areas.value.map(row => [row.objectId, row.name + " · " + (row.code || row.objectId)])));
/** @param {string} id 组织标识。 @returns {string} 只从管理员现有企业目录解析，失效时提示重读。 */
function display(id) { return names.value.get(id) || "组织已变化，请刷新"; }
const filteredAreas = computed(() => areas.value.filter(row => display(row.objectId).toLowerCase().includes(areaSearch.value.trim().toLowerCase())));
const coverage = computed(() => target.value.map(id => ({ id, count: snapshot.value.checks.filter(check =>
  check.ready && check.comparison && !check.comparison.missing.includes(id) &&
  expected.value.every(code => check.actions?.[code] === true)).length })));
let serial = 0;
/** @returns {void} 条件、页码或成员源变化立即作废旧核对和下载，丢弃迟到响应。 */
function clear() { serial++; loading.value = false; snapshot.value = null; error.value = ""; }
/** @returns {void} 收起或换页即清除本次人选，不持久化任何成员标识。 */
function reset() { clear(); selected.value = []; target.value = []; areaSearch.value = ""; expected.value = ["query"]; }
/** @param {Event} event 原生详情切换事件。 @returns {void} 关闭即清空。 */
function onToggle(event) { if (!event.target.open) reset(); }
watch([selected, expected, target], clear, { flush: "sync" });
watch([() => props.page, () => props.revision, () => props.members, () => props.organizations, () => props.blocked], reset, { flush: "sync" });
onBeforeUnmount(clear);
/** @param {object} check 诊断结果。 @param {number} index 输入顺序。 @returns {object} 逐项呈现缺失与额外授权，阻塞或未知状态不算相符。 */
function assess(check, index) {
  const id = selected.value[index];
  const member = props.members.find(item => item.objectId === id);
  const name = member ? member.name + " · " + member.username : "成员已变化";
  const notes = [];
  if (check.blocked) return { id, name, match: false, note: check.blocked };
  if (!check.listed) notes.push("岗位未选择页面");
  if (check.areas === 0) notes.push("组织范围为空");
  if (!snapshot.value.page.mounted) notes.push("菜单未挂载");
  for (const [code, title] of rights) {
    if (typeof check.actions?.[code] !== "boolean") notes.push(title + "未核实");
    else if (expected.value.includes(code) !== check.actions[code]) notes.push((check.actions[code] ? "超出预期 " : "缺少 ") + title);
  }
  if (target.value.length) {
    const diff = check.comparison;
    if (!diff) notes.push("缺少组织核对，请刷新");
    else {
      if (diff.missing.length) notes.push("缺少组织 " + diff.missing.map(display).join("、"));
      if (diff.excess) notes.push("额外组织 " + diff.excess + " 个 · " + diff.extra.map(display).join("、"));
    }
  }
  const match = Boolean(member && check.ready === true && !notes.length);
  return { id, name, match, note: match ? "与预期一致" : notes.join("，") || "请重新核对",
    area: check.areas === null ? "按企业范围访问" : "有效组织 " + check.areas + " 个" };
}
const results = computed(() => snapshot.value?.checks.map(assess) || []);
const ready = computed(() => results.value.length > 0 && results.value.every(item => item.match));
/** @param {object} current 复验一致的站内引导结果。 @returns {void} 仅生成纯文本，不使用用户姓名、URL 主机或脚本。 */
function handoff(current) {
  const actions = rights.filter(([code]) => expected.value.includes(code)).map(([, title]) => title);
  const lines = ["业务页交接说明", "核对时间 " + current.time, "登录后在搜索菜单输入 " + current.page.path,
    "本次核对允许的动作 " + actions.join("、"), "请本人重新登录核对组织范围和可见记录。如有差异请联系管理员。"];
  const url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/plain;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "page-handoff.txt";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/** @param {boolean} save 是否按实时权限重新核查后下载。 @returns {Promise<void>} 变更或失败不输出文件，不自动调整权限。 */
async function review(save) {
  if (props.blocked || loading.value || !selected.value.length || (save && !ready.value)) return;
  const token = ++serial;
  const prior = snapshot.value;
  error.value = "";
  loading.value = true;
  try {
    const data = await request({ method: "POST", url: "/account/setup",
      data: { action: "cohort", revision: props.revision, memberIds: [...selected.value], ...(target.value.length ? { areaIds: [...target.value] } : {}) } });
    if (token !== serial) return;
    if (data?.revision !== props.revision || !data.page?.pageId || data.page.pageId !== props.page.pageId ||
        !Array.isArray(data.checks) || data.checks.length !== selected.value.length) throw new Error("请重查配置或升级配套服务");
    if (target.value.length && (!data.page.areaReview || data.checks.some(check => !check.blocked &&
      (!Array.isArray(check.comparison?.missing) || !Array.isArray(check.comparison.extra) || !Number.isSafeInteger(check.comparison.excess))))) {
      throw new Error("缺少组织核对，请刷新或升级配套服务");
    }
    const content = JSON.stringify([data.page, data.checks]);
    snapshot.value = { checks: data.checks, page: data.page, content, time: new Date().toISOString() };
    if (save) {
      if (ready.value && prior.content === content && /^\/[A-Za-z0-9_/-]+$/.test(data.page.path)) handoff(snapshot.value);
      else error.value = "配置已变化，请核对新结果";
    }
  } catch (err) {
    if (token === serial) {
      snapshot.value = null;
      error.value = err.status === 403 ? "当前没有核对权限" : err.message || "核查失败，请重查配置";
    }
  } finally { if (token === serial) loading.value = false; }
}
</script>

<style lang="scss" scoped>
.arrival { margin-top: 10px; overflow-wrap: anywhere; line-height: 1.6; }
.arrival summary { cursor: pointer; font-weight: 600; color: var(--app-ink); }
.arrival fieldset { min-width: 0; margin: 8px 0; border: 1px solid var(--app-border); border-radius: var(--app-radius-sm); }
.arrival label { display: inline-flex; gap: 5px; align-items: center; min-height: 32px; padding-inline-end: 10px; }
.arrival__people { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%,190px),1fr)); max-height: 170px; overflow: auto; }
.arrival article { border-top: 1px solid var(--app-border); padding-block: 6px; }
.arrival article p { margin: 0; }
.arrival [role="alert"] { color: var(--el-color-danger); }
.arrival :deep(.el-button) { margin: 4px 6px 4px 0; }
</style>
