<template>
  <template v-if="column && record && (fields[column.key] || Object.keys(fields).length)">
    <template
      v-if="column.key == 'icon' && fields[column.key]?.type == 'String'"
    >
      <div class="common-fields__inline">
        <el-icon><component :is="getElementIcon(record[column.key])" /></el-icon>
        <p>{{ record[column.key] }}</p>
      </div>
    </template>
    <template
      v-else-if="
        (column.key == 'avatar' || column.key == 'image') &&
        fields[column.key]?.type == 'String'
      "
    >
      <div class="common-fields__inline">
        <el-image
          v-if="record[column.key]"
          loading="lazy"
          class="common-fields__image"
          :src="record[column.key]"
          :preview-src-list="[record[column.key]]"
          fit="cover"
          preview-teleported
          :alt="column.title || fields[column.key].chineseName || '图片字段'"
        >
          <template #error><span>无法加载</span></template>
        </el-image>
        <span v-else>未设置</span>
      </div>
    </template>
    <template
      v-else-if="
        fields[column.key]?.type == 'Array' && fields[column.key]?.isPointer
      "
    >
      <p v-for="(item, index) in record[column.key]" :key="index">
        {{ item?.name || item?.objectId }}
      </p>
    </template>
    <template v-else-if="fields[column.key]?.type == 'Object'">
      <details v-if="record[column.key] != null">
        <summary>展开{{ column.title || "对象" }}详情</summary>
        <pre>{{ data_dict(column, record, fields) }}</pre>
      </details>
      <span v-else>未设置</span>
    </template>
    <template v-else-if="fields[column.key]?.type == 'Array'">
      <span v-for="(item, index) in record[column.key]" :key="index">
        {{ item }}<br />
      </span>
    </template>
    <template v-else-if="fields[column.key]?.type == 'Date'">
      <p>
        {{ data_dict(column, record, fields) || "未设置" }}
      </p>
    </template>
    <template v-else-if="fields[column.key]?.type == 'Pointer'">
      <p>
        {{ data_dict(column, record, fields) || "未设置" }}
      </p>
    </template>
    <template v-else>
      <p>{{ data_dict(column, record, fields) }}</p>
    </template>
  </template>
</template>

<script setup>
import { data_dict } from "@/utils/dataDict";
import { getElementIcon } from "@/utils/element";
const props = defineProps({
  column: {
    required: true,
    type: Object,
  },
  record: {
    required: true,
    type: Object,
  },
  fields: {
    required: true,
    type: Object,
    default: () => new Object(),
  },
});
</script>

<style lang="scss" scoped>
p, pre { margin: 0; overflow-wrap: anywhere; }
pre { white-space: pre-wrap; text-align: start; max-height: 14rem; overflow: auto; }
summary { color: var(--el-color-primary); cursor: pointer; }

.common-fields__inline {
  display: flex;
  align-items: center;
  gap: var(--app-space-sm);
}

.common-fields__image {
  width: 64px;
  height: 48px;
  border: 1px solid var(--app-border-soft);
  border-radius: var(--app-radius-xs);
}
</style>
