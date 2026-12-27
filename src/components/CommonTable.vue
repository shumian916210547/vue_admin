<template>
  <section class="common-table list-page">
    <div class="common-table__top list-page__top" tabindex="0" role="region" aria-label="表格工具与筛选">
      <slot name="top"></slot>
      <div v-if="props.appliedQuery" class="common-table__mobile-tools" :class="{ 'common-table__mobile-tools--search': business }">
        <el-button class="mobile-only" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
          {{ collapsed ? "展开筛选" : "收起筛选" }} · {{ activeFilters }} 项
        </el-button>
        <span v-if="business" v-permission="['permission:query', permissions]">
          <SearchTrail :query="appliedQuery" :draft="draftInfo" :raw-where="where"
            :columns="tableColumns" :fields="fields" :rows="tableData" :busy="tableLoading" @apply="recall" />
        </span>
        <el-button v-if="collapsed" class="mobile-only" :disabled="!hasExportColumns || tableLoading" @click="openExport">导出</el-button>
      </div>
      <el-form ref="form" :class="{ 'common-table__filters--collapsed': collapsed }" class="common-table__filters" :model="where" size="small" @submit.prevent>
        <el-row :gutter="16" class="common-table__filter-row">
          <el-col :xs="24" :lg="5" class="common-table__create-action">
            <el-button
              size="small"
              type="primary"
              v-permission="['permission:insert', permissions]"
              @click="emit('onInsert')"
            >
              新建
            </el-button>
          </el-col>
          <el-col :xs="24" :lg="19" class="common-table__query-area">
            <div class="common-table__filter-fields">
              <template v-for="(fieldName, index) in getFilterField(props.fields)" :key="index">
                <el-form-item
                  v-permission="['permission:query', permissions]"
                  :label="fields[fieldName].chineseName"
                  :prop="fieldName"
                  class="common-table__filter-item"
                >
                  <el-select
                    v-if="getEditComponent(fields[fieldName]) === 'ElSelect'"
                    v-model="where[fieldName]"
                    class="common-table__filter-control"
                    size="small"
                    :placeholder="getFieldPlaceholder(fields[fieldName], fieldName, true)"
                    :clearable="true"
                    :filterable="true"
                    :multiple="isMultiple(fields[fieldName])"
                  >
                    <el-option
                      v-for="option in selectoptions[fields[fieldName].componentOption?.selectTable] || []"
                      :key="option.objectId || option.value || option.name"
                      :label="getOptionLabel(option, fields[fieldName])"
                      :value="getOptionValue(option, fields[fieldName])"
                    />
                  </el-select>
                  <div
                    v-else-if="getEditComponent(fields[fieldName]) === 'ElInputNumber' && Array.isArray(where[fieldName])"
                    class="common-table__range"
                  >
                    <el-input-number v-model="where[fieldName][0]" :controls="false" :aria-label="`${fields[fieldName].chineseName}最小值`" placeholder="最小值" />
                    <span>至</span>
                    <el-input-number v-model="where[fieldName][1]" :controls="false" :aria-label="`${fields[fieldName].chineseName}最大值`" placeholder="最大值" />
                  </div>
                  <el-input-number
                    v-else-if="getEditComponent(fields[fieldName]) === 'ElInputNumber'"
                    v-model="where[fieldName]"
                    class="common-table__filter-control"
                    size="small"
                    controls-position="right"
                    :placeholder="getFieldPlaceholder(fields[fieldName], fieldName)"
                  />
                  <el-select
                    v-else-if="getEditComponent(fields[fieldName]) === 'ElSwitch'"
                    v-model="where[fieldName]"
                    class="common-table__filter-control"
                    size="small"
                    clearable
                    :placeholder="getFieldPlaceholder(fields[fieldName], fieldName, true)"
                  >
                    <el-option label="是" :value="true" />
                    <el-option label="否" :value="false" />
                  </el-select>
                  <CalendarFilter v-else-if="business && getEditComponent(fields[fieldName]) === 'ElDatePicker' && Array.isArray(where[fieldName])"
                    v-model="where[fieldName]" :title="fields[fieldName].chineseName || fieldName" />
                  <el-date-picker
                    v-else-if="getEditComponent(fields[fieldName]) === 'ElDatePicker'"
                    v-model="where[fieldName]"
                    class="common-table__filter-control"
                    size="small"
                    type="datetime"
                    :placeholder="getFieldPlaceholder(fields[fieldName], fieldName)"
                    clearable
                  />
                  <el-date-picker
                    v-else-if="getEditComponent(fields[fieldName]) === 'ElDateRangePicker'"
                    v-model="where[fieldName]"
                    class="common-table__filter-control"
                    size="small"
                    type="datetimerange"
                    :start-placeholder="`${getFieldPlaceholder(fields[fieldName], fieldName)}开始`"
                    :end-placeholder="`${getFieldPlaceholder(fields[fieldName], fieldName)}结束`"
                    clearable
                  />
                  <el-input v-else-if="isText(fieldName) && Array.isArray(where[fieldName])"
                    type="textarea" :rows="3" class="common-table__filter-control" :aria-label="fields[fieldName].chineseName + '清单'"
                    placeholder="每行一个精确值，最多 30 项"
                    :model-value="where[fieldName].join('\n')" @update:model-value="where[fieldName] = $event.split('\n')" />
                  <el-input
                    v-else
                    @keydown.enter="enter"
                    v-model="where[fieldName]"
                    class="common-table__filter-control"
                    size="small"
                    clearable
                    :placeholder="getFieldPlaceholder(fields[fieldName], fieldName)"
                  />
                  <el-button v-if="business && fields[fieldName].type === 'Date' && getEditComponent(fields[fieldName]) === 'ElDatePicker'"
                    class="common-table__mode" :aria-pressed="Array.isArray(where[fieldName])" size="small" native-type="button"
                    :aria-label="(fields[fieldName].chineseName || fieldName) + '按日模式'"
                    :type="Array.isArray(where[fieldName]) ? 'primary' : 'default'" @click="switchDay(fieldName)"
                  >按日</el-button>
                  <el-button v-if="isText(fieldName)" class="common-table__mode" size="small" native-type="button"
                    :type="Array.isArray(where[fieldName]) ? 'primary' : 'default'" :aria-pressed="Array.isArray(where[fieldName])"
                    :aria-label="(fields[fieldName].chineseName || fieldName) + '清单模式'"
                    @click="switchText(fieldName, !Array.isArray(where[fieldName]))">清单</el-button>
                  <SelectionEditor v-if="isText(fieldName) && Array.isArray(where[fieldName])"
                    v-model="where[fieldName]" :title="fields[fieldName].chineseName || fieldName" />
                  <el-checkbox
                    v-if="fields[fieldName].type === 'Number' && getEditComponent(fields[fieldName]) === 'ElInputNumber'"
                    class="common-table__mode" :model-value="Array.isArray(where[fieldName])"
                    @change="switchRange(fieldName, $event)"
                  >区间</el-checkbox>
                  <el-checkbox
                    v-if="fields[fieldName].type === 'String' && getEditComponent(fields[fieldName]) === 'ElInput' && !Array.isArray(where[fieldName])"
                    v-model="exact[fieldName]" class="common-table__mode"
                  >精确匹配</el-checkbox>
                </el-form-item>
              </template>
            </div>
            <div class="common-table__toolbar-actions">
              <el-select
                v-if="sortColumns.length" v-model="order" clearable aria-label="列表排序" placeholder="默认排序"
                class="common-table__order" v-permission="['permission:query', permissions]"
              >
                <template v-for="column in sortColumns" :key="column.key">
                  <el-option :label="`${column.title}升序`" :value="`${column.key}:asc`" />
                  <el-option :label="`${column.title}降序`" :value="`${column.key}:desc`" />
                </template>
              </el-select>
              <el-button
                size="small"
                type="primary"
                v-permission="['permission:query', permissions]"
                @click="submitQuery"
              >
                查询
              </el-button>
              <el-button
                size="small"
                v-permission="['permission:reset', permissions]"
                @click="handleReset"
              >
                重置
              </el-button>
              <RelatedOptions v-if="business" :sources="relations" :busy="tableLoading" />
              <el-button size="small" :disabled="!hasExportColumns || tableLoading" @click="openExport">导出</el-button>
            </div>
          </el-col>
        </el-row>
      </el-form>
    </div>

    <div class="common-table__middle list-page__middle">
      <div class="common-table__data-wrap">
        <RecordCards v-if="showCards" v-loading="tableLoading" :rows="tableData" :layout="cards" :fields="fields" :columns="cardColumns">
          <template v-if="renderedColumns.some((col) => col.key === 'operation')" #actions="{ row }">
            <BusinessActions :row="row" :permissions="permissions" :inner-container-title="innerContainerTitle"
                  @onPreview="emit('onPreview', $event)" @onAdd="emit('onAdd', $event)"
                  @onEdit="emit('onEdit', $event)" @onDelete="emit('onDelete', $event)" />
          </template>
        </RecordCards>
        <el-table v-else
          v-loading="tableLoading"
          class="common-table__data"
          :size="density"
          width="100%"
          :data="tableData"
          row-key="objectId"
          border
          :row-class-name="getRowClassName"
          @header-dragend="handleHeaderDragend"
        >
          <el-table-column v-if="innerContainer" type="expand" width="44">
            <template #default="{ row, $index }">
              <slot
                name="expandedRowRender"
                :record="row"
                :index="$index"
                :indent="0"
                :expanded="true"
              />
            </template>
          </el-table-column>
          <el-table-column
            v-for="column in renderedColumns"
            :key="column.key || column.dataIndex"
            :prop="column.dataIndex"
            :label="column.title"
            :width="column.key === 'operation' ? undefined : column.width"
            :min-width="column.key === 'operation' ? Math.max(Number(column.minWidth) || 0, 320) : (column.minWidth || (column.width ? undefined : 140))"
            :fixed="column.fixed"
            :class-name="column.className"
            :resizable="column.resizable !== false"
          >
            <template #default="{ row }">
              <template v-if="column.key === 'operation'">
                <BusinessActions :row="row" :permissions="permissions" :inner-container-title="innerContainerTitle"
                  @onPreview="emit('onPreview', $event)" @onAdd="emit('onAdd', $event)"
                  @onEdit="emit('onEdit', $event)" @onDelete="emit('onDelete', $event)" />
              </template>
              <CommonFields v-else :column="column" :record="row" :fields="fields" />
            </template>
          </el-table-column>
        </el-table>
      </div>
    </div>

    <div class="common-table__bottom list-page__bottom" :aria-busy="tableLoading">
      <p v-if="limited" class="page-limit" role="status">
        实际匹配 {{ totalRows }} 条 · 可翻阅前 {{ pageLimit }} 条，请收窄条件查看其余记录
      </p>
      <el-pagination
        v-if="showPagination"
        class="common-table__pagination"
        background
        size="small"
        :current-page="currentPage"
        :page-size="pageSize"
        :page-sizes="[10, 20, 50, 100]"
        :total="Math.min(totalRows, pageLimit)"
        :layout="limited ? 'sizes, prev, pager, next, jumper' : 'total, sizes, prev, pager, next, jumper'"
        aria-label="记录翻页"
        @size-change="handlePageSizeChange"
        @current-change="handleCurrentChange"
      />
    </div>

    <CommonExport
      :business="business"
      v-model="exportMap.show"
      :class-name="props.className"
      :display-name="displayName"
      :table-columns="tableColumns"
      :page-rows="tableData"
      :applied-query="appliedQuery"
      :fields="props.fields"
    />
  </section>
