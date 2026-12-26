<template>
  <el-dialog
    :model-value="true" append-to-body width="min(760px, 94vw)" title="岗位变更预览"
    destroy-on-close @closed="emit('close')"
  >
    <section class="position-preview" :aria-busy="loading">
      <p>仅对比岗位管理中的配置。预览不会保存，实际访问还受组织范围、账号状态和服务端授权限制。</p>
      <el-alert v-if="failure" :title="failure" type="error" :closable="false" />
      <p v-if="loading" role="status">正在加载预览…</p>
      <template v-else-if="result">
        <h3>{{ result.name }}<span v-if="result.proposedName !== result.name"> → {{ result.proposedName }}</span></h3>
        <p v-if="!result.changes.length">页面和按钮权限没有变化</p>
        <ul v-else class="app-scrollbar" aria-label="权限差异">
          <li v-for="change in result.changes" :key="change.routeId">
            <strong>{{ actions[change.kind] }} · {{ change.module }} / {{ change.name }}</strong>
            <p v-if="change.added.length">增加 {{ labelsFor(change.added) }}</p>
            <p v-if="change.removed.length">移除 {{ labelsFor(change.removed) }}</p>
          </li>
        </ul>
        <h3>关联成员 {{ result.total }} 人，其中停用 {{ result.disabled }} 人</h3>
        <ul v-if="result.members.length" class="app-scrollbar" aria-label="岗位关联成员">
          <li v-for="person in result.members" :key="person.objectId">
            {{ person.name || "未填姓名" }} · {{ person.username }}
            <el-tag v-if="person.disabled" type="info">已停用</el-tag>
          </li>
        </ul>
        <el-pagination
          v-if="result.total > result.pageSize" small layout="prev, pager, next" :pager-count="5"
          :current-page="result.page" :page-size="result.pageSize" :total="result.total" @current-change="load"
        />
      </template>
    </section>
    <template #footer>
      <el-button size="small" :loading="loading" @click="load(1)">重新核对</el-button>
      <el-button size="small" type="primary" @click="emit('close')">返回编辑</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from "vue";
import { previewPosition } from "@/service/position.service";

const props = defineProps({
  positionId: { type: String, required: true },
  draft: { type: Object, required: true },
  labels: { type: Object, required: true },
});
const emit = defineEmits(["close"]);
const actions = { add: "新增页面", remove: "移除页面", update: "调整按钮" };
const loading = ref(false);
const failure = ref("");
const result = ref(null);
const controller = new AbortController();

/**
 * 用与授权树相同的文字展示按钮，未知代码保留原值供管理员核对。
 * @param {string[]} codes 后端白名单内的权限代码。
 * @returns {string} 预览文本，无状态副作用。
 */
function labelsFor(codes) {
  return codes.map((code) => props.labels[code] || code).join("、");
}

/**
 * 根据打开时的编辑草稿查询预览。页面和成员只从本企业管理员接口取得。
 * @param {number} page 从 1 开始的成员页码。
 * @returns {Promise<void>} 请求失败时清除旧预览并提示，弹窗关闭后不再提交响应。
 */
async function load(page) {
  if (loading.value || controller.signal.aborted) return;
  loading.value = true;
  failure.value = "";
  try {
    const data = await previewPosition(props.positionId, { ...props.draft, page }, controller.signal);
    if (!Array.isArray(data?.members) || !Array.isArray(data?.changes)) throw new Error("无效预览");
    if (!controller.signal.aborted) result.value = data;
  } catch (error) {
    if (controller.signal.aborted) return;
    result.value = null;
    failure.value = error.status === 404 ? "岗位或预览服务不可用，请刷新岗位并核对版本。" : "预览失败，请核对岗位、权限和页面配置。";
  } finally {
    loading.value = false;
  }
}

/** @returns {Promise<void>} 打开弹窗时首次读取。 */
onMounted(() => load(1));
/** @returns {void} 关闭弹窗时取消在途预览。 */
onBeforeUnmount(() => controller.abort());
</script>

<style scoped lang="scss">
.position-preview {
  display: grid;
  gap: 12px;
  overflow-wrap: anywhere;
  line-height: 1.55;
  h3, p, ul { margin: 0; }
  h3 { font-size: 15px; color: var(--app-text); }
  ul { list-style: none; padding: 0; max-height: 25vh; overflow: auto; }
  li { padding: 8px 0; border-bottom: 1px solid var(--app-border); }
  p { color: var(--app-muted); }
}
</style>
