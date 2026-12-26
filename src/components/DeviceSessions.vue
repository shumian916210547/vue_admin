<template>
  <section class="device-sessions" aria-labelledby="device-sessions-title" :aria-busy="busy">
    <header class="device-sessions__header">
      <h2 id="device-sessions-title">我的登录设备</h2>
      <el-button :disabled="busy" @click="refresh">刷新设备</el-button>
    </header>
    <p>同一设备可能有多次登录。退出后，该次登录从下一次请求起失效。</p>
    <el-alert v-if="error" type="error" :closable="false" :title="error" role="alert" />
    <p v-if="loading" role="status">正在读取设备…</p>
    <template v-else-if="sessions.length">
      <p v-if="hasMore" role="status">仅展示最近 50 次其他登录，退出后刷新可查看更早的设备。</p>
      <ul>
        <li v-for="session in sessions" :key="session.objectId" class="device-sessions__item">
          <div>
            <strong>{{ session.deviceInfo }}</strong>
            <el-tag v-if="session.current" type="success">当前登录</el-tag>
            <p>登录于 {{ formatTime(session.onlineAt) }}</p>
            <p>最近活动 {{ formatTime(session.lastSeenAt) }}</p>
            <p>预计到期 {{ formatTime(session.expiresAt) }}</p>
          </div>
          <el-button v-if="!session.current" type="danger" plain :disabled="busy" @click="revoke([session])">
            退出此登录
          </el-button>
        </li>
      </ul>
      <el-button v-if="others.length" type="danger" plain :disabled="busy" @click="revoke(others)">
        退出列表中的其他登录（{{ others.length }}）
      </el-button>
      <p v-else role="status">没有其他有效登录</p>
    </template>
  </section>
</template>

<script setup>
import { computed, onMounted, onBeforeUnmount, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { request } from "@/service/api-client";

const sessions = ref([]);
const hasMore = ref(false);
const loading = ref(false);
const confirming = ref(false);
const error = ref("");
let disposed = false;
const controller = new AbortController();
/** @returns {boolean} 加载、确认和提交阶段均阻止重复操作。 */
const busy = computed(() => loading.value || confirming.value);
/** @returns {object[]} 仅包含可被本次操作选中的其他登录。 */
const others = computed(() => sessions.value.filter((session) => !session.current));

/**
 * 按浏览器本地时区展示登录时间。
 * @param {string|null} iso 服务器返回的 ISO 时间或空值。
 * @returns {string} 中文时间或缺失提示，无副作用。
 */
function formatTime(iso) {
  return iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toLocaleString("zh-CN", { hour12: false }) : "暂无";
}

/**
 * 按本人会话拉取设备列表。错误不沿用旧身份数据，旧后端可继续使用基本信息页。
 * @returns {Promise<void>} 更新列表及提示，处理请求失败，离页后不提交响应。
 */
async function refresh() {
  if (disposed || loading.value) return;
  loading.value = true;
  sessions.value = [];
  error.value = "";
  try {
    const result = await request({ method: "get", url: "/account/sessions", signal: controller.signal });
    if (disposed) return;
    if (!Array.isArray(result?.sessions) || result.sessions.filter((item) => item.current === true).length !== 1) {
      throw new Error("无效的登录列表");
    }
    sessions.value = result.sessions;
    hasMore.value = result.hasMore;
  } catch (cause) {
    if (!disposed) error.value = cause.status === 404 ? "当前服务版本不支持登录设备管理" : "读取登录设备失败，请刷新重试";
  } finally {
    loading.value = false;
  }
}

/**
 * 只提交确认时列出的记录，避免等待确认期间新登录的设备被连带撤销。
 * @param {Array<{objectId:string,deviceInfo:string,current:boolean,onlineAt:string}>} selected 必填，其他登录快照。
 * @returns {Promise<void>} 取消无写入，成功或失败均刷新实际状态，服务端负责身份和 CSRF 验证。
 */
async function revoke(selected) {
  if (busy.value || !selected.length || selected.some((item) => item.current)) return;
  confirming.value = true;
  const objectIds = selected.map((item) => item.objectId);
  const description = selected.length === 1
    ? `${selected[0].deviceInfo}（${formatTime(selected[0].onlineAt)}）`
    : `列表中的 ${selected.length} 次其他登录`;
  try {
    try {
      await ElMessageBox.confirm(`确认退出${description}？当前登录将保留。`, "确认退出设备", {
        type: "warning", confirmButtonText: "确认退出", cancelButtonText: "取消",
      });
    } catch {
      return;
    }
    if (disposed) return;
    try {
      const result = await request({ method: "post", url: "/account/sessions/revoke", data: { objectIds } });
      if (!disposed) ElMessage.success(`已退出 ${result.revokedCount} 次登录`);
    } catch {
      if (!disposed) ElMessage.error("未能确认全部退出，请核对刷新后的设备列表");
    }
    await refresh();
  } finally {
    confirming.value = false;
  }
}

onMounted(refresh);
/** @returns {void} 离开时中止只读请求，避免打断已确认的写操作。 */
onBeforeUnmount(() => {
  disposed = true;
  controller.abort();
});
</script>

<style scoped lang="scss">
.device-sessions {
  color: var(--app-text);
  overflow-wrap: anywhere;
  h2 { margin: 0; font-size: 16px; color: var(--app-ink); }
  p { margin: 6px 0; line-height: 1.6; }
  ul { padding: 0; list-style: none; }
  strong { color: var(--app-ink); margin-right: 8px; }
  &__header, &__item { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  &__item { border-top: 1px solid var(--app-border); padding: 12px 0; }
}
</style>
