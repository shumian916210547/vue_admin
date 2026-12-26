<template>
  <section class="system-health" aria-label="系统健康" :aria-busy="loading">
    <header class="system-health__header">
      <div>
        <span class="system-health__eyebrow">基础运行状态</span>
        <h2>系统健康</h2>
      </div>
      <el-button size="small" :loading="loading" :disabled="loading" @click="refresh">
        <template #icon><el-icon aria-hidden="true"><Refresh /></el-icon></template>
        {{ checkedAt ? "重新检测" : "检测状态" }}
      </el-button>
    </header>
    <div class="system-health__body" role="status" aria-live="polite" aria-atomic="true">
      <div :class="['system-health__status', `system-health__status--${loading ? 'checking' : status}`]">
        <span class="system-health__indicator" aria-hidden="true"></span>
        <strong>{{ loading ? "检测中" : presentation.label }}</strong>
      </div>
      <p>{{ loading ? "正在检查基础服务是否就绪。" : presentation.description }}</p>
      <p v-if="checkedAt" class="system-health__time">
        最近检测：<time :datetime="checkedAt">{{ formattedTime }}</time>
      </p>
    </div>
    <p class="system-health__scope">仅检查基础服务是否就绪，不能保证数据库、设备、文件存储或所有业务功能均可用。</p>
  </section>
</template>

<script setup>
import { Refresh } from "@element-plus/icons-vue";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { getServiceReadiness } from "@/service/readiness.service";

// 仅展示明确的客户端分类文案，不渲染原始服务端响应或堆栈。
const presentations = Object.freeze({
  ready: { label: "基础服务就绪", description: "后端基础服务已响应就绪检测。" },
  unavailable: { label: "基础服务暂未就绪", description: "后端基础服务正在启动或暂时不可用，可稍后重试。" },
  unsupported: { label: "服务器暂不支持检测", description: "当前部署可能尚未升级，无须退出登录。" },
  unknown: { label: "状态未知", description: "未获得可验证的检测结果，请检查网络或稍后重试。" },
});

const status = ref("unknown");
const checkedAt = ref("");
const loading = ref(false);
let pending = null;
let controller = null;
let disposed = false;

/** @returns {{label: string, description: string}} 与当前已完成检测状态对应的中文文案。 */
const presentation = computed(() => presentations[status.value]);

/** @returns {string} 浏览器本地时间格式化结果；尚未检测时为空。 */
const formattedTime = computed(() =>
  checkedAt.value
    ? new Intl.DateTimeFormat("zh-CN", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }).format(new Date(checkedAt.value))
    : ""
);

/**
 * 检测基础服务状态，同一时间最多一次请求。
 * @returns {Promise<void>} 成功或失败分类均记录完成时间；离开页面时不更新已销毁组件。
 */
const refresh = () => {
  if (disposed) return Promise.resolve();
  if (pending) return pending;
  loading.value = true;
  controller = new AbortController();
  pending = getServiceReadiness(controller.signal)
    .then((nextStatus) => {
      if (disposed) return;
      status.value = nextStatus;
      checkedAt.value = new Date().toISOString();
    })
    .finally(() => {
      pending = null;
      controller = null;
      if (!disposed) loading.value = false;
    });
  return pending;
};

// 进入工作台时检测一次，不在后台轮询。
onMounted(refresh);
// 页面离开时取消请求，防止异步更新已销毁的组件。
onBeforeUnmount(() => {
  disposed = true;
  controller?.abort();
});

defineExpose({ refresh });
</script>

<style lang="scss" scoped>
.system-health {
  display: grid;
  min-width: 0;
  padding: var(--app-panel-padding);
  gap: var(--app-space);
  border: 1px solid var(--app-border-soft);
  border-radius: var(--app-radius);
  background: var(--app-surface);
  box-shadow: var(--app-shadow-soft);
}

.system-health__header {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
}

.system-health__eyebrow {
  color: var(--app-muted);
  font-size: 12px;
}

.system-health__header h2 {
  margin: 4px 0 0;
  color: var(--app-ink);
  font-size: var(--app-section-title-size);
  font-weight: var(--app-font-weight);
}

.system-health__body {
  display: grid;
  min-width: 0;
  gap: 6px;
  padding: var(--app-space);
  background: var(--app-surface-muted);
  border: 1px solid var(--app-border-soft);
  border-radius: var(--app-radius-sm);
}

.system-health__status {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--app-muted);
}

.system-health__status strong {
  color: var(--app-ink);
  font-size: 14px;
}

.system-health__indicator {
  width: 9px;
  height: 9px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: currentColor;
}

.system-health__status--ready {
  color: var(--app-success);
}

.system-health__status--unavailable {
  color: var(--app-danger);
}

.system-health__status--unknown,
.system-health__status--unsupported {
  color: var(--app-warning);
}

.system-health__status--checking {
  color: var(--app-primary);
}

.system-health p {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--app-muted);
}

.system-health__time,
.system-health__scope {
  overflow-wrap: anywhere;
}

@media (max-width: 520px) {
  .system-health {
    padding: 16px;
  }
}
</style>
