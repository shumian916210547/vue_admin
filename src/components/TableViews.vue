<template>
  <section class="views" aria-label="个人业务视图">
    <slot />
    <template v-if="workspace">
      <el-button size="small" :disabled="busy" @click="open">个人视图（{{ workspace.items.length }}）</el-button>
      <el-button v-for="item in shortcuts" :key="item.id" size="small" plain :disabled="busy" @click="use(item)">
        {{ item.name }}{{ item.id === workspace.defaultId ? " · 默认" : "" }}
      </el-button>
      <el-button size="small" text :disabled="busy" @click="use(null)">恢复原表</el-button>
    </template>
    <template v-else>
      <span role="status">{{ error }}</span>
      <el-button size="small" @click="emit('reload')">重试加载视图</el-button>
    </template>
    <el-dialog v-model="opened" title="个人视图" class="views-dialog" width="min(600px, 94vw)" append-to-body destroy-on-close>
      <section class="views__body" v-loading="saving">
        <p class="views__hint">只保存最近一次查询成功的条件、排序和每页条数。未提交的输入不会保存。请勿在名称或筛选中填写敏感信息。</p>
        <div class="views__name">
          <el-input v-model="title" placeholder="视图名称，如待处理订单" maxlength="36" clearable @keyup.enter="create" />
          <el-button type="primary" :disabled="!canSave || !title.trim()" @click="create">保存新视图</el-button>
        </div>
        <div class="views__name">
          <strong>显示列与顺序</strong>
          <el-radio-group v-model="density" size="small" aria-label="行间距">
            <el-radio-button value="small">紧凑</el-radio-button>
            <el-radio-button value="default">标准</el-radio-button>
            <el-radio-button value="large">宽松</el-radio-button>
          </el-radio-group>
        </div>
        <div class="views__cards" v-if="workspace?.cardLayouts">
          <label>阅读方式
            <select v-model="mode" aria-label="阅读方式">
              <option value="table">始终表格</option>
              <option value="narrow">640 像素内用卡片</option>
              <option value="cards">始终卡片</option>
            </select>
          </label>
          <template v-if="mode !== 'table'">
            <label>卡片分组
              <select v-model="group" aria-label="卡片分组">
                <option value="">不分组</option>
                <option v-for="col in categories" :value="col.key" :key="col.key">{{ col.title }}</option>
              </select>
            </label>
            <label>先显示
              <select v-model="brief" aria-label="卡片首屏列数">
                <option :value="0">全部字段</option>
                <option :value="2">前两列</option>
                <option :value="4">前四列</option>
              </select>
            </label>
            <p>分组只整理当前页，不改变查询和导出。隐藏分组列将清除分组。</p>
          </template>
        </div>
        <div class="views__name">
          <el-input size="small" v-model="columnSearch" placeholder="查找字段名或标识" clearable />
          <span role="status">显示 {{ selected.length }} / {{ draft.length }} 列</span>
          <el-button size="small" :disabled="!matched.length" @click="toggleColumns(true)">显示匹配列</el-button>
          <el-button size="small" :disabled="!matched.length" @click="toggleColumns(false)">隐藏匹配列</el-button>
        </div>
        <div class="views__columns">
          <p v-if="!matched.length" role="status">没有匹配的列，请更换关键词。</p>
          <div v-for="(column, index) in draft" v-show="matched.includes(column)" :key="column.key" class="views__row">
            <el-checkbox v-model="column.visible" :disabled="query?.sort?.field === column.key">
              {{ column.title }}<small v-if="query?.sort?.field === column.key">（排序列）</small>
            </el-checkbox>
            <el-button text :aria-label="`上移${column.title}`" :disabled="column === matched[0]" @click="move(index, -1)">上移</el-button>
            <el-button text :aria-label="`下移${column.title}`" :disabled="column === matched.at(-1)" @click="move(index, 1)">下移</el-button>
          </div>
        </div>
        <p v-if="!canSave" role="alert">请先成功查询，至少保留一个显示列，并保留当前排序列。</p>
        <div class="views__name">
          <el-button size="small" :disabled="!canSave" @click="preview">仅应用布局</el-button>
          <el-button size="small" @click="reset">重置布局草稿</el-button>
        </div>
        <div class="views__name">
          <strong>我的视图 · {{ workspace?.items.length }}/15</strong>
          <el-button size="small" @click="emit('reload')">刷新列表</el-button>
        </div>
        <p v-if="feedback" role="alert">{{ feedback }}</p>
        <p v-if="!workspace?.items.length" class="views__hint">保存后可在其他设备打开，设为默认后下次会自动应用。</p>
        <el-input v-if="workspace?.items.length > 3" v-model="keyword" placeholder="搜索视图名称" clearable />
        <template v-if="workspace?.organizer && workspace.items.length">
          <div class="views__name">
            <label>分类
              <select v-model="category" aria-label="视图分类">
                <option value="">全部</option><option value="-">未分类</option>
                <option v-for="name in categoriesUsed" :key="name" :value="'+' + name">{{ name }}</option>
              </select>
            </label>
            <label><input type="checkbox" v-model="staleOnly">仅失效</label>
            <label><input type="checkbox" v-model="keep">覆盖时保留一份旧配置</label>
          </div>
          <p class="views__hint">最多固定三个。固定项优先显示，默认仍决定进入页面时的查询。覆盖默认丢弃旧配置，勾选保留后可恢复一次。恢复只改保存内容，需重新应用。</p>
        </template>
        <article v-for="item in filtered" :key="item.id" class="views__item">
          <strong>{{ item.name }}{{ workspace.defaultId === item.id ? " · 默认" : "" }}</strong>
          <p v-if="item.stale">字段已变更，请用当前查询覆盖或删除。</p>
          <p v-else>{{ describe(item.view) }}</p>
          <template v-if="workspace?.organizer">
            <small v-if="item.pinned || item.category">{{ item.pinned ? "已固定 " : "" }}{{ item.category }}</small>
            <details v-if="!item.stale && canSave">
              <summary>与当前查询和布局草稿比较</summary>
              <p v-for="part in difference(item)" :key="part">{{ part }}</p>
            </details>
            <p v-if="item.previous === 'stale'">旧配置不再适用，可清除。</p>
          </template>
          <div class="views__actions">
            <el-button size="small" type="primary" plain :disabled="item.stale || busy" @click="use(item)">应用</el-button>
            <el-button size="small" :disabled="item.stale && item.id !== workspace.defaultId"
              @click="save({ action: 'default', id: item.id === workspace.defaultId ? null : item.id })">
              {{ item.id === workspace.defaultId ? "取消默认" : "设为默认" }}
            </el-button>
            <el-button size="small" @click="edit(item, 'rename')">改名</el-button>
            <el-button size="small" :disabled="!canSave" @click="edit(item, 'replace')">覆盖</el-button>
            <template v-if="workspace?.organizer">
              <el-button size="small" @click="edit(item, 'classify')">分类</el-button>
              <el-button size="small" :disabled="item.stale && !item.pinned" @click="save({ action: item.pinned ? 'unpin' : 'pin', id: item.id })">{{ item.pinned ? '取消固定' : '固定' }}</el-button>
              <el-button size="small" :disabled="item.stale" @click="edit(item, 'copy')">另存副本</el-button>
              <el-button v-if="item.previous === 'ready'" size="small" @click="edit(item, 'restore')">恢复上次配置</el-button>
              <el-button v-if="item.previous" size="small" @click="edit(item, 'forget')">清除旧配置</el-button>
            </template>
            <el-button size="small" type="danger" text @click="edit(item, 'delete')">删除</el-button>
          </div>
        </article>
        <p v-if="(keyword || category || staleOnly) && !filtered.length">没有匹配的个人视图。</p>
      </section>
    </el-dialog>
  </section>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { ElMessageBox, ElMessage } from "element-plus";
