<template>
  <section class="module-page list-page">
    <CommonPage ref="commonPage" @saved="refreshGuide" :className="'Module'" @add="handleAdd" :innerContainer="true" innerContainerTitle="新增">
      <template #top="{ draftModule }">
        <header class="module-page__heading management-page__heading">
          <div>
            <span class="management-page__eyebrow">导航与权限</span>
            <h1>模块管理</h1>
            <p>维护后台菜单模块及其子路由，路由可关联到已配置的数据表页面或组件。</p>
          </div>
        </header>
        <SetupBar ref="guide">
          <template #default="{ page, blocked }">
            <el-button v-if="page.canDraftMenu" :disabled="blocked" size="small" @click="draftModule(page.pageId)">携此页新建模块草稿</el-button>
          </template>
        </SetupBar>
      </template>
      <!-- 路由列表 -->
      <template #innerContainer="{ record }">
        <el-table size="small" width="100%" class="module-page__route-table" :data="formattingData(record.routes)" row-key="objectId" border>
          <el-table-column
            v-for="column in columns"
            :key="column.key"
            :prop="column.dataIndex"
            :label="column.title"
            :width="column.width"
            :min-width="column.minWidth || (column.width ? undefined : 140)"
            :fixed="column.fixed"
            :class-name="column.className"
          >
          <template #default="{ row, $index }">
            <template v-if="column.key === 'operation'">
              <div class="module-page__row-actions">
                <span class="table-operation">
                  <el-button size="small" @click="handleEdit(record, $index)" v-permission="['permission:edit', permissions]">
                    修改
                  </el-button>
                  <el-divider direction="vertical" />
                  <el-popconfirm title="删除路由后不可恢复，确定继续吗？" confirm-button-text="删除" cancel-button-text="取消"
                    @confirm="handleDelete(record, $index)">
                    <template #reference>
                    <el-button size="small" type="danger" v-permission="['permission:remove', permissions]">
                      删除
                    </el-button>
                    </template>
                  </el-popconfirm>
                </span>
              </div>
            </template>
            <template v-else>
              <el-tooltip placement="top" :content="String(row[column.key]?.name || row[column.key] || '')">
                <template #content>
                  <span>
                    {{
                      row[column.key]?.name || row[column.key]
                    }}
                  </span>
                </template>
                <p class="module-page__cell-text">
                  {{
                    row[column.key]?.name || row[column.key]
                  }}
                </p>
              </el-tooltip>
            </template>
          </template>
          </el-table-column>
        </el-table>
      </template>
    </CommonPage>

    <!-- 路由编辑 -->
    <CommonForm :className="'Route'" displayName="路由" :fields="formFields" :editState="editState" :type="modalState.type"
      v-model="modalState.show" :saving="saving" @onOk="handleSubmit"></CommonForm>
  </section>
</template>

<script setup>
import SetupBar from "@/components/SetupBar.vue";
const guide = ref(null);
import CommonPage from "@/components/CommonPage.vue";
import { reactive, ref, watch } from "vue";
import moment from "moment";
import { deepClone } from "@/utils/utils";
import {
  UpdateById,
  UpdateRoute,
  ModuleUpdateRoute,
  DeleteRoute,
} from "@/service/module.service";
import CommonForm from "@/components/CommonForm.vue";
import { findAll, findSchema } from "@/service/base.service";
import { defaultFields } from "@/service/schema.service";

import { Mixins } from "@/mixins";
import Parse from "@/service/parse-client";

const { queryPermission } = Mixins();

/**
 * 查询“路由管理”页面对应的 Route 元数据标识。
 * @returns {Promise<string | undefined>} 找到时返回 Route 的 objectId；元数据尚未初始化时返回 undefined。
 * @throws {Error} BFF 请求失败时向页面 Suspense 边界抛出异常。
 */
const queryRouteId = async () => {
  const query = new Parse.Query("Route");
  query.equalTo("targetClass", "Route");
  const result = await query.first();
  return result?.id;
};
const routeId = await queryRouteId();
const permissions = await queryPermission(routeId);

const commonPage = ref();
/** @returns {void} 模块新增、修改和删除成功后刷新本人的开通目标，未开启引导不查询。 */
function refreshGuide() { if (guide.value?.active) void guide.value.refresh(); }
const saving = ref(false);
const modalState = reactive({
  type: "add",
  show: false,
});
const editState = reactive({});
watch(
  () => modalState.show,
  (n) => {
    if (!n) {
      Object.keys(fields).forEach((key) => {
        editState[key] = fields[key].defaultValue || undefined;
      });
    }
  },
  { deep: true }
);

