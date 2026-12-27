<template>
  <section class="policy">
    <p>按字段标识与类型移交已保存的规则，不包含业务记录、账号或组织。允许值可能含内部信息，对外传递前请检查文件。</p>
    <div class="policy__tools">
      <el-button size="small" :disabled="busy || !current.rules.length" @click="download">导出规则包</el-button>
      <input type="file" accept=".json" aria-label="读取规则包" :disabled="busy" @change="read">
      <el-button size="small" :disabled="busy" @click="history">查看版本历史</el-button>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <p>当前版本 {{ current.revision }}。应用前务必核对差异，确认后将清空未保存的规则编辑。</p>
    <template v-if="file">
      <h3>字段对照</h3>
      <div class="policy__tools">
        <label v-for="(source, i) in file.fields" :key="i">{{ source.key }} · {{ source.type }}
          <select v-model="binding[i]" :aria-label="'对应' + source.key">
            <option value="">选择目标</option>
            <option v-for="col in columns.filter((c) => c.type === source.type)" :key="col.key" :value="col.key">{{ col.label }} · {{ col.key }}</option>
          </select>
        </label>
        <label>应用方式<select v-model="mode" aria-label="应用方式">
          <option value="overlay">叠加，同类规则采用来源值</option>
          <option value="replace">完整替换，移除未列出的规则</option>
        </select></label>
        <el-button size="small" :disabled="!valid" @click="preview()">比较规则包</el-button>
      </div>
      <p v-if="!valid">需为每个源字段选择同类型且不重复的目标字段。</p>
    </template>
    <template v-if="past">
      <p>最近 50 个版本。迁移前的版本缺少字段类型，只能查看。</p>
      <p v-if="!past.length">暂无版本记录。</p>
      <article v-for="record in past.slice((page-1)*5,page*5)" :key="record.revision">
        <strong>版本 {{ record.revision }} · {{ origins[record.source] }} {{ record.restored_from || "" }}</strong>
        <div>操作人 {{ record.actor || "未记录" }} · {{ new Date(record.changed_at).toLocaleString("zh-CN") }}</div>
        <details><summary>检查 {{ record.rules.length }} 条规则</summary>
          <p v-for="r in record.rules" :key="r.key + r.kind">{{ r.key }} · {{ names[r.kind] }} {{ r.value }}</p>
        </details>
        <el-button v-if="record.typed && record.revision !== current.revision" size="small"
          @click="preview(record.revision)">对比版本 {{ record.revision }}</el-button>
      </article>
      <el-pagination v-if="past.length > 5" v-model:current-page="page" size="small" :total="past.length" :page-size="5" :pager-count="5" layout="prev, pager, next" />
    </template>
    <section v-if="diff" class="policy__diff" aria-label="质量规则差异">
      <h3>版本 {{ current.revision }} → {{ version ? "恢复版本 " + version : "移交包" }}</h3>
      <article v-for="r in diff.changes" :key="r.key + r.kind">
        <strong>{{ actions[r.action] }}</strong> · {{ r.key }} · {{ names[r.kind] }} · {{ value(r.from) }} → {{ value(r.to) }}
      </article>
      <p v-if="!diff.changed">规则相同，无需应用。</p>
      <el-button v-else type="primary" size="small" @click="apply">{{ version ? "恢复为新版本" : "应用规则包" }}</el-button>
    </section>
    <p role="status" v-if="busy">正在核对版本…</p>
  </section>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { intakeRequest } from "@/service/base.service";
import { parsePolicy } from "@/utils/policy.mjs";

const props = defineProps({ query: Object, columns: Array, current: Object, choices: Array });
const emit = defineEmits(["saved", "lock"]);
const names = computed(() => Object.fromEntries(props.choices));
const origins = { editor: "手工保存", legacy: "迁移前", restore: "恢复自", import: "规则移交" };
const actions = { keep: "保留", remove: "删除", add: "新增", update: "修改" };
const past = ref(null), file = ref(null), error = ref(""), diff = ref(null), busy = ref(false);
const version = ref(0), page = ref(1), mode = ref("overlay"), binding = ref([]);
const valid = computed(() => binding.value.every(Boolean) && new Set(binding.value).size === binding.value.length);
watch([mode, binding], () => { diff.value = null; }, { deep: true });

