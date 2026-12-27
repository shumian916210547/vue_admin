<template>
  <section class="device-sessions" aria-labelledby="device-sessions-title" :aria-busy="busy">
    <header class="device-sessions__header">
      <h2 id="device-sessions-title">我的登录设备</h2>
      <el-button :disabled="busy" @click="refresh(1)">刷新设备</el-button>
    </header>
    <p>同一设备可能有多次登录。退出后，该次登录从下一次请求起失效。</p>
    <div class="device-sessions__tools" v-if="extended">
      <label>其他登录范围
        <select :value="scope" :disabled="busy" aria-label="其他登录范围" @change="refresh(1, $event.target.value)">
          <option value="active">全部有效登录</option>
          <option value="idle">至少七天未活动</option>
          <option value="expiring">一天内预计到期</option>
          <option value="revoked">退出记录</option>
        </select>
      </label>
      <p>服务端核对时间 {{ formatTime(checkedAt) }}。最近活动会改变顺序和预计到期时间。退出记录只含明确撤销的登录。</p>
    </div>
    <el-alert v-if="error" type="error" :closable="false" :title="error" role="alert" />
    <p v-if="loading" role="status">正在读取设备…</p>
    <template v-else-if="sessions.length">
      <div v-if="extended && (page > 1 || hasMore)" class="device-sessions__tools">
        <el-button :disabled="busy || page === 1" @click="refresh(page - 1)">上一页登录</el-button>
        <span role="status">第 {{ page }} 页</span>
        <el-button :disabled="busy || !hasMore || page === 200" @click="refresh(page + 1)">下一页登录</el-button>
        <p v-if="page === 200 && hasMore">已达可查上限，请缩小范围。</p>
      </div>
      <div v-if="extended && others.length" class="device-sessions__tools">
        <el-button :disabled="busy || !chosen.length" @click="revoke(chosen)">退出选中登录（{{ chosen.length }}）</el-button>
        <span>只处理本页勾选的登录。切换范围、翻页和刷新会取消选择。</span>
      </div>
      <p v-if="hasMore && !extended" role="status">仅展示最近 50 次其他登录，退出后刷新可查看更早的设备。</p>
      <ul>
        <li v-for="session in sessions" :key="session.objectId" class="device-sessions__item">
          <div>
            <label v-if="extended && !session.current && !session.revokedAt">
              <input v-model="picked" type="checkbox" :disabled="busy" :value="session.objectId">
              选择 {{ session.deviceInfo }} · {{ formatTime(session.onlineAt) }}
            </label>
            <strong v-else>{{ session.deviceInfo }}</strong>
            <el-tag v-if="session.current" type="success">当前登录</el-tag>
            <p>登录于 {{ formatTime(session.onlineAt) }}</p>
            <p>最近活动 {{ formatTime(session.lastSeenAt) }}</p>
            <p v-if="session.revokedAt">已退出 {{ formatTime(session.revokedAt) }} · {{ session.reason }}</p>
            <p v-else>预计到期 {{ formatTime(session.expiresAt) }}</p>
          </div>
          <el-button v-if="!session.current && !session.revokedAt" type="danger" plain :disabled="busy" @click="revoke([session])">
            退出此登录
          </el-button>
        </li>
      </ul>
      <el-button v-if="others.length && !picked.length" type="danger" plain :disabled="busy" @click="revoke(others)">
        退出列表中的其他登录（{{ others.length }}）
      </el-button>
      <p v-if="sessions.length === 1" role="status">{{ scope === "active" && page === 1 ? "没有其他有效登录" : "本页没有匹配记录" }}</p>
    </template>
  </section>
</template>

<script setup>
import { computed, onMounted, onBeforeUnmount, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { request } from "@/service/api-client";

const sessions = ref([]);
const hasMore = ref(false);
const extended = ref(false), checkedAt = ref("");
const scope = ref("active"), page = ref(1), picked = ref([]);
const loading = ref(false);
const confirming = ref(false);
const error = ref("");
let disposed = false;
const controller = new AbortController();
/** @returns {boolean} 加载、确认和提交阶段均阻止重复操作。 */
const busy = computed(() => loading.value || confirming.value);
/** @returns {object[]} 仅包含可被本次操作选中的其他登录。 */
const others = computed(() => sessions.value.filter((session) => !session.current && !session.revokedAt));
const chosen = computed(() => others.value.filter((session) => picked.value.includes(session.objectId)));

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
 * @param {number} [target] 要读取的页码，默认回到第一页。 @param {string} [range] 本人登录范围。
 * @returns {Promise<void>} 更新列表及提示，处理请求失败，离页后不提交响应。
 */
async function refresh(target = 1, range = scope.value) {
  if (disposed || loading.value) return;
  loading.value = true;
  sessions.value = [];
  picked.value = [];
  checkedAt.value = "";
  error.value = "";
  try {
    const result = await request({ method: "get", url: "/account/sessions", params: { page: target, scope: range }, signal: controller.signal });
    if (disposed) return;
    if (!Array.isArray(result?.sessions) || result.sessions.filter((item) => item.current === true).length !== 1) {
      throw new Error("无效的登录列表");
    }
    extended.value = result.scope !== undefined;
    if ((extended.value && (result.page !== target || result.scope !== range)) ||
        (!extended.value && (target !== 1 || range !== "active")) ||
        result.sessions.some((row) => !row.current && !!row.revokedAt !== (range === "revoked"))) {
      scope.value = "active";
      throw new Error("设备范围已改变");
    }
    scope.value = range;
    page.value = target;
    checkedAt.value = result.checkedAt;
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
  const details = selected.length > 1 ? "\n" + selected.map((row) => row.deviceInfo + " · " + formatTime(row.onlineAt)).join("\n") : "";
  try {
    try {
      await ElMessageBox.confirm(`确认退出${description}？当前登录将保留。${details}`, "确认退出设备", {
        customClass: "session-review", type: "warning", confirmButtonText: "确认退出", cancelButtonText: "取消",
      });
    } catch {
      return;
    }
    if (disposed) return;
    try {
      const result = await request({ method: "post", url: "/account/sessions/revoke", data: { objectIds, activity: extended.value ? selected.map((item) => item.lastSeenAt) : undefined } });
      if (!disposed) ElMessage.success(`已退出 ${result.revokedCount} 次登录`);
    } catch (cause) {
      if (!disposed) ElMessage.error(cause.status === 409 ? "所选登录活动已变化，未退出，请重新核对" : "未能确认全部退出，请核对刷新后的设备列表");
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
  label { display: grid; gap: 6px; max-width: 100%; }
  input[type=checkbox] { height: 18px; width: 18px; }
  select { background: var(--app-surface); color: var(--app-ink); border-radius: var(--app-radius-sm); padding: 8px; border: 1px solid var(--app-border); }
  &__tools { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 10px 0; }
  &__tools .el-button { margin: 0; }
  &__header, &__item { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  &__item { border-top: 1px solid var(--app-border); padding: 12px 0; }
}
:global(.session-review .el-message-box__message) { max-height: 50dvh; overflow: auto; white-space: pre-line; overflow-wrap: anywhere; }
</style>
