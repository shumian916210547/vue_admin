<template>
  <details v-if="entries.length" class="saved" @toggle="toggle">
    <summary>本页保存记录 · 最近 {{ entries.length }} 次</summary>
    <p>仅保留本页最近 20 次成功写入的标识和版本。离开即清空。核对按当前查看权限执行，列表位置以本次查询为准。</p>
    <el-button size="small" :loading="busy" :disabled="locked" @click="check()">核对所有保存版本</el-button>
    <el-button size="small" :disabled="locked" @click="clear">清空本页记录</el-button>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="states.length" role="status">与保存时一致 {{ states.filter(value => value === "same").length }} 次，已变化 {{ states.filter(value => value === "changed").length }} 次，不可用 {{ states.filter(value => value === "unavailable").length }} 次</p>
    <article v-for="(entry,index) in entries" :key="entry.seq">
      <span>第 {{ entry.seq }} 次 · {{ entry.type === 'add' ? '新增' : '修改' }} · {{ new Date(entry.version).toLocaleString() }}</span>
      <span>{{ location(entry) }}</span>
      <b v-if="states[index]">{{ labels[states[index]] }}</b>
      <el-button v-if="keys.length" size="small" :disabled="locked || busy" @click="check(index)">重读当前值</el-button>
      <section v-if="detail?.index === index" role="status">
        <strong>{{ labels[detail.state] }}</strong>
        <div v-for="(value,i) in detail.values" :key="keys[i]">{{ fields[keys[i]].chineseName || keys[i] }} · {{ value.text ?? '空' }}{{ value.partial ? '（截断）' : '' }}</div>
      </section>
    </article>
    <small>现值仅按当前列序展示前 12 个可复用标量。不可用可能是已删除或授权范围变化。</small>
  </details>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { request } from "@/service/api-client";
import { reusable } from "@/service/entry";
const props = defineProps({ name: String, columns: Array, fields: Object, rows: Array, locked: Boolean });
const entries = ref([]), busy = ref(false), states = ref([]), detail = ref(null), error = ref("");
const labels = { same: "版本一致", changed: "已有更新", unavailable: "记录不可用" };
const keys = computed(() => props.columns.map(c => c.key).filter(k => props.fields[k] && reusable(k, props.fields[k])).slice(0, 12));
let sequence = 0, generation = 0;
/** @param {object} entry 本次写入标识。 @returns {string} 当前展示结果内的序号，不外显标识。 */
function location(entry) {
  const at = props.rows.findIndex(row => row.objectId === entry.id);
  return at < 0 ? "不在本页" : "本页第 " + (at + 1) + " 行";
}
/** @returns {void} 清除瞬时值和核验结果，不接受迟到回复。 */
function invalidate() {
  generation++;
  busy.value = false;
  detail.value = null;
  states.value = [];
  error.value = "";
}
/** @returns {void} 只销毁本地引用，不改变业务行。 */
function clear() { invalidate(); entries.value = []; sequence = 0; }
/** @param {Event} event 开合事件。 @returns {void} 收起后不保留重读内容。 */
function toggle(event) { if (!event.target.open) invalidate(); }
/** @param {object} receipt 正常写入返回的行号与标准时间。 @param {string} type 新增或修改。 @returns {void} 不保留业务值。 */
function record(receipt, type) {
  invalidate();
  if (typeof receipt?.id !== "string" || typeof receipt.version !== "string" || !Number.isFinite(Date.parse(receipt.version))) return;
  entries.value = [{ id: receipt.id, version: receipt.version, type, seq: ++sequence }, ...entries.value].slice(0, 20);
}
/** @param {number} [index] 指定单次时读允许展示的现值，否则仅核对批量状态。 @returns {Promise<void>} 失败隐藏旧结果，未授权时清空。 */
async function check(index) {
  if (busy.value || props.locked) return;
  invalidate();
  const ticket = generation;
  const single = index !== undefined;
  const rows = (single ? [entries.value[index]] : entries.value).map(({ id, version }) => ({ id, version }));
  busy.value = true;
  try {
    const result = await request({ method: "POST", url: "/records", data: {
      className: props.name, action: "savedRows", keys: single ? keys.value : [], rows,
    } });
    if (ticket !== generation) return;
    if (!Array.isArray(result?.states) || result.states.length !== rows.length ||
        result.states.some(state => typeof state !== "string" || !Object.hasOwn(labels, state))) throw new Error();
    if (!single) states.value = result.states;
    else {
      const state = result.states[0];
      if (state !== "unavailable" && (!Array.isArray(result.values) || result.values.length !== keys.value.length)) throw new Error();
      detail.value = { index, state, values: state === "unavailable" ? [] : result.values };
    }
  } catch (problem) {
    if (ticket !== generation) return;
    if ([401,403,404].includes(problem.status)) clear();
    else error.value = "无法核对，请确认服务版本和网络后重试。未重复提交。";
  } finally { if (ticket === generation) busy.value = false; }
}
watch([() => props.rows, keys], invalidate, { flush: "sync" });
watch(() => props.name, clear);
onBeforeUnmount(clear);
defineExpose({ record, clear });
</script>

<style lang="scss" scoped>
.saved { font-size: 13px; line-height: 1.7; overflow-wrap: anywhere; color: var(--app-text); padding-block: 6px; }
.saved summary { cursor: pointer; color: var(--app-primary); }
.saved article { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; padding-block: 6px; border-top: 1px solid var(--app-border-soft); }
.saved section { flex-basis: 100%; background: var(--app-surface-muted); padding: 6px; }
.saved [role="alert"] { color: var(--el-color-danger); }
</style>
