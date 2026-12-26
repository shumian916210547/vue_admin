<template>
  <el-dialog :model-value="true" title="成员复核" width="min(740px, 94vw)" destroy-on-close @closed="emit('close')">
    <section class="member-review" :aria-busy="loading">
      <p>复核范围为{{ scopeName }}。统计随检索条件变化，同一成员可出现在多个分类。</p>
      <form class="member-review__search" @submit.prevent="applySearch">
        <el-select aria-label="复核检索项" v-model="searchBy" :disabled="loading">
          <el-option label="账号" value="username" />
          <el-option label="姓名" value="name" />
        </el-select>
        <el-input clearable maxlength="64" v-model="keyword" placeholder="输入复核关键词" :disabled="loading" />
        <el-button type="primary" native-type="submit" :loading="loading">检索</el-button>
        <el-button :disabled="loading" @click="reset">重置</el-button>
      </form>
      <el-alert v-if="error" type="error" :closable="false" :title="error" />
      <div v-if="summary" class="member-review__groups" role="group" aria-label="复核分类">
        <button
          v-for="group in groups" :key="group.id" type="button" :disabled="loading"
          :aria-pressed="group.id === category" @click="load(group.id, 1)"
        >
          {{ group.label }} <strong>{{ summary[group.id] }}</strong>
        </button>
      </div>
      <p role="status" v-if="loading">正在复核…</p>
      <template v-else-if="summary">
        <ul class="member-review__list app-scrollbar">
          <li v-for="member in rows" :key="member.objectId">
            <div><strong>{{ member.name || "未填姓名" }}</strong> · {{ member.username }}</div>
            <div class="member-review__tags">
              <el-tag v-if="member.disabled" type="info">已停用</el-tag>
              <el-tag v-if="member.delegate" type="warning">子管理员</el-tag>
              <el-tag v-if="!member.hasRole" type="danger">未设岗位</el-tag>
            </div>
          </li>
        </ul>
        <p v-if="!rows.length" role="status">此范围没有匹配的成员</p>
        <el-pagination
          small layout="prev, pager, next" :pager-count="5" :total="count" :current-page="page" :page-size="10"
          @current-change="load(category, $event)"
        />
      </template>
    </section>
  </el-dialog>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import { request } from "@/service/api-client";

const props = defineProps({
  organizationId: { type: String, default: "" },
  includeDescendants: { type: Boolean, default: true },
  scopeName: { type: String, required: true },
});
const emit = defineEmits(["close"]);
/** 分类与服务端白名单一一对应。未设岗位仅指没有 Role 指针。 */
const groups = [
  { id: "all", label: "全部" },
  { id: "disabled", label: "已停用" },
  { id: "delegates", label: "子管理员" },
  { id: "missingRole", label: "未设岗位" },
];
const keyword = ref("");
const searchBy = ref("username");
const category = ref("all");
const rows = ref([]);
const count = ref(0);
const page = ref(1);
const summary = ref(null);
const loading = ref(false);
const error = ref("");
const controller = new AbortController();
/** 仅提交检索时替换，避免编辑中的关键词改变翻页或分类含义。 */
let criteria = { keyword: "", searchBy: "username" };

/**
 * 获取当前组织和检索范围下的汇总及分页明细，读操作仅允许系统管理员执行。
 * @param {string} kind 必填，复核分类。
 * @param {number} target 必填，从 1 开始的页码。
 * @returns {Promise<void>} 更新结果，错误时清除过期计数，离页后忽略结果。
 */
async function load(kind, target) {
  if (loading.value || controller.signal.aborted) return;
  loading.value = true;
  error.value = "";
  try {
    const result = await request({
      method: "get", url: "/organization/member-review", signal: controller.signal,
      params: { ...criteria, category: kind, page: target, pageSize: 10, organizationId: props.organizationId, includeDescendants: props.includeDescendants },
    });
    if (controller.signal.aborted) return;
    if (!result?.summary || !Array.isArray(result.members) || result.category !== kind) throw new Error("无效的复核结果");
    category.value = kind;
    summary.value = result.summary;
    page.value = result.page;
    count.value = result.count;
    rows.value = result.members;
  } catch (cause) {
    if (controller.signal.aborted) return;
    summary.value = null;
    rows.value = [];
    error.value = cause.status === 404 ? "复核入口或组织不可用，请刷新组织并确认服务版本" : "复核失败，请核对权限后重新检索";
  } finally {
    loading.value = false;
  }
}

/** @returns {Promise<void>} 提交账号或姓名，重新计算分类并回到第一页，错误由 load 展示。 */
function applySearch() {
  criteria = { keyword: keyword.value.trim(), searchBy: searchBy.value };
  return load("all", 1);
}

/** @returns {Promise<void>} 清空检索，保留上层组织范围，重新请求首页。 */
function reset() {
  keyword.value = "";
  searchBy.value = "username";
  return applySearch();
}

onMounted(applySearch);
/** @returns {void} 离开弹窗后取消未完成的读取。 */
onBeforeUnmount(() => controller.abort());
</script>

<style scoped lang="scss">
.member-review {
  display: grid;
  gap: 14px;
  min-width: 0;
  p { margin: 0; line-height: 1.6; color: var(--app-muted); }
  &__search { display: grid; grid-template-columns: 96px minmax(0, 1fr) auto auto; gap: 8px; }
  &__search .el-button { margin: 0; }
  &__groups { display: grid; gap: 8px; grid-template-columns: repeat(4, minmax(0, 1fr)); }
  &__groups button {
    border-radius: var(--app-radius);
    background: var(--app-surface);
    border: 1px solid var(--app-border);
    padding: 10px 4px;
    cursor: pointer;
    color: var(--app-text);
    &[aria-pressed="true"] { background: var(--app-primary-soft); border-color: var(--app-primary); color: var(--app-primary); }
  }
  &__list { list-style: none; padding: 0; margin: 0; max-height: 40vh; overflow: auto; }
  li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; padding: 10px 0; border-bottom: 1px solid var(--app-border); gap: 6px; overflow-wrap: anywhere; }
  &__tags { display: flex; gap: 5px; flex-wrap: wrap; }
  @media (max-width: 600px) {
    &__groups, &__search { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
}
</style>