/* 添加路由 */
const handleAdd = (arg) => {
  modalState.type = "add";
  modalState.show = true;
  editState["moduleId"] = arg.objectId;
  editState["routes"] = arg.routes || [];
};

/**
 * 按当前记录回填所有路由字段，缺失字段也覆盖旧值，避免连续编辑串用上次输入。
 * @param {object} record 必填，包含 routes 的模块记录。
 * @param {number} index 必填，当前路由在 routes 中的索引，从 0 开始。
 * @returns {void} 更新编辑快照并打开弹窗，不修改原始记录。
 */
const handleEdit = (record, index) => {
  editState["moduleId"] = record.objectId;
  editState["routes"] = deepClone(record.routes);
  modalState.type = "edit";
  Object.keys(fields).forEach((key) => {
    editState[key] = record.routes[index][key];
  });
  editState["index"] = index;
  modalState.show = true;
};

/**
 * 删除已确认的子路由并同步模块引用，始终使用新数组，不在请求成功前移除界面记录。
 * @param {object} record 必填，包含 routes 的模块记录。
 * @param {number} index 必填，要删除路由的数组索引，从 0 开始。
 * @returns {Promise<void>} 成功或失败后刷新服务端状态；Capture 负责请求失败提示。
 */
const handleDelete = async (record, index) => {
  try {
    await DeleteRoute(record.routes[index]);
    await ModuleUpdateRoute(
      record.objectId,
      record.routes.filter((item, routeIndex) => routeIndex !== index).map((item) => ({
        __type: "Pointer", className: "Route", objectId: item.objectId,
      }))
    );
  } finally {
    await commonPage.value.loadData(commonPage.value.queryState);
  }
};

/**
 * 保存路由元数据，写入期间锁定表单，失败保留输入供重试。
 * @param {Record<string, unknown>} arg 必填，已校验的路由字段。
 * @returns {Promise<void>} 成功关闭弹窗并刷新模块；错误由 Capture 显示。
 */
const handleSubmit = async (arg) => {
  if (saving.value) return;
  saving.value = true;
  try {
    switch (modalState.type) {
      case "add":
        await UpdateById(editState.moduleId, arg);
        break;
      case "edit":
        await UpdateRoute({ ...editState.routes[editState.index], ...arg });
        break;
      default:
        break;
    }
    modalState.show = false;
    await commonPage.value?.loadData(commonPage.value.queryState);
  } finally {
    saving.value = false;
  }
};
let fields = reactive({});
const columns = reactive([]);
const formFields = reactive({});
/* 获取table路由并且保存 */
const systemFields = defaultFields.map((item) => item.fieldName);
const loadFields = async () => {
  const result = await findSchema({ className: "Route" });
  if (!result) return;
  Object.keys(result.get("fields")).forEach((key) => {
    fields[key] = result.get("fields")[key];
    if (!systemFields.includes(key)) {
      formFields[key] = result.get("fields")[key];
    }
    if (fields[key].isTable) {
      columns.push({
        title: fields[key].chineseName,
        dataIndex: key,
        key: key,
        minWidth: 200,
      });
    }
  });
  columns.push({
    title: "操作",
    dataIndex: "operation",
    key: "operation",
    fixed: "right",
    minWidth: 160,
    className: "table-operation-column",
  });
};

const formattingData = (list) => {
  if (!list || !list.length) return [];
  return list.map((item) => {
    Object.keys(item).forEach((key) => {
      if (["updatedAt", "createdAt"].includes(key)) {
        item[key] = moment(item[key]).format("YYYY-MM-DD HH:mm:ss");
      }
    });
    return item;
  });
};

await loadFields();
await findAll("Route");
</script>

<style lang="scss" scoped>
.module-page {
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.module-page > .common-table {
  min-height: 0;
  flex: 1 1 auto;
}

.module-page__route-table {
  width: 100%;
  margin-bottom: 12px;
}

.module-page__row-actions {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  gap: 4px;
}

.module-page__cell-text {
  max-width: 240px;
  margin: 0;
  white-space: normal;
  overflow-wrap: anywhere;
}
</style>