</template>

<script setup>
import RelatedOptions from "./RelatedOptions.vue";
import { useRelatedOptions } from "@/service/relatedOptions";
import { computed, reactive, ref, watch, onBeforeUnmount } from "vue";
import SelectionEditor from "@/components/SelectionEditor.vue";
import { ElMessageBox, ElNotification } from "element-plus";

import { getCurrentAuthContext } from "@/service/parse-client";
import { Mixins } from "@/mixins";
import { findAll } from "@/service/base.service";
import { normalizeEditComponent } from "@/utils/element";
import { getExportColumns } from "@/utils/exportColumns";

import { lines, calendar, boundary } from "@/utils/lookup";
import SearchTrail from "@/components/SearchTrail.vue";
import CalendarFilter from "@/components/CalendarFilter.vue";
import CommonExport from "./CommonExport.vue";
import BusinessActions from "@/components/BusinessActions.vue";
import RecordCards from "@/components/RecordCards.vue";
import CommonFields from "./CommonFields.vue";

const props = defineProps({
  business: Boolean,
  cards: Object,
  restored: Object,
  density: { type: String, default: "small" },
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
  tableData: {
    type: Array,
    default: () => [],
    required: true,
  },
  queryState: {
    type: Object,
    default: () => ({}),
  },
  appliedQuery: { type: Object, default: null },
  queryVal: {
    type: Object,
    default: () => ({}),
  },
  innerContainer: {
    type: Boolean,
    default: false,
  },
  innerContainerTitle: {
    type: [Boolean, String],
    default: "新增",
  },
  fields: {
    required: true,
    type: Object,
  },
  tableLoading: {
    type: Boolean,
    default: false,
  },
});

