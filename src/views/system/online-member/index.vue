<template>
  <section class="online-member-page management-page list-page" :aria-busy="loading">
    <div class="list-page__top">
      <header class="management-page__heading">
        <div>
          <span class="management-page__eyebrow">在线成员运维</span>
          <h1>在线成员</h1>
          <p>查看当前企业的有效管理端会话；强制下线会撤销该成员的全部会话，冻结会同时阻止新登录。</p>
        </div>
        <el-button size="small" v-auth="['permission:query', permissions]" :loading="loading" :disabled="!!acting" @click="reloadOnlineMembers">
          <template #icon><el-icon><Refresh /></el-icon></template>
          刷新列表
        </el-button>
      </header>

      <el-alert
        v-if="loadError"
        class="management-page__alert"
        type="error"
        show-icon
        :title="loadError"
      >请确认当前账号为系统管理员，并检查服务端会话配置是否已完成迁移。</el-alert>
    </div>

    <div class="list-page__middle online-member-page__middle">
      <el-card class="online-member-page__card">
      <template #header>
        <div class="management-page__card-header">
          <span class="management-page__card-title"><el-icon><UserFilled /></el-icon> 在线会话</span>
          <el-tag v-if="snapshot" size="small" type="primary">{{ snapshot.size }} 人 · {{ snapshot.entries.length }} 个会话</el-tag>
        </div>
      </template>
      <div v-if="snapshot" class="roster">
        <div class="roster__filters">
          <input v-model="filters.term" type="search" maxlength="100" aria-label="检索在线成员" placeholder="姓名、账号或电话" />
          <select v-model="filters.device" aria-label="登录设备">
            <option value="">全部设备类型</option>
            <option v-for="item in snapshot.devices" :key="item" :value="item">{{ item }}</option>
          </select>
          <select v-model="filters.mode" aria-label="会话状态">
            <option value="all">全部会话</option>
            <option value="multi">同一成员多会话</option>
            <option value="idle">至少一小时未活动</option>
            <option value="expires">一小时内到期</option>
            <option value="own">本人账号</option>
          </select>
          <el-button size="small" @click="resetFilters">重置筛选</el-button>
        </div>
        <p class="online-member-page__tip">截至 {{ formatDateTime(snapshot.at) }} · 设备类型来自请求分类。活动可能延长到期时间，请刷新确认。</p>
        <p v-if="selected.length">限同一成员，最多 20 个。切换筛选会保留已选会话，刷新列表会清空。</p>
        <p v-if="snapshot.limited" role="alert">记录已达显示上限，统计和筛选仅含本次返回的会话。</p>
        <p v-if="filters.user" role="status">仅查看已选成员 <el-button size="small" @click="leaveFocus">返回筛选</el-button></p>
        <div v-if="selected.length" class="roster__nav" role="status">
          <span>已选 {{ selected.length }} 个会话，当前页外 {{ outside }} 个</span>
          <el-button size="small" :disabled="!!acting" @click="selected = []">清除选择</el-button>
          <el-button size="small" type="danger" :disabled="!!acting" @click="confirming = true">核对选定会话</el-button>
        </div>
        <nav aria-label="在线会话分页" class="roster__nav">
          <span role="status">{{ matches.length }} 个匹配 · 第 {{ current }} / {{ pages }} 页</span>
          <el-button size="small" :disabled="current <= 1" @click="jump(-1)">上一页</el-button>
          <el-button size="small" :disabled="current >= pages" @click="jump(1)">下一页</el-button>
        </nav>
        <div ref="viewport" class="roster__list" tabindex="0" role="region" aria-label="会话明细">
          <article v-for="row in visible" :key="row.objectId">
            <div class="online-member-page__member">
              <label v-if="snapshot.selection && !row.own" v-auth="['permission:forceLogout', permissions]">
                <input type="checkbox" v-model="selected" :value="row.objectId" :disabled="cannotSelect(row)" />
                选择此会话
              </label>
              <strong>{{ row.name || row.username }}</strong>
              <span>{{ row.username }} {{ row.own ? "· 本人账号" : "" }}</span>
              <span>{{ row.phone || "未登记电话" }}</span>
              <el-button v-if="!filters.user" size="small" @click="showAccount(row.userId)">查看此人全部 {{ row.instances }} 个会话</el-button>
            </div>
            <div>
              <strong>{{ row.deviceInfo }}</strong>
              <p>上线 {{ formatDateTime(row.onlineAt) }} · {{ formatOnlineDuration(row.onlineAt, currentTime) }}</p>
              <p>活动 {{ formatDateTime(row.lastSeenAt) }} {{ row.idle ? "· 至少一小时未活动" : "" }}</p>
              <p>到期 {{ formatDateTime(row.expiresAt) }} {{ row.expiring ? "· 一小时内" : "" }}</p>
            </div>
            <div class="online-member-page__actions">
              <el-popconfirm
                :title="`将撤销 ${row.name}（${row.username}）的全部会话，包括不在本次筛选中的会话。确认继续？`"
                confirm-button-text="确认下线"
                cancel-button-text="取消"
                @confirm="handleForceLogout(row)"
              >
                <template #reference>
                  <el-button size="small" v-auth="['permission:forceLogout', permissions]" type="danger" link :disabled="!!acting">强制下线</el-button>
                </template>
              </el-popconfirm>
              <el-button size="small" v-auth="['permission:freeze', permissions]" type="primary" link :disabled="!!acting" @click="openFreezeModal(row)">冻结账号</el-button>
            </div>
          </article>
          <el-empty v-if="!matches.length" :description="snapshot.entries.length ? '没有符合条件的会话' : '当前没有在线成员'" />
        </div>
      </div>
      <p v-else-if="loading" role="status">正在读取会话…</p>
      </el-card>
    </div>

    <el-dialog v-model="confirming" title="核对选定会话" width="min(500px,94vw)"
      :show-close="!acting" :close-on-click-modal="false" :close-on-press-escape="!acting">
      <div v-if="chosen.length" class="roster__review">
        <strong>{{ chosen[0].name }}（{{ chosen[0].username }}）</strong>
        <p>撤销 {{ chosen.length }} 个，保留已载入的其他 {{ chosen[0].instances - chosen.length }} 个会话。不会冻结账号。</p>
        <ol tabindex="0" aria-label="全部已选">
          <li v-for="row in chosen" :key="row.objectId">
            {{ row.deviceInfo }} · 上线 {{ formatDateTime(row.onlineAt) }} · 最近活动 {{ formatDateTime(row.lastSeenAt) }}
            <el-button size="small" :disabled="!!acting" @click="removeItem(row)">移出</el-button>
          </li>
        </ol>
      </div>
      <template #footer>
        <el-button size="small" :disabled="!!acting" @click="confirming = false">返回选择</el-button>
        <el-button size="small" type="danger" :loading="!!acting" :disabled="chosen.length !== selected.length || !chosen.length" @click="submitSelection">只撤销已选</el-button>
      </template>
    </el-dialog>
    <el-dialog
      v-model="freezeModal.visible" :show-close="!acting" :close-on-click-modal="false" :close-on-press-escape="!acting"
      title="冻结账号" width="min(480px,94vw)"
      @close="closeFreezeModal"
    >
      <el-form size="small" ref="freezeFormRef" :model="freezeForm" :rules="freezeRules" label-position="top">
        <el-form-item label="目标成员">
          <el-input size="small" v-model="freezeForm.memberLabel" disabled placeholder="当前目标成员" />
        </el-form-item>
        <el-form-item label="常用时长" prop="preset">
          <el-select size="small" v-model="freezeForm.preset" placeholder="请选择常用冻结时长" @change="handleFreezePresetChange">
            <el-option v-for="option in freezePresets" :key="option.value" :value="option.value" :label="option.label" />
            <el-option value="custom" label="自定义时长" />
          </el-select>
        </el-form-item>
        <label v-if="snapshot?.selection" class="roster__deadline">
          <input v-model="atTime" type="checkbox" />按恢复时刻冻结
        </label>
        <el-form-item v-if="atTime" label="恢复时间（当前设备时区）">
          <input v-model="deadline" type="datetime-local" aria-label="恢复时间" />
          <p class="form-item-help">未来一分钟到三十天。确认时刻 {{ untilISO || "未确定" }}</p>
        </el-form-item>
        <el-form-item v-else label="冻结时长" prop="durationMinutes">
          <el-input-number
            size="small"
            v-model="freezeForm.durationMinutes"
            placeholder="请输入冻结分钟数"
            :min="1"
            :max="43200"
            :precision="0"
            class="online-member-page__duration-input"
          ><template #suffix>分钟</template></el-input-number>
          <p class="form-item-help">单位为分钟，范围 1 至 43200 分钟（30 天）。</p>
        </el-form-item>
        <el-alert type="warning" show-icon title="冻结后，该成员现有会话会立即失效，冻结截止前无法重新登录。" />
      </el-form>
      <template #footer>
        <el-button size="small" @click="closeFreezeModal" :disabled="!!acting">取消</el-button>
        <el-button size="small" type="primary" :loading="freezeModal.submitting" :disabled="atTime && !untilISO" @click="submitFreeze">确认冻结</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup>
