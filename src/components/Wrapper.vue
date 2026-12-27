<template>
  <CommonPage
    :key="targetClass"
    personal-views
    :className="targetClass"
    :innerContainerTitle="false"
  >
    <template #top>
      <header class="management-page__heading">
        <div>
          <h1>{{ route.meta.title || "数据管理" }}</h1>
          <p>查询、查看和维护已授权的数据记录。</p>
        </div>
      </header>
    </template>
  </CommonPage>
</template>
  
  
<script setup>
import { computed } from "vue";
import { useRoute } from "vue-router";
import CommonPage from "@/components/CommonPage.vue";
const route = useRoute();
/** 当前路由绑定的数据表；切换 Wrapper 页面时重新建立该表的 Schema 和查询状态。 */
const targetClass = computed(() => route.meta.targetClass);
</script>
