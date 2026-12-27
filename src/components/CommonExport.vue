<template>
  <el-dialog
    v-model="visible"
    :title="`${displayName || className}导出`"
    width="min(100%, 1200px)"
    top="5vh"
    destroy-on-close
  >
    <div class="common-export__controls">
      <el-radio-group v-model="exportScope" :disabled="exporting" aria-label="导出范围" size="small" @change="changeScope">
        <el-radio-button value="page">当前显示页</el-radio-button>
        <el-radio-button v-if="appliedQuery" value="matching">本次查询全部页</el-radio-button>
        <el-radio-button value="all">全部授权记录</el-radio-button>
      </el-radio-group>
      <div class="common-export__count" aria-live="polite">
        已加载 {{ dataList.length }} 条，已选择 {{ chosen.size }} 条，共 {{ selectedColumns.length }} 列
      </div>
      <el-button size="small" :disabled="exporting" @click="toggleExportColumns">{{ allColumnsSelected ? "清空字段选择" : "选择全部字段" }}</el-button>
      <el-checkbox-group v-model="selectedColumnKeys" :disabled="exporting" aria-label="导出字段" class="common-export__column-options">
        <el-checkbox v-for="column in exportColumns" :key="column.key" :value="column.key">
          {{ column.title }}
        </el-checkbox>
      </el-checkbox-group>
      <el-button v-if="loadFailed && !feedback" size="small" type="primary" @click="loadData(className)">重新加载</el-button>
    </div>
    <section v-if="business || pages > 1" class="dispatch">
      <div class="dispatch__row">
        <el-input v-if="business" v-model="term" :disabled="exporting" clearable maxlength="120" placeholder="在勾选的列中查找记录" />
        <span role="status">匹配 {{ filtered.length }} 条</span>
        <el-button size="small" :disabled="!filtered.length || exporting" @click="pickMatches">选择全部匹配</el-button>
        <el-button size="small" :disabled="!chosen.size || exporting" @click="chosen = new Set()">清空行选择</el-button>
        <label><input v-model="only" type="checkbox" :disabled="exporting" />仅看已选</label>
      </div>
      <details v-if="business">
        <summary>交接设置 · {{ names[format] }}</summary>
        <div class="dispatch__row">
          <select v-model="format" :disabled="exporting" aria-label="输出格式">
            <option v-for="(value, key) in names" :key="key" :value="key">{{ value }}</option>
          </select>
          <label><input v-model="keys" type="checkbox" :disabled="exporting" />用字段标识作标题</label>
        </div>
        <p>JSON 仅适用基础标量。遮盖后保留末四位，短值全部遮盖。搜索或更换字段将清空行选择。</p>
        <ExportPresets v-if="visible" :key="className" :choices="exportColumns" :fields="fields" :table="className"
          :definition="definition" :blocked="exporting || loading || loadFailed" @apply="applyPreset" />
        <p>可指定必填列，或选至多三列组合成非空唯一标识。按遮盖与转义后的结果核对。勾选「仅看已选」查看校验行号。</p>
        <div class="dispatch__fields">
          <div v-for="item in selectedColumns" :key="item.key" class="dispatch__row">
            <span>{{ item.key }}</span>
            <button type="button" :aria-label="'前移' + item.key" :disabled="exporting || selectedColumns[0] === item" @click="move(item.key, -1)">前移</button>
            <button type="button" :aria-label="'后移' + item.key" :disabled="exporting || selectedColumns.at(-1) === item" @click="move(item.key, 1)">后移</button>
            <el-input :model-value="aliases[item.key] ?? item.title" :aria-label="item.key + '输出标题'"
              :disabled="keys || exporting" maxlength="80" @update:model-value="aliases[item.key] = $event" />
            <label><input v-model="masked" :disabled="exporting" type="checkbox" :value="item.key" :aria-label="'遮盖' + item.key" />遮盖</label>
            <label><input v-model="required" :disabled="exporting" type="checkbox" :value="item.key" :aria-label="'必填' + item.key" />必填</label>
            <label><input v-model="identity" :disabled="exporting || (identity.length >= 3 && !identity.includes(item.key))" type="checkbox" :value="item.key" :aria-label="'标识' + item.key" />标识</label>
          </div>
        </div>
      </details>
      <div v-if="pages > 1" class="dispatch__row">
        <el-button size="small" :disabled="part === 1 || exporting" @click="part--">上一段</el-button>
        <span>预览 {{ part }} / {{ pages }}</span>
        <el-button size="small" :disabled="part >= pages || exporting" @click="part++">下一段</el-button>
      </div>
    </section>
    <div class="common-export__table-wrap" :style="{ height: `${tableHeight}px` }">
      <el-table
        v-loading="loading"
        size="small"
        width="100%"
        :data="slice"
        :empty-text="loadFailed ? '加载失败，请重试' : '暂无可导出记录'"
        row-key="objectId"
        border
      >
        <el-table-column width="52">
          <template #header>
            <el-checkbox aria-label="选中当前预览段" :disabled="exporting || !slice.length"
              :model-value="!!slice.length && picked === slice.length" :indeterminate="picked > 0 && picked < slice.length"
              @change="toggle(slice, $event)" />
          </template>
          <template #default="{ row, $index }">
            <el-checkbox :aria-label="'选择第' + ((part - 1) * 50 + $index + 1) + '行'" :disabled="exporting"
              :model-value="chosen.has(row.objectId)" @change="toggle([row], $event)" />
          </template>
        </el-table-column>
        <el-table-column
          v-for="column in selectedColumns"
          :key="column.key || column.dataIndex"
          :prop="column.dataIndex"
          :label="keys ? column.key : aliases[column.key] ?? column.title"
          :width="column.width"
          :min-width="column.minWidth || 140"
          :fixed="business && order.length ? false : column.fixed"
          :class-name="column.className"
        >
          <template #default="{ row }">
            <span v-if="masked.includes(column.key)">{{ conceal(data_dict(column, row, fields)) }}</span>
            <CommonFields v-else :column="column" :record="row" :fields="fields" />
          </template>
        </el-table-column>
      </el-table>
    </div>
    <template #footer>
      <div v-if="feedback" role="alert" class="dispatch__error">{{ feedback }}</div>
      <span v-if="exporting" role="status">正在复验所选记录</span>
      <el-button size="small" @click="handleCancel">取消</el-button>
      <el-button size="small" type="primary" :disabled="loading || loadFailed" :loading="exporting" @click="handleOk">确认</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ElNotification } from "element-plus";
