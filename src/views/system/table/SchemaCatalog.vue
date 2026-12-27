<template>
  <el-button size="small" @click="launch">字段目录</el-button>
  <el-dialog v-model="visible" width="min(94vw, 850px)" top="6vh" title="企业字段目录" append-to-body destroy-on-close @close="forget">
    <section class="catalog" :aria-busy="busy">
      <div class="catalog__bar">
        <strong>已核实 {{ tables.length }} 张业务表 · {{ fields.length }} 个字段</strong>
        <el-button size="small" :disabled="busy" @click="load()">重新核对</el-button>
      </div>
      <p>按企业配置与物理结构的交集展示，不读业务值。系统字段及密码控件不列出。关联只含目录内的指针和关系。</p>
      <p v-if="warning" role="alert">{{ warning }}</p>
      <p v-if="skipped">有 {{ skipped }} 项配置缺失、重复或无法核实。请结合企业检查，不宜推断没有其他引用。</p>
      <p v-if="busy" role="status">正在核对，请稍候…</p>
      <template v-else-if="!warning && tables.length">
        <div class="catalog__bar">
          <label>核查方式<select v-model="mode">
            <option value="find">字段检索</option><option value="check">配置复核</option>
            <option value="compare">比较两表</option><option value="impact">被引用范围</option>
          </select></label>
          <label>{{ mode === "compare" ? "左表" : "业务表" }}
            <select v-model="owner">
              <option value="">{{ needsTable ? "请选择" : "所有业务表" }}</option>
              <option v-for="item in tables" :key="item.key" :value="item.key">{{ item.label }} · {{ item.key }}</option>
            </select>
          </label>
          <label v-if="mode === 'compare'">右表<select v-model="right">
            <option value="">请选择</option>
            <option v-for="item in tables" :key="item.key" :value="item.key" :disabled="item.key===owner">{{ item.label }} · {{ item.key }}</option>
          </select></label>
          <template v-if="!needsTable">
            <label>字段或表名<input v-model="keyword" type="search" maxlength="96" placeholder="编码或显示名"></label>
            <label>字段类型<select v-model="kind">
              <option value="">所有类型</option><option v-for="type in types" :key="type">{{ type }}</option>
            </select></label>
          </template>
        </div>
        <p v-if="mode === 'check'">以下为人工复核线索。隐藏查询、禁用必填等设置可能符合你的业务约定。</p>
        <p v-if="mode === 'impact'">从所选表反向查找引用它的字段。第一层为直接引用，后续层可能间接受影响，含循环引用。重命名和删除前请另查业务代码。</p>
        <p v-if="mode === 'compare'">按字段编码对齐，从左到右列出不同属性及缺项。不修改两张表。</p>
        <p v-if="needMore" role="status">{{ mode === "compare" ? "请选择两张不同的表" : "请选择要变更的业务表" }}</p>
        <template v-else>
          <div class="catalog__bar">
            <span role="status">共 {{ results.length }} 项 · 第 {{ page }} / {{ pages }} 页</span>
            <el-button size="small" :disabled="page===1" @click="page--">上一页</el-button>
            <el-button size="small" :disabled="page>=pages" @click="page++">下一页</el-button>
            <el-button v-if="mode==='find'" size="small" :disabled="!results.length" @click="download">下载匹配字典 JSON</el-button>
          </div>
          <p v-if="!results.length">{{ empty }}</p>
          <ul v-else class="catalog__items" tabindex="0" aria-label="核查结果">
            <li v-for="item in current" :key="(item.owner || '')+'.'+item.key">
              <template v-if="mode==='compare'">
                <strong>{{ item.key }}</strong> · {{ item.differences.join("、") }}
              </template>
              <template v-else-if="mode==='impact'">
                <strong>{{ item.owner }}.{{ item.key }} → {{ item.target }}</strong> · 第 {{ item.depth }} 层
              </template>
              <template v-else>
                <strong>{{ item.owner }}.{{ item.key }}</strong>
                <span>{{ item.label || "未命名" }} · {{ item.type }} {{ item.target || "" }}</span>
                <span>{{ item.listed ? "展示" : "隐藏" }} · {{ item.search ? "可查" : "不作筛选" }} · {{ item.required ? "必填" : "可选" }}{{ item.disabled ? " · 禁用" : "" }}</span>
                <span v-if="mode==='check'">{{ item.hints.join("、") }}</span>
              </template>
            </li>
          </ul>
        </template>
      </template>
      <p v-else-if="!warning">当前没有可核实的业务表。</p>
    </section>
  </el-dialog>
