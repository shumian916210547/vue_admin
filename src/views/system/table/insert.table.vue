<template>
  <el-dialog
    v-model="visible"
    title="新增数据表"
    width="min(800px, 95vw)"
    top="5vh"
    :close-on-click-modal="false"
    :close-on-press-escape="!saving" :show-close="!saving"
    destroy-on-close
  >
    <section class="draft__start" aria-label="起步模板">
      <strong>从模板开始</strong>
      <el-button v-for="item in starters" :key="item.key" size="small" @click="applyStarter(item)">{{ item.name }}</el-button>
      <el-button size="small" :disabled="!undo" @click="restore">撤销替换</el-button>
    </section>
    <el-form
      ref="form1"
      :model="tableState"
      label-position="left"
      label-width="120px"
      size="small"
      autocomplete="off"
    >
      <el-form-item
        label="表格名称"
        prop="className"
        :rules="[{ required: true, message: '请输入表格名称', trigger: 'blur' }]"
      >
        <el-input
          v-model="tableState.className"
          size="small"
          clearable
          placeholder="请输入表格名称"
        />
      </el-form-item>

      <el-form-item
        label="表格别名"
        prop="nickName"
        :rules="[{ required: true, message: '请输入表格别名', trigger: 'blur' }]"
      >
        <el-input
          v-model="tableState.nickName"
          size="small"
          clearable
          placeholder="请输入表格别名"
        />
      </el-form-item>

      <el-form-item label="生成路由" prop="generate">
        <el-switch
          v-model="tableState.generate"
          size="small"
          active-text="是"
          inactive-text="否"
        />
      </el-form-item>

      <el-form-item label="组织范围管理" prop="organizationScoped">
        <el-switch
          v-model="tableState.organizationScoped"
          size="small"
          active-text="启用"
          inactive-text="关闭"
        />
        <p class="schema-insert-form__help">
          启用后自动添加“所属组织”字段，并按组织树与成员管理范围隔离业务数据。
        </p>
      </el-form-item>
    </el-form>

    <section class="draft" aria-label="字段草稿">
      <div class="draft__bar">
        <el-button size="small" :aria-expanded="compose" @click="compose = !compose">组合与整理</el-button>
        <strong>业务字段 · {{ tableState.fields.length }}/32</strong>
        <el-button size="small" :disabled="tableState.fields.length >= 32" @click="tableState.fields.push(draftField())">添加一行</el-button>
        <el-button size="small" @click="tools = !tools" :aria-expanded="tools">导入与复用</el-button>
        <el-button v-if="tableState.fields.length" size="small" @click="download">下载草稿</el-button>
      </div>
      <DraftWorkbench v-if="compose" :fields="tableState.fields" :choices="choices" @commit="replace" />
      <div v-if="tools" class="draft__tools">
        <p>只导入字段结构，替换当前业务字段，可撤销。不会复制记录、关联、默认值或权限。</p>
        <div class="draft__bar">
          <el-select v-model="source" placeholder="从已有表复制标量字段" filterable class="draft__source">
            <el-option v-for="item in choices" :key="item.className" :label="item.nickName || item.className" :value="item.className" />
          </el-select>
          <el-button size="small" :disabled="!source" @click="clone">复制结构</el-button>
        </div>
        <label>载入本地草稿 <input type="file" accept=".json" @change="readFile" /></label>
        <el-input v-model="paste" type="textarea" :rows="3" maxlength="8000" aria-label="粘贴字段"
          placeholder="从电子表格粘贴三列，以制表符分隔。每行依次为标识、中文名、文本/数字/日期/是非。请勿粘贴业务数据。" />
        <el-button size="small" :disabled="!paste.trim()" @click="importRows">导入字段</el-button>
      </div>
      <p v-if="!tableState.fields.length">可先建空表，再逐个添加字段。也可以在此一次配置，确认前不会写入。</p>
      <article :data-draft-index="i" v-for="(item, i) in tableState.fields" :key="i" class="draft__field">
        <el-input v-model.trim="item.key" maxlength="48" :aria-label="`字段标识${i + 1}`" placeholder="英文标识" />
        <el-input v-model="item.label" maxlength="36" :aria-label="`字段名称${i + 1}`" placeholder="中文名称" />
        <el-select v-model="item.type" :aria-label="`字段类型${i + 1}`">
          <el-option v-for="(info, type) in scalarTypes" :key="type" :label="info.title" :value="type" />
        </el-select>
        <div class="draft__bar">
          <el-checkbox v-model="item.show">展示</el-checkbox>
          <el-checkbox v-model="item.search">筛选</el-checkbox>
          <el-button text type="danger" :aria-label="`移除草稿字段${i + 1}`" @click="tableState.fields.splice(i, 1)">移除</el-button>
        </div>
      </article>
      <section v-if="tableState.fields.length" aria-label="列表预览" class="draft__sample">
        <strong>列表预览 · 模拟值</strong>
        <p>可筛选 {{ filterLabels || "无" }}</p>
        <div class="draft__scroll">
          <table>
            <thead><tr><th v-for="(column, i) in visibleFields" :key="i">{{ column.label || column.key }}</th></tr></thead>
            <tbody><tr><td v-for="(column, i) in visibleFields" :key="i">{{ scalarTypes[column.type].example }}</td></tr></tbody>
          </table>
        </div>
      </section>
      <p v-if="message" ref="feedback" tabindex="-1" role="alert">{{ message }}</p>
      <div v-else-if="inspection" ref="feedback" tabindex="-1" class="draft__summary" aria-live="polite">
        <strong>{{ inspection.issues.length ? "请修正草稿" : "预检通过" }} · {{ inspection.visible }} 个展示列 · {{ inspection.filters }} 个筛选项</strong>
        <p v-for="issue in inspection.issues" :key="issue" role="alert">{{ issue }}</p>
        <div class="draft__bar" v-if="inspection.targets?.length">
          <button v-for="spot in inspection.targets" :key="spot.row + spot.part" type="button" @click="locate(spot)">
            定位第 {{ spot.row }} 行{{ spot.part === "key" ? "标识" : "名称" }}
          </button>
        </div>
        <p v-for="note in inspection.warnings" :key="note">{{ note }}</p>
      </div>
    </section>
    <template #footer>
      <el-button size="small" :disabled="saving" @click="visible = false">取消</el-button>
      <el-button size="small" :loading="checking" :disabled="saving" @click="inspect">预检草稿</el-button>
      <el-button size="small" type="primary" :loading="saving" :disabled="!ready || checking" @click="handleOk">确认</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import DraftWorkbench from "@/views/system/table/DraftWorkbench.vue";
