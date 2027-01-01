<template>
  <details class="prepare">
    <summary>批量整理草稿</summary>
    <p>仅处理已映射、未暂缓的行。先核对每处变化，应用到草稿后还需重新预检。</p>
    <div>
      <label>整理方式
        <select v-model="mode" aria-label="整理方式">
          <option value="carry">向下补齐合并单元格</option>
          <option value="map">对照表转码</option>
          <option value="split">按分隔符分列</option>
          <option value="join">拼接两列</option>
          <option value="pad">定长编码补零</option>
          <option value="ascii">全角英文、数字和标点转半角</option>
          <option value="percent">百分数转小数</option>
          <option value="negative">括号负数还原</option>
          <option value="date">统一年月日</option>
          <option value="grouped">去除英文千分位</option>
          <option value="repeat">暂缓重复行</option>
        </select>
      </label>
      <label v-if="mode !== 'repeat'">整理源列
        <select v-model="column" aria-label="整理源列">
          <option v-for="i in eligible" :key="i" :value="i">{{ headers[i] }}</option>
        </select>
      </label>
      <label v-if="mode === 'pad'">编码宽度<input v-model.number="width" type="number" min="2" max="64" step="1" aria-label="编码宽度" /></label>
      <template v-if="mode === 'join'">
        <label>连接符<input v-model="separator" maxlength="8" aria-label="连接符" placeholder="留空直接拼接" /></label>
        <label>附加来源
          <select v-model="other" aria-label="附加来源">
            <option v-for="i in fields.filter(i => i !== column)" :key="i" :value="i">{{ headers[i] }}</option>
          </select>
        </label>
      </template>
      <template v-if="mode === 'split'">
        <label>分隔符<input v-model="delimiter" aria-label="分隔符" maxlength="8"></label>
        <label>后半段写到
          <select v-model="other" aria-label="分列目标">
            <option v-for="i in fields.filter((i) => i !== column)" :key="i" :value="i">{{ headers[i] }}</option>
          </select>
        </label>
      </template>
    </div>
    <label v-if="mode === 'map'">对照表（无表头，每行原值、制表符、目标值）
      <textarea v-model="source" aria-label="对照表" rows="3" maxlength="8192" />
    </label>
    <p>{{ tips[mode] }}</p>
    <p v-if="!eligible.length || plan.error" role="alert">{{ !eligible.length ? "没有已映射的对应类型字段" : plan.error }}</p>
    <template v-else>
      <p v-if="plan.warnings.length" role="status">未处理，请核对原数据行 {{ plan.warnings.join("、") }}</p>
      <p v-if="!plan.edits.length">没有可应用的改动。</p>
      <details v-if="candidates.length > 1">
        <summary>选择应用行（{{ candidates.length - skipped.length }}/{{ candidates.length }}）</summary>
        <p>默认全选，勾选要跳过的行。切换方案或修改草稿后重新全选。分列始终整行应用。</p>
        <div>
          <label v-for="i in candidates" :key="i" class="prepare__skip">
            <input type="checkbox" :value="i" v-model="skipped" />跳过原数据行 {{ rows[i].line }}
          </label>
        </div>
      </details>
      <ul v-if="selected.length" aria-label="拟整理明细">
        <li v-for="edit in selected" :key="edit.index + '/' + edit.column">
          第 {{ rows[edit.index].line }} 条 ·
          <template v-if="edit.held">与第 {{ edit.first }} 条重复，暂缓本条</template>
          <template v-else>{{ headers[edit.column] }}　{{ JSON.stringify(edit.before) }} → {{ JSON.stringify(edit.value) }}</template>
        </li>
      </ul>
      <el-button :disabled="!selected.length" size="small" @click="emit('apply', selected)">应用整理（{{ selected.length }} {{ mode === "repeat" ? "行" : "格" }}）</el-button>
    </template>
  </details>
</template>
<script setup>
import { computed, ref, watch } from "vue";
import { prepare } from "@/utils/prepare.mjs";

const props = defineProps({ headers: Array, fields: Array, rows: Array, types: Array });
const emit = defineEmits(["apply"]);
const mode = ref("carry"), column = ref(null), source = ref(""), other = ref(null), delimiter = ref("/");
const width = ref(6), separator = ref("-"), skipped = ref([]);
const tips = {
  join: "把两列按原文拼接到整理源列。附加列保留，两格都需有值。请留意重复应用会再次拼接。",
  pad: "仅对纯数字文本在左侧补零。已有前导零保留，超宽或含空白的值不改。请在列检查中核对重码。",
  ascii: "仅转换常见全角 ASCII 和全角空格。保留中文、圈号、罗马数字及其他字符。",
  percent: "例如 12.5% 转为 0.125。只处理带 % 的数值，不猜测无符号数据的单位。",
  negative: "将会计格式 (123.45) 还原为 -123.45。货币符号、分组逗号和双重符号需人工核对。",
  carry: "用上一有效值补空白。遇到暂缓行或整行空白即停止传递。",
  map: "区分大小写和空格。一次按原值匹配，未列出的非空值留给人工核对。",
  split: "仅处理分隔符出现一次、两段非空且目标格为空的行。前半段保留在原列。",
  grouped: "仅接受逗号每三位、点号作小数点的格式。若源表用逗号表示小数，请勿应用。",
  date: "仅识别年在前的年月日，例如 20260108、2026/1/8 或 2026年1月8日。预检按 UTC 零时处理。",
  repeat: "仅比较所有已映射格的原文。保留第一次出现的行，忽略列差异不参与判定，不删除源行。",
};
const requiredType = { date: "Date", grouped: "Number", negative: "Number", percent: "Number", pad: "String", join: "String" };
const eligible = computed(() => props.fields.filter(i => !requiredType[mode.value] || props.types[i] === requiredType[mode.value]));
watch(eligible, (fields) => { column.value = fields[0]; other.value = null; }, { immediate: true });
watch(column, () => { other.value = null; });
const plan = computed(() => prepare(props.rows, props.fields, {
  mode: mode.value, column: column.value, source: source.value, other: other.value, width: width.value,
  delimiter: mode.value === "join" ? separator.value : delimiter.value,
}));
const candidates = computed(() => [...new Set(plan.value.edits.map(edit => edit.index))]);
watch(plan, () => { skipped.value = []; });
const selected = computed(() => plan.value.edits.filter(edit => !skipped.value.includes(edit.index)));
</script>
<style scoped lang="scss">
.prepare { overflow-wrap: anywhere; line-height: 1.5; }
summary { cursor: pointer; padding-block: 8px; }
div { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit,minmax(min(160px,100%),1fr)); }
label { display: grid; min-width: 0; gap: 5px; }
.prepare__skip { display: flex; align-items: center; }
select, input, textarea { min-width: 0; max-width: 100%; padding: 6px; background: var(--app-surface); color: inherit; border: 1px solid var(--app-border); border-radius: 4px; font: inherit; }
ul { max-height: 180px; overflow: auto; padding-left: 20px; white-space: pre-wrap; }
p { margin-block: 8px; }
</style>
