import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { request } from "@/service/api-client";

/**
 * 提取与当前路由、服务端授权均一致的入口。路径仅由已注册菜单推导，忽略编辑器隐藏路由。
 * @param {object[]} groups 经过路由授权的模块。 @param {string[]|null} allowed 最新服务端菜单，旧 API 无快照时仅供临时搜索。
 * @returns {object[]} 标识、展示名、模块名和站内路径，不写数据。
 */
export function deskPages(groups, allowed) {
  const records = new Map();
  const valid = /^[A-Za-z0-9][A-Za-z0-9_/-]*$/;
  const ids = allowed ? new Set(allowed) : null;
  for (const group of groups || []) {
    if (group.menu !== true || group.path === "home" || !valid.test(group.path || "")) continue;
    for (const page of group.children || []) {
      if (!page.objectId || page.menu !== true || !valid.test(page.path || "") || (ids && !ids.has(page.objectId))) continue;
      records.set(page.objectId, {
        id: page.objectId, name: page.name, group: group.name,
        path: `/${group.path}/${page.path}`,
      });
    }
  }
  return [...records.values()];
}

/**
 * 按当前浏览器日历日划分个人任务，日期为空永不逾期。未完成优先，其次到期、紧急和标题。
 * @param {object[]} tasks 私有事项副本。 @param {string} today 本地 YYYY-MM-DD。 @param {string} filter 选项键。
 * @returns {object[]} 不修改输入的有序结果。
 */
export function taskList(tasks, today, filter) {
  return tasks.filter((task) => {
    if (filter === "done") return task.done;
    if (task.done) return false;
    if (filter === "late") return task.due && task.due < today;
    if (filter === "today") return task.due === today;
    if (filter === "high") return task.priority === "high";
    return true;
  }).sort((a, b) => (a.due || "9999-99-99").localeCompare(b.due || "9999-99-99") ||
    Number(b.priority === "high") - Number(a.priority === "high") || a.title.localeCompare(b.title, "zh"));
}

/**
 * Layout 实例范围的工作台。退出即销毁，个人内容不写本地存储。只在用户主动开启后记录页面 ID。
 * @param {object} modules Vuex 授权菜单计算属性。 @param {object} route 当前 Vue Router 路由。
 * @returns {object} 只在当前布局内共享的快照、加载状态、菜单和提交方法。错误在界面显式展示。
 */
export function useDesk(modules, route) {
  const state = ref(null);
  const busy = ref(false);
  const denied = ref(false);
  const error = ref("");
  const opened = ref(false);
  const pages = computed(() => deskPages(modules.value, state.value?.pages));
  const byId = computed(() => new Map(pages.value.map((item) => [item.id, item])));
  const pins = computed(() => (state.value?.pins || []).map((id) => byId.value.get(id)).filter(Boolean));
  const recent = computed(() => (state.value?.recent || []).map((id) => byId.value.get(id)).filter(Boolean));
  let alive = true;

  /**
   * @param {object} [command] 单个版本化修改，省略时读取最新状态。
   * @returns {Promise<boolean>} 成功更新本人快照。失败保留编辑输入，撤权和登录失效时移除旧内容。
   */
  async function sync(command) {
    if (busy.value || !alive || (command && !state.value)) return false;
    busy.value = true;
    error.value = "";
    try {
      const result = await request({
        url: "/account/desk", method: command ? "post" : "get", timeout: 5000,
        data: command ? { ...command, revision: state.value.revision } : undefined,
      });
      if (!Number.isInteger(result?.revision) || !["pins", "pages", "tasks", "recent"].every((key) => Array.isArray(result[key]))) {
        throw new Error("当前服务未提供个人工作台");
      }
      if (alive) {
        denied.value = false;
        state.value = result;
      }
      return true;
    } catch (cause) {
      if (!alive) return false;
      denied.value = [401, 403, 404].includes(cause.status);
      if (!command || denied.value) state.value = null;
      error.value = command ? cause.message || "工作台更新失败" : "个人数据暂不可用，可继续搜索菜单";
      return false;
    } finally {
      busy.value = false;
    }
  }

  /** @returns {void} 避免重复写入，忽略首页、个人资料、链接参数及未授权的目标。 */
  function remember() {
    if (!state.value?.tracking || busy.value) return;
    const target = pages.value.find((page) => page.path === route.path);
    if (target && state.value.recent[0] !== target.id) void sync({ action: "visit", page: target.id });
  }
  /** @param {string} path 目标路径。 @returns {void} 回首页时更新菜单权限和待办，其他页面仅按选择同步访问记录。 */
  function entered(path) {
    if (path === "/home") void sync();
    else remember();
  }
  watch(() => route.path, entered);
  onMounted(async () => { if (await sync()) remember(); });
  onBeforeUnmount(() => { alive = false; });
  return { state, error, denied, busy, pages, byId, pins, recent, sync, opened };
}
