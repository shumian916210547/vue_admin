<template>
  <el-dialog
    v-model="visible"
    :class="['common-form-modal', { 'common-form-modal--fullscreen': isFullscreen }]"
    :width="modalWidth"
    :fullscreen="isFullscreen"
    :close-on-click-modal="!busy"
    :close-on-press-escape="!busy"
    :show-close="!busy"
    :before-close="confirmExit"
    draggable
    destroy-on-close
  >
    <template #header>
      <div class="common-form-modal__header">
        <div class="common-form-modal__title">
          {{ modalType[type] + " " + (displayName || className) }}
        </div>
        <el-tooltip :content="isFullscreen ? '退出全屏' : '全屏编辑'" placement="bottom">
          <el-button
            class="common-form-modal__fullscreen-button"
            size="small"
            text
            :aria-label="isFullscreen ? '退出全屏编辑' : '全屏编辑'"
            @click.stop="toggleFullscreen"
          >
            <el-icon v-if="isFullscreen"><Close /></el-icon>
            <el-icon v-else><FullScreen /></el-icon>
          </el-button>
        </el-tooltip>
      </div>
    </template>

    <div
      v-if="visible"
      class="common-form-modal__body"
      :style="{
        '--common-form-width': formWidth,
        '--common-form-min-height': formMinHeight,
      }"
    >
      <section v-if="business" class="entry" aria-label="录入助手">
        <div class="entry__top">
          <span role="status">{{ type === "add" ? `本次已连续保存 ${completed} 条` : `已修改 ${localKeys.length} 项` }}</span>
          <el-button v-if="type === 'edit'" size="small" :disabled="busy" @click="checkLatest">核对最新版</el-button>
        </div>
        <FormQuality v-if="allowed.length && !remote" :key="className + type" :table="className" :mode="type" :id="editState?.objectId"
          :version="version" :fields="fields" :allowed="allowed" :draft="formState" :blocked="busy" @jump="jump" @choose="choose" />
        <details v-if="type === 'add' && allowed.length">
          <summary>复用字段 · 已选 {{ carry.length }} 项</summary>
          <p>选择下次连续录入要保留的值，或从本页一行带入。所属组织需重新选择。</p>
          <div class="entry__options">
            <label v-for="key in allowed" :key="key">
              <input v-model="carry" :disabled="busy" type="checkbox" :value="key" />{{ fields[key].chineseName || key }}
            </label>
          </div>
          <div v-if="sourceRows.length" class="entry__options">
            <select v-model="sourceId" aria-label="参考本页记录" :disabled="busy">
              <option value="">选择参考记录</option>
              <option v-for="(row, i) in sourceRows" :key="row.objectId" :value="row.objectId">
                第 {{ i + 1 }} 行 · {{ sourceName(row) }}
              </option>
            </select>
            <el-button size="small" :disabled="busy || !sourceId || !carry.length" @click="useSource">只补空白</el-button>
          </div>
        </details>
        <p v-if="message" role="status">{{ message }}</p>
        <details v-if="changes.length || remote" ref="review" class="entry__review">
          <summary>核对改动 · {{ changes.length }} 项</summary>
          <p v-if="remote" role="alert">服务器已有新版本。未冲突的改动将合并，冲突项请逐一选择。采纳后仍需确认保存。</p>
          <article v-for="item in changes" :key="item.key">
            <b>{{ fields[item.key].chineseName || item.key }}</b>
            <div>原值 · {{ describe(item.key, baseline) }}</div>
            <div v-if="item.local">草稿 · {{ describe(item.key, formState) }}</div>
            <div v-if="item.changed">最新 · {{ describe(item.key, remote.values) }}</div>
            <select v-if="item.conflict" v-model="choices[item.key]" :aria-label="(fields[item.key].chineseName || item.key) + '冲突处理'" :disabled="busy">
              <option value="">选择保留的版本</option>
              <option value="local">保留草稿</option>
              <option value="server">采用最新</option>
            </select>
            <el-button v-if="!remote" :disabled="busy" size="small" @click="revert(item.key)">还原此项</el-button>
          </article>
          <el-button v-if="remote" :disabled="busy || unresolved" size="small" type="primary" @click="reconcile">采纳并继续编辑</el-button>
        </details>
      </section>
      <RelatedOptions v-if="business" :sources="relations" :busy="busy" />
      <el-form
        ref="formRef"
        class="common-form-modal__form"
        :class="{ 'common-form-modal__form--wide': hasRichText }"
        :model="formState"
        :disabled="busy || !!remote"
        label-position="left"
        label-width="120px"
        size="small"
        autocomplete="off"
      >
        <el-form-item
          v-for="(key, index) in formFieldKeys"
          :key="index"
          :label="fields[key].chineseName"
          :prop="key"
          :data-form-key="key"
          :rules="fieldRules(fields[key], key)"
          :class="{
            'common-form-modal__rich-text-item': getEditComponent(fields[key]) === 'RichTextEditor',
          }"
        >
          <el-tree-select
            v-if="getEditComponent(fields[key]) === 'ElTreeSelect'"
            v-model="formState[key]"
            size="small"
            class="common-form-modal__control"
            :data="treeSelectLabel(selectoptions[componentOption(key).selectTable])"
            node-key="objectId"
            :props="treeProps(key)"
            :show-checkbox="treeIsMultiple(key)"
            :multiple="treeIsMultiple(key)"
            :check-strictly="true"
            :default-expand-all="true"
            :clearable="componentOption(key).allowClear !== false"
            filterable
            :placeholder="getFieldPlaceholder(fields[key], key, true)"
            :disabled="componentOption(key).disabled"
            @change="handleTreeSelectChange(key, $event)"
          />

          <el-select
            v-else-if="getEditComponent(fields[key]) === 'ElSelect'"
            v-model="formState[key]"
            class="common-form-modal__control"
            size="small"
            filterable
            :placeholder="getFieldPlaceholder(fields[key], key, true)"
            :disabled="componentOption(key).disabled"
            :clearable="componentOption(key).allowClear !== false"
            :multiple="isMultiple(fields[key])"
          >
            <el-option
              v-for="(item, optionIndex) in selectOptions(key)"
              :key="item.objectId || item.value || item.name || optionIndex"
              :label="getOptionLabel(item, fields[key])"
              :value="getOptionValue(item, fields[key])"
            >
              <span v-if="componentOption(key).selectTable === 'ElementIcon'" class="form-option">
                <el-icon><component :is="getElementIcon(item[componentOption(key).labelKey])" /></el-icon>
                <span>{{ item[componentOption(key).labelKey] }}</span>
              </span>
            </el-option>
          </el-select>

          <Upload
            v-else-if="getEditComponent(fields[key]) === 'ElUpload'"
            v-model="formState[key]"
            :max-length="componentOption(key).maxLength"
            :disabled="componentOption(key).disabled"
            :file-type="componentOption(key).fileType"
            :placeholder="getFieldPlaceholder(fields[key], key)"
          />

          <el-switch
            v-else-if="getEditComponent(fields[key]) === 'ElSwitch'"
            v-model="formState[key]"
            size="small"
            :disabled="componentOption(key).disabled"
            :active-text="componentOption(key).activeText || '是'"
            :inactive-text="componentOption(key).inactiveText || '否'"
          />

          <RichTextEditor
            v-else-if="getEditComponent(fields[key]) === 'RichTextEditor'"
            v-model="formState[key]"
            :disabled="componentOption(key).disabled"
            :placeholder="getFieldPlaceholder(fields[key], key)"
            min-height="320px"
          />

          <el-input-number
            v-else-if="getEditComponent(fields[key]) === 'ElInputNumber'"
            v-model="formState[key]"
            class="common-form-modal__control"
            size="small"
            controls-position="right"
            :disabled="componentOption(key).disabled"
            :placeholder="getFieldPlaceholder(fields[key], key)"
          />

          <el-date-picker
            v-else-if="getEditComponent(fields[key]) === 'ElDatePicker'"
            v-model="formState[key]"
            class="common-form-modal__control"
            size="small"
            type="datetime"
            :placeholder="getFieldPlaceholder(fields[key], key)"
            :disabled="componentOption(key).disabled"
            :clearable="componentOption(key).allowClear !== false"
          />

          <el-date-picker
            v-else-if="getEditComponent(fields[key]) === 'ElDateRangePicker'"
            v-model="formState[key]"
            class="common-form-modal__control"
            size="small"
            type="datetimerange"
            :start-placeholder="`${getFieldPlaceholder(fields[key], key)}开始`"
            :end-placeholder="`${getFieldPlaceholder(fields[key], key)}结束`"
            :disabled="componentOption(key).disabled"
            :clearable="componentOption(key).allowClear !== false"
          />

          <el-input
            v-else
            v-model="formState[key]"
            class="common-form-modal__control"
            size="small"
            :type="getEditComponent(fields[key]) === 'ElInputPassword' ? 'password' : 'text'"
            :show-password="getEditComponent(fields[key]) === 'ElInputPassword'"
            :placeholder="getFieldPlaceholder(fields[key], key)"
            :disabled="componentOption(key).disabled"
            :clearable="componentOption(key).allowClear !== false"
          />
        </el-form-item>
      </el-form>
    </div>
    <template #footer>
      <UnconfirmedInsert v-if="unknownInsert" :attempt="unknownInsert" @allow="acknowledged = $event" />
      <p v-else-if="saveError" role="alert"><strong>操作未完成</strong>　{{ saveError }}</p>
      <el-button size="small" :disabled="busy" @click="confirmExit()">取消</el-button>
      <el-button v-if="business && type === 'add'" size="small" :disabled="busy || guardInsert || waitingForOptions" @click="handleOk(true)">保存并继续</el-button>
      <el-button size="small" type="primary" :disabled="guardInsert || waitingForOptions || !!remote || (business && type === 'edit' && !localKeys.length)"
        :loading="busy" @click="handleOk()">确认</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import RelatedOptions from "./RelatedOptions.vue";