/** @param {string|undefined} text 规则参数。 @returns {string} 区分无规则、无需参数和具体值。 */
function value(text) { return text === undefined ? "未设" : text || "启用"; }
/** @param {Function} job 异步读写。 @returns {Promise<void>} 串行化并通知父层锁定关闭和导航；失败给出重试提示。 */
async function run(job) {
  if (busy.value) return;
  error.value = "";
  busy.value = true;
  emit("lock", true);
  try { await job(); }
  catch (e) { error.value = !e.normalized || [400, 409].includes(e.status) ? e.message : "未能核对规则，请检查权限和服务版本后重试。"; }
  finally { emit("lock", false); busy.value = false; }
}
/** @returns {void} 只下载当前已保存的受控 JSON。 */
function download() {
  run(async () => {
    const result = await intakeRequest(props.query, "exportPolicy");
    const url = URL.createObjectURL(new Blob([JSON.stringify(result, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "质量规则.json";
    try { document.body.appendChild(link); link.click(); }
    finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
  });
}
/** @param {Event} event 单一文件输入。 @returns {void} 本地严格解码，未选择比较前不发内容。 */
function read(event) {
  const data = event.target.files?.[0];
  event.target.value = "";
  if (!data) return;
  run(async () => {
    file.value = past.value = diff.value = null;
    if (data.size > 32768 || !/\.json$/i.test(data.name)) throw new Error("请使用小于等于 32 KiB 的 JSON 规则包");
    let text;
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(await data.arrayBuffer()); }
    catch { throw new Error("请检查文件编码"); }
    file.value = parsePolicy(text);
    binding.value = file.value.fields.map((field) => props.columns.some((c) => c.key === field.key && c.type === field.type) ? field.key : "");
    mode.value = "overlay";
  });
}
/** @returns {void} 只读取本表版本；另一窗口已保存时不自动覆盖编辑。 */
function history() {
  run(async () => {
    file.value = diff.value = past.value = null;
    const result = await intakeRequest(props.query, "historyList");
    if (result.current.revision !== props.current.revision) throw new Error("当前规则已变化，请重新打开导入与质量");
    past.value = result.items;
    page.value = 1;
  });
}
/** @returns {object} 还原时只提供历史版本号，导入时提供已选字段对应关系。 */
function payload() {
  const revision = props.current.revision;
  return version.value ? { origin: "restore", version: version.value, mode: "replace", revision } :
    { origin: "import", file: file.value, binding: binding.value, mode: mode.value, revision };
}
/** @param {number} [from] 历史版本，留空时比较文件。 @returns {void} 只读差异，重算前作废旧预览。 */
function preview(from = 0) {
  run(async () => {
    version.value = from;
    diff.value = null;
    diff.value = await intakeRequest(props.query, "comparePolicy", payload());
  });
}
/** @returns {Promise<void>} 明确确认后按当前预览生成新版本，旧预检同步失效。 */
async function apply() {
  try {
    await ElMessageBox.confirm("按上述差异保存新版本？未保存的编辑会被清空，已有导入预检将失效。", "核对变更",
      { confirmButtonText: "保存新版本", cancelButtonText: "返回" });
  } catch { return; }
  run(async () => {
    const next = await intakeRequest(props.query, "applyPolicy", { ...payload(), fingerprint: diff.value.fingerprint });
    diff.value = past.value = file.value = null;
    emit("saved", next);
    ElMessage.success("规则已更新为版本 " + next.revision);
  });
}
</script>

<style scoped lang="scss">
.policy__tools { display: flex; flex-wrap: wrap; gap: 8px; align-items: end; }
.policy__tools :deep(.el-button) { margin-left: 0; }
.policy input, .policy label, .policy select { max-width: 100%; min-width: 0; }
.policy select { display: block; padding: 6px; background: var(--app-surface); color: var(--app-ink); border: 1px solid var(--app-border-soft); border-radius: 6px; }
.policy [role="alert"] { color: var(--el-color-danger); }
.policy article { margin-bottom: 10px; padding-bottom: 8px; border-bottom: 1px solid var(--app-border-soft); }
.policy summary { cursor: pointer; padding: 6px 0; }
.policy__diff { padding: 8px; border: 1px solid var(--app-border-soft); border-radius: 6px; }
</style>
