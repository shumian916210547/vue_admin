<template>
  <section class="compose" aria-label="组合字段">
    <details @toggle="openLibrary" class="compose__library">
      <summary>私人字段模板</summary>
      <p>仅限本企业本人。模板只保存字段、展示及筛选设置，不含业务行、路由和授权。更新后可恢复上一版。</p>
      <fieldset :disabled="pending">
        <button type="button" @click="sync('list')">重读模板</button>
        <template v-if="library">
          <label>模板名 <input v-model="title" maxlength="36" type="search" aria-label="私人模板名"></label>
          <button type="button" :disabled="!fields.length || !title.trim() || library.items.length >= 6" @click="sync('create')">保存为私人模板</button>
          <p v-if="!library.items.length">还没有私人模板，可先从下方表头或起步模板整理字段。</p>
          <article v-for="row in library.items" :key="row.id">
            <strong>{{ row.label }}</strong> · {{ row.fields.length }} 列
            <details>
              <summary>版本核对</summary>
              <p v-for="line in changes(row)" :key="line">{{ line }}</p>
              <p v-if="!row.previous">首次保存</p>
              <div v-for="item in row.fields" :key="item.key">{{ describe(item) }}</div>
            </details>
            <button type="button" @click="usePrivate(row)">与草稿比较</button>
            <button type="button" :disabled="!fields.length" @click="sync('update', row)">用草稿更新</button>
            <button v-if="row.previous" type="button" @click="sync('restore', row)">恢复上一版</button>
            <button type="button" @click="sync('remove', row)">删除模板</button>
          </article>
        </template>
      </fieldset>
      <p role="status">{{ pending ? "正在同步…" : note }}</p>
    </details>
    <strong>组合字段</strong>
    <label>来源
      <select v-model="kind" aria-label="字段来源">
        <option v-if="personal" value="personal">{{ personal.label }} · 私人模板</option>
        <option value="header">电子表格表头</option>
        <option value="rows">字段定义三列</option>
        <option v-for="item in starters" :key="item.key" :value="item.key">{{ item.name }}</option>
        <option v-if="choices.length" value="existing">本企业已有表</option>
      </select>
    </label>
    <label v-if="kind === 'existing'">已有表
      <select v-model="existing" aria-label="组合已有表">
        <option value="">请选择</option>
        <option v-for="item in choices" :key="item.className" :value="item.className">{{ item.nickName || item.className }}</option>
      </select>
    </label>
    <template v-if="kind === 'header' || kind === 'rows'">
      <p>{{ kind === 'header' ? '仅粘贴单行列名，以制表符分隔。默认文本，可在合并后修改标识及类型。' : '每行依次为标识、名称、类型，以制表符分隔。' }}请勿粘贴业务数据。</p>
      <textarea aria-label="组合来源内容" v-model="input" rows="3" maxlength="8000" />
    </template>
    <button type="button" @click="preview">比较字段</button>
    <div v-if="plan.length">
      <p role="status">新增 {{ added }} 列 · 冲突 {{ changed }} 列 · 预计 {{ size }}/32。仅勾选的变更生效，同键覆盖会替换原列配置。</p>
      <label v-for="row in plan" :key="row.candidate.key" class="compose__plan">
        <input v-model="row.picked" type="checkbox" :disabled="row.same" :aria-label="'采纳 ' + row.candidate.key">
        {{ row.same ? '一致' : row.original ? '覆盖' : '新增' }}
        {{ row.original && !row.same ? describe(row.original) + ' → ' : '' }}{{ describe(row.candidate) }}
      </label>
      <button type="button" :disabled="size > 32 || !plan.some(row => row.picked)" @click="combine">合并所选字段</button>
    </div>
    <template v-if="fields.length">
      <strong>批量整理</strong>
      <p>调整草稿顺序和展示配置。隐藏展示列不会改变读取权限。</p>
      <label>筛选字段 <input v-model="term" type="search" maxlength="48" aria-label="查找草稿字段" placeholder="标识或名称"></label>
      <button type="button" @click="selectMatches">选中匹配的 {{ matches.length }} 列</button>
      <div class="compose__choices">
        <label v-for="row in matches" :key="row.index">
          <input v-model="picked" type="checkbox" :value="row.index">{{ row.index + 1 }}. {{ row.item.label }} ({{ row.item.key }})
        </label>
      </div>
      <label>整理 {{ picked.length }} 列
        <select v-model="mode" aria-label="整理方式">
          <option value="start">移到最前</option><option value="end">移到最后</option>
          <option value="both">展示并筛选</option><option value="show">只展示</option><option value="hidden">不展示且不筛选</option>
        </select>
      </label>
      <button type="button" :disabled="!picked.length" @click="apply">应用整理</button>
      <button type="button" @click="dictionary">下载字段字典</button>
    </template>
    <p role="alert" v-if="error">{{ error }}</p>
  </section>
