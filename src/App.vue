<template>
  <aside v-if="broken" class="asset-warning" role="alert">
    <span>页面资源未加载完整。确认已保存当前工作后再刷新。</span>
    <button type="button" @click="refreshPage">重新加载</button>
    <button type="button" @click="broken = false">暂不刷新</button>
  </aside>
  <router-view />
</template>

<script setup>
import { ref, onUnmounted } from "vue";
const broken = ref(false);
/** @returns {void} 由用户明确选择重新读取当前地址，不重新提交表单或拼接跳转参数。 */
function refreshPage() { window.location.reload(); }
/** @returns {void} 异步模块下载失败时保留当前界面和输入，不自动刷新。 */
function showRecovery() { broken.value = true; }
window.addEventListener("vite:preloadError", showRecovery);
onUnmounted(() => window.removeEventListener("vite:preloadError", showRecovery));
document.title = sessionStorage.getItem("systemTitle") || "后台管理系统";
</script>

<style lang="scss">
.asset-warning {
  position: fixed; top: 12px; inset-inline: 12px; margin: auto; z-index: 4000;
  max-width: 580px; padding: 16px; background: var(--app-surface); color: var(--app-ink);
  border: 1px solid var(--app-primary); border-radius: 10px; line-height: 1.6;
  display: flex; flex-wrap: wrap; align-items: center; gap: 10px;
  button { cursor: pointer; padding: 6px 10px; background: var(--app-canvas); color: inherit; border: 1px solid var(--app-border-soft); border-radius: 6px; }
}
#app {
  height: 100vh;
  height: 100dvh;
  min-height: 100vh;
  min-height: 100dvh;
  width: 100%;
}
* {
  padding: 0;
  margin: 0;
}
</style>
