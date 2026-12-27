<template>
  <section class="uncertain" aria-label="核对新增">
    <div role="alert"><strong>新增结果未确认</strong>　记录可能已经保存。请保留输入，先核对再决定是否重提。</div>
    <template v-if="option">
      <div class="actions">
        <select v-model="key" aria-label="核对字段" :disabled="busy" @change="clear">
          <option v-for="item in attempt.options" :key="item.key" :value="item.key">{{ item.label }}</option>
        </select>
        <el-button size="small" :loading="busy" @click="verify">核对列表</el-button>
      </div>
      <div>按提交时的「{{ option.value }}」精确查找，沿用原筛选和当前权限。匹配数不能证明此次写入或全库唯一。</div>
      <div role="status">
        <strong v-if="issue">{{ issue }}</strong>
        <template v-else-if="result">
          <strong>当前范围匹配 {{ result.count }} 条</strong>
          <div v-if="result.times.length">匹配记录更新时间（最多五条）</div>
          <time v-for="(stamp,index) in result.times" :key="index" :datetime="stamp">{{ new Date(stamp).toLocaleString() }}</time>
        </template>
      </div>
    </template>
    <div v-else>原筛选下没有适用的可见文本检索列，请在其他窗口核对业务列表。</div>
    <label><input v-model="allow" type="checkbox" :disabled="busy" @change="emit('allow', allow)" />我已另行核对，明白再次提交可能重复</label>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from "vue";
import { checkInsert } from "@/service/base.service";

const props = defineProps({ attempt: { type: Object, required: true } });
const emit = defineEmits(["allow"]);
const key = ref(props.attempt.options[0]?.key);
const option = computed(() => props.attempt.options.find(item => item.key === key.value));
const result = ref(null);
const issue = ref("");
const busy = ref(false);
const allow = ref(false);
let controller;
onBeforeUnmount(() => controller?.abort());

/** @returns {void} 清空旧字段的核对结果与放行选择，不修改表单和已提交快照。 */
function clear() {
  result.value = null;
  issue.value = "";
  allow.value = false;
  emit("allow", false);
}

/** @returns {Promise<void>} 仅发起授权列表读取，读取失败允许重查，不记录历史也不自动重发新增。 */
async function verify() {
  if (busy.value || !option.value) return;
  clear();
  busy.value = true;
  controller = new AbortController();
  try {
    result.value = await checkInsert(props.attempt.query, key.value, option.value.value, controller.signal);
  } catch {
    if (!controller.signal.aborted) issue.value = "核对未完成，请重查或在其他窗口核对。";
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped lang="scss">
.uncertain {
  margin-block-end: 8px;
  max-height: 26vh;
  padding: 8px;
  overflow: auto;
  text-align: left;
  overflow-wrap: anywhere;
  color: var(--el-text-color-primary);
  border-inline-start: 3px solid var(--el-color-warning);
  background: var(--el-fill-color-light);
  font-size: var(--el-font-size-small);
  line-height: 1.6;
  .actions { display: flex; flex-wrap: wrap; gap: 6px; margin-block: 4px; }
  select { max-width: 100%; color: inherit; background: var(--el-bg-color); }
  time, label { display: block; }
}
</style>