const emit = defineEmits([
  "recall",
  "onChange",
  "onQueryReset",
  "onQuery",
  "onInsert",
  "update:queryVal",
  "onDelete",
  "onEdit",
  "onAdd",
  "onPreview",
]);
/** 筛选始终读取父组件的当前对象，重置为新对象后不会保留旧引用或双向 watch 递归。 */
const where = computed(() => props.queryVal);
const form = ref();
const exact = ref(Object.create(null));
const order = ref("");
const collapsed = ref(false);
/** @param {string} key 字段名。 @returns {boolean} 普通文本才可使用逐行清单，不改变历史下拉框。 */
function isText(key) {
  return props.business && props.fields[key]?.type === "String" && props.fields[key].editComponent === "ElInput";
}
/** @param {string} key 文本字段名。 @param {boolean} enabled 切换到清单模式。 @returns {Promise<void>} 丢弃多项前先确认。取消、切换查询或输入已变均保留原稿。 */
async function switchText(key, enabled) {
  const original = where.value[key];
  if (enabled) {
    where.value[key] = [original || ""];
    delete exact.value[key];
    return;
  }
  const values = lines(original.join("\n"));
  if (values.length > 1) {
    try {
      await ElMessageBox.confirm(`切回单值将只保留首个非空值，另 ${values.length - 1} 项将从草稿移除。`, "切换清单模式",
        { confirmButtonText: "只保留首项", cancelButtonText: "保留清单" });
    } catch { return; }
  }
  if (original !== where.value[key]) return;
  where.value[key] = values[0] || "";
  exact.value[key] = !!values.length;
}
/** @param {KeyboardEvent} event 输入框按键。 @returns {void} 输入法候选阶段不触发检索。 */
function enter(event) {
  if (!props.business || event.isComposing || event.keyCode === 229 || props.tableLoading) return;
  event.preventDefault();
  submitQuery();
}
/** @param {object} item 已成功的查询。 @param {boolean} execute 立即重查或载入草稿。 @returns {void} 交给父页统一处理。 */
function recall(item, execute) { emit("recall", item, execute); }
/** @returns {object} 当前草稿中实际用于查询的条件，清单去重且不改写逐行输入。 */
function collect() {
  const [field, direction] = (order.value || "").split(":");
  const values = { ...where.value };
  for (const key of Object.keys(values)) {
    if (isText(key) && Array.isArray(values[key])) {
      const input = values[key].join("\n");
      const normalized = lines(input);
      values[key] = input && !normalized.length ? [" "] : normalized;
    }
  }
  return { where: values, exact: exact.value, sort: field ? { field, direction } : undefined };
}
const draftInfo = computed(collect);
/** 只计算本次查询生效的条件，保留零值和布尔 false，不把空区间计入。 */
const activeFilters = computed(() => Object.values(props.appliedQuery?.where || {}).filter((value) =>
  [value].flat().some((part) => part !== null && part !== "" && part !== undefined)
).length);
/** @param {object|null} state 父级已查询成功的个人视图条件。 @returns {void} 仅恢复时同步，翻页不覆盖草稿。 */
function syncControls(state) {
  if (!state) return;
  collapsed.value = !state.expanded;
  exact.value = { ...state.exact };
  order.value = state.sort ? `${state.sort.field}:${state.sort.direction}` : "";
}
watch(() => props.restored, syncControls, { immediate: true });
/** 仅提供表格中可见的标量列，实际类型和授权由 BFF 再验证。 */
const sortColumns = computed(() => props.tableColumns.filter(({ key }) =>
  /^[A-Za-z][A-Za-z0-9_]*$/.test(key) &&
  !["company", "password", "sessionToken", "authData", "ACL", "constructor", "prototype"].includes(key) &&
  ["String", "Number", "Boolean", "Date"].includes(props.fields[key]?.type)
));