</template>
<script setup>
import { computed, ref, watch, onBeforeUnmount } from "vue";
import { request } from "@/service/api-client";
import { compareTables, incoming, indexFields } from "@/service/schemaCatalog";
const visible = ref(false), busy = ref(false), warning = ref(""), tables = ref([]), skipped = ref(0);
const mode = ref("find"), keyword = ref(""), owner = ref(""), right = ref(""), kind = ref(""), page = ref(1);
const fields = computed(() => indexFields(tables.value));
const types = computed(() => [...new Set(fields.value.map(f => f.type))].sort());
const needsTable = computed(() => ["impact","compare"].includes(mode.value));
const needMore = computed(() => needsTable.value && (!owner.value || (mode.value==="compare" && (!right.value || owner.value===right.value))));
const empty = computed(() => ({find:"没有匹配字段",check:"当前范围没有复核线索",impact:"目录中未发现引用",compare:"当前可核实字段未发现差异"})[mode.value]);
const results = computed(() => {
  if (needMore.value) return [];
  if (mode.value==="compare") return compareTables(tables.value.find(t => t.key===owner.value),tables.value.find(t => t.key===right.value));
  if (mode.value==="impact") return incoming(tables.value,owner.value);
  return fields.value.filter(f => (!owner.value || owner.value===f.owner) && (!kind.value || kind.value===f.type) &&
    f.text.includes(keyword.value.trim().toLowerCase()) && (mode.value!=="check" || f.hints.length));
});
const pages = computed(() => Math.max(1,Math.ceil(results.value.length/20)));
const current = computed(() => results.value.slice((page.value-1)*20,page.value*20));
watch([owner,right,mode,keyword,kind,tables],() => { page.value = 1; });
let epoch = 0;
/** @returns {void} 对话框关闭后清除目录及检索状态，迟到请求不能写回。 */
function forget() {
  epoch++;
  tables.value = [];
  owner.value = right.value = keyword.value = kind.value = warning.value = "";
  mode.value = "find";
  skipped.value = 0;
  busy.value = false;
}
onBeforeUnmount(forget);
/** @returns {Promise<object>} 服务端验证当前企业管理权限，无本地缓存。 */
async function inventory() {
  const result = await request({method:"POST",url:"/schema-catalog",data:{action:"inventory"}});
  if (!Array.isArray(result?.tables) || !Number.isInteger(result.skipped)) throw new Error("unsupported");
  return result;
}
/** @returns {void} 管理员主动打开时才读取目录。 */
function launch() { visible.value = true; load(); }
/** @returns {Promise<void>} 失败不保留旧结果。重查重置条件。 */
async function load() {
  if (busy.value) return;
  forget();
  const turn = epoch;
  busy.value = true;
  try {
    const data = await inventory();
    if (turn !== epoch) return;
    tables.value = data.tables;
    skipped.value = data.skipped;
  } catch (error) {
    if (turn === epoch) warning.value = error.code === "CATALOG_LIMIT" ? error.message : "无法读取字段目录，请核对权限、网络和服务版本。";
  } finally { if (turn === epoch) busy.value = false; }
}
/**
 * @returns {Promise<void>} 重新核对权限与结构后下载全部匹配的可见字段。只导出约定的配置属性，不含业务行与默认值。
 * 结构变化、撤权、关闭或网络失败时不生成文件。
 */
async function download() {
  if (busy.value || mode.value !== "find" || !results.value.length) return;
  const turn = epoch;
  const rows = results.value.map(({text,hints,...row}) => row);
  busy.value = true;
  try {
    const data = await inventory();
    if (turn !== epoch) return;
    if (skipped.value !== data.skipped || JSON.stringify(data.tables) !== JSON.stringify(tables.value)) {
      forget();
      warning.value = "目录已变化，请重新核对后再下载。";
      return;
    }
    const blob = new Blob([JSON.stringify({format:"field-dictionary-v1",fields:rows},null,2)],{type:"application/json"});
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    try { link.href = url; link.download = "字段字典.json"; link.click(); }
    finally { setTimeout(() => URL.revokeObjectURL(url),1000); }
  } catch {
    if (turn === epoch) { forget(); warning.value = "下载未完成，请重新核对目录和权限。"; }
  } finally { if (turn === epoch) busy.value = false; }
}
</script>
<style lang="scss" scoped>
.catalog { color: var(--app-ink); max-height: 68vh; overflow: auto; overflow-wrap: anywhere; line-height: 1.6; }
.catalog__bar { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 10px; }
.catalog__bar label { display: grid; min-width: 0; flex: 1 1 128px; }
.catalog__bar :deep(.el-button) { margin: 0; }
.catalog__bar select, .catalog__bar input {
  width: 100%; min-width: 0; padding: 7px; font: inherit; background: var(--app-surface);
  color: var(--app-ink); border: 1px solid var(--app-border); border-radius: var(--app-radius-xs);
}
.catalog__items { list-style: none; padding: 0; }
.catalog__items li { display: flex; gap: 4px 10px; flex-wrap: wrap; padding: 9px 0; border-top: 1px solid var(--app-border-soft); }
</style>
