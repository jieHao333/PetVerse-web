<script setup>
import { onBeforeUnmount, onMounted } from 'vue'
// Element Plus 全局中文语言包（分页、空状态、确认框等文案）
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { installGlassOptics } from '@/utils/glassOptics'

// 液态玻璃边缘折射：顶栏与各浮层挂上 SVG 位移滤镜
let disposeOptics = null
onMounted(() => {
  disposeOptics = installGlassOptics()
})
onBeforeUnmount(() => {
  disposeOptics?.()
})
</script>

<template>
  <el-config-provider :locale="zhCn">
    <router-view v-slot="{ Component }">
      <transition name="fade-slide" mode="out-in">
        <component :is="Component" />
      </transition>
    </router-view>
  </el-config-provider>
</template>

<style scoped>
</style>