/**
 * 切换单值与区间，丢弃旧格式数据，空边界表示该侧无限制。
 * @param {string} field 已配置可筛选的数字字段。
 * @param {boolean} enabled 是否启用闭区间。
 * @returns {void} 只改变正在编辑的表单。
 */
function switchRange(field, enabled) {
  where.value[field] = enabled ? [null, null] : null;
}

/** @param {string} key 当前日期字段。 @returns {Promise<void>} 按日时沿用原时刻所在日，清空区间前显式提示。 */
async function switchDay(key) {
  const value = where.value[key];
  if (!Array.isArray(value)) {
    const day = calendar(value);
    if (value && !day) return;
    where.value[key] = day ? [boundary(day, 0), boundary(day, 1)] : [null, null];
    return;
  }
  if (value.some(Boolean)) {
    try {
      await ElMessageBox.confirm("切回精确时刻将从草稿清除此日期范围，当前表格保持不变。", "切换日期模式",
        { confirmButtonText: "清除日期范围", cancelButtonText: "保留日期范围" });
    } catch { return; }
  }
  if (where.value[key] === value) where.value[key] = null;
}

/**
 * 把匹配模式和排序交给父页与筛选表单一起提交。
 * @returns {void} 发出查询事件，不直接读取业务数据。
 */