import { computed, onBeforeUnmount, ref, watch } from "vue";

import { findAll, findMatching } from "@/service/base.service";
import { data_dict } from "@/utils/dataDict";
import { artifact, conceal, deliver, headings, inspectDelivery } from "@/utils/handover";
import { verifyOutput } from "@/service/export-review";
import { getExportColumns, selectExportColumns, loadExportRows } from "@/utils/exportColumns";

import ExportPresets from "./ExportPresets.vue";
import CommonFields from "./CommonFields.vue";

const emit = defineEmits(["update:modelValue"]);
const props = defineProps({
  className: {
    required: true,
    type: String,
  },
  business: Boolean,
  displayName: { type: String, default: "" },
  tableColumns: {
    type: Array,
    default: () => [],
    required: true,
  },
  appliedQuery: { type: Object, default: null },
  pageRows: { type: Array, default: () => [] },
  fields: {
    required: true,
    type: Object,
  },
  modelValue: {
    type: Boolean,
    default: false,
  },
});

const visible = ref(props.modelValue);
const loading = ref(false);
const exporting = ref(false);
const loadFailed = ref(false);
const dataList = ref([]);
const exportScope = ref("page");
const selectedColumnKeys = ref([]);
let loadVersion = 0;
/** 只对动态表启用交接，平台页面沿用已有 CSV 协议。 */
const names = { csv: "CSV", json: "结构化 JSON", checklist: "清点交接单" };
const term = ref("");
const format = ref("csv");
const keys = ref(false);
const aliases = ref(Object.create(null));
const masked = ref([]);
const chosen = ref(new Set());
const only = ref(false);
const part = ref(1);
const feedback = ref("");
const options = computed(() => ({ keys: keys.value, aliases: aliases.value, masked: masked.value }));
const filtered = computed(() => {
  const word = term.value.trim().toLowerCase();
  if (!word) return dataList.value;
  return dataList.value.filter((row) => selectedColumns.value.some((col) =>
    String(data_dict(col, row, props.fields)).toLowerCase().includes(word)));
});
const selectedRows = computed(() => dataList.value.filter((row) => chosen.value.has(row.objectId)));
const pool = computed(() => only.value ? selectedRows.value : filtered.value);
const pages = computed(() => Math.max(1, Math.ceil(pool.value.length / 50)));
const slice = computed(() => pool.value.slice((part.value - 1) * 50, part.value * 50));
const picked = computed(() => slice.value.filter((row) => chosen.value.has(row.objectId)).length);
/** @param {number} limit 当前段数。 @returns {void} 条目减少时校正预览段。 */
watch(pages, (limit) => { part.value = Math.min(limit, part.value); });

