<template>
  <section v-if="blocked" class="page-recovery" role="alert" :aria-busy="restarting">
    <strong>{{ displayName || className }} · {{ blocked === "fields" ? "无法读取字段配置" : blocked === "views" ? "无法确认个人视图" : "默认视图未载入" }}</strong>
    <p>{{ blocked === "fields" ? "尚未读取业务记录。请确认表配置、网络和查看权限。" : "未自动改用全部记录。可以重试，或仅本次使用原表查询。" }}</p>
    <el-button size="small" type="primary" :disabled="restarting" @click="initialize()">{{ blocked === "fields" ? "重新读取字段" : "重试默认配置" }}</el-button>
    <el-button v-if="blocked !== 'fields'" size="small" :disabled="restarting" @click="initialize(true)">本次打开原表</el-button>
  </section>
  <template v-else>
  <CommonTable
    v-model:queryVal="draft"
    :applied-query="appliedQuery"
    :business="personalViews"
    @recall="recall"
    :className="className"
    :displayName="displayName"
    :tableColumns="visibleColumns"
    :density="appearance?.density"
    :cards="appearance?.cards"
    :restored="restored"
    :tableData="tableData"
    :queryState="queryState"
    :innerContainer="innerContainer"
    :innerContainerTitle="innerContainerTitle"
    :fields="fields"
    :tableLoading="tableLoading"
    @onQueryReset="handleReset()"
    @onQuery="handleQuery"
    @onInsert="handleInsert()"
    @onChange="handleTableChange"
    @onDelete="handleDelete"
    @onEdit="handleEdit"
    @onAdd="emit('add', $event)"
    @onPreview="handlePreview"
  >
    <template #top>
      <slot name="top" :draft-module="draftModule"></slot>
      <div v-if="failure" class="page-notice" role="alert">
        <strong>数据加载失败</strong>　<span>{{ failure.message }}</span>
        <el-button v-if="failure.retry" size="small" :disabled="tableLoading" @click="retryQuery">重试这次查询</el-button>
      </div>
      <p v-if="notice" role="status" class="page-notice">{{ notice }}</p>
      <SaveHistory v-if="personalViews" ref="historyPanel" :name="className" :columns="visibleColumns"
        :fields="fields" :rows="tableData" :locked="tableLoading || saving || deleting" />
      <TableViews
        v-if="personalViews && (workspace || viewError)" :class-name="className" :workspace="workspace" :error="viewError"
        :columns="tableColumns" :fields="fields" :layout="appearance" :query="appliedQuery" :busy="tableLoading"
        @apply="restoreView" @reload="reloadViews" @update="workspace = $event" @layout="appearance = $event"
      >
        <BoardPanel :fields="fields" :columns="visibleColumns" :query="appliedQuery" :density="appearance?.density"
          :busy="tableLoading" @apply="restoreView" />
        <RecordAnalysis :fields="fields" :columns="visibleColumns" :query="appliedQuery" :busy="tableLoading" />
        <ReportPanel :fields="fields" :columns="visibleColumns" :query="appliedQuery" :busy="tableLoading" />
        <RecordFolder :fields="fields" :columns="visibleColumns" :query="appliedQuery" :busy="tableLoading" :rows="tableData" />
        <ReviewPanel :query="appliedQuery" :busy="tableLoading" :rows="tableData" :columns="visibleColumns" />
        <IntakePanel :query="appliedQuery" :busy="tableLoading" @changed="loadData(queryState)" />
      </TableViews>
    </template>
    <template
      v-if="innerContainer"
      #expandedRowRender="{ record, index, indent, expanded }"
    >
      <slot
        name="innerContainer"
        :record="record"
        :index="index"
        :indent="indent"
        :expanded="expanded"
      >
      </slot>
    </template>
  </CommonTable>
  <CommonForm
    ref="editor"
    :business="personalViews"
    :save-error="saveError" :unknown-insert="unknownInsert"
    :source-rows="tableData"
    :visible-keys="visibleColumns.map(column => column.key)"
    :className="className"
    :displayName="displayName"
    :fields="formFields"
    :editState="editState"
    :saving="saving"
    :type="formModal.type"
    v-model="formModal.show"
    @onOk="handleOk"
  ></CommonForm>
  <CommonPreview
    :className="className"
    :displayName="displayName"
    :fields="formFields"
    v-model="previewMap.show"
    :dataMap="previewMap.data"
  >
  </CommonPreview>
  </template>