function submitQuery() {
  emit("onQuery", collect());
}
const selectoptions = reactive(Object.create(null));
const exportMap = reactive({ show: false });
const hasExportColumns = computed(() => getExportColumns(props.tableColumns, props.fields).length > 0);
const { queryPermission, getFilterField } = Mixins();
const screen = window.matchMedia("(max-width: 640px)");
const narrow = ref(screen.matches);
/** @param {MediaQueryListEvent} event 浏览器宽度阈值。 @returns {void} 仅切换已加载数据的表现形式。 */
function resizeCards(event) { narrow.value = event.matches; }
screen.addEventListener("change", resizeCards);
/** 组件销毁时解除浏览器监听。 */
onBeforeUnmount(() => screen.removeEventListener("change", resizeCards));
const cardColumns = computed(() => props.tableColumns.filter((column) => column.key !== "operation"));
const showCards = computed(() => props.business && !props.innerContainer && props.cards &&
  !cardColumns.value.some((col) => props.fields[col.key]?.editComponent === "ElInputPassword") &&
  (props.cards.mode === "cards" || (props.cards.mode === "narrow" && narrow.value)));
const permissions = await queryPermission();
/** 只读用户不占用空操作列。短列表可在手机上同时看到三个核心字段。 */
const renderedColumns = computed(() => {
  const actions = ["preview", "edit", "remove"];
  if (props.innerContainerTitle) actions.push("insertChildren");
  if (getCurrentAuthContext()?.isAdmin || actions.some((action) => permissions.includes("permission:" + action))) {
    return props.tableColumns;
  }
  return props.tableColumns.filter((column) => column.key !== "operation").map((column) => ({
    ...column, minWidth: column.width ? column.minWidth : 108,
  }));
});