import { Refresh, UserFilled } from "@element-plus/icons-vue";
import { ElNotification } from "element-plus";
import { roster, focusRoster } from "@/utils/roster.mjs";
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";

import { Mixins } from "@/mixins";
import {
  forceLogoutOnlineMember,
  revokeSelected,
  freezeOnlineMember,
  getOnlineMemberSessions,
} from "@/service/online-member.service";

const snapshot = ref(null);
const viewport = ref(null);
const current = ref(1);
const pageSize = 15;
const selected = ref([]);
const confirming = ref(false);
const atTime = ref(false);
const deadline = ref("");
/** @returns {string} 严格回读本地分钟，夏令时跳过的时刻不可提交，展示准确的 UTC 目标。 */
const untilISO = computed(() => {
  const date = new Date(deadline.value);
  if (!Number.isFinite(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16) === deadline.value ? date.toISOString() : "";
});
const filters = reactive({ term: "", mode: "all", device: "", user: "" });
const matches = computed(() => focusRoster(snapshot.value?.entries || [], filters));
const pages = computed(() => Math.max(1, Math.ceil(matches.value.length / pageSize)));
const visible = computed(() => matches.value.slice((current.value - 1) * pageSize, current.value * pageSize));
let previous;
let active;
let disposed = false;
const acting = ref("");
const chosen = computed(() => {
  const ids = new Set(selected.value);
  return (snapshot.value?.entries || []).filter((row) => ids.has(row.objectId));
});
const outside = computed(() => selected.value.length - visible.value.filter((row) => selected.value.includes(row.objectId)).length);
/** @param {object} row 当前会话行。@returns {boolean} 同一批只能选择同一成员的二十项，允许取消已有选择。 */
function cannotSelect(row) {
  return !!acting.value || (!!selected.value.length && chosen.value[0]?.userId !== row.userId) ||
    (selected.value.length >= 20 && !selected.value.includes(row.objectId));
}
/** @param {object} row 复核中的会话。@returns {void} 只移出本次选择，不请求服务端。 */
function removeItem(row) {
  selected.value = selected.value.filter((id) => id !== row.objectId);
  if (!selected.value.length) confirming.value = false;
}
/** @returns {Promise<void>} 提交已核对的明确清单。结果未知也只重新读取，不自动重发或替换为账号操作。 */
async function submitSelection() {
  const rows = chosen.value;
  if (acting.value || !rows.length || selected.value.length !== rows.length) return;
  acting.value = rows[0].userId;
  try {
    const result = await revokeSelected(rows[0].userId, rows);
    if (result?.revokedCount !== rows.length) throw new Error();
    if (!disposed) ElNotification.success({ title: "在线成员", message: `已撤销选定的 ${rows.length} 个会话` });
  } catch (error) {
    if (!disposed) ElNotification.warning({ title: "请核对会话", message: error?.code === "ACTIVITY_CHANGED"
      ? "会话活动已变化，本次未撤销，请重新选择" : "撤销未确认，请核对列表后再操作" });
  } finally {
    confirming.value = false;
    await reloadOnlineMembers();
    acting.value = "";
  }
}
/** @returns {void} 清空本页输入和账号聚焦，不发送请求。 */
function resetFilters() {
  previous = null;
  Object.assign(filters, { term: "", mode: "all", device: "", user: "" });
  current.value = 1;
}
/** @param {string} id 来自本次授权快照的账号。 @returns {void} 暂存交集再查看该成员全部已加载设备。 */
function showAccount(id) {
  previous = { ...filters, page: current.value };
  Object.assign(filters, { term: "", mode: "all", device: "", user: id });
}
/** @returns {void} 返回原筛选与仍有效的页码。 */
function leaveFocus() {
  if (!previous) return resetFilters();
  const { page, ...query } = previous;
  Object.assign(filters, query);
  current.value = Math.min(page, pages.value);
  previous = null;
}
/** @param {number} offset 移动一页。 @returns {void} 回到明细顶部。 */
function jump(offset) {
  current.value = Math.max(1, Math.min(current.value + offset, pages.value));
  viewport.value?.scrollTo(0, 0);
}
/** @returns {void} 编辑条件后从第一页开始。 */
watch(filters, () => { current.value = 1; viewport.value?.scrollTo(0, 0); }, { flush: "sync" });

/** 冻结弹窗中可直接选择的常用时长，value 单位为分钟。 */
const freezePresets = [
  { value: 15, label: "15 分钟" },
  { value: 60, label: "1 小时" },
  { value: 240, label: "4 小时" },
  { value: 1_440, label: "24 小时" },
  { value: 10_080, label: "7 天" },
];

const permissions = ref([]);
const loading = ref(false);
const loadError = ref("");
const currentTime = ref(new Date());
const freezeFormRef = ref();
const freezeModal = reactive({ visible: false, submitting: false });
const freezeForm = reactive({
  userId: "",
  memberLabel: "",
  preset: 60,
  durationMinutes: 60,
});
const freezeRules = {
  durationMinutes: [
    { required: true, message: "请输入冻结时长", trigger: "change" },
    { type: "number", min: 1, max: 43_200, message: "冻结时长必须在 1 至 43200 分钟之间", trigger: "change" },
  ],
};
const { queryPermission } = Mixins();
let clockTimer;
const formatter = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit",
});