/** @returns {void} 重置当前段、选择和错误，不保留当前范围之外的标识。 */
function clearRows() {
  chosen.value = new Set();
  part.value = 1;
  only.value = false;
  feedback.value = "";
}
/** @returns {void} 业务表的搜索或列变更不可沿用旧选择，平台表没有搜索时保留选择。 */
watch([term, selectedColumnKeys], () => {
  if (props.business || term.value) clearRows();
}, { deep: true });
/** @returns {void} 查看选择时回第一段。 */
watch(only, () => { part.value = 1; });

/** @param {object[]} rows 当前预览段或单个预览行。 @param {boolean} include 是否选中。 @returns {void} 仅改变对应行。 */
function toggle(rows, include) {
  const next = new Set(chosen.value);
  for (const row of rows) {
    if (include) next.add(row.objectId);
    else next.delete(row.objectId);
  }
  feedback.value = "";
  chosen.value = next;
}
/** @returns {void} 跨所有预览段选择当前完整匹配集。 */
function pickMatches() { chosen.value = new Set(filtered.value.map((row) => row.objectId)); }

const tableHeight = Math.max(240, Math.min(window.innerHeight * 0.65, 680));
const exportColumns = computed(() => getExportColumns(props.tableColumns, props.fields).filter(({ key }) =>
  !props.business || (!["company", "ACL", "password", "sessionToken", "authData"].includes(key) &&
    props.fields[key]?.editComponent !== "ElInputPassword")));
