<template>
  <section class="changes" aria-label="成员变更复核">
    <strong>核对 {{ original.username }} 的变更</strong>
    <p v-if="!original.editVersion">旧服务缺少版本保护，请先确认其他管理员未在修改此账号。</p>
    <p v-if="!changes.length">没有需要保存的改动。</p>
    <ul v-else>
      <li v-for="item in changes" :key="item.key"><strong>{{ item.label }}</strong> {{ item.content }}</li>
    </ul>
    <p v-if="blocked" role="alert">{{ blocked }}</p>
    <div v-if="current">
      <strong>服务器当前资料与打开时的差异</strong>
      <p v-if="!remote.length">可见字段未变化，无法判断密码是否重置。</p>
      <ul>
        <li v-for="item in remote" :key="item.key"><strong>{{ item.label }}</strong> {{ item.content }}</li>
      </ul>
      <p>密码不参与读取和对照。采用服务器资料会放弃本次全部输入。</p>
    </div>
  </section>
</template>

<script setup>
import { computed } from "vue";

const props = defineProps({
  original: { type: Object, required: true }, draft: { type: Object, required: true }, current: Object,
  blocked: String, roles: Array, organizations: Array,
});
const labels = {
  name: "姓名", email: "邮箱", roleId: "岗位", organizationIds: "关联组织", scopeIds: "直接授权",
  organizationAdmin: "子管理员", isDelete: "账号状态",
};

/**
 * @param {string} key 指定可编辑字段。
 * @param {unknown} value 已授权展示的资料，不接收口令。
 * @returns {string} 角色与组织转换为名称并保留标识，以区分同名节点。没有配置返回占位。
 */
function display(key, value) {
  if (key === "isDelete") return value ? "停用" : "启用";
  if (key === "organizationAdmin") return value ? "是" : "否";
  if (key === "roleId" || Array.isArray(value)) {
    const choices = key === "roleId" ? props.roles : props.organizations;
    return [value].flat().filter(Boolean).map(id =>
      (choices.find(item => item.objectId === id)?.name || "待核实") + "（" + id + "）").join("、") || "未配置";
  }
  return value || "未填写";
}

/**
 * @param {object} record 当前输入的非敏感部分或新快照。
 * @returns {Array<object>} 相对最初版本有变化的项目。顺序影响兼容主组织，故保留数组顺序。
 */
function diff(record) {
  return Object.keys(labels).filter(key => Object.hasOwn(record, key) &&
    JSON.stringify(record[key] ?? null) !== JSON.stringify(props.original[key] ?? null))
    .map(key => ({ key, label: labels[key], content: display(key, props.original[key]) + " → " + display(key, record[key]) }));
}
const changes = computed(() => [
  ...diff(props.draft), ...(props.draft.resetting ? [{ key: "reset", label: "密码", content: "将重置，不显示内容" }] : []),
]);
const remote = computed(() => props.current ? diff(props.current) : []);
</script>

<style lang="scss" scoped>
.changes {
  padding: 12px;
  border: 1px solid var(--app-border-soft);
  border-radius: var(--app-radius-sm);
  color: var(--app-ink);
  line-height: 1.7;
  overflow-wrap: anywhere;
  ul { padding-inline-start: 18px; }
  [role="alert"] { color: var(--el-color-danger); }
}
</style>