import { useRelatedOptions } from "@/service/relatedOptions";
import { Close, FullScreen } from "@element-plus/icons-vue";
import { ElMessageBox, ElNotification } from "element-plus";
import { computed, nextTick, reactive, ref, watch } from "vue";

import { differences, reusable, transfer, writable } from "@/service/entry";
import { findAll, loadRecord } from "@/service/base.service";
import { isSelected } from "@/service/treeSelect.service";
import { deepClone, dataDefault } from "@/utils/utils";
import { getElementIcon, normalizeEditComponent } from "@/utils/element";

import RichTextEditor from "./RichTextEditor.vue";
import FormQuality from "./FormQuality.vue";
import UnconfirmedInsert from "./UnconfirmedInsert.vue";
import Upload from "./Upload.vue";

const emit = defineEmits(["update:modelValue", "onOk"]);
const props = defineProps({
  business: Boolean,
  saveError: { type: String, default: "" },
  unknownInsert: { type: Object, default: null },
  sourceRows: { type: Array, default: () => [] },
  visibleKeys: { type: Array, default: () => [] },
  className: {
    required: true,
    type: String,
  },
  displayName: { type: String, default: "" },
  fields: {
    required: true,
    type: Object,
  },
  type: {
    required: true,
    type: String,
  },
  modelValue: {
    type: Boolean,
    default: false,
  },
  editState: {
    type: Object,
    default: () => ({}),
  },
  saving: {
    type: Boolean,
    default: false,
  },
});