/**
 * 将服务端 ISO 时间格式化为中文短日期时间。
 * @param {string | number | null | undefined} value 服务端时间或毫秒。
 * @returns {string} 可读时间；无效值返回“暂无记录”。
 */
const formatDateTime = (value) => {
  if (!value) return "暂无记录";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "暂无记录";
  return formatter.format(date);
};

/**
 * 根据会话首次上线时间计算当前在线时长。
 * @param {string | null | undefined} onlineAt 会话创建时间 ISO 字符串。
 * @param {Date} now 当前时间，用于周期性刷新显示。
 * @returns {string} 例如“2 小时 10 分钟”；无效时间返回“--”。
 */
const formatOnlineDuration = (onlineAt, now) => {
  const started = new Date(onlineAt || "");
  if (Number.isNaN(started.getTime())) return "--";
  const totalMinutes = Math.max(Math.floor((now.getTime() - started.getTime()) / 60_000), 0);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (!hours) return `${Math.max(minutes, 1)} 分钟`;
  return `${hours} 小时${minutes ? ` ${minutes} 分钟` : ""}`;
};

/**
 * 加载在线成员列表并保留服务端返回的脱敏 DTO。
 * @returns {Promise<void>} 请求完成后更新表格或错误提示；不会把会话凭据写入前端状态。
 */