</template>

<script setup>
import TableViews from "@/components/TableViews.vue";
import { fetchViews } from "@/service/views";
import { computed, onBeforeUnmount, provide, reactive, ref, watch } from "vue";
import { reusable } from "@/service/entry";
import { ElNotification } from "element-plus";
import RecordFolder from "@/components/RecordFolder.vue";
import BoardPanel from "@/components/BoardPanel.vue";
import ReviewPanel from "@/components/ReviewPanel.vue";
import IntakePanel from "@/components/IntakePanel.vue";
import RecordAnalysis from "@/components/RecordAnalysis.vue";
import ReportPanel from "@/components/ReportPanel.vue";
import CommonTable from "@/components/CommonTable.vue";
import SaveHistory from "@/components/SaveHistory.vue";
import CommonForm from "@/components/CommonForm.vue";
import CommonPreview from "@/components/commonPreview.vue";
import {
  findSchema,
  findList,
  InsertRow,
  removeById,
  UpdateById,
} from "@/service/base.service";
import { deepClone } from "@/utils/utils";
import { normalizeEditComponent } from "@/utils/element";
import { defaultFields } from "@/service/schema.service";
import { Mixins } from "@/mixins";
const emit = defineEmits(["add", "saved"]);
const props = defineProps({
  personalViews: Boolean,
  className: {
    required: true,
    type: String,
  },
  innerContainer: {
    type: Boolean,
    default: false,
  },
  innerContainerTitle: {
    type: [Boolean, String],
    default: "新增",
  },
});
const { getFilterField } = Mixins();
const fields = reactive({});
const displayName = ref(props.className);
/** 编辑中的表单与最近成功的查询分开保存，翻页、写入后刷新和导出不采纳未提交内容。 */
const draft = ref({});
const appliedQuery = ref(null);
const queryState = reactive({
  pageSize: 10,
  pageNum: 1,
  current: 1,
  where: {},
  total: 0,
  className: props.className,
  filterFilds: {},
});

const formModal = reactive({
  show: false,
  type: "add",
});

const systemFields = defaultFields.map((item) => item.fieldName);

const tableColumns = ref([]);

const schemaFields = ref({});

const formFields = reactive({});
provide("schemaFields", schemaFields);
/**
 * 加载 Schema 并规范化表格、表单与筛选字段；系统字段不进入编辑表单。
 * @param {{className: string}} query 必填，目标业务表名。
 * @returns {Promise<void>} 更新字段和列元数据；查询失败向初始化入口抛出。
 */
const loadFields = async (query) => {
  const result = await findSchema(query, props.personalViews);
  const config = result?.get("fields");
  if (props.personalViews && (!config || Array.isArray(config) || typeof config !== "object" || !Object.keys(config).length)) {
    throw new Error("字段配置不可用");
  }
  if (!result) return;
  displayName.value = result.get("nickName") || props.className;

  Object.keys(result.get("fields") || {}).forEach((key) => {
    const field = result.get("fields")[key] || {};
    fields[key] = {
      ...field,
      editComponent: normalizeEditComponent(field.editComponent),
    };

    /* 筛选系统字段，不在新增或者修改表单中展示 */
    if (!systemFields.includes(key)) {
      formFields[key] = fields[key];
    }
  });
  getFilterField(fields).forEach((key) => {
    queryState.filterFilds[key] = fields[key];
  });
  schemaFields.value = fields;
  loadColumns(fields);
};

/* 获取table表头 */
const schemaColumns = ref([]);
provide("schemaColumns", schemaColumns);
/**
 * 从 Schema 建立展示列与导出列，追加固定操作列。
 * @param {Record<string, object>} fields 必填，已规范化的字段元数据。
 * @returns {void} 更新 schemaColumns 与 tableColumns，不发起接口请求。
 */
const loadColumns = (fields) => {
  schemaColumns.value = Object.keys(fields).map((key) => ({
    title: fields[key].chineseName,
    dataIndex: key,
    key: key,
    resizable: true,
    minWidth: 200,
  }));
  tableColumns.value = schemaColumns.value.filter((item) => {
    return fields[item.dataIndex].isTable;
  });
  tableColumns.value.push({
    title: "操作",
    dataIndex: "operation",
    key: "operation",
    resizable: true,
    fixed: "right",
    minWidth: 320,
    className: "table-operation-column",
  });
};