const modalType = {
  add: "新增",
  edit: "修改",
};
const modalWidth = ref("600px");
const formWidth = ref("100%");
const formMinHeight = ref("360px");
const isFullscreen = ref(false);
const formRef = ref();
const validating = ref(false);
const reading = ref(false);
const acknowledged = ref(false);
watch(() => props.unknownInsert, () => { acknowledged.value = false; }, { flush:"sync" });
const guardInsert = computed(() => !!props.unknownInsert && !acknowledged.value);
const busy = computed(() => props.saving || validating.value || reading.value);
const visible = ref(props.modelValue);
const formState = reactive({});
const selectoptions = reactive(Object.create(null));
const selectoptionsCopy = reactive({});
const formFieldKeys = computed(() =>
  Object.keys(props.fields || {}).filter((key) => props.fields[key]?.editComponent)
);
const relations = useRelatedOptions(selectoptions, () => formFieldKeys.value.map(key => props.fields[key]));
const waitingForOptions = computed(() => props.business && (relations.pending.value ||
  relations.failed.value.some(source => formFieldKeys.value.some(key =>
    props.fields[key]?.required && componentOption(key).selectTable === source.name))));
const hasRichText = computed(() =>
  formFieldKeys.value.some((key) => getEditComponent(props.fields[key]) === "RichTextEditor")
);

/**
 * 读取并规范化字段的编辑组件标识，保证旧 Schema 也只进入 Element Plus 渲染分支。
 * @param {{editComponent?: unknown} | undefined} field Schema 字段配置。
 * @returns {string} Element Plus 组件标识或未知原始标识。
 */
const getEditComponent = (field) => normalizeEditComponent(field?.editComponent);

/**
 * 读取字段的可选组件配置，避免历史 Schema 缺少 componentOption 时渲染异常。
 * @param {string} key Schema 字段键名。
 * @returns {Record<string, unknown>} 规范化后的字段组件配置。
 */
const componentOption = (key) => props.fields[key]?.componentOption || {};

