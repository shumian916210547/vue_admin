<template>
  <section class="member-page management-page list-page" :aria-busy="loading || memberLoading">
    <div class="list-page__top">
      <header class="management-page__heading">
        <div>
          <span class="management-page__eyebrow">成员与组织权限</span>
          <h1>成员管理</h1>
          <p>每名成员可分配一个岗位、关联多个组织，并获得一个或多个组织的数据访问范围。</p>
        </div>
        <div class="member-page__heading-actions management-page__heading-actions">
          <el-button size="small" v-auth="['permission:query', permissions]" :loading="loading || memberLoading" @click="refreshMemberPage">
            <template #icon><el-icon><Refresh /></el-icon></template>
            刷新列表
          </el-button>
          <el-button size="small" v-auth="['permission:query', permissions]" :disabled="loading || memberLoading" @click="reviewOpen = true">
            成员复核
          </el-button>
          <el-button size="small" v-auth="['permission:insert', permissions]" type="primary" :disabled="!organizations.length || !roles.length" @click="openMemberModal('create')">
            <template #icon><el-icon><UserFilled /></el-icon></template>
            新增成员
          </el-button>
        </div>
      </header>
      <SetupBar ref="guide" :organizations="organizations" :members="members" :fetching="memberLoading || loading">
        <template #default="{ page, blocked }">
          <section v-if="page.choices" class="member-page__suggest" aria-label="本页单页岗位">
            <strong>本页单页岗位</strong>
            <span v-if="page.choices.limited">候选较多，请在岗位管理核实后手动选择。</span>
            <span v-else-if="!page.choices.items.length">未找到仅查看或填报本页的岗位。请核对岗位配置。</span>
            <template v-else>
              <span>仅列查看或填报岗位。选择只会打开新成员草稿。</span>
              <button type="button" v-for="item in page.choices.items" :key="item.id"
                :disabled="blocked || !!loadError || !organizations.length || positionName(item.id) !== item.name"
                @click="draftMember(item, page.pageId)">以{{ item.name }}新增成员 · {{ item.insert ? "查看和新增" : "仅查看" }}</button>
            </template>
          </section>
        </template>
      </SetupBar>

      <el-alert
        v-if="loadError"
        class="management-page__alert"
        type="error"
        show-icon
        :title="loadError"
      >请先完成组织与岗位配置，并确认当前账号为系统管理员。</el-alert>

      <div class="member-page__filter-bar" role="search">
        <span class="member-page__filter-label">成员筛选</span>
        <div class="member-page__filters" :inert="memberModal.visible || reviewOpen">
          <el-switch
            size="small"
            v-model="memberQuery.includeDescendants"
            active-text="含下级"
            inactive-text="直属"
            :disabled="!selectedOrganizationId"
            @change="handleOrganizationScopeChange"
          />
          <select v-model="draft.searchBy" aria-label="成员检索字段">
            <option value="username">登录账号</option><option value="name">姓名</option>
          </select>
          <select v-model="draft.match" aria-label="匹配方式">
            <option value="contains">包含</option><option value="exact">完全一致</option>
          </select>
          <el-input
            size="small"
            v-auth="['permission:query', permissions]"
            v-model="draft.keyword"
            maxlength="64"
            class="member-page__member-search"
            clearable
            :placeholder="draft.searchBy === 'name' ? '按成员姓名检索' : '按登录账号检索'"
            @keydown.enter="handleMemberSearch"
          >
            <template #append>
              <el-button size="small" aria-label="搜索成员" @click="handleMemberSearch">
                <el-icon><Search /></el-icon>
              </el-button>
            </template>
          </el-input>
          <select v-model="draft.state" aria-label="成员分类">
            <option v-for="(label, id) in states" :key="id" :value="id">{{ label }}</option>
          </select>
          <select v-model="draft.roleId" aria-label="限定岗位">
            <option value="">全部岗位</option>
            <option v-for="role in roles" :key="role.objectId" :value="role.objectId">岗位 · {{ role.name }}</option>
          </select>
          <select v-model="draft.scopeId" aria-label="限定显式授权组织">
            <option value="">全部授权范围</option>
            <option v-for="org in organizations" :key="org.objectId" :value="org.objectId">{{ org.name }} · 直接授权</option>
          </select>
          <el-button type="primary" size="small" :disabled="memberLoading" @click="handleMemberSearch">应用筛选</el-button>
          <el-button size="small" :disabled="!changed" @click="undoFilters">撤销输入</el-button>
          <el-button size="small" @click="resetFilters">清除筛选</el-button>
          <small v-if="changed" role="status">有未应用条件，切换组织、翻页或刷新仍用已应用筛选。</small>
        </div>
      </div>
    </div>

    <div class="list-page__middle member-page__middle">
      <div class="member-page__workspace">
      <el-card class="member-page__organization-card">
        <template #header>
          <div class="management-page__card-header">
            <span class="management-page__card-title"><el-icon><OfficeBuilding /></el-icon> 组织架构</span>
          <el-button type="primary" link size="small" @click="clearOrganizationFilter">全部组织</el-button>
          </div>
        </template>
        <p class="member-page__tree-tip">点击组织节点，右侧成员列表会按组织范围刷新。</p>
        <el-tree
          class="member-page__organization-tree app-scrollbar"
          :data="organizationTree"
          node-key="key"
          :props="{ label: 'title', children: 'children' }"
          :current-node-key="selectedOrganizationId"
          highlight-current
          :default-expand-all="true"
          @node-click="handleOrganizationSelect"
        />
      </el-card>

      <el-card class="member-page__table-card">
        <template #header>
          <div class="management-page__card-header">
            <span class="management-page__card-title"><el-icon><UserFilled /></el-icon> 成员列表</span>
          </div>
        </template>
        <p class="member-page__tip" role="status">{{ organizationFilterLabel }} · {{ appliedLabel }} · {{ memberLoading || memberLoadError ? "结果未确认" : memberTotal + " 名" }}</p>
        <p class="member-page__tip">按显式授权组织检索仅核对直接配置，不含上级授权的继承范围。成员复核窗口仅沿用左侧组织。</p>
        <el-alert
          v-if="memberLoadError"
          class="member-page__members-alert"
          type="error"
          show-icon
          :title="memberLoadError"
          :closable="false"
        >旧行已撤下。<el-button size="small" @click="reloadMembers">重新读取成员</el-button></el-alert>
        <div class="member-page__table-wrap">
          <div v-if="compact" class="member-page__cards" aria-label="成员卡片">
            <p v-if="memberLoading" role="status">正在读取成员</p>
            <p v-else-if="!members.length && !memberLoadError" role="status">没有匹配的成员</p>
            <article v-for="row in members" :key="row.objectId">
              <strong>{{ row.name || "未填姓名" }} · {{ row.username }}</strong>
              <p>{{ positionName(row.roleId) || "未设置岗位" }} · {{ row.organizationAdmin ? "子管理员" : "普通成员" }} · {{ row.isDelete ? "已停用" : "启用" }}</p>
              <p>关联组织 · {{ organizationNames(row.organizationIds, row.organizationId) }}</p>
              <p>数据范围 · {{ organizationNames(row.scopeIds) }}</p>
              <el-button size="small" v-auth="['permission:edit', permissions]" @click="openMemberModal('edit', row.objectId)">编辑与授权</el-button>
              <el-button v-if="guide?.active" size="small" :disabled="guide.busy" @click="guide.check(row)">访问诊断</el-button>
            </article>
          </div>
          <el-table v-else
          size="small"
          class="member-page__table"
          width="100%"
          :data="members"
          v-loading="memberLoading"
          row-key="objectId"
          >
          <el-table-column
            v-for="column in memberColumns"
            :key="column.key"
            :prop="column.dataIndex"
            :label="column.title"
            :width="column.width"
            :min-width="column.minWidth || (column.width ? undefined : 140)"
            :fixed="column.fixed"
            :class-name="column.className"
          >
            <template #default="{ row }">
            <template v-if="column.key === 'position'">
              {{ positionName(row.roleId) || "未设置岗位" }}
            </template>
            <template v-else-if="column.key === 'organizations'">
              <span class="member-page__scope-list">{{ organizationNames(row.organizationIds, row.organizationId) }}</span>
            </template>
            <template v-else-if="column.key === 'scope'">
              <span class="member-page__scope-list">{{ organizationNames(row.scopeIds) }}</span>
            </template>
            <template v-else-if="column.key === 'kind'">
              <el-tag size="small" :type="row.organizationAdmin ? 'warning' : 'info'">
                {{ row.organizationAdmin ? "子管理员" : "普通成员" }}
              </el-tag>
            </template>
            <template v-else-if="column.key === 'status'">
              <el-tag size="small" :type="row.isDelete ? 'info' : 'success'">
                {{ row.isDelete ? "已停用" : "启用" }}
              </el-tag>
            </template>
            <template v-else-if="column.key === 'operation'">
              <div class="member-page__row-actions">
                <el-button size="small" v-auth="['permission:edit', permissions]" type="primary" link @click="openMemberModal('edit', row.objectId)">编辑与授权</el-button>
                <el-button v-if="guide?.active" size="small" link type="primary" :disabled="guide.busy" @click="guide.check(row)">访问诊断</el-button>
              </div>
            </template>
            <span v-else>{{ row[column.dataIndex] }}</span>
            </template>
          </el-table-column>
          </el-table>
        </div>
      </el-card>
      </div>
    </div>

    <div class="list-page__bottom member-page__bottom">
      <el-pagination
        class="member-page__pagination"
        background
        size="small"
        :current-page="memberQuery.page"
        :page-size="memberQuery.pageSize"
        :page-sizes="[10, 20, 50, 100]"
        :total="memberTotal"
        :layout="compact ? 'prev, pager, next' : 'total, sizes, prev, pager, next, jumper'"
        :pager-count="5"
        :disabled="memberLoading || !!memberLoadError"
        @size-change="handleMemberPageSizeChange"
        @current-change="handleMemberPageChange"
      />
    </div>

    <MemberReview
      v-if="reviewOpen" :organization-id="selectedOrganizationId"
      :include-descendants="memberQuery.includeDescendants" :scope-name="organizationFilterLabel"
      @close="reviewOpen = false"
    />
    <el-dialog
      v-model="memberModal.visible"
      :title="memberModal.mode === 'create' ? '新增成员账号' : '编辑成员与授权'"
      width="min(780px, 94vw)"
      :close-on-click-modal="!memberModal.submitting" :close-on-press-escape="!memberModal.submitting"
      :show-close="!memberModal.submitting"
      @close="closeMemberModal"
    >
      <MemberChanges v-if="preview && baseline" :original="baseline" :draft="patch" :current="currentSnapshot"
        :blocked="blockedReason" :roles="roles" :organizations="organizations" />
      <el-form v-show="!preview" size="small" ref="memberFormRef" :disabled="memberModal.submitting" :model="memberForm" :rules="memberRules" label-position="top">
        <el-row :gutter="12">
          <el-col :xs="24" :md="12">
            <el-form-item label="登录账号" prop="username">
              <el-input size="small" v-model="memberForm.username" :disabled="memberModal.mode === 'edit'" placeholder="建议使用工号或企业邮箱前缀" maxlength="64" />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :md="12">
            <el-form-item :label="memberModal.mode === 'create' ? '初始密码' : '重置密码'" prop="password">
              <el-input size="small" v-model="memberForm.password" type="password" show-password :placeholder="memberModal.mode === 'create' ? '至少 12 位，避免使用常见密码' : '留空则不修改密码'" maxlength="256" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="12">
          <el-col :xs="24" :md="12">
            <el-form-item label="姓名" prop="name">
              <el-input size="small" v-model="memberForm.name" placeholder="请输入成员姓名" maxlength="100" />
            </el-form-item>
          </el-col>
          <el-col :xs="24" :md="12">
            <el-form-item label="邮箱" prop="email">
              <el-input size="small" v-model="memberForm.email" placeholder="可选，用于识别成员" maxlength="254" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="岗位" prop="roleId">
          <el-select size="small" v-model="memberForm.roleId" :disabled="!!choice" placeholder="请选择岗位">
            <el-option
              v-for="option in positionOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
          <p v-if="choice" role="status" class="form-item-help">本页单页岗位 · {{ choice.insert ? "查看和新增" : "仅查看" }}。保存前重新核对岗位，需换岗请取消后重开。</p>
          <p class="form-item-help">每名成员只能设置一个岗位；岗位决定可访问的业务页面和页面内按钮。</p>
        </el-form-item>
        <el-form-item label="关联组织" prop="organizationIds">
          <el-tree-select
            size="small"
            v-model="memberForm.organizationIds"
            :data="organizationSelectTree"
            node-key="key"
            :props="{ label: 'title', value: 'value', children: 'children' }"
            show-checkbox
            default-expand-all
            multiple
            placeholder="请选择成员关联的组织"
          />
          <p class="form-item-help">可关联一个或多个启用组织，用于记录成员所属关系。</p>
        </el-form-item>
        <el-form-item label="组织数据权限" prop="scopeIds">
          <el-button v-if="canReuseLeaves" class="scope-use" size="small" :disabled="memberModal.submitting" @click="copyLeaves">
            将已选末级组织填入范围
          </el-button>
          <el-tree-select
            size="small"
            v-model="memberForm.scopeIds"
            :data="organizationSelectTree"
            node-key="key"
            :props="{ label: 'title', value: 'value', children: 'children' }"
            show-checkbox
            default-expand-all
            multiple
            placeholder="请选择可访问的组织数据范围"
          />
          <p class="form-item-help">选中节点覆盖其全部下级组织，范围不会随关联组织同步。请核对后再保存。</p>
          <div v-if="memberForm.scopeIds.length" class="scope-impact" role="status">
            当前树预计覆盖 {{ impact.count }} 个启用组织，其中 {{ impact.indirect }} 个来自下级。
            <strong v-if="impact.extra">含 {{ impact.extra }} 个未关联的组织。</strong>
            <strong v-if="impact.unresolved">部分节点不可用，请重新选择。</strong>
          </div>
        </el-form-item>
        <el-row :gutter="12">
          <el-col :xs="24" :md="12">
            <el-form-item label="账号类型" prop="organizationAdmin">
              <el-radio-group size="small" v-model="memberForm.organizationAdmin">
                <el-radio :label="false">普通成员</el-radio>
                <el-radio :label="true">子管理员</el-radio>
              </el-radio-group>
            </el-form-item>
          </el-col>
          <el-col :xs="24" :md="12">
            <el-form-item label="账号状态" prop="isDelete">
              <el-switch size="small" v-model="memberForm.isDelete" active-text="停用" inactive-text="启用" />
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>
      <template #footer>
        <el-button size="small" :disabled="memberModal.submitting" @click="closeMemberModal">取消</el-button>
        <template v-if="blockedReason">
          <el-button v-if="baseline.editVersion" size="small" :loading="memberModal.submitting" @click="readLatest">核对服务器资料</el-button>
          <el-button v-if="currentSnapshot" size="small" :disabled="memberModal.submitting" @click="adoptLatest">放弃输入并采用服务器资料</el-button>
        </template>
        <template v-else>
          <el-button v-if="preview" size="small" :disabled="memberModal.submitting" @click="preview = false">返回修改</el-button>
          <el-button size="small" type="primary" :loading="memberModal.submitting" :disabled="preview && !hasChange" @click="submitMember">
            {{ memberModal.mode === "create" ? "保存" : preview ? "确认修改" : "核对变更" }}
          </el-button>
        </template>
        <p v-if="readError" role="alert">{{ readError }}</p>
      </template>
    </el-dialog>
  </section>