import { viewDiff } from "@/utils/viewDiff.mjs";
import { captureView, fetchViews } from "@/service/views";

const props = defineProps({
  className: { type: String, required: true },
  columns: { type: Array, required: true },
  query: Object,
  layout: Object,
  workspace: Object,
  fields: Object,
  busy: Boolean,
  error: String,
});
const emit = defineEmits(["apply", "update", "reload", "layout"]);
const saving = ref(false);
const opened = ref(false);
const title = ref("");
const draft = ref([]);
const density = ref("small");
const keyword = ref("");
const columnSearch = ref("");
const matched = computed(() => draft.value.filter((item) =>
  [item.title, item.key].some((part) => String(part).toLowerCase().includes(columnSearch.value.trim().toLowerCase()))));

/** @param {boolean} visible 是否展示本次找到的字段。 @returns {void} 仅修改本地布局草稿，排序字段始终保留。 */
function toggleColumns(visible) {
  for (const column of matched.value) column.visible = visible || props.query?.sort?.field === column.key;
}
const feedback = ref("");
const available = computed(() => props.columns.filter((column) => column.key !== "operation"));
const selected = computed(() => draft.value.filter((column) => column.visible).map((column) => column.key));
const mode = ref("table"), group = ref(""), brief = ref(0);
const categories = computed(() => draft.value.filter(({ key, visible }) => visible &&
  ["String", "Boolean"].includes(props.fields[key]?.type) &&
  !["ElInputPassword", "RichTextEditor", "ElUpload"].includes(props.fields[key]?.editComponent)));
