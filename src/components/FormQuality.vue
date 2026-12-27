<template>
  <details class="form-check" @toggle="toggle">
    <summary>录入规则与自查</summary>
    <p>使用当前企业的导入规则。仅手动自查时提交规则涉及的可见普通字段。不会修改记录或代替最终保存校验。</p>
    <el-button size="small" :disabled="blocked || loading" @click="read(true)">重读录入规则</el-button>
    <el-button v-if="plan?.rules.length" size="small" :disabled="blocked || incomplete" :loading="loading" @click="read(false)">核查本次填写</el-button>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="plan">
      <p v-if="!plan.rules.length">当前没有已保存规则。</p>
      <p v-else>规则版本 {{ plan.revision }} · {{ plan.rules.length }} 项
        <span v-if="incomplete">部分规则涉及当前不可用的字段，本次无法完整自查。</span>
      </p>
      <div v-if="issues" role="status" class="form-check__result">
        <strong>{{ issues.length ? "请核对 " + issues.length + " 个问题" : skipped ? "已检查的规则未发现问题" : "本次未发现规则问题" }}</strong>
        <p v-if="hasDuplicateRule">查重仅限当前可见记录，不保证全库唯一。</p>
        <p v-if="checks">已核查 {{ checks.length - skipped }} 项，未执行 {{ skipped }} 项。请在下方核对每条规则。</p>
        <div v-for="(item, i) in issues" :key="i">
          <button type="button" :disabled="blocked" @click="emit('jump',item.key)">定位{{ title(item.key) }}</button>
          {{ item.reason }}
        </div>
      </div>
      <ul v-if="!incomplete">
        <li v-for="(rule, i) in plan.rules" :key="rule.kind + rule.key">
          <strong v-if="checks">{{ labels[checks[i]] }} · </strong>
          {{ title(rule.key) }} · {{ names[rule.kind] || rule.kind }}
          <template v-if="rule.kind === 'oneOf'">
            <button v-for="value in options(rule)" :key="value" type="button" :disabled="loading || blocked"
              @click="emit('choose', rule.key, value)">填入{{ value }}</button>
          </template>
          <span v-else>{{ pairs.includes(rule.kind) ? title(rule.value) : rule.value }}</span>
        </li>
      </ul>
    </template>
  </details>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { request } from "@/service/api-client";
const props = defineProps({ table: String, mode: String, id: String, version: String, fields: Object, allowed: Array, draft: Object, blocked: Boolean });
const emit = defineEmits(["jump","choose"]);
const names = {
  required: "必填", unique: "可见范围查重", min: "至少", max: "至多", length: "最长字符数", oneOf: "取值",
  prefix: "开头为", step: "整数倍", weekday: "UTC 工作日（周一到周五）", exclusive: "与此列互斥",
  whenTrue: "此列为是时必填", same: "应等于", either: "与此列至少填一项", pairUnique: "组合查重",
  code: "编码格式", plainText: "排除控制和格式字符", monthEnd: "UTC 月末",
  requiredWith: "此列有值时必填", different: "不能等于", ceiling: "不超过",
};
const pairs = ["requiredWith", "exclusive", "different", "ceiling", "same", "either", "whenTrue", "pairUnique"];
const plan = ref(null), issues = ref(null), loading = ref(false), error = ref("");
const incomplete = computed(() => plan.value?.keys.some(key => !props.allowed.includes(key)));
const checks = ref(null);
const labels = { empty: "缺值未检查", inactive: "条件未触发", pass: "通过", issue: "需核对" };
const hasDuplicateRule = computed(() => plan.value?.rules.some(rule => ["unique","pairUnique"].includes(rule.kind)));
const skipped = computed(() => checks.value?.filter(state => state === "empty" || state === "inactive").length || 0);
let generation = 0;
/** @param {string} key 规则列名。 @returns {string} 当前 Schema 显示名。 */
function title(key) { return props.fields[key]?.chineseName || key; }
/** @param {object} rule 允许的枚举规则。 @returns {string[]} 去除重复的字面值。 */
function options(rule) { return [...new Set(rule.value.split("|"))]; }
/** @returns {void} 表单或原行版本变化时撤销旧读数，丢弃迟到的响应。 */
function invalidate() { generation++; issues.value = null; checks.value = null; loading.value = false; error.value = ""; }
watch([() => props.draft, () => props.version, () => props.id, () => props.allowed], invalidate, { deep: true, flush: "sync" });
onBeforeUnmount(invalidate);
/** @param {Event} event 详情开关。 @returns {void} 关闭清除，展开仅获取所需列与规则。 */
function toggle(event) {
  invalidate();
  plan.value = null;
  if (event.target.open && !props.blocked) void read(true);
}
/** @param {string} key 已允许的普通列。 @returns {unknown} 保留原文和零值，空日期转 null。非法日期由调用方呈现错误。 */
function valueFor(key) {
  const raw = props.draft[key];
  if (raw == null) return null;
  if (props.fields[key].type !== "Date") return raw;
  if (raw === "") return null;
  const date = new Date(raw);
  if (!Number.isFinite(date.getTime())) throw new Error("请核对" + title(key));
  return date.toISOString();
}
/** @param {boolean} load 是否仅读取当前规则。 @returns {Promise<void>} 仅读取，409 后提示重查，不重试保存或缓存原值。 */
async function read(load) {
  if (loading.value || props.blocked || (!load && (!plan.value || incomplete.value))) return;
  invalidate();
  const ticket = generation;
  loading.value = true;
  try {
    const mode = props.mode === "edit" ? "edit" : "insert";
    const data = { action: load ? "formPlan" : "formCheck", className: props.table, mode };
    if (load) plan.value = null;
    else {
      data.revision = plan.value.revision;
      data.values = Object.fromEntries(plan.value.keys.map(key => [key, valueFor(key)]));
      if (mode === "edit") Object.assign(data, { objectId: props.id, updatedAt: props.version });
    }
    const result = await request({ method: "POST", url: "/intake", data });
    if (ticket !== generation) return;
    if (load && Array.isArray(result?.rules) && Array.isArray(result.keys)) plan.value = result;
    else if (!load && Array.isArray(result?.issues) && result.revision === plan.value?.revision) {
      if (result.checks !== undefined) {
        if (!Array.isArray(result.checks) || result.checks.length !== plan.value.rules.length ||
            result.checks.some(state => typeof state !== "string" || !Object.hasOwn(labels,state)) ||
            result.checks.filter(state => state === "issue").length !== result.issues.length) throw new Error("请重读录入规则");
        checks.value = result.checks;
      }
      issues.value = result.issues;
    }
    else throw new Error("请核对配套服务版本");
  } catch (err) {
    if (ticket !== generation) return;
    if ([401,403,404,409].includes(err.status)) plan.value = null;
    error.value = err.status === 403 ? "没有该操作权限" : (err.message || "未能核查") + "，可重读录入规则";
  } finally { if (ticket === generation) loading.value = false; }
}
</script>

<style scoped lang="scss">
.form-check { overflow-wrap: anywhere; }
.form-check summary { cursor: pointer; }
.form-check button:not(.el-button) { cursor: pointer; padding: 4px; margin: 2px; background: var(--app-surface); color: var(--app-primary); border: 1px solid var(--app-border); border-radius: var(--app-radius-sm); }
.form-check__result p { margin: 4px 0; line-height: 1.6; }
.form-check li { margin-block: 5px; }
.form-check ul { padding-inline-start: 18px; line-height: 1.65; }
.form-check__result { padding: 6px; background: var(--app-surface); margin-top: 4px; }
.form-check [role="alert"] { color: var(--el-color-danger); }
</style>
