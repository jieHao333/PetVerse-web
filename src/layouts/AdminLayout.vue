<script setup>
import { nextTick, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Monitor } from '@element-plus/icons-vue'

const route = useRoute()

// 后台管理左侧菜单：全部为管理员专属功能，入口与路由 meta.roles、后端校验三重把关
const ADMIN_MENUS = [
  { path: '/admin/merchant-manage', label: '商家管理' },
  { path: '/admin/activities', label: '活动管理' },
  { path: '/admin/merchant-audit', label: '入驻审批' },
  { path: '/admin/vet-audit', label: '宠医审批' },
  { path: '/admin/coupons', label: '优惠券管理' },
  { path: '/admin/bi', label: '数据看板' },
  { path: '/admin/kb', label: '知识库' },
  { path: '/admin/ai-extensions', label: 'AI扩展' },
]

const isActive = (path) => route.path === path || route.path.startsWith(`${path}/`)

// 窄屏下菜单收成横向可滚动标签：切换页面时把当前项滚进可视区，
// 避免直接打开靠后的模块（如优惠券管理）时高亮项藏在屏幕外
const navRef = ref(null)
const revealActive = async () => {
  await nextTick()
  navRef.value
    ?.querySelector('.admin-nav-item.active')
    ?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
}
onMounted(revealActive)
watch(() => route.path, revealActive)
</script>

<template>
  <div class="admin-layout">
    <!-- 左侧后台菜单：吸顶铺满视口高度，窄屏自动收成顶部横向标签 -->
    <aside class="admin-side">
      <div class="admin-side-panel">
        <div class="admin-side-head">
          <span class="admin-side-mark">
            <el-icon :size="17"><Monitor /></el-icon>
          </span>
          <div class="admin-side-titles">
            <span class="admin-side-title">后台管理</span>
          </div>
        </div>
        <nav ref="navRef" class="admin-nav" aria-label="后台管理导航">
          <router-link
            v-for="item in ADMIN_MENUS"
            :key="item.path"
            :to="item.path"
            class="admin-nav-item"
            :class="{ active: isActive(item.path) }"
          >
            <span class="admin-nav-label">{{ item.label }}</span>
          </router-link>
        </nav>
      </div>
    </aside>

    <main class="admin-main">
      <router-view v-slot="{ Component }">
        <transition name="fade-slide" mode="out-in">
          <component :is="Component" />
        </transition>
      </router-view>
    </main>
  </div>
</template>

<style scoped>
.admin-layout {
  flex: 1;
  display: flex;
  align-items: stretch;
  width: 100%;
  min-width: 0;
  min-height: calc(100vh - 60px);
}
.admin-side {
  position: sticky;
  top: 60px;
  align-self: flex-start;
  flex: 0 0 232px;
  width: 232px;
  height: calc(100vh - 60px);
  padding: 20px 0 24px 20px;
  box-sizing: border-box;
}
.admin-side-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: 16px 12px 14px;
  border-radius: var(--pv-radius-lg);
  background-color: var(--pv-glass-2);
  background-image: var(--pv-glass-sheen);
  backdrop-filter: var(--pv-glass-blur);
  -webkit-backdrop-filter: var(--pv-glass-blur);
  border: 1px solid var(--pv-glass-line);
  box-shadow: var(--pv-glass-shadow), var(--pv-glass-ring);
  overflow-y: auto;
}
.admin-side-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 4px 8px 14px;
  margin-bottom: 8px;
  border-bottom: 1px solid var(--pv-border);
}
.admin-side-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  color: #fff;
  background: var(--pv-ink-glass);
  box-shadow: var(--pv-ink-glass-shadow);
}
.admin-side-titles {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.25;
}
.admin-side-title {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.2px;
  color: var(--pv-ink);
}
.admin-side-sub {
  margin-top: 3px;
  font-size: 10px;
  letter-spacing: 1.1px;
  color: var(--pv-text-secondary);
}
.admin-nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.admin-nav-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid transparent;
  color: var(--pv-text-secondary);
  font-size: 14px;
  font-weight: 500;
  text-decoration: none;
  cursor: pointer;
  transition: background 0.2s, color 0.2s, box-shadow 0.2s, border-color 0.2s;
}
.admin-nav-item:hover {
  opacity: 1;
  background: rgba(255, 255, 255, 0.55);
  color: var(--pv-ink);
}
.admin-nav-item.active {
  color: var(--pv-ink);
  font-weight: 600;
  background-color: var(--pv-glass-4);
  background-image: var(--pv-glass-sheen);
  border-color: var(--pv-glass-line);
  box-shadow: 0 6px 16px -8px rgba(23, 24, 28, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.95);
}
.admin-nav-item.active::before {
  content: '';
  position: absolute;
  left: -1px;
  top: 50%;
  width: 3px;
  height: 16px;
  border-radius: 0 3px 3px 0;
  background: var(--pv-ink);
  transform: translateY(-50%);
}
.admin-nav-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.admin-main {
  flex: 1;
  min-width: 0;
}
/* 子页面原本按「顶栏下整页」设计（自带 40px 左右留白与全屏最小高度），
   放进后台布局后收紧留白并与侧栏顶部对齐，避免出现双重边距 */
.admin-main :deep(.page) {
  min-height: 0;
}
.admin-main :deep(.page-container) {
  min-height: 0;
  padding: 20px 28px 48px;
}
.admin-main :deep(.kb-page) {
  max-width: none;
  padding: 20px 28px 48px;
}
@media (max-width: 900px) {
  .admin-layout {
    flex-direction: column;
    min-height: 0;
  }
  .admin-side {
    position: static;
    flex: none;
    width: 100%;
    height: auto;
    padding: 16px 16px 0;
  }
  .admin-side-panel {
    height: auto;
    padding: 10px;
    overflow: visible;
  }
  .admin-side-head {
    display: none;
  }
  .admin-nav {
    flex-direction: row;
    gap: 6px;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
  }
  .admin-nav::-webkit-scrollbar {
    display: none;
  }
  .admin-nav-item {
    flex-shrink: 0;
    padding: 8px 12px;
    white-space: nowrap;
  }
  .admin-nav-item.active::before {
    display: none;
  }
  .admin-main :deep(.page-container),
  .admin-main :deep(.kb-page) {
    padding: 16px 16px 32px;
  }
}
</style>