</template>

<script setup>
import SetupBar from "@/components/SetupBar.vue";
const guide = ref(null);
import { OfficeBuilding, Refresh, Search, UserFilled } from "@element-plus/icons-vue";
import { computed, onMounted, onBeforeUnmount, reactive, ref } from "vue";

import MemberChanges from "@/components/MemberChanges.vue";
import MemberReview from "@/components/MemberReview.vue";
import { Mixins } from "@/mixins";
import { ElMessage, ElNotification } from "element-plus";
import {
  createOrganizationMember,
  getOrganizationMembers,
  getOrganizationOverview,
  updateOrganizationMember, getMemberSnapshot, saveReviewedMember,
} from "@/service/organization.service";

/** 成员表格的列定义；关联组织、组织数据权限与状态列由 bodyCell 插槽格式化。 */
const memberColumns = [
  { title: "账号", dataIndex: "username", key: "username", width: 160, fixed: "left" },
  { title: "姓名", dataIndex: "name", key: "name", minWidth: 120 },
  { title: "岗位", key: "position", minWidth: 150 },
  { title: "关联组织", key: "organizations", minWidth: 250 },
  { title: "组织数据权限", key: "scope", minWidth: 260 },
  { title: "账号类型", key: "kind", minWidth: 110 },
  { title: "状态", key: "status", minWidth: 90 },
  { title: "操作", key: "operation", minWidth: 150, fixed: "right", className: "table-operation-column" },
];
const loading = ref(false);
const memberLoading = ref(false);
const reviewOpen = ref(false);
const loadError = ref("");
const memberLoadError = ref("");
const organizations = ref([]);
const roles = ref([]);
const tree = ref([]);
const members = ref([]);
const memberTotal = ref(0);
const memberFormRef = ref();
const choice = ref(null);
/** @param {object} item 管理员点选的岗位简表。 @param {string} pageId 当前开通目标。 @returns {void} 仅预填岗位，不选择组织、数据范围或管理员权限。 */
function draftMember(item, pageId) {
  if (memberModal.visible || memberModal.submitting || positionName(item.id) !== item.name) return;
  openMemberModal("create");
  choice.value = { ...item, pageId };
  memberForm.roleId = item.id;
}
/** @returns {Promise<boolean>} 仅快捷起草时复核实时目录。目标、岗位、名称或授权变化均要求重选。正式保存仍由 BFF 授权。 */
async function confirmChoice() {
  const selected = choice.value;
  if (!selected) return true;
  if (selected.id !== memberForm.roleId || !await guide.value?.refresh()) return false;
  const active = guide.value.page;
  return active?.pageId === selected.pageId && active?.choices?.items.some(item =>
    item.id === selected.id && item.name === selected.name && item.insert === selected.insert);
}
const baseline = ref(null);
const preview = ref(false);
const blockedReason = ref("");
const currentSnapshot = ref(null);
const readError = ref("");
const memberModal = reactive({ visible: false, mode: "create", submitting: false });
const smallScreen = window.matchMedia("(max-width: 768px)");
const compact = ref(smallScreen.matches);
/** @returns {void} 仅切换当前页呈现，不重新查询或丢失筛选。 */
function adapt() { compact.value = smallScreen.matches; }
onMounted(() => smallScreen.addEventListener("change", adapt));
onBeforeUnmount(() => smallScreen.removeEventListener("change", adapt));
const states = { all: "全部成员", enabled: "启用", disabled: "已停用", delegates: "子管理员", missingRole: "未设岗位" };
const defaults = { keyword: "", searchBy: "username", match: "contains", roleId: "", scopeId: "", state: "all" };
const draft = reactive({ ...defaults });
const memberQuery = reactive({
  ...defaults,
  page: 1,
  pageSize: 10,
  organizationId: "",
  includeDescendants: true,
});
const selectedOrganizationId = ref("");
const changed = computed(() => Object.keys(defaults).some(key => draft[key] !== memberQuery[key]));
const appliedLabel = computed(() => [
  states[memberQuery.state],
  memberQuery.keyword && ((memberQuery.searchBy === "name" ? "姓名" : "账号") +
    (memberQuery.match === "exact" ? "等于" : "包含") + "「" + memberQuery.keyword + "」"),
  memberQuery.roleId && ("岗位 " + (positionName(memberQuery.roleId) || "待核实")),
  memberQuery.scopeId && ("直接授权 " + organizationNames([memberQuery.scopeId])),
].filter(Boolean).join(" · "));
/** @returns {void} 仅将已应用条件还原到输入区。 */
function undoFilters() {
  for (const key of Object.keys(defaults)) draft[key] = memberQuery[key];
}
/** @returns {void} 在现有组织内清除条件，不扩大组织树选择。 */
function resetFilters() {
  Object.assign(draft, defaults);
  void handleMemberSearch();
}
let memberRequestSequence = 0;
const memberForm = reactive({
  objectId: "",
  username: "",
  password: "",
  name: "",
  email: "",
  roleId: undefined,
  organizationIds: [],
  scopeIds: [],
  organizationAdmin: false,
  isDelete: false,
});
const { queryPermission } = Mixins();
const permissions = await queryPermission();