</template>
<script setup>
import { ref, computed, watch } from "vue";
import { ElMessageBox } from "element-plus";
import { request } from "@/service/api-client";
import { CsvSheet } from "@/utils/csv";
import { starters, scalarTypes, cloneColumns, parseColumns, fromHeader, compareColumns, mergeColumns, arrange } from "@/utils/schemaDraft";

const props = defineProps({ fields: { type: Array, required: true }, choices: { type: Array, required: true } });
const emit = defineEmits(["commit"]);
const kind = ref("header"), existing = ref(""), input = ref(""), term = ref(""), mode = ref("start");
const plan = ref([]), picked = ref([]), error = ref("");
const library = ref(null), pending = ref(false), title = ref(""), note = ref(""), personal = ref(null);
/** @param {Event} event 展开事件。@returns {void} 仅在首次展开时加载。未升级的 API 不影响本机建表。 */
function openLibrary(event) {
  if (event.target.open && !library.value && !pending.value) sync("list");
}
/** @param {object} row 已授权模板。@returns {string[]} 展示上一版到当前的增加、移除、顺序、类型及设置差异。 */
function changes(row) {
  if (!row.previous) return [];
  const delta = [];
  row.fields.forEach((item, i) => {
    const j = row.previous.findIndex((v) => v.key === item.key);
    if (j < 0) delta.push("新增 " + item.key);
    else if (i !== j || describe(row.previous[j]) !== describe(item)) {
      delta.push(`第 ${j + 1} 列 ${describe(row.previous[j])} → 第 ${i + 1} 列 ${describe(item)}`);
    }
  });
  for (const item of row.previous) if (!row.fields.some((v) => v.key === item.key)) delta.push("移除 " + item.key);
  return delta;
}
/** @param {object} row 当前私人模板。@returns {void} 只生成比较预览，不修改字段。 */
function usePrivate(row) {
  personal.value = row;
  kind.value = "personal";
  preview();
}
/** @param {string} action 固定目录动作。@param {object} [row] 本人目录项。
 * @returns {Promise<void>} 用户确认后提交独立版本，失败清空过时目录，保留工作草稿，不重试写入。
 */
async function sync(action, row) {
  if (pending.value) return;
  const values = action === "list" ? {} : { revision: library.value.revision };
  if (row) values.id = row.id;
  if (action === "create") values.label = title.value;
  if (["create", "update"].includes(action)) values.fields = props.fields.map((field) => ({ ...field }));
  if (row) {
    const verb = { remove: "删除模板及上一版", update: "用当前草稿替换模板并保留一版", restore: "将上一版与当前模板互换" }[action];
    try { await ElMessageBox.confirm(verb + "「" + row.label + "」？不改变已创建的业务表。", "确认模板操作", { confirmButtonText: "确认操作", cancelButtonText: "取消" }); }
    catch { return; }
  }
  pending.value = true;
  personal.value = null;
  if (kind.value === "personal") kind.value = "header";
  try {
    const result = await request({ method: "post", url: "/schema-library", data: { action, ...values }, timeout: 8000 });
    if (!Array.isArray(result?.items)) throw new Error("请升级 API 以使用私人模板");
    library.value = result;
    if (action === "create") title.value = "";
    note.value = "私人模板 " + result.items.length + "/6 · 第 " + result.revision + " 版";
  } catch (e) {
    library.value = null;
    note.value = (e.status === 404 ? "请核对模板或 API 版本" : e.message || "同步未完成") + "。请重读模板，本地字段保持不变。";
  } finally { pending.value = false; }
}
const added = computed(() => plan.value.filter((row) => !row.original).length);
const changed = computed(() => plan.value.filter((row) => row.original && !row.same).length);
const size = computed(() => props.fields.length + plan.value.filter((row) => row.picked && !row.original).length);
const matches = computed(() => props.fields.map((item, index) => ({ item, index })).filter(({ item }) =>
  [item.label, item.key].some((value) => value.toLowerCase().includes(term.value.trim().toLowerCase()))));