/**
 * 为动态表单字段生成中文占位提示。
 * @param {{chineseName?: string, componentOption?: {placeholder?: string}} | undefined} field 字段元数据。
 * @param {string} fieldName 字段键名，用于中文名称缺失时兜底。
 * @param {boolean} isSelect 是否为选择类控件。
 * @returns {string} Element Plus 控件使用的 placeholder 文案。
 */
const getFieldPlaceholder = (field, fieldName, isSelect = false) => {
  const configured = field?.componentOption?.placeholder;
  if (typeof configured === "string" && configured.trim()) return configured;
  const label = field?.chineseName || fieldName || "该字段";
  return `${isSelect ? "请选择" : "请输入"}${label}`;
};

/**
 * 判断选择字段是否支持多选。
 * @param {{componentOption?: {mode?: string}, type?: string, isPointer?: boolean}} field Schema 字段配置。
 * @returns {boolean} 多选模式或 Pointer 数组字段返回 true。
 */
const isMultiple = (field) =>
  ["multiple", "tags"].includes(field?.componentOption?.mode) ||
  (field?.isPointer && field?.type === "Array");

/**
 * 返回指定字段的下拉选项。
 * @param {string} key Schema 字段键名。
 * @returns {Array<Record<string, unknown>>} 关联数据源的选项数组。
 */
const selectOptions = (key) => selectoptions[componentOption(key).selectTable] || [];

/**
 * 从关联记录中读取下拉显示文本。
 * @param {Record<string, unknown>} option 关联数据源记录。
 * @param {{componentOption?: {labelKey?: string}}} field 字段配置。
 * @returns {string} 下拉项显示文本。
 */
const getOptionLabel = (option, field) =>
  String(option?.[field?.componentOption?.labelKey || "name"] ?? option?.label ?? option?.name ?? "");

/**
 * 从关联记录中读取下拉值。
 * @param {Record<string, unknown>} option 关联数据源记录。
 * @param {{componentOption?: {valueKey?: string}}} field 字段配置。
 * @returns {string | number | boolean | undefined} 下拉项值。
 */
const getOptionValue = (option, field) =>
  option?.[field?.componentOption?.valueKey || "objectId"] ?? option?.value;

/**
 * 为 Element Plus TreeSelect 生成节点字段映射。
 * @param {string} key Schema 字段键名。
 * @returns {{children: string, label: string, value: string}} 树节点字段配置。
 */
const treeProps = (key) => ({
  children: componentOption(key).fieldNames || "children",
  label: "name",
  value: "objectId",
});

/**
 * 判断树选择器是否为多选树，并同步显示复选框。
 * @param {string} key Schema 字段键名。
 * @returns {boolean} Pointer 数组或显式多选模式返回 true。
 */
const treeIsMultiple = (key) =>
  isMultiple(props.fields[key]) || props.fields[key]?.type === "Array";

/**
 * 将树节点深拷贝并把备注拼接到名称，避免直接修改服务端缓存对象。
 * @param {Array<Record<string, unknown>> | undefined} origin 原始树节点数组。
 * @param {{label?: string} | undefined} option 可选的自定义标签字段。
 * @returns {Array<Record<string, unknown>>} Element Plus TreeSelect 可消费的节点数组。
 */
const treeSelectLabel = (origin, option = undefined) => {
  if (!Array.isArray(origin)) return [];
  return deepClone(origin).map((item) => {
    const labelKey = option?.label || "name";
    const originalLabel = item[labelKey] || item.name || item.objectId || "";
    item[labelKey] = `${originalLabel}${item.remark ? `(${item.remark})` : ""}`;
    return item;
  });
};

/**
 * 将父组件的弹窗状态同步到 Element Plus Dialog，并回填编辑数据。
 * @param {boolean} nextVisible 父组件传入的最新可见状态。
 * @returns {void} 更新表单状态或重置字段，不发起额外的弹窗请求。
 */
watch(
  () => props.modelValue,
  (nextVisible) => {
    visible.value = nextVisible;
    if (nextVisible) {
      resetFormState();
      if (props.type === "edit") Object.assign(formState, editable(props.editState));
      baseline.value = deepClone(formState);
      version.value = props.editState.updatedAt;
      completed.value = 0;
      focusNext = false;
      if (suggestion && props.className === "Module" && props.type === "add") {
        formState.routes = [suggestion];
        suggestion = "";
      }
      void loadAllSelectOptions();
    }
  }
);

/**
 * 将 Dialog 的可见状态同步回父组件 v-model。
 * @param {boolean} nextVisible Element Plus Dialog 的最新状态。
 * @returns {void} 发出 update:modelValue 事件。
 */