/** 成员新增与编辑表单的 Element Plus 校验规则。 */
const memberRules = computed(() => ({
  username: [{ required: true, message: "请输入登录账号", trigger: "blur" }],
  password: [
    {
      validator: (_rule, value, callback) => {
        if (memberModal.mode === "create" && !value) {
          callback(new Error("请输入初始密码"));
          return;
        }
        if (value && value.length < 12) {
          callback(new Error("密码至少需要 12 个字符"));
          return;
        }
        callback();
      },
      trigger: "blur",
    },
  ],
  roleId: [{ required: true, message: "请选择岗位", trigger: "change" }],
  organizationIds: [{ type: "array", min: 1, required: true, message: "请至少关联一个组织", trigger: "change" }],
  scopeIds: [{ type: "array", min: 1, required: true, message: "请至少配置一个组织数据权限", trigger: "change" }],
}));

/**
 * 将服务端组织树转换为 Element Plus Tree 和 TreeSelect 可消费的节点结构。
 * @param {Array<Record<string, unknown>>} nodes 服务端组织树节点数组。
 * @returns {Array<Record<string, unknown>>} 包含 title、key、value、children 的树节点。
 */
const toTreeData = (nodes) =>
  (nodes || []).map((node) => ({
    key: node.objectId,
    value: node.objectId,
    title: node.name,
    disabled: node.isActive === false,
    children: toTreeData(node.children),
  }));

