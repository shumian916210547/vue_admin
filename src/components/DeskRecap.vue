<template>
  <el-dialog title="完工回顾" :model-value="true" width="min(650px, 95vw)" top="5vh" append-to-body @closed="emit('close')">
    <section class="recap">
      <p>按此设备的完成日期核对保留中的已办。重新打开或删除后不再统计，按当前截止日计算。</p>
      <div class="recap__range">
        <label>完成起日<input type="date" v-model="start" aria-label="完成起日"></label>
        <label>完成止日<input type="date" v-model="end" aria-label="完成止日"></label>
        <el-button @click="lastWeek">近七天</el-button>
      </div>
      <p v-if="!report" role="alert">请核对完整的完成日期范围。</p>
      <template v-else>
        <p role="status">期间完成 {{ report.rows.length }} 项，按期 {{ report.onTime }} 项，迟交 {{ report.late }} 项。
          <strong>按期率 {{ report.rate === null ? "暂无" : report.rate + "%" }}</strong>
        </p>
        <p>期间无截止日 {{ report.noDue }} 项，不参与按期率。另有 {{ report.unknown }} 项未留完成时间，无法计入任何区间。</p>
        <label><input type="checkbox" v-model="late">只核对迟交</label>
        <p v-if="!rows.length">没有符合条件的完工记录。</p>
        <ol>
          <li v-for="row in rows" :key="row.item.id">
            <strong>{{ row.item.title }}</strong> · {{ byId.get(row.item.page)?.name || "未关联" }}
            <div>{{ row.day }} 完成 · {{ row.item.due ? "截止 " + row.item.due : "无截止日" }}
              <span v-if="row.lag !== null"> · {{ row.lag > 0 ? "迟交 " + row.lag + " 天" : row.lag < 0 ? "提前 " + -row.lag + " 天" : "当天完成" }}</span>
            </div>
          </li>
        </ol>
      </template>
    </section>
  </el-dialog>
</template>

<script setup>
import { computed, inject, ref } from "vue";
import { shift } from "@/utils/schedule.mjs";
import { recap } from "@/utils/progress.mjs";

const props = defineProps({ today: { type: String, required: true } });
const emit = defineEmits(["close"]);
const { state, byId } = inject("desk");
const start = ref(shift(props.today, -6)), end = ref(props.today), late = ref(false);
const report = computed(() => recap(state.value?.tasks || [], start.value, end.value));
const rows = computed(() => report.value?.rows.filter(row => !late.value || row.lag > 0) || []);
/** @returns {void} 恢复近七个自然日及全部状态。 */
function lastWeek() { start.value = shift(props.today, -6); end.value = props.today; late.value = false; }
</script>

<style scoped lang="scss">
.recap {
  max-height: 70dvh; overflow: auto; padding: 4px; line-height: 1.6; overflow-wrap: anywhere;
  strong { color: var(--app-ink); }
  ol { padding-inline-start: 24px; }
  li { padding: 8px 0; border-top: 1px solid var(--app-border-soft); }
  label { min-width: 0; }
  input[type=date] { display: block; color: var(--app-ink); background: var(--app-surface); max-width: 100%; box-sizing: border-box; border: 1px solid var(--app-border); min-height: 36px; padding: 5px; }
}
.recap__range { display: flex; align-items: end; flex-wrap: wrap; gap: 8px; }
</style>
