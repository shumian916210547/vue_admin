<template>
  <section v-if="admin && (page || failure)" class="setup" aria-label="业务页开通引导" :aria-busy="busy">
    <div v-if="page" class="setup__head">
      <strong>开通 · {{ page.title || page.name }}</strong>
      <span>{{ page.path || page.problem }}</span>
      <el-button link size="small" :disabled="busy" @click="refresh">重查配置</el-button>
      <el-button link size="small" :disabled="busy" @click="finish">结束引导</el-button>
    </div>
    <div v-if="page" class="setup__nav">
      <el-button v-for="item in steps" :key="item.path" size="small" :disabled="busy || route.path === item.path"
        :type="next === item.path ? 'primary' : 'default'" @click="go(item.path)">{{ item.label }}</el-button>
      <span>{{ advice }}</span>
    </div>
    <slot v-if="page && !failure" :page="page" :blocked="busy || fetching" />
    <SetupReview v-if="page?.pageId && members" :page="page" :members="members" :organizations="organizations" :blocked="busy || fetching || !!failure" :revision="revision" />
    <div v-if="failure" role="alert">{{ failure }} <el-button link size="small" :disabled="busy" @click="refresh">重新读取</el-button></div>
    <el-dialog v-model="open" append-to-body title="访问诊断" width="min(440px, 92vw)" destroy-on-close @closed="result = null">
      <section v-if="result" class="setup__result">
        <strong>{{ member }} · {{ page?.title || page?.name }}</strong>
        <p v-if="result.blocked">{{ result.blocked }}</p>
        <template v-else>
          <p role="status">{{ result.ready ? "基本访问条件具备" : "访问条件未满足" }}</p>
          <p>{{ page.mounted ? "菜单已挂载" : page.problem }} · {{ result.listed ? "岗位已选页面" : "岗位未选择页面" }}</p>
          <p>{{ result.areas === null ? "按企业范围访问" : "有效组织范围 " + result.areas + " 个" }}</p>
          <ul><li v-for="[code,label] in actions" :key="code">{{ label }} · {{ result.actions[code] ? "允许" : "未授权" }}</li></ul>
          <p v-if="!result.listed || !result.actions.query">请在岗位管理核对页面及查询权限。变更前请检查同岗位影响。</p>
          <p v-if="result.areas === 0">请核对成员的组织归属、范围与组织启用状态。</p>
        </template>
        <small>仅按当前配置推算，不修改授权。请让成员本人重新登录验证。</small>
      </section>
    </el-dialog>
  </section>
</template>

<script setup>
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { request } from "@/service/api-client";
import { getCurrentAuthContext } from "@/service/parse-client";

import SetupReview from "@/components/SetupReview.vue";
const props = defineProps({ members: Array, organizations: Array, fetching: Boolean });
const router = useRouter(), route = useRoute();
const admin = Boolean(getCurrentAuthContext()?.isAdmin);
const steps = [
  { path: "/system/module", label: "挂载菜单" },
  { path: "/system/position", label: "分配岗位" },
  { path: "/system/member", label: "开通成员" },
];
const actions = [["query", "查看"], ["insert", "新增"], ["edit", "编辑"], ["remove", "删除"]];
const page = ref(null), busy = ref(false), failure = ref(""), revision = ref(0);
const member = ref(""), result = ref(null), open = ref(false);
const next = computed(() => route.path === steps[2].path ? "" : !page.value?.mounted ? steps[0].path : route.path === steps[1].path ? steps[2].path : steps[1].path);
const advice = computed(() => {
  if (route.path === steps[2].path) return "选成员行的「访问诊断」，核对菜单、权限和组织。";
  if (route.path === steps[1].path) return "保存岗位前核对页面和查询权限，再开通成员。";
  return page.value?.mounted ? "菜单已挂载，请核对岗位权限。" : "将该页加入可见模块，保存后自动核对挂载结果。";
});

/** @param {string} target 固定页面路径。 @returns {void} 通过路由守卫打开原有管理界面，不跳到服务端提供的网址。 */
function go(target) { if (steps.some((item) => item.path === target)) router.push(target); }

/**
 * @param {string} action 读取、指定、结束或诊断。 @param {object} [extra] 选定表名或成员 ID。
 * @returns {Promise<boolean>} 一次一项。只更新本人引导，诊断不保存成员。服务不可用时保留原有编辑器。
 */
async function send(action, extra = {}) {
  if (!admin || busy.value) return false;
  failure.value = "";
  busy.value = true;
  try {
    const data = await request({ method: "POST", url: "/account/setup", data: { action, revision: revision.value, ...extra } });
    if (!Number.isInteger(data?.revision)) throw new Error("unsupported");
    page.value = data.page;
    revision.value = data.revision;
    result.value = data.result;
    return true;
  } catch (error) {
    if (action !== "read" || page.value) {
      failure.value = [400, 409].includes(error.status) ? error.message : "未能读取开通引导，请核对权限和服务版本。";
    }
    return false;
  } finally { busy.value = false; }
}
/** @returns {Promise<boolean>} 恢复本人上次开通目标，无成员写入。 */
function refresh() { return send("read", props.members ? { seats: true } : {}); }
/** @returns {Promise<boolean>} 仅清空开通目标，不移除业务页和授权。 */
function finish() { return send("finish"); }
/** @param {string} className 已选业务表。 @returns {Promise<void>} 成功后前往模块管理或已有页面的岗位管理。 */
async function start(className) {
  if (await send("start", { className })) go(page.value.mounted ? steps[1].path : steps[0].path);
}
/** @param {object} row 成员管理当前行。 @returns {Promise<void>} 仅发送 ID，依据当时实际配置展示最小结果。 */
async function check(row) {
  if (await send("diagnose", { memberId: row.objectId, seats: true })) {
    member.value = row.name || row.username;
    open.value = true;
  }
}
onMounted(refresh);
defineExpose({ start, check, refresh, page, admin, busy, active: computed(() => Boolean(page.value)) });
</script>

<style scoped lang="scss">
.setup { padding: 10px 12px; margin-bottom: 10px; background: var(--app-surface); border: 1px solid var(--app-border-soft); border-radius: 10px; font-size: 13px; overflow-wrap: anywhere; }
.setup__head, .setup__nav { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
.setup__head strong { color: var(--app-ink); }
.setup__nav { margin-top: 8px; color: var(--app-muted); }
.setup :deep(.el-button) { margin: 0; }
.setup__result { overflow-wrap: anywhere; line-height: 1.6; }
.setup__result small { color: var(--app-muted); }
.setup [role="alert"] { color: var(--el-color-danger); }
</style>