const organizationSelectTree = computed(() => toTreeData(tree.value));
// 同源树供列表和下拉框只读使用。
const organizationTree = organizationSelectTree;
/** 仅新建且尚未设置范围时允许手动复制全部启用叶节点。不得自动带入父节点或覆盖现有选择。 */
const canReuseLeaves = computed(() => {
  if (memberModal.mode !== "create" || memberForm.scopeIds.length || !memberForm.organizationIds.length) return false;
  const leaves = new Set();
  const queue = [...organizationSelectTree.value];
  while (queue.length) {
    const node = queue.pop();
    if (node.disabled) continue;
    if (!node.children.length) leaves.add(node.key);
    else queue.push(...node.children);
  }
  return memberForm.organizationIds.every(id => leaves.has(id));
});
/** @returns {void} 仅填入可撤销的表单草稿，不提交成员。 */
function copyLeaves() {
  if (canReuseLeaves.value && !memberModal.submitting) memberForm.scopeIds = [...memberForm.organizationIds];
}
/** 以本次加载的树预览覆盖，祖先与子节点重合时只算一次，不取代服务器核验。 */
const impact = computed(() => {
  const selected = new Set(memberForm.scopeIds), linked = new Set(memberForm.organizationIds);
  const seen = new Set();
  let extra = 0, indirect = 0;
  const queue = organizationSelectTree.value.map(node => ({ node, inherited: false }));
  while (queue.length) {
    const { node, inherited } = queue.pop();
    const included = !node.disabled && (inherited || selected.has(node.key));
    if (included && !seen.has(node.key)) {
      seen.add(node.key);
      if (!linked.has(node.key)) extra++;
      if (!selected.has(node.key)) indirect++;
    }
    for (const child of node.children) queue.push({ node: child, inherited: included });
  }
  return { count: seen.size, extra, indirect, unresolved: [...selected].some(id => !seen.has(id)) };
});
const positionOptions = computed(() => roles.value.map((role) => ({ value: role.objectId, label: role.name })));
const organizationFilterLabel = computed(() => {
  if (!selectedOrganizationId.value) return "全部组织";
  const organization = organizations.value.find((item) => item.objectId === selectedOrganizationId.value);
  return `${organization?.name || "当前组织"}${memberQuery.includeDescendants ? "及全部下级" : "直属成员"}`;
});
/**
 * 根据对象标识返回岗位名称。
 * @param {string | null | undefined} roleId 成员的岗位 Role objectId。
 * @returns {string} 找到时返回岗位名称；未设置或已删除时返回空字符串。
 */
