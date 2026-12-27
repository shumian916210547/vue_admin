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
    <el-button size="small" :disabled="!selected.length || blocked" :loading="loading" @click="review(false)">核查所选成员</el-button>
    <el-button v-if="ready" size="small" :disabled="loading || blocked" @click="review(true)">复验并下载交接说明</el-button>
    <p role="alert" v-if="error">{{ error }}</p>
    <template v-if="snapshot">
      <p role="status">符合 {{ results.filter(row => row.match).length }} / {{ results.length }} · {{ snapshot.time }}</p>
      <article v-for="row in results" :key="row.id">
        <strong>{{ row.name }}</strong>
        <p>{{ row.note }}</p>
        <p v-if="row.area">{{ row.area }}</p>
      </article>
      <small>范围只核对是否可用及组织数量。请另查具体组织。全部符合才能下载共用说明，文件只含站内路径、允许的动作和核对时间。请成员本人登录验证。</small>
    </template>
  </details>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { request } from "@/service/api-client";
const props = defineProps({ page: Object, revision: Number, members: Array, blocked: Boolean });
const rights = [["query","查看"],["insert","新增"],["edit","编辑"],["remove","删除"]];
const selected = ref([]), expected = ref(["query"]), loading = ref(false), error = ref(""), snapshot = ref(null);
let serial = 0;
/** @returns {void} 条件、页码或成员源变化立即作废旧核对和下载，丢弃迟到响应。 */
function clear() { serial++; loading.value = false; snapshot.value = null; error.value = ""; }
/** @returns {void} 收起或换页即清除本次人选，不持久化任何成员标识。 */
function reset() { clear(); selected.value = []; expected.value = ["query"]; }
/** @param {Event} event 原生详情切换事件。 @returns {void} 关闭即清空。 */
function onToggle(event) { if (!event.target.open) reset(); }
watch([selected, expected], clear, { flush: "sync" });
watch([() => props.page, () => props.revision, () => props.members, () => props.blocked], reset, { flush: "sync" });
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
      data: { action: "cohort", revision: props.revision, memberIds: [...selected.value] } });
    if (token !== serial) return;
    if (data?.revision !== props.revision || !data.page?.pageId || data.page.pageId !== props.page.pageId ||
        !Array.isArray(data.checks) || data.checks.length !== selected.value.length) throw new Error("请重查配置或升级配套服务");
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