/**
 * 读取并规范化筛选字段的编辑组件标识，确保历史 Schema 使用 Element Plus 控件。
 * @param {{editComponent?: unknown} | undefined} field Schema 字段配置。
 * @returns {string} Element Plus 组件标识或未知原始标识。
 */
const getEditComponent = (field) => normalizeEditComponent(field?.editComponent);

/**
 * 为动态筛选控件生成稳定的中文占位提示，兼容历史元数据缺少 componentOption 的情况。
 * @param {{chineseName?: string, componentOption?: {placeholder?: string}} | undefined} field Schema 字段配置。
 * @param {string} fieldName 字段键名，仅在中文名称缺失时用于生成兜底提示。
 * @param {boolean} isSelect 是否为选择类控件；选择类使用“请选择”，其余使用“请输入”。
 * @returns {string} 可直接传给 Element Plus 输入控件的中文 placeholder。
 */
const getFieldPlaceholder = (field, fieldName, isSelect = false) => {
  const configured = field?.componentOption?.placeholder;
  if (typeof configured === "string" && configured.trim()) return configured;
  const label = field?.chineseName || fieldName || "该字段";
  return `${isSelect ? "请选择" : "请输入"}${label}`;
};

/**
 * 判断动态选择控件是否应启用多选。
 * @param {{componentOption?: {mode?: string}, type?: string, isPointer?: boolean}} field Schema 字段配置。
 * @returns {boolean} mode 为 multiple/tags 或字段为 Pointer 数组时返回 true。
 */
const isMultiple = (field) =>
  ["multiple", "tags"].includes(field?.componentOption?.mode) ||
  (field?.isPointer && field?.type === "Array");

/**
 * 从关联记录中读取选择项显示文本。
 * @param {Record<string, unknown>} option 关联数据源中的一条记录。
 * @param {{componentOption?: {labelKey?: string}}} field Schema 字段配置。
 * @returns {string} 选择项标签。
 */
const getOptionLabel = (option, field) =>
  String(option?.[field?.componentOption?.labelKey || "name"] ?? option?.label ?? option?.name ?? "");

/**
 * 从关联记录中读取选择项值。
 * @param {Record<string, unknown>} option 关联数据源中的一条记录。
 * @param {{componentOption?: {valueKey?: string}}} field Schema 字段配置。
 * @returns {string | number | boolean | undefined} 选择项值。
 */
const getOptionValue = (option, field) =>
  option?.[field?.componentOption?.valueKey || "objectId"] ?? option?.value;

/**
 * 为 Element Plus 表格生成无截断的行类名，确保动态字段可完整换行展示。
 * @returns {string} 表格行 CSS 类名。
 */
const getRowClassName = () => "common-table__row";

/**
 * 保存用户拖动后的 Element Plus 表格列宽。
 * @param {number} newWidth 新列宽，单位为像素。
 * @param {number} oldWidth 拖动前列宽，单位为像素。
 * @param {{property?: string}} column Element Plus 表格列对象。
 * @returns {void} 直接更新对应列配置。
 */
const handleHeaderDragend = (newWidth, oldWidth, column) => {
  void oldWidth;
  const target = props.tableColumns.find((item) => item.dataIndex === column?.property);
  if (target) target.width = newWidth;
};