const positionName = (roleId) => roles.value.find((role) => role.objectId === roleId)?.name || "";

/**
 * 将一个或多个组织 objectId 转为读者可理解的中文名称列表。
 * @param {string[] | undefined} ids 组织标识数组。
 * @param {string | null | undefined} legacyId 旧成员数据的单组织后备标识。
 * @returns {string} 用“、”拼接的组织名称；没有有效组织时显示“未配置”。
 */
const organizationNames = (ids, legacyId = undefined) => {
  const values = Array.isArray(ids) && ids.length ? ids : legacyId ? [legacyId] : [];
  const names = [...new Set(values)]
    .map((organizationId) => organizations.value.find((organization) => organization.objectId === organizationId)?.name)
    .filter(Boolean);
  return names.length ? names.join("、") : "未配置";
};

/**
 * 拉取组织树和岗位下拉数据；成员列表另行分页读取，避免组织刷新造成大表格闪烁。
 * @returns {Promise<void>} 基础配置加载完成或错误状态更新后兑现。
 */
const reloadOverview = async () => {
  loading.value = true;
  loadError.value = "";
  try {
    const overview = await getOrganizationOverview();
    organizations.value = Array.isArray(overview?.organizations) ? overview.organizations : [];
    roles.value = Array.isArray(overview?.roles) ? overview.roles : [];
    tree.value = Array.isArray(overview?.tree) ? overview.tree : [];
    if (selectedOrganizationId.value && !organizations.value.some((item) => item.objectId === selectedOrganizationId.value)) {
      clearOrganizationFilter();
    }
  } catch (error) {
    loadError.value = error?.message || "组织和岗位配置加载失败，请稍后重试。";
  } finally {
    loading.value = false;
  }
};