const reloadOnlineMembers = async () => {
  if (disposed) return;
  active?.abort();
  const ticket = new AbortController();
  active = ticket;
  selected.value = [];
  confirming.value = false;
  snapshot.value = null;
  current.value = 1;
  loading.value = true;
  loadError.value = "";
  try {
    const result = await getOnlineMemberSessions(ticket.signal);
    if (active !== ticket) return;
    snapshot.value = roster(result);
    currentTime.value = new Date();
  } catch (error) {
    if (active !== ticket) return;
    loadError.value = error?.message || "在线成员列表加载失败，请稍后重试。";
  } finally {
    if (active === ticket) loading.value = false;
  }
};

/**
 * 打开冻结弹窗并回填目标成员；不会立即修改服务端账号状态。
 * @param {{userId: string, name?: string, username?: string}} record 在线会话行数据。
 * @returns {void} 更新冻结表单并显示弹窗。
 */
const openFreezeModal = (record) => {
  atTime.value = false;
  deadline.value = "";
  Object.assign(freezeForm, {
    userId: record.userId,
    memberLabel: `${record.name || "未命名成员"}（${record.username || "无账号"}）`,
    preset: 60,
    durationMinutes: 60,
  });
  freezeFormRef.value?.clearValidate?.();
  freezeModal.visible = true;
};

