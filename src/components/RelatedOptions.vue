<template>
  <div v-if="sources.available.value" class="related" :aria-busy="sources.pending.value">
    <span role="alert" v-if="sources.failed.value.length">选项未载入 · {{ sources.failed.value.map(item => item.text).join("、") }}</span>
    <el-button size="small" plain :disabled="busy" :loading="sources.pending.value"
      @click="sources.read(!!sources.failed.value.length)">
      {{ sources.failed.value.length ? '重试缺失选项' : '刷新关联选项' }}
    </el-button>
  </div>
</template>
<script setup>
defineProps({ sources:{type:Object,required:true},busy:Boolean });
</script>
<style scoped lang="scss">
.related {
  display: flex; align-items: center; flex-wrap: wrap; gap: 6px;
  overflow-wrap: anywhere;
  margin-block: 4px;
  font-size: var(--el-font-size-small);
  color: var(--el-color-danger);
}
</style>
