<template>
  <el-dialog
    v-model="visible"
    :title="`${displayName || className}导出`"
    width="min(100%, 1200px)"
    top="5vh"
    destroy-on-close
  >
    <div class="common-export__controls">
      <el-radio-group v-model="exportScope" aria-label="CSV 导出范围" size="small" @change="changeScope">
        <el-radio-button value="page">当前显示页</el-radio-button>
        <el-radio-button v-if="appliedQuery" value="matching">本次查询全部页</el-radio-button>
        <el-radio-button value="all">全部授权记录</el-radio-button>
      </el-radio-group>
      <div class="common-export__count" aria-live="polite">
        已加载 {{ dataList.length }} 条，已选择 {{ selectedRows.length }} 条，共 {{ selectedColumns.length }} 列
      </div>
      <el-button size="small" @click="toggleExportColumns">{{ allColumnsSelected ? "清空字段选择" : "选择全部字段" }}</el-button>
      <el-checkbox-group v-model="selectedColumnKeys" aria-label="CSV 导出字段" class="common-export__column-options">
        <el-checkbox v-for="column in exportColumns" :key="column.key" :value="column.key">
          {{ column.title }}
        </el-checkbox>
      </el-checkbox-group>
      <el-button v-if="loadFailed" size="small" type="primary" @click="loadData(className)">重新加载</el-button>
    </div>
    <div class="common-export__table-wrap" :style="{ height: `${tableHeight}px` }">
      <el-table
        ref="tableRef"
        v-loading="loading"
        size="small"
        width="100%"
        :data="dataList"
        :empty-text="loadFailed ? '加载失败，请重试' : '暂无可导出记录'"
        row-key="objectId"
        border
        @selection-change="handleSelectionChange"
      >
        <el-table-column type="selection" width="52" />
        <el-table-column
          v-for="column in selectedColumns"
          :key="column.key || column.dataIndex"
          :prop="column.dataIndex"
          :label="column.title"
          :width="column.width"
          :min-width="column.minWidth || 140"
          :fixed="column.fixed"
          :class-name="column.className"
        >
          <template #default="{ row }">
            <CommonFields :column="column" :record="row" :fields="fields" />
          </template>
        </el-table-column>
      </el-table>
    </div>
    <template #footer>
      <el-button size="small" @click="handleCancel">取消</el-button>
      <el-button size="small" type="primary" :disabled="loading || loadFailed" :loading="exporting" @click="handleOk">确认</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ElNotification } from "element-plus";
import { computed, onBeforeUnmount, ref, watch } from "vue";

import { findAll, findMatching } from "@/service/base.service";
import { CsvSheet } from "@/utils/csv";
import { getExportColumns, selectExportColumns, generateExportData, loadExportRows, selectExportRows } from "@/utils/exportColumns";

import CommonFields from "./CommonFields.vue";

const emit = defineEmits(["update:modelValue"]);
const props = defineProps({
  className: {
    required: true,
    type: String,
  },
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
const selectedRows = ref([]);
const exportScope = ref("page");
const selectedColumnKeys = ref([]);
const tableRef = ref();
let loadVersion = 0;
const tableHeight = Math.max(240, Math.min(window.innerHeight * 0.65, 680));
const exportColumns = computed(() => getExportColumns(props.tableColumns, props.fields));
const selectedColumns = computed(() => selectExportColumns(exportColumns.value, selectedColumnKeys.value));
const allColumnsSelected = computed(() => exportColumns.value.length > 0 && selectedColumns.value.length === exportColumns.value.length);

/**
 * 根据当前状态全选或清空导出字段，不影响已勾选的记录。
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
  selectedRows.value = [];
  tableRef.value?.clearSelection?.();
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
 * 接收 Element Plus 表格的选择变化。
 * @param {Array<Record<string, unknown>>} rows 当前选中的记录数组。
 * @returns {void} 保存当前导出选择。
 */
const handleSelectionChange = (rows) => {
  selectedRows.value = selectExportRows(rows, dataList.value);
};

/**
 * 将勾选记录转换为带公式注入防护的 CSV 并下载，成功后自动关闭弹窗。
 * @returns {Promise<void>} 用户未选择记录时显示提示；下载触发后关闭弹窗。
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
  try {
    const { columns, columnData } = generateExportData(
      selectedRows.value,
      selectedColumns.value,
      props.fields
    );
    const sheet = new CsvSheet(columns, columnData);
    sheet.download(`${props.className}.csv`);
    visible.value = false;
  } catch (error) {
    ElNotification.error({
      title: "CSV 下载失败",
      message: error?.message || "请重试。",
    });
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
  () => [props.modelValue, props.className],
  ([nextVisible]) => {
    visible.value = nextVisible;
    if (nextVisible) {
      exportScope.value = "page";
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
    selectedRows.value = [];
    dataList.value = [];
    tableRef.value?.clearSelection?.();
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
</style>