/** 分组仅使用当前可见列。关闭后再开启该列不能意外恢复旧分组。 */
watch(categories, (fields) => {
  if (!fields.some((item) => item.key === group.value)) group.value = "";
});
const cards = computed(() => mode.value === "table" ? undefined : {
  mode: mode.value, group: group.value || null, brief: brief.value,
});
const canSave = computed(() => !props.busy && !!props.query && !!selected.value.length &&
  (!props.query.sort || selected.value.includes(props.query.sort.field)));
const category = ref(""), staleOnly = ref(false), keep = ref(false);
const categoriesUsed = computed(() => [...new Set((props.workspace?.items || []).map(item => item.category).filter(Boolean))]);
watch(categoriesUsed, list => {
  if (category.value.startsWith("+") && !list.includes(category.value.slice(1))) category.value = "";
});
const filtered = computed(() => (props.workspace?.items || []).filter(item =>
  (!category.value || (category.value === "-" ? !item.category : item.category === category.value.slice(1))) &&
  (!staleOnly.value || item.stale) && item.name.toLowerCase().includes(keyword.value.trim().toLowerCase())));
const weight = item => (item.pinned ? 2 : 0) + Number(item.id === props.workspace.defaultId);
const shortcuts = computed(() => (props.workspace?.items || []).filter((item) => !item.stale)
  .sort((a, b) => weight(b) - weight(a)).slice(0, 3));

/** @param {object} item 仍有效的本人配置。 @returns {string[]} 仅显示变化要素，不回显条件或查询结果。 */
function difference(item) {
  return viewDiff(item, captureView(props.query, selected.value, density.value), cards.value);
}

/** @param {object} view 本人的有效配置。 @returns {string} 不显示筛选值的摘要，不修改查询。 */
function describe(view) {
  const label = available.value.find((column) => column.key === view.sort?.field)?.title;
  return `${Object.keys(view.where).length} 项筛选 · ${view.columns.length} 列 · 每页 ${view.pageSize} 条` +
    (label ? ` · ${label}${view.sort.direction === "asc" ? "升序" : "降序"}` : "");
}

/** @returns {void} 还原草稿为原表列顺序与间距，不修改已保存视图。 */
function reset() {
  columnSearch.value = "";
  density.value = "small";
  mode.value = "table";
  group.value = "";
  brief.value = 0;
  draft.value = available.value.map(({ key, title }) => ({ key, title, visible: true }));
}

/** @returns {void} 复制当前已应用布局，打开本地草稿。 */
function open() {
  title.value = keyword.value = feedback.value = category.value = "";
  keep.value = staleOnly.value = false;
  reset();
  if (props.layout) {
    density.value = props.layout.density;
    if (props.workspace.cardLayouts && props.layout.cards) {
      mode.value = props.layout.cards.mode;
      group.value = props.layout.cards.group || "";
      brief.value = props.layout.cards.brief;
    }
    const keys = props.layout.columns;
    for (const item of draft.value) item.visible = keys.includes(item.key) || props.query?.sort?.field === item.key;
    draft.value.sort((a, b) => (a.visible ? keys.indexOf(a.key) : keys.length) - (b.visible ? keys.indexOf(b.key) : keys.length));
  }
  opened.value = true;
}

/** @param {number} index 当前列序号。 @param {number} step 方向，为 -1 或 1。 @returns {void} 调整草稿，支持键盘按钮。 */
function move(index, step) {
  const subset = matched.value;
  const focus = draft.value[index];
  const other = subset[subset.indexOf(focus) + step];
  if (!other) return;
  const target = draft.value.indexOf(other);
  draft.value[index] = other;
  draft.value[target] = focus;
}

/** @returns {void} 临时应用列与间距。刷新后恢复，不改查询、不写服务端。 */
function preview() {
  emit("layout", { columns: selected.value, density: density.value, cards: cards.value });
  opened.value = false;
}