/**
 * 将分页器页码和每页数量传给父页面，由父页面维护 BFF 查询状态。
 * @param {number} page 当前页码，从 1 开始。
 * @param {number} size 每页记录数。
 * @returns {void} 发出规范化后的 onChange 事件。
 */
const emitPageChange = (page, size) => {
  const nextPage = Number.isInteger(page) && page > 0 ? page : 1;
  const nextSize = Number.isInteger(size) && size > 0 ? size : pageSize.value;
  emit("onChange", nextPage, nextSize);
};

/**
 * 处理 Element Plus 分页器的每页数量变化，切换数量时回到第一页。
 * @param {number} size 最新每页数量。
 * @returns {void} 发出第一页查询事件。
 */
const handlePageSizeChange = (size) => emitPageChange(1, size);

/**
 * 处理 Element Plus 分页器的页码变化。
 * @param {number} page 最新页码。
 * @returns {void} 发出当前页查询事件。
 */
const handleCurrentChange = (page) => emitPageChange(page, pageSize.value);

/**
 * 清空筛选表单并通知父组件恢复统一维护的 queryState。
 * @returns {void} 发出重置事件并清理 Element Plus 表单状态。
 */
const handleReset = () => {
  form.value?.clearValidate?.();
  exact.value = Object.create(null);
  order.value = "";
  emit("onQueryReset");
};

/**
 * 加载筛选区下拉框关联数据源，失败时由统一请求层向上抛出而不伪造选项。
 * @param {string} className 关联数据表的 Parse 类名；为空时不执行请求。
 * @returns {Promise<Array<Record<string, unknown>>>} 查询到的关联记录数组。
 */
const loadSelectOptions = async (className) => {
  if (!className) return [];
  try {
    selectoptions[className] = await findAll(className);
  } catch (error) {
    ElNotification.error({ title: "筛选选项加载失败", message: error?.message || "请刷新页面后重试。" });
  }
  return selectoptions[className] || [];
};

/**
 * 打开 CSV 导出记录选择弹窗。
 * @returns {void} 将 exportMap.show 设为 true，由 CommonExport 负责加载导出数据。
 */
const openExport = () => {
  exportMap.show = true;
};

// 同表的多个关联筛选字段共用一次查询，避免重复全量分页。
const filterFields = getFilterField(props.fields);
const relatedTables = new Set(
  filterFields
    .filter((fieldName) => getEditComponent(props.fields[fieldName]) === "ElSelect")
    .map((fieldName) => props.fields[fieldName]?.componentOption?.selectTable)
    .filter(Boolean)
);
const relations = useRelatedOptions(selectoptions, () => filterFields
  .map(key => props.fields[key]).filter(field => getEditComponent(field) === "ElSelect"));
if (props.business) void relations.read();
else for (const className of relatedTables) void loadSelectOptions(className);

const currentPage = computed(() => Number(props.queryState?.current || props.queryState?.pageNum) || 1);
const pageSize = computed(() => Number(props.queryState?.pageSize) || 10);
const totalRows = computed(() => Number(props.queryState?.total) || 0);
const pageLimit = computed(() => (Math.floor(100000 / pageSize.value) + 1) * pageSize.value);
const limited = computed(() => totalRows.value > pageLimit.value);
const showPagination = computed(() =>
  Boolean(props.queryState && Object.prototype.hasOwnProperty.call(props.queryState, "total"))
);
</script>

<style lang="scss" scoped>
.common-table {
  display: flex;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  gap: 0;
  flex: 1 1 auto;
  flex-direction: column;
}

.common-table__top,
.common-table__bottom {
  flex: 0 0 auto;
  min-width: 0;
}

// 工具区包括个人视图和跨模块操作。限制整个区域，始终给数据行与分页留出点击空间。
.common-table__top {
  max-height: max(120px, calc(100% - var(--app-list-min-height) - 60px));
  overflow: auto;
  scroll-padding-block: 8px;
  &:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: -2px; }
  .common-table__filters { max-height: none; overflow: visible; }
}