const tableData = ref([]);
const tableLoading = ref(false);
const editor = ref();
const notice = ref("");
const historyPanel = ref(null);
// 已确认的写入不因后续读取失败而重发。旧页在刷新失败后不再作为可操作的数据源。
let pendingRefresh = false;
let disposed = false;
const failure = ref(null);
const saveError = ref("");
const unknownInsert = ref(null);
watch(() => formModal.show,show => { if (!show) unknownInsert.value = null; });
/**
 * @param {object} arg 提交时的字段。 @returns {object} 只留可见、可搜索且已有值的普通文本候选，不留整份草稿。
 * 已筛选的列不得覆盖原条件。没有合适字段时，只显示结果不确定的提示，仍可保留输入。
 */
function recoveryKeys(arg) {
  const query = appliedQuery.value ? deepClone(appliedQuery.value) : null;
  const options = [];
  for (const {key} of visibleColumns.value) {
    const field = fields[key], value = arg[key], prior = query?.where?.[key];
    if (!field || !query || !field.isFilter || !Object.hasOwn(query.filterFilds || {},key) || field.type !== "String" ||
        !reusable(key,field) || field.componentOption?.showPassword || typeof value !== "string" || !value.trim() || value.length > 200) continue;
    if (Array.isArray(prior) ? prior.length && !prior.includes(value) :
        prior && (typeof prior !== "string" || (query.exact?.[key] ? value !== prior : !value.includes(prior)))) continue;
    options.push({key, label:field.chineseName || key, value});
  }
  return { query, options };
}
/** @param {Error} error 写请求异常。 @returns {string} 仅展示已知错误，未知结果不鼓励盲目重试。 */
function writeMessage(error) {
  if (["ROW_CHANGED", "ROW_BUSY", "ROW_UNAVAILABLE"].includes(error?.code)) return error.message;
  if (error?.status === 403 || error?.status === 404) return "请检查当前授权和记录是否仍然有效";
  if (error?.status === 400) return "请检查填写内容和所属组织";
  return "未确认写入结果，请核对列表后再决定是否重试";
}
const saving = ref(false);
const deleting = ref(false);
/** 递增请求序号使最后发出的查询拥有提交结果的权限；卸载后也不再更新状态。 */
let loadVersion = 0;
let listController;
onBeforeUnmount(() => { disposed = true; loadVersion += 1; listController?.abort(); });

/**
 * 按当前统一分页与筛选状态加载业务表数据。成功加载不再提示“数据获取成功”，避免翻页、筛选时
 * 反复弹出无操作价值的通知；异常由统一错误路径显示且保留已展示的数据。
 * @param {{pageNum: number, pageSize: number, where: Record<string, unknown>, className: string}} query 当前查询状态。
 * @returns {Promise<boolean|undefined>} 成功提交返回 true，失败或请求过期不返回值。
 */
const loadData = async (query) => {
  if (disposed) return;
  const version = ++loadVersion;
  listController?.abort();
  listController = new AbortController();
  tableLoading.value = true;
  const submitted = deepClone(query);
  try {
    const result = await findList(submitted, {}, listController.signal);
    if (version !== loadVersion) return;
    failure.value = null;
    const records = Array.isArray(result?.data) ? result.data : [];
    queryState.total = Number.isFinite(result?.count) ? result.count : 0;
    submitted.total = queryState.total;
    const lastPage = Math.max(1, Math.ceil(queryState.total / queryState.pageSize));
    if (queryState.pageNum > lastPage) {
      queryState.pageNum = lastPage;
      queryState.current = lastPage;
      return await loadData(queryState);
    }
    if (pendingRefresh && props.personalViews) {
      notice.value = notice.value.split("。列表尚未刷新")[0];
      pendingRefresh = false;
    }
    appliedQuery.value = submitted;
    tableData.value = records;
    return true;
  } catch (error) {
    if (version !== loadVersion) return;
    const denied = [401, 403, 404].includes(error.status);
    if (denied && props.personalViews) historyPanel.value?.clear();
    if ((denied || pendingRefresh) && props.personalViews) {
      if (pendingRefresh && !notice.value.includes("列表尚未刷新")) {
        notice.value += "。列表尚未刷新，请重查，勿重复写入";
      }
      appliedQuery.value = null;
      tableData.value = [];
      queryState.total = 0;
    }
    if (appliedQuery.value) {
      const last = deepClone(appliedQuery.value);
      Object.assign(queryState, {
        where: last.where, exact: last.exact, sort: last.sort, total: last.total,
        pageNum: last.pageNum, current: last.current, pageSize: last.pageSize,
      });
    }
    const message = error.message || "请检查网络连接、筛选条件或当前账号权限后重试。";
    if (props.personalViews) {
      const retry = !denied && (error.code === "PAGE_STALE" || error.status >= 500 || (error.normalized && !error.status));
      failure.value = { message: denied ? "记录不可用，请检查权限并刷新" : message, retry: retry ? submitted : null };
    } else ElNotification.error({ title: "数据加载失败", message });
  } finally {
    if (version === loadVersion) tableLoading.value = false;
  }
};

