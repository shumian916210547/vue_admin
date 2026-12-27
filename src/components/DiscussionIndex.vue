<template>
  <section class="digest" aria-label="本页讨论摘要">
    <p>仅含本页有有效留言的记录，按讨论最近变动排序。已读由本人标记，讨论版本变化后重新提醒。</p>
    <label>关注范围
      <select v-model="filter" aria-label="讨论范围" @change="page = 1">
        <option v-for="option in options" :key="option.key" :value="option.key">{{ option.label }} · {{ entries.filter(option.test).length }}</option>
      </select>
    </label>
    <p role="status">匹配 {{ matches.length }} 条讨论</p>
    <article v-for="entry in segment" :key="entry.rowId">
      <strong>{{ describe(rows.get(entry.rowId)) }}</strong>
      <p>{{ entry.closed ? "已结清" : "待结清" }} · {{ entry.read ? "已读" : "未读" }} · {{ entry.count }} 条留言 · {{ time(entry.at) }}</p>
      <p v-if="entry.replied">有回复给我</p>
      <p v-if="entry.stale">原行更新后尚无新留言</p>
      <el-button size="small" @click="emit('open',entry.rowId)">进入讨论</el-button>
    </article>
    <div class="digest__bar" v-if="matches.length > 6">
      <el-button size="small" :disabled="page === 1" @click="page--">上段讨论</el-button>
      第 {{ page }} 段
      <el-button size="small" :disabled="page*6 >= matches.length" @click="page++">下段讨论</el-button>
    </div>
  </section>
</template>
<script setup>
import { computed, ref } from "vue";

const props = defineProps({ entries: Array, records: Array, describe: Function, time: Function });
/** open 的参数为通过本次可见行校验的 ID，父组件再查正文。 */
const emit = defineEmits(["open"]);
const rows = computed(() => new Map(props.records.map((row) => [row.objectId, row])));
const filter = ref("all"), page = ref(1);
/** test 只读取已授权的讨论摘要，按用途筛查，不代表实际负责人或业务状态。 */
const options = [
  { key: "all", label: "全部", test: () => true },
  { key: "unread", label: "未读", test: (entry) => !entry.read },
  { key: "open", label: "待结清", test: (entry) => !entry.closed },
  { key: "replies", label: "回复我的", test: (entry) => entry.replied },
  { key: "joined", label: "我参与的", test: (entry) => entry.joined },
  { key: "stale", label: "原行变更后待跟进", test: (entry) => entry.stale && !entry.closed },
];
const matches = computed(() => props.entries.filter((entry) => rows.value.has(entry.rowId))
  .filter(options.find((item) => item.key === filter.value).test));
const segment = computed(() => matches.value.slice((page.value - 1) * 6, page.value * 6));
</script>
<style lang="scss" scoped>
.digest, .digest article { display: grid; gap: 8px; min-width: 0; overflow-wrap: anywhere; }
.digest article { padding: 12px; border: 1px solid var(--app-border); border-radius: var(--app-radius); }
.digest select { width: 100%; padding: 7px; background: var(--app-surface); color: var(--app-ink); border: 1px solid var(--app-border); }
.digest p { margin: 0; }
.digest__bar { display: flex; flex-wrap: wrap; gap: 10px; }
</style>
