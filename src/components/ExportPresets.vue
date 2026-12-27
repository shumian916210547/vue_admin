<template>
  <details class="presets" @toggle="onToggle">
    <summary>私人交接方案</summary>
    <p>每表最多六份，只保存基础列的顺序、输出标题、格式、遮盖和校验。不保留记录、搜索词或筛选范围。方案名与标题中请勿填写个人资料。</p>
    <fieldset :disabled="busy || blocked">
      <button type="button" @click="sync('list')">重读方案</button>
      <template v-if="catalog">
        <input type="text" v-model="label" maxlength="36" aria-label="方案名称" placeholder="例如：仓库清点">
        <button type="button" :disabled="!label.trim() || catalog.items.length >= 6" @click="sync('create')">保存本次设置</button>
        <article v-for="item in catalog.items" :key="item.id">
          <strong>{{ item.label }}</strong>
          <span v-if="!available(item)">部分列不在当前视图或已失效</span>
          <template v-else>
            <span>{{ item.columns.length }} 列 · 遮盖 {{ item.columns.filter(col => col.mask).length }} 列 · {{ item.format }}</span>
            <button type="button" @click="apply(item)">应用并清空选择</button>
          </template>
          <button type="button" @click="sync('replace', item)">覆盖方案</button>
          <button type="button" @click="sync('remove', item)">删除方案</button>
        </article>
      </template>
    </fieldset>
    <p role="status">{{ note }}</p>
  </details>
</template>

<script setup>
import { onBeforeUnmount, ref } from "vue";
import { ElMessageBox } from "element-plus";
import { request } from "@/service/api-client";

const props = defineProps({ table: String, choices: Array, fields: Object, blocked: Boolean, definition: Function });
const emit = defineEmits(["apply"]);
const busy = ref(false), label = ref(""), note = ref(""), catalog = ref(null);
let revision = 0;
/** @param {object} item 个人方案。 @returns {boolean} 只支持完整应用，绝不补回已从视图隐藏的列。 */
function available(item) {
  return !item.stale && item.columns.every(col => props.choices.some(choice => choice.key === col.key) && props.fields[col.key]?.type === col.type);
}
/** @param {object} item 选定方案。 @returns {void} 应用到本弹窗，不触发导出。 */
function apply(item) {
  if (busy.value || props.blocked || !available(item)) return;
  emit("apply", item);
  note.value = "已应用，请重新选择记录并核对遮盖";
}
/** @param {Event} event 原生折叠事件。 @returns {void} 首次打开才发起读取。 */
function onToggle(event) {
  if (event.target.open && !catalog.value) void sync("list");
}
/** @param {string} action 读取、保存、覆盖或删除。 @param {object} [item] 待替换或删除的方案。 @returns {Promise<void>} 限本人，冲突保留草稿，重读后再试。 */
async function sync(action, item) {
  if (busy.value || props.blocked) return;
  const version = ++revision;
  busy.value = true;
  note.value = "";
  try {
    const data = { className: props.table, action };
    if (action !== "list") data.revision = catalog.value.revision;
    if (action === "create") data.label = label.value.trim();
    if (action === "create" || action === "replace") Object.assign(data, props.definition());
    if (item) {
      data.id = item.id;
      const verb = action === "remove" ? "删除" : "用当前设置覆盖";
      try { await ElMessageBox.confirm(verb + "「" + item.label + "」？", "确认交接方案", { confirmButtonText: "确认操作", cancelButtonText: "取消" }); }
      catch { return; }
    }
    if (version !== revision || props.blocked) return;
    const result = await request({ method: "POST", url: "/export-presets", data });
    if (version !== revision) return;
    if (!Array.isArray(result?.items)) throw new Error("请升级配套服务");
    catalog.value = result;
    if (action === "create") label.value = "";
    note.value = "方案目录 · 第 " + result.revision + " 版";
  } catch (error) {
    if (version !== revision) return;
    if ([401,403,404,409].includes(error.status)) catalog.value = null;
    note.value = (error.status === 404 ? "请核对权限与配套服务" : error.message || "未能保存") + "，可重读方案";
  } finally { if (version === revision) busy.value = false; }
}
/** 弹窗销毁后不再应用响应，不重试写请求。 */
onBeforeUnmount(() => { revision++; });
</script>

<style scoped lang="scss">
.presets { margin-block: 6px; overflow-wrap: anywhere; }
.presets fieldset { min-width: 0; padding: 4px 0; border: 0; }
.presets article { border-block-start: 1px solid var(--app-border); padding: 5px 0; }
.presets button, .presets input { font: inherit; color: var(--app-ink); background: var(--app-surface); border: 1px solid var(--app-border); border-radius: var(--app-radius-sm); padding: 5px; margin: 3px; }
.presets button { cursor: pointer; }
.presets button:disabled { cursor: default; opacity: 0.6; }
.presets strong { margin-right: 8px; }
</style>