/**
 * @returns {Promise<void>} 仅重试最后一次临时失败的读请求，保留用户随后填写的新输入，不重复写入。
 */
async function retryQuery() {
  const retry = failure.value?.retry;
  if (!retry || tableLoading.value) return;
  if (Object.hasOwn(failure.value, "view")) {
    await restoreView(failure.value.view);
    return;
  }
  if (retry.sort && !visibleColumns.value.some((column) => column.key === retry.sort.field)) {
    failure.value = { message: "排序列已隐藏，请先恢复列" };
    return;
  }
  Object.assign(queryState, deepClone(retry), { exact: retry.exact, sort: retry.sort });
  await loadData(queryState);
}

/**
 * @param {object} snapshot 检索助手保存的条件、排序和分页。
 * @param {boolean} execute 是否用最新授权恢复查询，false 只调整草稿。
 * @returns {Promise<void>} 失败不替换当前输入和成功结果。视图列布局沿用当前配置。
 */
async function recall(snapshot, execute) {
  if (!props.personalViews || tableLoading.value) return;
  if (execute) {
    Object.assign(queryState, {
      pageNum: snapshot.pageNum, current: snapshot.pageNum, pageSize: snapshot.pageSize,
      where: deepClone(snapshot.where), sort: snapshot.sort || undefined, exact: snapshot.exact,
    });
    if (!await loadData(queryState)) return;
  }
  draft.value = deepClone(snapshot.where);
  restored.value = { sort: snapshot.sort, exact: snapshot.exact, expanded: !execute };
}

/**
 * 应用筛选并从第一页查询，避免旧页码导致匹配记录不可见。
 * @param {{where?:object,exact?:object,sort?:object}} [options] 文本精确匹配选项和排序，默认包含匹配及创建时间倒序。
 * @returns {Promise<void>} 更新统一分页状态并加载数据，失败由 loadData 提示。
 */
const handleQuery = async (options = {}) => {
  queryState.where = deepClone(options.where || draft.value);
  queryState.exact = deepClone(options.exact || {});
  queryState.sort = options.sort ? { ...options.sort } : undefined;
  queryState.pageNum = 1;
  queryState.current = 1;
  await loadData(queryState);
};

/**
 * 清空通用表格筛选并回到第一页，防止重置条件后仍停留在不存在的旧页码。
 * @returns {Promise<void>} 查询状态重置并完成数据刷新后兑现。
 */
const handleReset = async () => {
  draft.value = {};
  await handleQuery();
};

/**
 * 接收 CommonTable 规范化后的分页参数，保持 Element Plus 分页器与 BFF pageNum 同步。
 * @param {number} pageNum 当前页码，从 1 开始。
 * @param {number} pageSize 每页记录数。
 * @returns {Promise<void>} 分页状态同步并完成对应页加载后兑现。
 */
const handleTableChange = async (pageNum, pageSize) => {
  const nextPageNum = pageSize !== queryState.pageSize ? 1 : pageNum;
  if ((nextPageNum - 1) * pageSize > 100000 ||
      (nextPageNum === queryState.pageNum && pageSize === queryState.pageSize)) return;
  queryState.pageNum = nextPageNum;
  queryState.current = nextPageNum;
  queryState.pageSize = pageSize;
  await loadData(queryState);
};

/** 打开新增弹窗；无参数，返回 void，仅更新本地表单状态。 */
const handleInsert = () => {
  formModal.type = "add";
  notice.value = saveError.value = "";
  formModal.show = true;
};