watch(visible, (nextVisible) => {
  if (!nextVisible) {
    if (props.business) relations.release();
    generation++;
    carry.value = [];
    sourceId.value = "";
    message.value = "";
    baseline.value = {};
    remote.value = null;
    choices.value = {};
    isFullscreen.value = false;
    resetFormState();
  }
  if (nextVisible !== props.modelValue) emit("update:modelValue", nextVisible);
});

/**
 * 切换当前数据表记录编辑弹窗的全屏模式，让宽字段和大段文本获得完整编辑空间。
 * @returns {void} 更新 Element Plus Dialog 的 fullscreen 状态；关闭弹窗时由 visible watcher 自动恢复普通模式。
 */
const toggleFullscreen = () => {
  isFullscreen.value = !isFullscreen.value;
};

/**
 * 初始化新增表单或清理关闭后的旧值。
 * @returns {void} 按 Schema 默认值重建 formState。
 */
const resetFormState = () => {
  formRef.value?.clearValidate?.();
  Object.keys(formState).forEach((key) => { delete formState[key]; });
  formFieldKeys.value.forEach((key) => {
    const configuredDefault = props.fields[key]?.defaultValue;
    formState[key] = deepClone(configuredDefault ?? dataDefault(props.fields[key]?.type));
  });
};

const baseline = ref({});
const version = ref("");
const carry = ref([]);
const sourceId = ref("");
const completed = ref(0);
const message = ref("");
const review = ref();
/** 新版暂存在内存，明确采纳前不移动原基线，不允许边比较边改变草稿。 */
const remote = ref(null);
const choices = ref({});
const allowed = computed(() => formFieldKeys.value.filter((key) => props.visibleKeys.includes(key) && reusable(key, props.fields[key])));
const changes = computed(() => !props.business || !visible.value ? [] :
  differences(props.fields, formFieldKeys.value, baseline.value, formState, remote.value?.values));
const localKeys = computed(() => changes.value.filter((item) => item.local).map((item) => item.key));
const unresolved = computed(() => changes.value.some((item) => item.conflict && !choices.value[item.key]));
let generation = 0;
let focusNext = false;

/** @param {string} key 可见普通标量列。 @returns {void} 聚焦可编辑控件，忽略不可见和停用列。 */
function jump(key) {
  if (busy.value || !allowed.value.includes(key)) return;
  const item = Array.from(formRef.value?.$el.querySelectorAll("[data-form-key]") || []).find(el => el.dataset.formKey === key);
  item?.scrollIntoView({ block: "center" });
  item?.querySelector("input:not([disabled]):not([type=hidden]), textarea:not([disabled])")?.focus();
}
/** @param {string} key 可填写的普通文本列。 @param {string} value 用户明确点击的枚举项。 @returns {void} 仅更新草稿。 */
function choose(key, value) {
  if (!busy.value && !remote.value && allowed.value.includes(key) && props.fields[key].type === "String") {
    formState[key] = value;
    jump(key);
  }
}

/** @param {object} row 在当前查询中可见的业务行。 @returns {string} 只显示允许复用的名称或短标识。 */
function sourceName(row) {
  return allowed.value.includes("name") && typeof row.name === "string" ? row.name.slice(0, 30) : row.objectId.slice(-6);
}

/** @param {string} key 字段名。 @param {object} state 参与对比的状态。 @returns {string} 安全标量预览，不展示附件、密码或复杂内容。 */
function describe(key, state) {
  const value = state[key];
  if (!allowed.value.includes(key)) return "受限字段，请在表单中核对";
  if (value == null || value === "") return "空";
  if (typeof value === "boolean") return value ? "是" : "否";
  if (props.fields[key].type === "Date") return new Date(value).toLocaleString();
  return String(value);
}

/** @param {string} key 要撤销的字段。 @returns {void} 仅撤销该项，不修改其余草稿。 */
function revert(key) {
  formState[key] = deepClone(baseline.value[key]);
  formRef.value?.clearValidate(key);
}

/** @param {object} row 编辑状态或刚重读的 BFF 行。 @returns {object} 规范指针、日期及文件用于对照，不改变源对象。 */
function editable(row) {
  const result = {};
  for (const key of formFieldKeys.value) {
    const field = props.fields[key];
    const value = row[key];
    if (getEditComponent(field) === "ElUpload" && componentOption(key).maxLength === 1 && value) {
      const url = String(value);
      result[key] = [{ uid: key, name: url.split("/").pop() || "已上传文件", status: "done", url }];
    } else if (field.type === "Pointer") result[key] = value?.objectId || value || "";
    else if (field.isPointer && Array.isArray(value)) result[key] = value.map((item) => item?.objectId || item);
    else result[key] = field.type === "Date" && value?.__type === "Date" ? value.iso : deepClone(value);
  }
  return result;
}

