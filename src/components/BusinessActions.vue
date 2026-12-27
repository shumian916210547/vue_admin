<template>
  <div class="common-table__row-actions">
    <el-button
      size="small"
      v-permission="['permission:preview', permissions]"
      @click="emit('onPreview', row)"
    >
      查看
    </el-button>
    <template v-if="innerContainerTitle">
      <el-button
        size="small"
        v-permission="['permission:insertChildren', permissions]"
        @click="emit('onAdd', row)"
      >
        {{ innerContainerTitle }}
      </el-button>
      <el-divider direction="vertical" />
    </template>
    <el-button
      size="small"
      v-permission="['permission:edit', permissions]"
      @click="emit('onEdit', row)"
    >
      修改
    </el-button>
    <el-popconfirm
      title="删除后不可恢复，确定要继续吗？"
      confirm-button-text="删除"
      cancel-button-text="取消"
      width="260"
      @confirm="emit('onDelete', row)"
    >
      <template #reference>
        <el-button
          size="small"
          type="danger"
          v-permission="['permission:remove', permissions]"
        >
          删除
        </el-button>
      </template>
    </el-popconfirm>
  </div>
</template>
<script setup>
/** 复用现有行权限和删除确认。事件只传当前原行，交由父级业务入口再次鉴权。 */
defineProps({ row: Object, permissions: Array, innerContainerTitle: String });
const emit = defineEmits(["onPreview", "onAdd", "onEdit", "onDelete"]);
</script>