/**
 * 执行已由表格二次确认的删除，并刷新和校正页码；失败保留当前列表。
 * @param {{objectId: string}} arg 必填，待删除的记录。
 * @returns {Promise<void>} 防止重复删除；错误已由服务层 Capture 显示。
 */
const handleDelete = async (arg) => {
  if (deleting.value) return;
  deleting.value = true;
  try {
    if (props.personalViews && !arg.updatedAt) {
      notice.value = "版本缺失，请先刷新列表";
      return;
    }
    await removeById({ objectId: arg.objectId, className: props.className, ifUpdatedAt: props.personalViews ? arg.updatedAt : undefined });
    if (disposed) return;
    emit("saved");
    if (props.personalViews) {
      notice.value = "已删除记录";
      pendingRefresh = true;
    }
    await loadData(queryState);
  } catch (error) {
    if (props.personalViews) notice.value = writeMessage(error);
    if (error?.code === "ROW_CHANGED" || error?.status === 404) await loadData(queryState);
  } finally {
    deleting.value = false;
  }
};

/**
 * 保存校验后的新增或编辑数据，写入期间锁定弹窗并阻止重复请求。
 * @param {Record<string, unknown>} arg 必填，CommonForm 校验通过的字段值。
 * @param {{again?: boolean,version?:string}} [options] 成功后继续录入或校验编辑版本。
 * @returns {Promise<void>} 成功关闭或重置弹窗并刷新列表；Capture 提示失败后保留输入。
 */
const handleOk = async (arg, options = {}) => {
  if (saving.value) return;
  saving.value = true;
  saveError.value = "";
  unknownInsert.value = null;
  let receipt;
  try {
    switch (formModal.type) {
      case "add":
        receipt = await InsertRow({
          inline: props.personalViews,
          className: props.className,
          params: arg,
          fields,
        });
        break;
      case "edit":
        receipt = await UpdateById({
          ifUpdatedAt: options.version,
          className: props.className,
          params: Object.assign({}, { objectId: editState.objectId }, arg),
          fields,
        });
        break;
      default:
        break;
    }
    if (disposed) return;
    emit("saved");
    if (props.personalViews) {
      notice.value = formModal.type === "add" ? "已新增记录" : "已保存修改";
      pendingRefresh = true;
      historyPanel.value?.record(receipt, formModal.type);
    }
    if (options.again && formModal.type === "add") editor.value?.continueEntry();
    else formModal.show = false;
    await loadData(queryState);
  } catch (error) {
    if (disposed) return;
    if (props.personalViews) notice.value = writeMessage(error);
    if (props.personalViews && formModal.type === "add" && (!error?.status || error.status >= 500 || error.status === 408 || error.code === "AUTH_REPLAY_BLOCKED")) {
      unknownInsert.value = recoveryKeys(arg);
      notice.value = "新增结果未确认，请先核对，避免重复提交";
    } else if (error?.code === "ROW_CHANGED") await editor.value?.checkLatest();
    else if (props.personalViews) saveError.value = writeMessage(error);
  } finally {
    saving.value = false;
  }
};

/* 预览 */
const previewMap = reactive({
  show: false,
  data: {},
});
/** @param {object} args 必填，原始记录。 @returns {void} 深拷贝记录后打开预览，无接口副作用。 */
const handlePreview = (args) => {
  previewMap.data = deepClone(args);
  previewMap.show = true;
};

const editState = reactive({});
/** @param {object} arg 必填，原始记录。 @returns {void} 标准化 Pointer ID 并打开编辑表单，不修改原记录。 */
const handleEdit = (arg) => {
  arg = deepClone(arg);
  formModal.type = "edit";
  Object.keys(fields).forEach((key) => {
    if (fields[key].type == "Pointer") {
      editState[key] = arg[key]?.objectId || "";
    } else {
      editState[key] = arg[key];
    }
  });
  editState.objectId = arg.objectId;
  editState.updatedAt = arg.updatedAt;
  notice.value = saveError.value = "";
  formModal.show = true;
};

/** 动态业务表私有视图，仅 Wrapper 开启。可见列只引用原有列对象，保留操作列与导出顺序。 */
const workspace = ref(null);
const viewError = ref("");
const restored = ref(null);
const appearance = ref(null);
const visibleColumns = computed(() => {
  if (!appearance.value) return tableColumns.value;
  const ordered = appearance.value.columns.map((key) => tableColumns.value.find((column) => column.key === key));
  return [...ordered.filter(Boolean), ...tableColumns.value.filter((column) => column.key === "operation")];
});