/**
 * 分页读取成员列表。请求序号用于忽略较早请求的延迟响应，避免搜索结果被回写成旧列表。
 * @returns {Promise<void>} 当前请求成功或失败处理结束后兑现。
 */
const reloadMembers = async () => {
  const requestSequence = ++memberRequestSequence;
  memberLoading.value = true;
  memberLoadError.value = "";
  members.value = [];
  try {
    const sent = { ...memberQuery };
    const result = await getOrganizationMembers(sent);
    if (requestSequence !== memberRequestSequence) return;
    const advanced = Object.keys(defaults).some(key => key !== "keyword" && sent[key] !== defaults[key]);
    if (advanced && ["state", "match", "roleId", "scopeId", "searchBy"].some(key => sent[key] !== result?.applied?.[key])) {
      throw new Error("当前服务未确认筛选条件，请清除筛选或升级配套服务。");
    }
    members.value = Array.isArray(result?.members) ? result.members : [];
    memberTotal.value = Number(result?.count) || 0;
    memberQuery.page = Number(result?.page) || memberQuery.page;
    memberQuery.pageSize = Number(result?.pageSize) || memberQuery.pageSize;
  } catch (error) {
    if (requestSequence !== memberRequestSequence) return;
    memberTotal.value = 0;
    memberLoadError.value = error?.message || "成员列表加载失败，请稍后重试。";
  } finally {
    if (requestSequence === memberRequestSequence) memberLoading.value = false;
  }
};

/**
 * 同时刷新组织/岗位基础配置和成员分页列表。
 * @returns {Promise<void>} 两类刷新请求全部结束后兑现。
 */
const refreshMemberPage = async () => {
  await Promise.all([reloadOverview(), reloadMembers()]);
};

/**
 * 清空成员编辑表单，恢复新增成员所需的默认账号状态。
 * @returns {void} 原地更新响应式表单，并清除上一条表单校验结果。
 */
const resetMemberForm = () => {
  Object.assign(memberForm, {
    objectId: "",
    username: "",
    password: "",
    name: "",
    email: "",
    roleId: undefined,
    organizationIds: [],
    scopeIds: [],
    organizationAdmin: false,
    isDelete: false,
  });
  memberFormRef.value?.clearValidate?.();
};

/**
 * 打开成员新增或编辑弹窗。历史成员的主组织会自动转换为单元素关联组织数组。
 * @param {"create" | "edit"} mode 弹窗模式。
 * @param {string | undefined} userId 编辑目标成员 objectId；新增时省略。
 * @returns {void} 更新表单状态并显示弹窗。
 */
const openMemberModal = (mode, userId = undefined) => {
  choice.value = null;
  memberModal.mode = mode;
  if (mode === "edit") {
    const member = members.value.find((item) => item.objectId === userId);
    if (!member) return;
    baseline.value = member;
    Object.assign(memberForm, {
      objectId: member.objectId,
      username: member.username || "",
      password: "",
      name: member.name || "",
      email: member.email || "",
      roleId: member.roleId || undefined,
      organizationIds: Array.isArray(member.organizationIds) && member.organizationIds.length
        ? [...member.organizationIds]
        : member.organizationId
          ? [member.organizationId]
          : [],
      scopeIds: Array.isArray(member.scopeIds) ? [...member.scopeIds] : [],
      organizationAdmin: member.organizationAdmin === true,
      isDelete: member.isDelete === true,
    });
    memberFormRef.value?.clearValidate?.();
  } else {
    resetMemberForm();
  }
  memberModal.visible = true;
};

/**
 * 关闭成员弹窗且不修改服务端数据。
 * @returns {void} 关闭弹窗并清空表单缓存。
 */
const closeMemberModal = () => {
  if (blockedReason.value || baseline.value?.editVersion && !members.value.includes(baseline.value)) void reloadMembers();
  choice.value = null;
  memberModal.visible = false;
  preview.value = false;
  blockedReason.value = "";
  currentSnapshot.value = null;
  readError.value = "";
  baseline.value = null;
  resetMemberForm();
};

// 仅保留实际变更。预览组件只接收重置意图，不接收明文口令。
const patch = computed(() => {
  const result = {};
  if (!baseline.value) return result;
  for (const key of ["name", "email", "roleId", "organizationIds", "scopeIds", "organizationAdmin", "isDelete"]) {
    const value = memberForm[key];
    if (JSON.stringify(value ?? null) !== JSON.stringify(baseline.value[key] ?? null)) {
      result[key] = Array.isArray(value) ? [...value] : value;
    }
  }
  if (memberForm.password) result.resetting = true;
  return result;
});
const hasChange = computed(() => Object.keys(patch.value).length > 0);

/** @returns {Promise<void>} 已确认编辑身份后只读查询，失败保留草稿且不能重发写入。 */
async function readLatest() {
  if (memberModal.submitting || !blockedReason.value || !baseline.value?.editVersion) return;
  memberModal.submitting = true;
  readError.value = "";
  currentSnapshot.value = null;
  try {
    const fresh = await getMemberSnapshot(memberForm.objectId);
    if (fresh?.objectId !== memberForm.objectId || !fresh.editVersion || fresh.username !== baseline.value.username) {
      throw new Error("成员标识或账号已变化，请刷新列表后确认");
    }
    currentSnapshot.value = fresh;
  } catch (error) {
    readError.value = error.message || "无法读取当前成员，请重试";
  } finally {
    memberModal.submitting = false;
  }
}