import { ElNotification } from "element-plus";
import { request } from "@/service/api-client";
import { starters, scalarTypes, draftField, readBlueprint, cloneColumns, parseColumns } from "@/utils/schemaDraft";
import { computed, nextTick, reactive, ref, watch } from "vue";

const emit = defineEmits(["update:modelValue", "onSubmit"]);
const props = defineProps({
  tables: { type: Array, required: true },
  saving: Boolean,
  modelValue: {
    type: Boolean,
    default: false,
  },
});

const visible = ref(props.modelValue);
const form1 = ref();
const tableState = reactive({
  className: "",
  nickName: "",
  fields: [],
  generate: false,
  organizationScoped: true,
});

const tools = ref(false);
const compose = ref(false);
// 对话框关闭、重开、另选文件或编辑时废弃旧操作，防止异步结果污染本次输入。
let generation = 0;
let fileRead = 0;
/** @param {{row:number,part:string}} spot 服务端检查定位，仅允许本弹窗中的两个文本框。@returns {void} 将焦点移到问题位置。 */
function locate(spot) {
  if (!Number.isInteger(spot.row) || spot.row < 1 || spot.row > tableState.fields.length) return;
  const field = feedback.value?.closest(".draft")?.querySelector(`[data-draft-index="${spot.row - 1}"]`);
  field?.querySelectorAll("input")[spot.part === "key" ? 0 : 1]?.focus();
}
const undo = ref(null);
const paste = ref("");
const source = ref("");
const message = ref("");
const checking = ref(false);
const feedback = ref(null);
const inspection = ref(null);
const choices = computed(() => props.tables.filter((item) => !["Module", "Route", "Role", "Schema", "Permission", "Organization", "Company", "_User", "AllotPermission"].includes(item.className)));
const visibleFields = computed(() => tableState.fields.filter((item) => item.show));
const filterLabels = computed(() => tableState.fields.filter((item) => item.search).map((item) => item.label || item.key).join("、"));
const ready = computed(() => !tableState.fields.length || (inspection.value && !inspection.value.issues.length));
/** 用户修改任意配置后必须重新预检，不能使用旧结果提交。 */
watch(tableState, () => { fileRead++; inspection.value = null; message.value = ""; }, { deep: true, flush: "sync" });

/** @param {object} next 部分草稿。 @returns {void} 保留单步撤销副本，替换内存字段，无数据库操作。 */
function replace(next) {
  undo.value = JSON.parse(JSON.stringify(tableState));
  Object.assign(tableState, next);
  tools.value = false;
  source.value = paste.value = message.value = "";
}

/** @param {object} item 内置模板。 @returns {void} 应用预设，组织开关保留用户选择。 */
function applyStarter(item) {
  replace({ className: item.key, nickName: item.name, generate: true, fields: item.fields.map((field) => ({ ...field })) });
}

/** @returns {void} 恢复上一次模板或批量导入前的表单，无外部影响。 */
function restore() {
  if (undo.value) Object.assign(tableState, undo.value);
  undo.value = null;
}

/** @returns {void} 从已授权的字段元数据复制标量结构，空模板保留原输入。 */
function clone() {
  try { replace({ fields: cloneColumns(choices.value.find((item) => item.className === source.value)?.fields || []) }); }
  catch (error) { message.value = error.message; }
}

/** @returns {void} 从粘贴区解析并替换字段。无效行显示位置，不部分修改。 */
function importRows() {
  try { replace({ fields: parseColumns(paste.value) }); }
  catch (error) { message.value = error.message; }
}