/**
 * 关闭冻结弹窗并清空目标成员，避免下次打开误操作上一名成员。
 * @returns {void} 仅更新弹窗和表单状态，不发起网络请求。
 */
const closeFreezeModal = () => {
  freezeModal.visible = false;
  Object.assign(freezeForm, { userId: "", memberLabel: "", preset: 60, durationMinutes: 60 });
};

/**
 * 将常用冻结时长选择同步到可编辑的分钟输入框；自定义选项保留用户手工输入。
 * @param {number | "custom"} value 选择器返回的时长值或 custom 标识。
 * @returns {void} 原地更新冻结分钟数。
 */
const handleFreezePresetChange = (value) => {
  const minutes = Number(value);
  if (Number.isInteger(minutes)) freezeForm.durationMinutes = minutes;
};

/**
 * 提交账号冻结；服务端会再次校验目标企业、管理员身份、时长上限并撤销全部现有会话。
 * @returns {Promise<void>} 冻结成功后刷新列表并关闭弹窗；校验或请求失败时保留表单。
 */
const submitFreeze = async () => {
  if (acting.value || !freezeForm.userId || !snapshot.value || !freezeFormRef.value) return;
  acting.value = freezeForm.userId;
  try {
    await freezeFormRef.value.validate();
    if (acting.value !== freezeForm.userId || disposed) return;
    freezeModal.submitting = true;
    if (atTime.value && !untilISO.value) return;
    const result = await freezeOnlineMember(freezeForm.userId, atTime.value ? untilISO.value : freezeForm.durationMinutes);
    if (disposed) return;
    ElNotification.success({ title: "在线成员", message: `账号已冻结至 ${formatDateTime(result.frozenUntil)}，现有会话已失效。` });
    closeFreezeModal();
    await reloadOnlineMembers();
  } catch (error) {
    if (error?.errorFields) return;
    if (disposed || !freezeModal.submitting) return;
    if (error?.status === 400) return ElNotification.warning({ title: "请检查时长", message: error.message });
    ElNotification.warning({ title: "冻结结果未确认", message: "请核对账号状态和剩余会话，不要重复提交。" });
    closeFreezeModal();
    await reloadOnlineMembers();
  } finally {
    freezeModal.submitting = false;
    acting.value = "";
  }
};

/**
 * 强制撤销目标成员的全部在线会话，并从当前列表移除已下线记录。
 * @param {{userId: string, name?: string}} record 在线会话行数据。
 * @returns {Promise<void>} 撤销成功后刷新列表；失败时显示统一错误通知。
 */