/** @returns {void} 仅经显式选择，用新快照替换编辑对象并清除所有输入，列表在关闭后重新读取。 */
function adoptLatest() {
  const fresh = currentSnapshot.value;
  if (!fresh || memberModal.submitting) return;
  blockedReason.value = "";
  readError.value = "";
  currentSnapshot.value = null;
  preview.value = false;
  baseline.value = fresh;
  const { name, email, roleId, organizationAdmin, isDelete } = fresh;
  Object.assign(memberForm, { name, email, organizationAdmin, isDelete, roleId: roleId || undefined, password: "",
    scopeIds: [...fresh.scopeIds], organizationIds: [...fresh.organizationIds] });
  memberFormRef.value?.clearValidate?.();
}

/**
 * 提交成员新增或编辑。密码为空时不会发送给 BFF，以避免编辑资料时意外重置密码。
 * @returns {Promise<void>} 保存成功后刷新成员列表并显示统一通知；失败时保留弹窗数据供修正。
 */
const submitMember = async () => {
  if (memberModal.submitting || !memberModal.visible || blockedReason.value) return;
  let editing = false;
  memberModal.submitting = true;
  try {
    await memberFormRef.value.validate();
    if (!await confirmChoice()) throw new Error("无法确认原岗位权限，请取消后重查配置并重新选择。");
    if (memberModal.mode === "edit") {
      if (!preview.value) {
        preview.value = true;
        return;
      }
      if (!hasChange.value) return;
      const { resetting, ...body } = patch.value;
      if (resetting) body.password = memberForm.password;
      editing = true;
      if (baseline.value.editVersion) {
        await saveReviewedMember(memberForm.objectId, { ...body, expectedVersion: baseline.value.editVersion });
      } else {
        await updateOrganizationMember(memberForm.objectId, body);
      }
    } else {
      const payload = {
        username: memberForm.username,
        name: memberForm.name,
        email: memberForm.email,
        roleId: memberForm.roleId,
        organizationIds: [...memberForm.organizationIds],
        scopeIds: [...memberForm.scopeIds],
        organizationAdmin: memberForm.organizationAdmin,
        isDelete: memberForm.isDelete,
      };
      if (memberForm.password) payload.password = memberForm.password;
      await createOrganizationMember(payload);
    }
    ElMessage.success({ message: "成员账号与授权已保存。", grouping: true, duration: 2000 });
    baseline.value = null;
    closeMemberModal();
    await reloadMembers();
  } catch (error) {
    if (error?.errorFields) return;
    if (editing && (error.code === "MEMBER_CHANGED" || !error.status || error.status >= 500 ||
        [401, 408, 409].includes(error.status))) {
      blockedReason.value = error.code === "MEMBER_CHANGED"
        ? "该成员资料已变化，本次未保存。请先核对服务器资料，或取消后刷新。"
        : "本次修改结果未确认，不会自动重发。请核对服务器资料。密码是否已重置无法在这里确认。";
      return;
    }
    ElNotification.error({ title: "保存失败", message: error?.message || "成员信息未能保存，请检查输入后重试。" });
  } finally {
    memberModal.submitting = false;
  }
};

/**
 * 处理成员搜索，关键词变化后回到第一页以避免页码超出新的检索结果范围。
 * @param {Event} [event] 按键或点击。输入法组字不触发查询。
 * @returns {Promise<void>} 新检索条件下的成员列表加载完成后兑现。
 */
const handleMemberSearch = async (event) => {
  if (event?.isComposing || event?.keyCode === 229) return;
  draft.keyword = draft.keyword.trim();
  Object.assign(memberQuery, draft);
  memberQuery.page = 1;
  await reloadMembers();
};

/**
 * 响应组织树节点选择，将右侧列表限制到当前组织并回到第一页。
 * @param {Record<string, unknown> | undefined} data Element Plus Tree 当前选中的节点数据。
 * @param {{key?: string} | undefined} node Element Plus Tree 当前选中的节点实例。
 * @returns {Promise<void>} 更新组织筛选状态并刷新成员列表；空选择不会改变已有节点。
 */
const handleOrganizationSelect = async (data, node) => {
  const organizationId = data?.key || data?.value || node?.key || "";
  if (!organizationId) return;
  selectedOrganizationId.value = organizationId;
  memberQuery.organizationId = organizationId;
  memberQuery.page = 1;
  await reloadMembers();
};

/**
 * 清除组织节点筛选，恢复查看当前企业全部成员。
 * @returns {Promise<void>} 清空组织范围并重新加载第一页成员。
 */
const clearOrganizationFilter = async () => {
  selectedOrganizationId.value = "";
  memberQuery.organizationId = "";
  memberQuery.includeDescendants = true;
  memberQuery.page = 1;
  await reloadMembers();
};

/**
 * 切换“直属/包含下级”范围，并保持当前组织节点不变。
 * @returns {Promise<void>} 组织范围改变后重新加载第一页成员。
 */
const handleOrganizationScopeChange = async () => {
  if (!selectedOrganizationId.value) return;
  memberQuery.page = 1;
  await reloadMembers();
};

/**
 * 处理 Element Plus 分页器的每页数量变化并回到第一页。
 * @param {number} pageSize 最新每页数量。
 * @returns {Promise<void>} 页码状态更新并加载对应成员页后兑现。
 */