/**
 * @param {boolean} copy 是否从当前页行填空，false 重新核对原行。
 * @returns {Promise<void>} 根据实时查询权限读回，失败和越界不改变草稿，关闭后丢弃迟到响应。
 */
async function readRow(copy) {
  if (reading.value) return;
  const selected = copy ? props.sourceRows.find((item) => item.objectId === sourceId.value) : props.editState;
  if (!selected?.objectId) return;
  const current = generation;
  reading.value = true;
  message.value = "";
  try {
    const row = (await loadRecord(props.className, selected.objectId))?.toJSON();
    if (current !== generation) return;
    if (!row?.updatedAt || row.objectId !== selected.objectId) {
      message.value = "记录已失效或不再可见，请关闭并刷新列表";
      return;
    }
    if (copy) {
      if (row.updatedAt !== selected.updatedAt) {
        message.value = "参考行已更新，请先刷新列表";
        return;
      }
      const keys = carry.value.filter((key) => allowed.value.includes(key) && (formState[key] == null || formState[key] === ""));
      const patch = transfer(props.fields, row, keys);
      Object.assign(formState, patch);
      message.value = `已补入 ${Object.keys(patch).length} 项，已有值不变`;
    } else {
      choices.value = Object.fromEntries(formFieldKeys.value.map((key) => [key, ""]));
      remote.value = row.updatedAt === version.value ? null : { version: row.updatedAt, values: editable(row) };
      if (!remote.value) message.value = "当前已是最新版本";
      else {
        await nextTick();
        if (review.value) {
          review.value.open = true;
          review.value.querySelector("summary").focus();
        }
      }
    }
  } catch {
    message.value = "暂时无法读取，请重试。草稿已保留";
  } finally {
    reading.value = false;
  }
}

/** @returns {Promise<void>} 按当前授权核对原行，过期保存也调用此方法。 */
function checkLatest() { return readRow(false); }
/** @returns {Promise<void>} 新建模式从本页已选记录补入空白。 */
function useSource() { return readRow(true); }

/** @returns {void} 用户裁决完成后，合并非冲突内容并切换基线，不自动保存。 */
function reconcile() {
  if (!remote.value || unresolved.value) return;
  const next = remote.value;
  const merged = deepClone(next.values);
  for (const item of changes.value) {
    if (item.local && (!item.conflict || choices.value[item.key] === "local")) merged[item.key] = deepClone(formState[item.key]);
  }
  remote.value = null;
  version.value = next.version;
  baseline.value = next.values;
  Object.assign(formState, merged);
  formRef.value?.clearValidate();
  message.value = "已采纳所选内容，请再次核对";
}

/** @returns {void} 仅新增请求成功后清空上一条，恢复默认值并带入显式所选标量。 */
function continueEntry() {
  const patch = transfer(props.fields, formState, carry.value.filter((key) => allowed.value.includes(key)));
  resetFormState();
  Object.assign(formState, patch);
  baseline.value = deepClone(formState);
  message.value = `已沿用 ${Object.keys(patch).length} 项，请核对下一条`;
  completed.value++;
  sourceId.value = "";
  focusNext = true;
}

/** @param {boolean} locked 当前表单是否仍在写入和刷新。 @returns {void} 解锁后聚焦下一条的首个空白控件。 */
watch(busy, async (locked) => {
  if (locked || !focusNext) return;
  focusNext = false;
  await nextTick();
  const inputs = formRef.value?.$el.querySelectorAll("input:not([disabled]):not([type=hidden])") || [];
  [...inputs].find((item) => !item.value)?.focus();
});

/** @param {Function} [done] 对话框关闭确认回调，取消按钮不传。 @returns {Promise<void>} 未提交的编辑需确认，保存中不能关闭。 */
async function confirmExit(done) {
  if (busy.value) return;
  if (localKeys.value.length) {
    try {
      await ElMessageBox.confirm(props.unknownInsert ? "本次写入结果未确认。关闭只丢弃本地草稿，不会撤销可能已写入的记录。" : "本次尚有未保存的改动。关闭后将丢弃这些改动。", "放弃本条草稿？",
        { confirmButtonText: "放弃草稿", cancelButtonText: "继续填写", type: "warning" });
    } catch { return; }
  }
  if (done) done();
  else visible.value = false;
}