/** @param {object|null} item 待恢复项或原表。 @returns {void} 交由父级重新授权查询并在成功后切换。 */
function use(item) {
  if (item?.stale || props.busy) return;
  emit("apply", item);
  opened.value = false;
}

/**
 * @param {object} command 单次保存指令，不含账号或企业字段。
 * @returns {Promise<boolean>} 有版本冲突时保留草稿并显示重试说明，成功更新列表。
 */
async function save(command) {
  if (saving.value || !props.workspace) return false;
  saving.value = true;
  feedback.value = "";
  try {
    if (command.view && cards.value) command.cards = cards.value;
    const next = await fetchViews(props.className, { ...command, revision: props.workspace.revision });
    emit("update", next);
    ElMessage.success("个人视图已更新");
    return true;
  } catch (error) {
    feedback.value = error.message || "更新失败，请刷新列表后重试";
    return false;
  } finally {
    saving.value = false;
  }
}

/** @returns {Promise<void>} 使用已成功查询及草稿布局保存新视图，成功后可立即应用。 */
async function create() {
  if (!canSave.value || !title.value.trim()) return;
  const view = captureView(props.query, selected.value, density.value);
  if (await save({ action: "create", name: title.value, view })) title.value = keyword.value = "";
}

/**
 * @param {object} item 本人视图。 @param {string} action 改名、覆盖或删除。
 * @returns {Promise<void>} 中文确认后执行一次修改，取消时保持不变。
 */
async function edit(item, action) {
  const command = { action, id: item.id };
  try {
    if (["copy","classify"].includes(action)) {
      const title = action === "copy" ? "给副本命名" : "填写分类，留空移出分类";
      const result = await ElMessageBox.prompt(title, "个人视图", {
        inputValue: action === "copy" ? "" : item.category || "", confirmButtonText: "保存", cancelButtonText: "取消",
      });
      command.name = result.value || "";
    } else if (action === "rename") {
      const result = await ElMessageBox.prompt("输入新名称", "修改视图名称", { inputValue: item.name, inputPattern: /\S/, inputErrorMessage: "名称不能为空" });
      command.name = result.value;
    } else {
      const label = { delete: "删除", restore: "恢复旧配置并丢弃当前保存的设置", forget: "清除旧配置",
        replace: keep.value && !item.stale ? "保留一版后覆盖" : "覆盖且不保留旧设置" }[action];
      await ElMessageBox.confirm(`确认${label}“${item.name}”？`, "个人视图", { confirmButtonText: "确认", cancelButtonText: "取消" });
      if (action === "replace") {
        if (keep.value && !item.stale) command.action = "checkpoint";
        command.view = captureView(props.query, selected.value, density.value);
      }
    }
  } catch { return; }
  if (await save(command)) {
    if (action === "copy" || action === "classify") category.value = keyword.value = "";
    if (action === "replace") keep.value = false;
  }
}
</script>

<style scoped lang="scss">
.views, .views__actions, .views__name, .views__row {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
  :deep(.el-button + .el-button) { margin-left: 0; }
}
.views { margin-bottom: 10px; min-width: 0; }
.views > :deep(.el-button) { max-width: 100%; }
.views > :deep(.el-button > span) { overflow: hidden; text-overflow: ellipsis; }
.views__body summary { cursor: pointer; color: var(--app-text); padding-block: 5px; }
.views__body label { max-width: 100%; }
.views__body select { max-width: 100%; padding: 5px; border: 1px solid var(--app-border); color: var(--app-ink); background: var(--app-surface); }
.views__body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; max-height: 65dvh; overflow: auto; padding: 2px 6px; overflow-wrap: anywhere; }
.views__name { justify-content: space-between; }
.views__name :deep(.el-input) { flex: 1 1 170px; }
.views__item, .views__columns { border: 1px solid var(--app-border-soft); padding: 12px; border-radius: var(--app-radius); }
.views__columns { max-height: 180px; overflow: auto; }
.views__row :deep(.el-checkbox) { flex: 1; min-width: 90px; white-space: normal; height: auto; }
.views__hint, .views__item p { line-height: 1.6; color: var(--app-muted); margin: 4px 0 8px; }
.views__body [role="alert"] { margin: 0; color: var(--el-color-danger); }
.views__cards { display: flex; flex-wrap: wrap; gap: 10px; }
.views__cards label { display: grid; gap: 4px; }
.views__cards select { border: 1px solid var(--app-border); background: var(--app-surface); border-radius: var(--app-radius-sm); color: var(--app-ink); padding: 6px; }
</style>