const handleMemberPageSizeChange = async (pageSize) => {
  memberQuery.page = 1;
  memberQuery.pageSize = Number(pageSize) || 10;
  await reloadMembers();
};

/**
 * 处理 Element Plus 分页器的当前页变化。
 * @param {number} page 当前页码，从 1 开始。
 * @returns {Promise<void>} 页码状态更新并加载对应成员页后兑现。
 */
const handleMemberPageChange = async (page) => {
  if (memberLoading.value || memberLoadError.value || Number(page) === memberQuery.page) return;
  memberQuery.page = Number(page) || 1;
  await reloadMembers();
};

onMounted(() => {
  void refreshMemberPage();
});
</script>

<style lang="scss" scoped>
.scope-use { margin-bottom: 6px; max-width: 100%; white-space: normal; height: auto; }
.scope-impact { line-height: 1.6; overflow-wrap: anywhere; color: var(--app-ink); }
.scope-impact strong { color: var(--el-color-danger); }
.member-page {
  display: flex;
  height: 100%;
  min-width: 0;
  min-height: 0;
  gap: 0;
  flex-direction: column;
}

.member-page > .list-page__top { max-height: 54%; overflow-y: auto; overflow-wrap: anywhere; }

.member-page__middle {
  display: flex;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  flex: 1 1 auto;
}

.member-page__filter-bar {
  display: flex;
  min-width: 0;
  margin-bottom: var(--app-space);
  padding: 12px 16px;
  background: var(--app-surface);
  border: 1px solid var(--app-border-soft);
  border-radius: var(--app-radius);
  box-shadow: var(--app-shadow-soft);
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.member-page__filter-label {
  color: var(--app-ink);
  font-size: 13px;
  font-weight: 700;
}

.member-page__heading-actions,
.member-page__row-actions {
  display: flex;
  gap: 8px;
  align-items: center;
}

.member-page__heading-actions {
  flex-wrap: wrap;
  justify-content: flex-end;
}

.member-page__workspace {
  display: grid;
  width: 100%;
  min-width: 0;
  min-height: 0;
  flex: 1 1 auto;
  grid-template-columns: minmax(220px, 280px) minmax(0, 1fr);
  gap: 20px;
}

.member-page__organization-card,
.member-page__table-card {
  display: flex;
  min-height: 0;
  flex-direction: column;
}

.member-page__organization-card :deep(.el-card__body),
.member-page__table-card :deep(.el-card__body) {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex: 1 1 auto;
  flex-direction: column;
}

.member-page__tree-tip {
  margin: 0;
  color: var(--app-muted);
  font-size: 12px;
  line-height: 1.6;
}

.member-page__organization-tree {
  min-width: 0;
  min-height: 240px;
  flex: 1 1 auto;
}

.member-page__filters {
  min-width: 0;
  width: 100%;
  select {
    max-width: min(100%, 190px);
    min-height: 32px;
    border: 1px solid var(--app-border-soft);
    color: var(--app-ink);
    background: var(--app-surface);
    border-radius: var(--app-radius-sm);
  }
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.member-page__table-card {
  display: flex;
  min-height: 0;
  flex: 1 1 auto;
  flex-direction: column;
}

.member-page__tip {
  overflow-wrap: anywhere;  margin: 0;
  color: var(--app-muted);
  font-size: 13px;
  line-height: 1.7;
}

.member-page__table {
  min-width: 0;
  min-height: 0;
}

.member-page__table-wrap {
  min-width: 0;
  min-height: 0;
  overflow: auto;
  flex: 1 1 auto;
}

.member-page__scope-list {
  display: block;
  overflow: visible;
  white-space: normal;
  overflow-wrap: anywhere;
}

.member-page__pagination {
  justify-content: flex-end;
  flex: 0 0 auto;
  padding-top: var(--app-space);
}

.member-page__row-actions {
  min-height: 24px;
  flex-wrap: wrap;
  justify-content: center;
}

.member-page__member-search {
  width: 240px;
}

@media (max-width: 768px) {
  .member-page {
    min-height: 0;
  }

  .member-page__workspace {
    display: flex;
    flex: 0 0 auto;
    flex-direction: column;
    gap: var(--app-space);
  }

  .member-page__organization-card {
    min-height: 220px;
    flex: 0 0 auto;
  }

  .member-page__table-card {
    min-height: 360px;
    flex: 0 0 auto;
  }

  .member-page__table-wrap {
    min-height: 240px;
    max-height: 420px;
  }

  .member-page__heading-actions {
    justify-content: flex-start;
  }

  .member-page__filter-bar {
    align-items: flex-start;
    flex-direction: column;
  }

  .member-page__filters {
    justify-content: flex-start;
  }

  .member-page__member-search {
    width: min(100%, 240px);
  }
}
.member-page__cards {
  overflow-wrap: anywhere;
  article { border-bottom: 1px solid var(--app-border-soft); padding: 12px 0; font-size: 13px; line-height: 1.6; }
  p { margin: 4px 0; }
  .el-button { min-height: 36px; }
}
.member-page__suggest {
  display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 8px; max-height: 150px; overflow: auto;
  button { max-width: 100%; min-height: 32px; color: var(--app-primary); background: var(--app-surface); border: 1px solid var(--app-border); border-radius: var(--app-radius-sm); cursor: pointer; overflow-wrap: anywhere; }
  button:disabled { opacity: .55; cursor: not-allowed; }
}
</style>