const required = ref([]), identity = ref([]), order = ref([]);
const selectedColumns = computed(() => {
  const current = selectExportColumns(exportColumns.value, selectedColumnKeys.value);
  if (!order.value.length) return current;
  const positions = new Map(order.value.map((key, index) => [key, index]));
  return current.sort((a, b) => (positions.get(a.key) ?? Infinity) - (positions.get(b.key) ?? Infinity));
});
/** @param {string} key 已勾选列。 @param {number} step 调整一个位置。 @returns {void} 改变交接与预览顺序，不改变业务视图。 */
function move(key, step) {
  const list = selectedColumns.value.map(item => item.key);
  const i = list.indexOf(key);
  if (i === -1 || !list[i + step] || exporting.value) return;
  [list[i], list[i + step]] = [list[i + step], list[i]];
  order.value = list;
}
/** @returns {object} 只提取有序列的可复用配置，不包含记录或检索词。无效标题抛出可读提示。 */
function definition() {
  return { format: format.value, columns: headings(selectedColumns.value, options.value).map(col => ({
    ...col, type: props.fields[col.key].type, required: required.value.includes(col.key), identity: identity.value.includes(col.key),
  })) };
}
/** @param {object} item 本表当前可见的完整方案。 @returns {void} 替换列设置，明确清空原记录和搜索选择。 */
function applyPreset(item) {
  if (exporting.value || !visible.value) return;
  clearRows();
  term.value = "";
  keys.value = false;
  format.value = item.format;
  order.value = item.columns.map(col => col.key);
  selectedColumnKeys.value = [...order.value];
  aliases.value = Object.assign(Object.create(null), Object.fromEntries(item.columns.map(col => [col.key, col.title])));
  masked.value = item.columns.filter(col => col.mask).map(col => col.key);
  required.value = item.columns.filter(col => col.required).map(col => col.key);
  identity.value = item.columns.filter(col => col.identity).map(col => col.key);
}
/** @param {string[]} keys 当前勾选。取消列时清除其校验，避免留下看不见的条件。 */
watch(selectedColumnKeys, (keys) => {
  required.value = required.value.filter(key => keys.includes(key));
  identity.value = identity.value.filter(key => keys.includes(key));
}, { deep: true });
watch([required, identity, order, masked, aliases, format, keys], () => {
  if (!loadFailed.value) feedback.value = "";
}, { deep: true });
const allColumnsSelected = computed(() => exportColumns.value.length > 0 && selectedColumns.value.length === exportColumns.value.length);

/**
 * 根据当前状态全选或清空导出字段，业务表同步清理关联的行选择。
 * @returns {void} 更新 CSV 字段勾选状态。
 */
const toggleExportColumns = () => {
  selectedColumnKeys.value = allColumnsSelected.value ? [] : exportColumns.value.map((column) => column.key);
};

/**
 * 关闭导出弹窗并清理本次勾选记录。
 * @returns {void} 更新本地和父级 v-model 状态。
 */
const handleCancel = () => {
  visible.value = false;
};

/**
 * 加载当前页、最近成功查询的全部页或用户主动选择的全部授权记录，切换范围时使旧请求及选择失效。
 * @param {string} className 当前动态页面绑定的 Parse 类名；为空时跳过请求。
 * @returns {Promise<void>} 查询成功后替换 dataList；请求失败时显示通知。
 */
const loadData = async (className) => {
  if (!className) return;
  const version = ++loadVersion;
  clearRows();
  term.value = "";
  dataList.value = [];
  loadFailed.value = false;
  loading.value = true;
  try {
    const result = exportScope.value === "matching"
      ? await findMatching(props.appliedQuery)
      : await loadExportRows(exportScope.value, props.pageRows, () => findAll(className));
    if (version !== loadVersion) return;
    dataList.value = Array.isArray(result) ? [...result] : [];
  } catch (error) {
    if (version !== loadVersion) return;
    dataList.value = [];
    loadFailed.value = true;
    ElNotification.error({
      title: "导出数据加载失败",
      message: error?.message || "请检查网络连接或权限后重试。",
    });
  } finally {
    if (version === loadVersion) loading.value = false;
  }
};

/**
 * 用户选择导出范围时重新加载记录，清除上一范围内的选择。
 * @returns {void} 触发加载并由 loadData 统一反馈失败。
 */
const changeScope = () => {
  if (visible.value) void loadData(props.className);
};

/**
 * 确认时冻结选中范围、列和输出方式。每段业务记录重验后再生成文件，失效、关闭或取消无下载。
 * @returns {Promise<void>} 成功关闭弹窗，失败保留可修正输入。明确失权或过期立即清空缓存。
 */