/** @returns {void} 来源或字段变化时立即废弃索引，避免旧预览覆盖新输入。 */
function invalidate() { plan.value = []; picked.value = []; error.value = ""; }
watch([() => props.fields, kind, input, existing], invalidate, { deep: true, flush: "sync" });
watch(term, () => { picked.value = []; });
/** @param {object} item 标量字段。@returns {string} 差异核对文本，不解析 HTML。 */
function describe(item) {
  return [item.key, item.label, scalarTypes[item.type].title, item.show ? "展示" : "隐藏", item.search ? "筛选" : "不筛选"].join(" · ");
}
/** @returns {void} 在本机比较来源，不读取原始业务行，出错保留原稿。 */
function preview() {
  invalidate();
  try {
    const rows = kind.value === "personal" ? personal.value.fields : kind.value === "header" ? fromHeader(input.value, props.fields) : kind.value === "rows" ? parseColumns(input.value) :
      kind.value === "existing" ? cloneColumns(props.choices.find((item) => item.className === existing.value)?.fields || []) :
        starters.find((item) => item.key === kind.value).fields;
    plan.value = compareColumns(props.fields, rows);
  } catch (e) { error.value = e.message; }
}
/** @returns {void} 仅将明确选中的变更交父级，需再次预检。 */
function combine() {
  try { emit("commit", { fields: mergeColumns(props.fields, plan.value) }); }
  catch (e) { error.value = e.message; }
}
/** @returns {void} 选择当前匹配集合，替换旧选择。 */
function selectMatches() { picked.value = matches.value.map((row) => row.index); }
/** @returns {void} 批量修改当前勾选字段，不写后台。 */
function apply() {
  try { emit("commit", { fields: arrange(props.fields, picked.value, mode.value) }); }
  catch (e) { error.value = e.message; }
}
/** @returns {void} 按当前草稿顺序导出业务字典，不含数据、路由或组织。复用 CSV 公式防护。 */
function dictionary() {
  new CsvSheet(["序号", "字段标识", "名称", "类型", "展示", "筛选", "录入组件"],
    props.fields.map(({ key, label, type, show, search }, i) => [i + 1, key, label, scalarTypes[type].title,
      show ? "是" : "否", search ? "是" : "否", scalarTypes[type].control])).download("字段字典.csv");
}
</script>
<style scoped lang="scss">
.compose {
  display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; border: 1px solid var(--app-border-soft);
  padding: 12px; border-radius: var(--app-radius); overflow-wrap: anywhere;
  p { margin: 0; color: var(--app-muted); line-height: 1.6; }
  p[role="alert"] { color: var(--el-color-danger); }
  button, select, input[type="search"], textarea {
    color: inherit; background: var(--el-bg-color); border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius); padding: 6px; font: inherit; max-width: 100%; box-sizing: border-box;
  }
  button { justify-self: start; cursor: pointer; min-height: 34px; }
  button:disabled { opacity: .55; cursor: default; }
  button:focus-visible, select:focus-visible { outline: 2px solid var(--el-color-primary); }
  label { display: block; padding-block: 4px; }
  .compose__library {
    summary { cursor: pointer; padding: 6px 0; }
    fieldset { border: 0; padding: 0; margin: 0; min-width: 0; }
    article { border-top: 1px solid var(--app-border-soft); padding-block: 8px; }
    button { margin: 4px 4px 0 0; }
  }
  .compose__choices { max-height: 195px; overflow: auto; }
}
</style>
