import { onBeforeUnmount, ref } from "vue";
import { findAll } from "@/service/base.service";
import { normalizeEditComponent } from "@/utils/element";

/**
 * @param {object[]} fields 同一数据源的全部字段配置。
 * @returns {string[]|undefined} 标准组织下拉仅需名称和标识，树形、特殊映射等继续沿用原协议。
 */
function projection(fields) {
  if (fields.every(field => field.componentOption?.selectTable === "Organization" && normalizeEditComponent(field.editComponent) === "ElSelect" &&
      field.componentOption?.labelKey === "name" && field.componentOption?.valueKey === "objectId")) {
    return ["name","objectId"];
  }
  return undefined;
}

/**
 * @param {object} choices 当前组件自己的候选列表，不与别的表或账号共享。
 * @param {Function} fields 读取本次字段配置。 @returns {object} 重读、取消和逐来源失败状态。
 * 只用受授权的普通查询。每次重读前撤下旧候选，不改动筛选或表单输入。
 */
export function useRelatedOptions(choices, fields) {
  const failed = ref([]);
  const pending = ref(false);
  const available = ref(false);
  let active;

  /** @returns {void} 取消在途查询并丢弃本次选项。关窗、卸载时不让旧请求写回下一份表单。 */
  function release() {
    active?.abort();
    active = null;
    failed.value = [];
    pending.value = false;
    for (const key of Object.keys(choices)) delete choices[key];
  }

  /** @param {boolean} [retry] 仅重查出错的数据源。 @returns {Promise<void>} 每个来源去重，最多三路，失败不展示部分分页结果。 */
  async function read(retry = false) {
    if (retry && pending.value) return;
    if (!retry) release();
    const controller = new AbortController();
    active = controller;
    const groups = new Map();
    for (const field of fields()) {
      const name = field?.componentOption?.selectTable;
      if (!name || typeof name !== "string") continue;
      if (!groups.has(name)) groups.set(name,[]);
      groups.get(name).push(field);
    }
    available.value = groups.size > 0;
    const queue = [...groups.keys()].filter(name => !retry || failed.value.some(item => item.name === name));
    failed.value = [];
    pending.value = !!queue.length;
    /** @returns {Promise<void>} 顺序消费当前批次，出错时记录对应字段标题，不展示底层诊断。 */
    async function work() {
      while (queue.length && !controller.signal.aborted) {
        const name = queue.shift();
        const configs = groups.get(name);
        try {
          const result = await findAll(name, undefined, undefined, { columns:projection(configs), signal:controller.signal });
          if (!controller.signal.aborted) choices[name] = result;
        } catch {
          if (!controller.signal.aborted) failed.value.push({name, text:configs.map(field => field.chineseName || "关联字段").join("、")});
        }
      }
    }
    await Promise.all(Array.from({length:Math.min(3,queue.length)},work));
    if (active === controller) pending.value = false;
  }
  onBeforeUnmount(release);
  return { read, release, failed, pending, available };
}
