<template>
  <el-dialog title="交接核对" :model-value="true" width="min(720px, 95vw)" top="5vh" append-to-body
    :close-on-click-modal="false" :show-close="!sending" :close-on-press-escape="!sending" @closed="closed">
    <section class="brief" :aria-busy="sending">
      <p>从本人全部未完成事项中勾选，最多 20 项。这里只生成本地文本，不转派任务或发送消息。</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-if="notice" role="status">{{ notice }}</p>
      <p role="status">共 {{ rows.length }} 项，跟进日或时段日晚于截止日的有 {{ riskCount }} 项。</p>
      <fieldset :disabled="sending || busy">
        <label><input v-model="lateOnly" type="checkbox" /> 只看晚于截止日的事项</label>
        <p>切换核对范围会清空勾选。调整截止日会退出本次选择。</p>
        <p v-if="!listed.length">当前范围没有待核对的事项。</p>
        <ul v-else tabindex="0" aria-label="交接候选">
          <li v-for="{ item, warnings } in listed" :key="item.id">
            <label><input v-model="chosen" type="checkbox" :value="item.id"
              :disabled="chosen.length >= 20 && !chosen.includes(item.id)" :aria-label="'交接 ' + item.title" />
              {{ item.title }} · {{ item.due ? "截止 " + item.due : "无截止日" }}
            </label>
            <div v-for="warning in warnings" :key="warning" class="brief__warning">{{ warning }}</div>
            <el-button v-if="warnings.length" size="small" :aria-label="'核对截止日 ' + item.title" @click="edit(item)">核对截止日</el-button>
          </li>
        </ul>
        <label><input v-model="details" type="checkbox" /> 包含下一步原文</label>
        <p>优先使用跟进的下一步，其次是首个未完成步骤。始终省略跟进原因、内部标识、页面和工时。标题和日期仍可能包含个人信息。</p>
        <label>简报预览（{{ selected.length }} 项）
          <textarea readonly rows="8" aria-label="简报预览" placeholder="先勾选需要交接的事项" :value="content" />
        </label>
      </fieldset>
      <el-button type="primary" :disabled="!content || busy" :loading="sending" @click="download">复验并下载简报</el-button>
    </section>
  </el-dialog>
</template>
<script setup>
import { computed, inject, onBeforeUnmount, ref, watch } from "vue";
import { ElMessageBox } from "element-plus";
import { taskList } from "@/service/desk";
import { briefText, lateActions } from "@/utils/brief.mjs";

const props = defineProps({ today: { type: String, required: true } });
const emit = defineEmits(["close", "edit"]);
const { state, sync, busy, error } = inject("desk");
const chosen = ref([]), lateOnly = ref(false), details = ref(false), sending = ref(false), notice = ref("");
const rows = computed(() => taskList(state.value?.tasks || [], props.today, "open").map(item => ({ item, warnings: lateActions(item) })));
const riskCount = computed(() => rows.value.filter(entry => entry.warnings.length).length);
const listed = computed(() => lateOnly.value ? rows.value.filter(entry => entry.warnings.length) : rows.value);
const selected = computed(() => listed.value.filter(entry => chosen.value.includes(entry.item.id)).map(entry => entry.item));
const content = computed(() => briefText(selected.value, props.today, details.value));
let alive = true;
onBeforeUnmount(() => { alive = false; });
watch([lateOnly, () => state.value?.revision], () => { chosen.value = []; details.value = false; notice.value = ""; });
watch([details, chosen], () => { if (!sending.value) notice.value = ""; });
/** @returns {void} 退出只销毁当前预览和选择。 */
function closed() { emit("close"); }
/** @param {object} item 可见事项。 @returns {void} 交给原有编辑窗口核对，未确认不修改记录。 */
function edit(item) { if (!busy.value && !sending.value) emit("edit", item); }
/** @returns {Promise<void>} 显式确认后复验版本和最终文本。数据变化、撤权、关闭或读取失败时停止导出。 */
async function download() {
  if (!content.value || sending.value || busy.value) return;
  sending.value = true;
  const snapshot = content.value, revision = state.value.revision;
  notice.value = "";
  try {
    try {
      await ElMessageBox.confirm("确认下载这 " + selected.value.length + " 项的个人交接简报？请核对预览和接收范围。", "核对交接内容",
        { confirmButtonText: "下载到本机", cancelButtonText: "取消" });
    } catch { return; }
    if (!alive || !await sync() || !alive) return;
    if (revision !== state.value?.revision || snapshot !== content.value) {
      notice.value = "清单已变化，请重新勾选并核对预览。";
      return;
    }
    const url = URL.createObjectURL(new Blob([snapshot], { type: "text/plain;charset=utf-8" }));
    try {
      const link = document.createElement("a");
      link.href = url;
      link.download = "交接简报-" + props.today + ".txt";
      link.click();
      notice.value = "已发起下载。没有发送消息。";
    } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
  } catch { notice.value = "无法生成交接简报，请重试。"; }
  finally { sending.value = false; }
}
</script>
<style scoped lang="scss">
.brief { max-height: 70dvh; overflow: auto; line-height: 1.6; padding: 4px; overflow-wrap: anywhere; color: var(--app-ink); }
fieldset { padding: 0; border: 0; min-width: 0; margin: 0; }
label { display: block; padding-block: 6px; cursor: pointer; }
ul { max-height: 26dvh; overflow: auto; list-style: none; margin: 8px 0; padding: 0; }
li { border-bottom: 1px solid var(--app-border-soft); padding: 6px 0; }
.brief__warning { font-weight: 600; }
p { margin: 6px 0; color: var(--app-muted); }
textarea { width: 100%; box-sizing: border-box; padding: 8px; background: var(--app-surface-muted); color: var(--app-ink);
  border: 1px solid var(--app-border); border-radius: var(--app-radius-sm); font: inherit; resize: vertical; }
:focus-visible { outline: 2px solid var(--el-color-primary); outline-offset: -1px; }
</style>