.common-table__middle {
  display: flex;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  flex: 1 1 auto;
  flex-direction: column;
}

.common-table__filters {
  min-height: 64px;
  margin-bottom: var(--app-space);
  padding: var(--app-toolbar-padding);
  background: var(--app-surface);
  border: 1px solid var(--app-border-soft);
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow-soft);
}

.common-table__filter-row {
  align-items: center;
  row-gap: 12px;
}

.common-table__query-area,
.common-table__filter-fields,
.common-table__toolbar-actions,
.common-table__create-action {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
}

.common-table__query-area {
  min-width: 0;
  align-content: center;
  gap: 8px 12px;
  justify-content: flex-end;
}

.common-table__filter-fields {
  min-width: 0;
  flex: 1 1 auto;
  gap: 12px;
  justify-content: flex-end;
}

.common-table__filter-item {
  margin-bottom: 0;
}

.common-table__filter-control {
  width: 220px;
}

.common-table__mode { margin-left: 8px; }
.common-table__range {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  width: min(240px, 100%);
  gap: 6px;
  .el-input-number { width: 100%; min-width: 0; }
}
.common-table__order { width: 136px; }
.common-table__toolbar-actions {
  gap: 8px;
  justify-content: flex-end;
}

.common-table__create-action {
  justify-content: flex-start;
}

.common-table__data-wrap {
  flex: 1 1 auto;
  width: 100%;
  min-height: 0;
  min-width: 0;
  overflow: auto;
}

.common-table__row-actions {
  display: flex;
  min-width: max-content;
  align-items: center;
  flex-wrap: nowrap;
  gap: 4px;
}

.common-table__bottom { display: flex; min-width: 0; flex-flow: column; align-items: stretch; }
.page-limit { font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; margin: 6px 0 0; color: var(--app-ink); }
.common-table__pagination {
  flex: 0 0 auto;
  justify-content: flex-end;
  min-height: 48px;
  padding: var(--app-space) 0 0;
}

@media (max-width: 576px) {
  .common-table__pagination {
    flex-wrap: wrap;
    gap: 4px 0;
    min-height: auto;
    padding-top: 4px;
    :deep(.el-pagination__sizes), :deep(.el-pagination__total), :deep(.el-pagination__jump) { margin: 0 6px 0 0; }
    :deep(.el-pagination__jump) { order: -1; }
    :deep(.el-pagination__sizes) { order: -2; }
    :deep(.el-pagination__total) { order: -3; }
    :deep(.el-pager li), :deep(button) { margin: 0 1px; }
  }
}
@media (max-width: 991px) {
  .common-table__query-area,
  .common-table__filter-fields,
  .common-table__toolbar-actions,
  .common-table__create-action {
    justify-content: flex-start;
  }
}

.common-table__mobile-tools { display: none; flex-wrap: wrap; }
@media (min-width: 577px) {
  .common-table__mobile-tools--search {
    display: flex;
    margin-bottom: 8px;
    .mobile-only { display: none; }
  }
}

@media (max-width: 576px) {
  .common-table__mobile-tools { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
  .common-table__filters--collapsed { display: none; }
  .common-table__filters {
    padding: 12px;
  }

  .common-table__filter-fields,
  .common-table__toolbar-actions,
  .common-table__create-action {
    width: 100%;
  }

  .common-table__filter-control {
    width: 100%;
  }

  .common-table__filter-item {
    width: 100%;
    min-width: 0;
    display: block;
  }

  .common-table__filter-item :deep(.el-form-item__label) {
    width: 100%;
    justify-content: flex-start;
  }

  .common-table__filter-item :deep(.el-form-item__content) {
    min-width: 0;
  }

  .common-table__toolbar-actions,
  .common-table__pagination {
    justify-content: flex-start;
  }
}
</style>