let suggestion = "";
/** @param {string} id 本次显式选择的动态路由标识。 @returns {void} 只影响下一次开启模块草稿，复用原路由选项和保存验证。 */
function suggestRoute(id) { if (props.className === "Module" && !visible.value) suggestion = id; }
defineExpose({ continueEntry, checkLatest, suggestRoute });

/**
 * 读取一个关联数据源并缓存副本，避免重复打开弹窗产生无意义请求。
 * @param {string} className 关联数据表名；为空时跳过。
 * @returns {Promise<Array<Record<string, unknown>>>} 关联记录数组。
 */
const loadSelectOptions = async (className) => {
  if (!className) return [];
  if (!selectoptions[className]) {
    selectoptions[className] = deepClone(selectoptionsCopy[className]) || (await findAll(className));
    selectoptionsCopy[className] = deepClone(selectoptions[className]);
  }
  return selectoptions[className] || [];
};

/**
 * 加载当前表单所有字段的关联数据源，并把 Pointer 对象标准化为 objectId 数组。
 * @returns {Promise<void>} 所有关联选项加载和 Pointer 标准化完成后兑现。
 */
const loadAllSelectOptions = async () => {
  if (props.business) {
    for (const key of formFieldKeys.value) {
      if (props.fields[key]?.isPointer && Array.isArray(formState[key])) {
        formState[key] = formState[key].map(item => item && typeof item === "object" ? item.objectId : item);
      }
    }
    await relations.read();
    return;
  }
  const classNames = [
    ...new Set(
      formFieldKeys.value
        .map((key) => componentOption(key).selectTable)
        .filter(Boolean)
    ),
  ];
  try {
    await Promise.all(classNames.map((className) => loadSelectOptions(className)));
    formFieldKeys.value.forEach((key) => {
      if (props.fields[key]?.isPointer && Array.isArray(formState[key])) {
        formState[key] = formState[key].map((item) => (item && typeof item === "object" ? item.objectId : item));
      }
    });
  } catch (error) {
    ElNotification.error({ title: "表单选项加载失败", message: error.message || "请重新打开表单后重试。" });
  }
};

watch(
  () => props.fields,
  () => {
    if (props.type === "add") resetFormState();
    if (hasRichText.value) {
      modalWidth.value = "1100px";
      formWidth.value = "100%";
      formMinHeight.value = "420px";
    } else {
      modalWidth.value = "600px";
      formWidth.value = "100%";
      formMinHeight.value = "360px";
    }
  },
  { deep: true, immediate: true }
);

/**
 * 为 Element Plus Form 生成字段验证规则，并明确在失焦时执行必填校验。
 * @param {{required?: boolean}} field Schema 字段配置。
 * @param {string} key 字段键名，用于生成中文校验提示。
 * @returns {Array<Record<string, unknown>>} Element Plus FormItem 规则数组。
 */
const fieldRules = (field, key) => [
  {
    required: field?.required === true,
    message: getFieldPlaceholder(field, key),
    trigger: [
      "ElSelect",
      "ElTreeSelect",
      "ElSwitch",
      "ElInputNumber",
      "ElDatePicker",
      "ElDateRangePicker",
      "ElUpload",
    ].includes(getEditComponent(field))
      ? "change"
      : "blur",
  },
];

/**
 * 校验通用动态表单并把标准化数据发给父级页面；单文件上传值转换为受控 URL。
 * @param {boolean} [again] 是否连续新增。
 * @returns {Promise<void>} 校验成功后触发 onOk；失败时保留弹窗和字段提示。
 */
const handleOk = async (again = false) => {
  if (busy.value || remote.value || guardInsert.value || waitingForOptions.value) return;
  const partial = props.business && props.type === "edit";
  if (partial && (!version.value || !localKeys.value.length)) {
    message.value = "请核对记录版本和修改项";
    return;
  }
  validating.value = true;
  try {
    if (!formRef.value || !await formRef.value.validate().catch(() => false)) {
      if (props.business) {
        message.value = "请检查标记的字段后再提交";
        await nextTick();
        formRef.value?.$el.querySelector(".is-error input, .is-error textarea")?.focus();
      } else ElNotification.warning({ title: "表单校验未通过", message: "请检查标记的字段后再提交。" });
      return;
    }
    const keys = partial ? localKeys.value : formFieldKeys.value;
    const params = Object.fromEntries(keys.map((key) => [key, writable(props.fields[key], formState[key])]));
    emit("onOk", params, { again, version: partial ? version.value : undefined });
    await nextTick();
  } finally {
    validating.value = false;
  }
};