/** @param {Event} event 本地文件选择事件。 @returns {Promise<void>} 限制 32 KiB 和版本，仅在内存中载入，不上传。 */
async function readFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  event.target.value = "";
  const ticket = ++fileRead;
  if (file.size > 32768) { message.value = "文件不能超过 32 KiB"; return; }
  try {
    const text = await file.text();
    if (ticket !== fileRead) return;
    replace({ fields: readBlueprint(text) });
  }
  catch { if (ticket === fileRead) message.value = "字段草稿格式无效，请选择本系统导出的 JSON 文件"; }
}

/** @returns {void} 导出不含表名、租户、连接信息或业务数据的字段草稿，在下载后释放资源。 */
function download() {
  const json = JSON.stringify({ format: "admin-fields-v1", fields: tableState.fields }, null, 2);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  link.download = "admin-fields.json";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/** @returns {Promise<void>} 向受保护 BFF 发送草稿摘要。旧响应不覆盖新编辑，失败保留所有输入。 */
async function inspect() {
  if (checking.value) return;
  const instance = generation;
  const snapshot = JSON.stringify(tableState);
  checking.value = true;
  message.value = "";
  inspection.value = null;
  try {
    const result = await request({ method: "post", url: "/schema/preflight", data: JSON.parse(snapshot), timeout: 8000 });
    if (instance !== generation) return;
    if (!Array.isArray(result?.issues)) throw new Error("请先升级后端以支持草稿检查");
    if (snapshot === JSON.stringify(tableState)) inspection.value = result;
    else message.value = "草稿已变更，请重新预检";
  } catch (error) {
    if (instance !== generation) return;
    message.value = error.status === 404 ? "当前 API 仅支持普通空表，请升级后端" : error.message || "预检失败，请重试";
  } finally {
    if (instance === generation) {
      checking.value = false;
      await nextTick();
      feedback.value?.focus({ preventScroll: true });
      feedback.value?.scrollIntoView({ block: "nearest" });
    }
  }
}

/**
 * 将新建数据表表单恢复为面向企业业务数据的安全默认值。
 * @returns {void} 原地重置响应式表单状态，不触发网络请求。
 */
const resetTableState = () => {
  generation++;
  fileRead++;
  undo.value = inspection.value = null;
  checking.value = tools.value = compose.value = false;
  paste.value = source.value = message.value = "";
  tableState.className = "";
  tableState.nickName = "";
  tableState.fields = [];
  tableState.generate = false;
  tableState.organizationScoped = true;
};

/**
 * 校验新建数据表配置并提交给父级 Schema 管理页。
 * @returns {Promise<void>} 校验成功时触发 onSubmit；失败时保留弹窗和字段提示。
 */
const handleOk = async () => {
  try {
    if (props.saving || !ready.value || checking.value) return;
    await form1.value.validate();
    emit("onSubmit", JSON.parse(JSON.stringify(tableState)));
  } catch {
    ElNotification.warning({
      title: "数据表配置未完成",
      message: "请填写表名和显示名称后再创建。",
    });
  }
};

/**
 * 将父组件的 v-model 状态同步到 Element Plus Dialog。
 * @param {boolean} nextVisible 父组件传入的最新弹窗状态。
 * @returns {void} 更新本地可见状态；关闭时清理表单。
 */
watch(
  () => props.modelValue,
  (nextVisible) => {
    visible.value = nextVisible;
    if (!nextVisible) {
      resetTableState();
      form1.value?.resetFields?.();
    }
  },
  { immediate: true }
);

watch(visible, (nextVisible) => {
  if (nextVisible !== props.modelValue) emit("update:modelValue", nextVisible);
});
</script>

<style lang="scss" scoped>
.schema-insert-form__help {
  width: 100%;
  margin: 6px 0 0;
  color: var(--app-muted);
  font-size: 12px;
  line-height: 1.6;
  white-space: normal;
  overflow-wrap: anywhere;
}

.draft__start, .draft__bar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.draft__start { margin-bottom: 16px; }
.draft, .draft__tools { display: grid; gap: 10px; min-width: 0; grid-template-columns: minmax(0, 1fr); }
.draft p { line-height: 1.6; color: var(--app-muted); margin: 4px 0; overflow-wrap: anywhere; }
.draft [role="alert"] { color: var(--el-color-danger); }
.draft__field { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 100px auto; gap: 6px; padding-block: 8px; border-bottom: 1px solid var(--app-border-soft); }
.draft__field :deep(.el-checkbox) { margin-right: 0; }
.draft__tools, .draft__sample, .draft__summary { border: 1px solid var(--app-border-soft); border-radius: var(--app-radius); padding: 12px; min-width: 0; }
.draft__source, .draft input { max-width: 100%; width: 225px; }
.draft__scroll { overflow-x: auto; }
.draft table { width: 100%; text-align: left; border-collapse: collapse; }
.draft th, .draft td { min-width: 100px; padding: 8px; border: 1px solid var(--app-border-soft); }
.draft__start, .draft__bar { :deep(.el-button + .el-button) { margin-left: 0; } }
@media (max-width: 710px) {
  .draft__field { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .draft__field .draft__bar { grid-column: 1 / -1; }
}
</style>