/**
 * 读取个人配置，不影响业务查询的可用性。
 * @returns {Promise<boolean>} 返回是否可继续首次查询。旧版本没有视图服务时兼容原表。
 */
async function reloadViews() {
  try {
    workspace.value = await fetchViews(props.className);
    viewError.value = "";
    return true;
  } catch (error) {
    workspace.value = null;
    viewError.value = "个人视图暂不可用，仍可正常查询";
    // 旧服务没有个人视图端点，仍允许原有表格工作。明确的服务故障需本人决定是否扩大到原表。
    return !error.normalized || [404,405].includes(error.status);
  }
}

/**
 * 仅当查询成功后把视图布局和条件同步到筛选面板。
 * @param {object|null} item 已授权的个人视图，null 表示回到初始布局和空条件。
 * @returns {Promise<void>} 从第一页重新请求 BFF，失败保留原布局与输入。
 */
async function restoreView(item) {
  const view = item?.view;
  const previous = deepClone(queryState);
  const where = deepClone(view?.where || {});
  Object.assign(queryState, {
    where, sort: view?.sort || undefined, exact: view?.exact || {}, pageSize: view?.pageSize || 10,
    pageNum: 1, current: 1,
  });
  const version = loadVersion + 1;
  const loaded = await loadData(queryState);
  if (version !== loadVersion) return;
  if (!loaded) {
    if (failure.value?.retry) failure.value.view = item;
    Object.assign(queryState, previous, { sort: previous.sort, exact: previous.exact, total: appliedQuery.value ? previous.total : 0 });
    return;
  }
  draft.value = deepClone(where);
  restored.value = { sort: view?.sort, exact: view?.exact || {} };
  appearance.value = view ? { columns: view.columns, density: view.density, cards: item.cards } : null;
}

const blocked = ref(""), restarting = ref(false);
let fieldsReady = false;
/**
 * @param {boolean} [original] 仅本人显式要求时，临时略过故障中的个人默认配置，不修改已保存的视图。
 * @returns {Promise<void>} 字段失败时不发起后续请求。视图查询出错时不自动回退到更宽的范围。
 * 重试始终重新读取个人配置并走当前授权，不重放写入。
 */
async function initialize(original = false) {
  if (disposed || restarting.value) return;
  restarting.value = true;
  try {
    if (!fieldsReady) {
      try {
        await loadFields(queryState);
        fieldsReady = true;
      } catch {
        blocked.value = "fields";
        return;
      }
    }
    if (disposed) return;
    if (props.personalViews && !original) {
      if (!await reloadViews()) { blocked.value = "views"; return; }
      if (disposed) return;
      const initial = workspace.value?.items.find(item => item.id === workspace.value.defaultId);
      if (initial?.view) {
        await restoreView(initial);
        blocked.value = appliedQuery.value ? "" : "default";
        return;
      }
      if (initial?.stale) ElNotification.warning({ title: "默认视图已失效", message: "字段发生变化，请在个人视图中重新配置。" });
    }
    if (original) await restoreView(null);
    else await loadData(queryState);
    blocked.value = "";
  } finally { restarting.value = false; }
}
await initialize();

/* 将组件内方法暴露出来，使其他组件可以访问 */
/** @param {string} routeId 管理员主动选择的待挂载路由。 @returns {void} 只启动模块新增草稿，沿用现有表单及权限。 */
function draftModule(routeId) {
  if (props.className !== "Module" || formModal.show || saving.value || !routeId) return;
  handleInsert();
  editor.value?.suggestRoute(routeId);
}
defineExpose({ loadData, queryState, tableData });
</script>

<style lang="scss" scoped>
.page-recovery {
  padding: var(--app-space);
  margin: 12px;
  border: 1px solid var(--app-border-soft);
  background: var(--app-surface);
  border-radius: var(--app-radius);
  color: var(--app-ink);
  overflow-wrap: anywhere;
  line-height: 1.6;
  :deep(.el-button) { margin: 4px 8px 4px 0; }
}
.page-notice {
  margin: 0;
  color: var(--app-text);
  line-height: 1.8;
  overflow-wrap: anywhere;
}
</style>
