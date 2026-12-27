<template>
  <section v-if="eligible" class="coverage" :aria-label="title + '清单命中'">
    <el-button size="small" :disabled="busy || reading" :aria-label="title + '核对命中'" @click="read">
      {{ reading ? "核对中…" : result ? "重新核对命中" : "核对命中" }}
    </el-button>
    <p v-if="error" role="alert">本次核对未完成，请检查权限、清单和网络后重试。最多核对 500 条。</p>
    <template v-if="result">
      <p role="status">未命中 {{ missing }} 项 · 多条命中 {{ multiple }} 项</p>
      <p>核对于 {{ result.at }}，仅含已应用条件内的可见记录。未命中不能证明记录不存在。</p>
      <div class="coverage__actions">
        <label>显示
          <select v-model="mode" aria-label="命中情况">
            <option value="all">全部</option>
            <option value="missing">未命中</option>
            <option value="multiple">多条命中</option>
            <option value="single">唯一命中</option>
            <option value="matched">有命中</option>
          </select>
        </label>
        <el-button size="small" :disabled="!subset.length || busy" @click="adopt">把这组带入草稿</el-button>
      </div>
      <ol aria-label="按原清单顺序">
        <li v-for="row in subset" :key="row.index" :value="row.index">
          <span>{{ row.term }}</span> · {{ row.count }} 条</li>
      </ol>
      <p v-if="!subset.length">没有符合此类的清单项</p>
    </template>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { readCoverage } from "@/service/base.service";

const props = defineProps({ query: Object, field: String, title: String, busy: Boolean });
const emit = defineEmits(["subset"]);
const result = ref(null);
const error = ref(false);
const reading = ref(false);
const mode = ref("all");
let session;
const terms = computed(() => props.query.where[props.field]);
const eligible = computed(() => Array.isArray(terms.value) && terms.value.length > 0);
const missing = computed(() => result.value.rows.filter((row) => row.count === 0).length);
const multiple = computed(() => result.value.rows.filter((row) => row.count > 1).length);
const subset = computed(() => (result.value?.rows || []).filter(({ count }) => {
  if (mode.value === "missing") return count === 0;
  if (mode.value === "multiple") return count > 1;
  if (mode.value === "matched") return count > 0;
  if (mode.value === "single") return count === 1;
  return true;
}));
/** @returns {void} 使旧请求作废，释放计数和显示条件。 */
function clear() {
  session?.abort();
  session = null;
  result.value = null;
  reading.value = error.value = false;
  mode.value = "all";
}
watch([() => props.query, () => props.field, () => props.busy], clear, { flush: "sync" });
onBeforeUnmount(clear);
/** @returns {Promise<void>} 重新读取已提交清单，出错不复用旧结果，忽略取消及过期响应。 */
async function read() {
  if (!eligible.value || props.busy || reading.value) return;
  clear();
  const local = new AbortController();
  session = local;
  reading.value = true;
  const source = terms.value.slice();
  try {
    const data = await readCoverage(props.query, props.field, local.signal);
    if (session !== local) return;
    if (!Array.isArray(data?.counts) || data.counts.length !== source.length ||
        !Number.isFinite(Date.parse(data.checkedAt)) ||
        data.counts.some((count) => !Number.isSafeInteger(count) || count < 0 || count > 500) ||
        data.counts.reduce((total, count) => total + count, 0) > 500) throw new Error("核对返回不完整");
    result.value = {
      at: new Date(data.checkedAt).toLocaleString("zh-CN"),
      rows: source.map((term, index) => ({ term, index: index + 1, count: data.counts[index] })),
    };
  } catch {
    if (session === local) error.value = true;
  } finally {
    if (session === local) reading.value = false;
  }
}
/** @returns {void} 只带入选定组的原始文本，不带入任何行或计数，空组不清空筛选。 */
function adopt() {
  if (subset.value.length && !props.busy) emit("subset", subset.value.map((row) => row.term));
}
</script>

<style lang="scss" scoped>
.coverage {
  flex: 1 1 100%;
  min-width: 0;
  overflow-wrap: anywhere;
  padding-inline-start: 8px;
  border-inline-start: 2px solid var(--app-border);
  p { margin: 6px 0; }
  ol { padding-inline-start: 28px; margin-block: 6px; }
  span { white-space: pre-wrap; }
  select { padding: 5px; background: var(--app-surface); color: var(--app-ink); }
}
.coverage__actions { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
</style>