const handleOk = async () => {
  if (!visible.value || exporting.value || loading.value || loadFailed.value) return;
  if (!selectedRows.value.length) {
    ElNotification.warning({ title: "导出提示", message: "请先选择需要导出的记录" });
    return;
  }
  if (!selectedColumns.value.length) {
    ElNotification.warning({ title: "导出提示", message: "请先选择需要导出的字段" });
    return;
  }
  exporting.value = true;
  feedback.value = "";
  const version = loadVersion;
  /** @returns {boolean} 提交仍对应当前打开的弹窗。 */
  const current = () => visible.value && version === loadVersion;
  try {
    const rows = selectedRows.value;
    const columns = props.business ? headings(selectedColumns.value, options.value) : selectedColumns.value;
    if (props.business) inspectDelivery(rows, columns, props.fields, format.value, required.value, identity.value);
    if (props.business && !await verifyOutput(props.className, rows, columns, current)) return;
    if (!current()) return;
    deliver(props.className, artifact(rows, columns, props.fields, format.value));
    visible.value = false;
  } catch (error) {
    if (!current()) return;
    if ([401, 403, 404, 409].includes(error?.status) || error?.code === "EXPORT_STALE") {
      clearRows();
      dataList.value = [];
      loadFailed.value = true;
      feedback.value = "记录、展示列或授权已变化，请关闭并刷新列表";
    } else feedback.value = error?.message || "复验或下载失败，请重试";
  } finally {
    exporting.value = false;
  }
};

/**
 * 同步父级 Dialog 开关和业务表；初始打开或更换数据表也会刷新列与行。
 * @param {[boolean, string]} state 父级最新可见状态及业务表名。
 * @returns {void} 更新导出状态并按需开始查询。
 */
watch(
  () => [props.modelValue, props.className, props.appliedQuery, props.tableColumns],
  ([nextVisible]) => {
    visible.value = nextVisible;
    if (nextVisible) {
      exportScope.value = "page";
      format.value = "csv";
      keys.value = false;
      required.value = [];
      identity.value = [];
      order.value = [];
      masked.value = [];
      aliases.value = Object.create(null);
      selectedColumnKeys.value = exportColumns.value.map((column) => column.key);
      void loadData(props.className);
    }
  },
  { immediate: true }
);

/**
 * 关闭时立即使尚未完成的请求失效、清空记录，并将 Dialog 状态同步给父组件。
 * @param {boolean} nextVisible 最新 Dialog 状态。
 * @returns {void} 发出 v-model 事件并清除已加载数据。
 */
watch(visible, (nextVisible) => {
  if (!nextVisible) {
    loadVersion += 1;
    loading.value = false;
    loadFailed.value = false;
    clearRows();
    dataList.value = [];
  }
  if (nextVisible !== props.modelValue) emit("update:modelValue", nextVisible);
});

/**
 * 页面卸载时，使仍在执行的查询不再更新已销毁的弹窗。
 * @returns {void} 递增请求版本号。
 */
onBeforeUnmount(() => { loadVersion += 1; });
</script>

<style lang="scss" scoped>
.dispatch__row button:not(.el-button) { font: inherit; padding: 4px; background: var(--app-surface); color: var(--app-ink); border: 1px solid var(--app-border); }
.dispatch__row button:disabled { opacity: 0.55; }
.common-export__controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--app-space-sm);
  margin-bottom: var(--app-space-sm);
}
.common-export__count {
  font-weight: 600;
}
.common-export__column-options {
  flex: 1 1 100%;
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--app-space-sm);
}
.common-export__table-wrap {
  min-height: 240px;
  overflow: auto;
}
.dispatch { margin-bottom: 12px; color: var(--app-text); }
.dispatch summary { cursor: pointer; color: var(--app-primary); line-height: 2; }
.dispatch__row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 10px;
  overflow-wrap: anywhere;
  margin-bottom: 6px;
  label { cursor: pointer; }
  .el-input { min-width: 120px; flex: 1 1 180px; max-width: 340px; }
  select { padding: 6px; background: var(--app-surface); color: var(--app-ink); }
}
.dispatch__fields { max-height: 24vh; overflow: auto; }
.dispatch__error { color: var(--app-ink); margin: 0 0 6px; }
@media (max-width: 576px) {
  .common-export__controls :deep(.el-radio-group) { gap: 4px; }
  .common-export__controls :deep(.el-radio-button__inner) { border: 1px solid var(--app-border); }
}
</style>