/**
 * 处理树选择器变化，并按历史组织关系规则更新不可重复选择的节点。
 * @param {string} key 当前字段键名。
 * @param {string | string[]} value Element Plus TreeSelect 返回的值。
 * @returns {Promise<void>} 节点状态更新完成后兑现。
 */
const handleTreeSelectChange = async (key, value) => {
  const field = props.fields[key];
  const options = selectOptions(key);
  const selectedIds = Array.isArray(value) ? value : value ? [value] : [];
  const option = componentOption(key);
  const className = option.selectTable;
  if (!className || !Array.isArray(options)) return;

  if (field?.isPointer && field?.isSole) {
    selectoptions[className] = deepClone(options).map((parent, parentIndex) => {
      const childrenKey = option.fieldNames || "children";
      if (Array.isArray(parent[childrenKey])) {
        parent[childrenKey] = parent[childrenKey].map((child, childIndex) => ({
          ...child,
          disabled: selectedIds.length < (option.maxCount || Number.MAX_SAFE_INTEGER)
            ? false
            : !selectedIds.includes(child.objectId),
          parentIndex,
          childIndex,
        }));
      }
      return parent;
    });
  }

  if (!option.page && field?.isPointer && field?.isSole) {
    await disableSelect(
      selectedIds.flatMap((selectedId) => {
        const node = options.find((item) => item.objectId === selectedId);
        return node
          ? [{ searchClassName: props.className, className, classField: key, objectId: selectedId, node }]
          : [];
      })
    );
  }
};

/**
 * 查询服务端是否已存在相同 Pointer 关系并禁用已被占用的节点。
 * @param {Array<{searchClassName: string, className: string, classField: string, objectId: string, node: Record<string, unknown>}>} items 待检查节点。
 * @returns {Promise<void>} 节点 disabled 状态更新完成后兑现。
 */
const disableSelect = async (items) => {
  for (const item of items) {
    const result = await isSelected(item.searchClassName, item.classField, {
      __type: "Pointer",
      className: item.className,
      objectId: item.objectId,
    });
    item.node.disabled = Boolean(result);
  }
};
</script>

<style lang="scss" scoped>
.entry {
  padding: 10px 12px;
  margin-bottom: 14px;
  color: var(--app-text);
  background: var(--app-surface-muted);
  border-radius: var(--app-radius);
  overflow-wrap: anywhere;
  line-height: 1.6;

  summary, label { cursor: pointer; }
  summary { color: var(--app-primary); padding: 4px 0; }
  article { padding: 8px 0; border-top: 1px solid var(--app-border); white-space: pre-wrap; }
  select { max-width: 100%; color: var(--app-ink); background: var(--app-surface); padding: 5px; }
  p { margin: 4px 0; }
}
.entry__top, .entry__options {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
}
.entry__top { justify-content: space-between; }
.entry__options { margin: 6px 0; }
.entry__review { max-height: 32vh; overflow: auto; }

.common-form-modal__header {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-right: 8px;
}

.common-form-modal__title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: move;
}

.common-form-modal__fullscreen-button {
  flex: 0 0 auto;
}

.common-form-modal__body {
  position: relative;
  width: var(--common-form-width, 100%);
  max-width: 100%;
  min-height: var(--common-form-min-height, 360px);
}

.common-form-modal--fullscreen .common-form-modal__body {
  width: 100%;
  min-height: 0;
}

.common-form-modal--fullscreen :deep(.el-dialog__body) {
  overflow: auto;
}

.common-form-modal__form {
  position: relative;
}

.common-form-modal__form--wide {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  column-gap: var(--app-space-lg);
  align-items: start;
}

.common-form-modal__control {
  width: 100%;
}

.common-form-modal__rich-text-item {
  min-width: 0;
  align-items: flex-start;
  grid-column: 1 / -1;
}

.common-form-modal__form :deep(.el-date-editor) {
  width: 100%;
  min-width: 0;
}

.form-option {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: normal;
}

@media (max-width: 900px) {
  .common-form-modal__form--wide {
    grid-template-columns: minmax(0, 1fr);
  }
  .common-form-modal__body {
    width: 100%;
    min-height: var(--common-form-min-height, 360px);
  }

  .common-form-modal__rich-text-item {
    position: relative;
    top: auto;
    left: auto;
    width: 100%;
  }
}

@media (max-width: 576px) {
  .common-form-modal__form :deep(.el-form-item) {
    display: block;
  }

  .common-form-modal__form :deep(.el-form-item__label) {
    width: 100% !important;
    justify-content: flex-start;
    padding-bottom: var(--app-space-xs);
  }
}
</style>