const handleForceLogout = async (record) => {
  if (acting.value || !snapshot.value || !visible.value.includes(record)) return;
  acting.value = record.userId;
  try {
    const result = await forceLogoutOnlineMember(record.userId);
    if (disposed) return;
    ElNotification.success({ title: "在线成员", message: `成员“${record.name || "未命名成员"}”已撤销 ${result.revokedCount} 个会话。` });
    await reloadOnlineMembers();
  } catch (error) {
    if (disposed) return;
    ElNotification.warning({ title: "下线结果未确认", message: "可能已有会话下线，请核对剩余会话。" });
    await reloadOnlineMembers();
  } finally {
    acting.value = "";
  }
};

/** @returns {Promise<void>} 读取当前页面的操作权限，若已离开则不启动计时或请求。 */
onMounted(async () => {
  try {
    permissions.value = await queryPermission();
  } catch {
    permissions.value = [];
  }
  if (disposed) return;
  clockTimer = window.setInterval(() => {
    currentTime.value = new Date();
  }, 30_000);
  await reloadOnlineMembers();
});

/** @returns {void} 离开页面终止读取，清除刷新计时和临时筛选。 */
onBeforeUnmount(() => {
  disposed = true;
  active?.abort();
  active = null;
  snapshot.value = previous = null;
  if (clockTimer) window.clearInterval(clockTimer);
});
</script>

<style lang="scss" scoped>
.online-member-page {
  display: flex;
  height: 100%;
  min-width: 0;
  min-height: 0;
  gap: 0;
  flex-direction: column;
}

.online-member-page__middle {
  display: flex;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  flex: 1 1 auto;
}

.online-member-page__card {
  display: flex;
  width: 100%;
  min-height: 0;
  flex: 1 1 auto;
  flex-direction: column;
}

.online-member-page__card :deep(.el-card__body) {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex: 1 1 auto;
  flex-direction: column;
}

.online-member-page__tip {
  margin: 0;
  color: var(--app-muted);
  font-size: 13px;
  line-height: 1.7;
}

.roster {
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
  flex-direction: column;
  gap: 8px;
  overflow: auto;
  p { margin: 0; }
}
.roster__review {
  overflow-wrap: anywhere;
  ol { padding: 0 0 0 22px; max-height: 36vh; overflow: auto; }
  li { line-height: 1.8; margin: 8px 0; }
}
.roster__deadline { display: block; margin-bottom: 10px; }
.roster__nav, .roster__filters { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.roster__nav span { margin-right: auto; }
.roster__filters {
  input, select {
    min-width: 0;
    max-width: 100%;
    flex: 1 1 140px;
    min-height: 32px;
    padding: 5px 8px;
    color: var(--app-ink);
    background: var(--app-surface);
    border: 1px solid var(--app-border);
    border-radius: var(--app-radius-xs);
  }
}
.roster__list {
  flex: 1;
  overflow: auto;
  min-height: 175px;
  outline-offset: -2px;
  article {
    display: grid;
    grid-template-columns: minmax(150px, 1fr) minmax(215px, 1.6fr) auto;
    align-items: center;
    gap: 10px;
    padding: 12px 4px;
    line-height: 1.7;
    overflow-wrap: anywhere;
    border-top: 1px solid var(--app-border-soft);
    font-size: 13px;
    @media (max-width: 920px) { grid-template-columns: minmax(0, 1fr); }
  }
}
.online-member-page__member {
  display: grid;
  gap: 3px;
  justify-items: start;
}

.online-member-page__member strong {
  color: var(--app-ink);
}

.online-member-page__member span {
  color: var(--app-muted);
  font-size: 12px;
}

.online-member-page__actions {
  display: inline-flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 4px;
}

.online-member-page__duration-input {
  width: 220px;
}

@media (max-width: 768px) {
  .online-member-page {
    min-height: 0;
  }

  .online-member-page__duration-input {
    width: min(100%, 220px);
  }
}
</style>
