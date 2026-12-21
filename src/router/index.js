import { createRouter, createWebHistory } from 'vue-router'
import { clearAuth, confirmLogin, getToken, hasRole, isTokenExpired, safeRedirect } from '@/utils/auth'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      // 主布局：顶栏仅挂载一次（logo 固定 PetVerse、导航列表固定），
      // 导航页作为子路由，切换时只重新加载下方内容区
      path: '/',
      component: () => import('@/layouts/MainLayout.vue'),
      meta: { requiresAuth: true },
      children: [
        // 首页、圈子与商城为游客开放只读浏览（public），写操作由页面内 requireLogin 拦截
        { path: '', name: 'home', component: () => import('@/views/Home.vue'), meta: { public: true } },
        { path: 'space', name: 'space', component: () => import('@/views/Space.vue'), meta: { public: true } },
        { path: 'space/:id', name: 'spaceDetail', component: () => import('@/views/SpaceDetail.vue'), meta: { public: true } },
        // 话题页：复用圈子组件，按话题(原分类)分页展示同一话题下的全部动态，从圈子话题标签新标签页打开
        { path: 'space/topic/:category', name: 'spaceTopic', component: () => import('@/views/Space.vue'), meta: { public: true } },
        { path: 'friends', name: 'friends', component: () => import('@/views/Friends.vue') },
        // 一对一聊天页：从用户主页或消息列表新标签页打开，非好友也能先发一条招呼
        { path: 'chat/:userId', name: 'chat', component: () => import('@/views/Chat.vue') },
        { path: 'pet-chat', name: 'petChat', component: () => import('@/views/PetChat.vue') },
        // 旧知识库地址兼容：现已收进后台管理（/admin/kb），保留跳转避免旧链接失效
        { path: 'kb', redirect: { name: 'knowledgeBase' } },
        { path: 'shop', name: 'shop', component: () => import('@/views/Shop.vue'), meta: { public: true } },
        { path: 'shop/product/:id', name: 'productDetail', component: () => import('@/views/ProductDetail.vue'), meta: { public: true } },
        // 大促活动：列表与详情游客可浏览（public），秒杀下单由页面内 requireLogin 拦截
        { path: 'activities', name: 'activities', component: () => import('@/views/ActivityList.vue'), meta: { public: true } },
        { path: 'activities/:id', name: 'activityDetail', component: () => import('@/views/ActivityDetail.vue'), meta: { public: true } },
        {
          // 领券中心：普通用户领取优惠券、查看我的优惠券
          path: 'coupons',
          name: 'couponCenter',
          component: () => import('@/views/CouponCenter.vue'),
          meta: { requiresAuth: true },
        },
        {
          // 宠医问诊：列表与详情游客可浏览，发起问诊/查看我的问诊由页面内 requireLogin 拦截
          path: 'clinic',
          name: 'clinic',
          component: () => import('@/views/Clinic.vue'),
          meta: { public: true },
        },
        {
          path: 'clinic/vet/:id',
          name: 'vetDetail',
          component: () => import('@/views/VetDetail.vue'),
          meta: { public: true },
        },
        {
          // 宠医入驻申请：填写执业资质信息，提交后等待管理员审批
          path: 'clinic/apply',
          name: 'vetApply',
          component: () => import('@/views/VetApply.vue'),
          meta: { requiresAuth: true },
        },
        {
          // 宠医工作台：入驻宠医管理问诊费/接诊状态并处理问诊单
          path: 'clinic/workbench',
          name: 'vetWorkbench',
          component: () => import('@/views/VetWorkbench.vue'),
          meta: { requiresAuth: true },
        },
        {
          // 问诊详情：病情信息、会话消息、支付/取消/结束操作
          path: 'clinic/consult/:id',
          name: 'consultDetail',
          component: () => import('@/views/ConsultDetail.vue'),
          meta: { requiresAuth: true },
        },
        { path: 'shop/product/:id/review', name: 'productReview', component: () => import('@/views/ProductReview.vue') },
        { path: 'shop/my-reviews', name: 'myReviews', component: () => import('@/views/MyReviews.vue') },
        { path: 'shop/store/:id', name: 'shopStore', component: () => import('@/views/ShopStore.vue'), meta: { public: true } },
        { path: 'shop/cart', name: 'shopCart', component: () => import('@/views/Cart.vue') },
        { path: 'shop/orders', name: 'shopOrders', component: () => import('@/views/MyOrders.vue') },
        {
          // 后台管理：顶栏只保留一个「后台管理」入口（仅管理员可见），
          // 进入后由 AdminLayout 在左侧统一展示各管理模块，默认落到数据看板
          path: 'admin',
          component: () => import('@/layouts/AdminLayout.vue'),
          redirect: { name: 'adminBi' },
          meta: { requiresAuth: true, roles: ['ADMIN'] },
          children: [
            {
              // 数据中台 BI 看板：资产总量/指标趋势/热门商品/画像与事件明细，仅管理员
              path: 'bi',
              name: 'adminBi',
              component: () => import('@/views/AdminBi.vue'),
            },
            {
              // 知识库管理：AI 顾问检索用的养宠语料（md / pdf / docx / doc），仅管理员
              path: 'kb',
              name: 'knowledgeBase',
              component: () => import('@/views/KnowledgeBase.vue'),
            },
            {
              // 管理端营销活动配置：新建/发布/下线/删除活动，配置活动商品与库存
              path: 'activities',
              name: 'adminActivities',
              component: () => import('@/views/AdminActivities.vue'),
            },
            {
              // 管理端优惠券管理：新建/发放/暂停/删除优惠券，查看兑换码
              path: 'coupons',
              name: 'adminCoupons',
              component: () => import('@/views/AdminCoupons.vue'),
            },
            {
              path: 'merchant-audit',
              name: 'adminMerchantAudit',
              component: () => import('@/views/AdminMerchantAudit.vue'),
            },
            {
              // 宠医入驻审批：审核执业资质，通过后生成宠医资料并开放问诊
              path: 'vet-audit',
              name: 'adminVetAudit',
              component: () => import('@/views/AdminVetAudit.vue'),
            },
            {
              // 管理端商家管理：店铺列表、封禁/解封
              path: 'merchant-manage',
              name: 'adminMerchantManage',
              component: () => import('@/views/AdminMerchantManage.vue'),
            },
            {
              // AI 扩展管理：为对话 Agent 接入 MCP 远程工具与 Skill 技能指令，仅管理员
              path: 'ai-extensions',
              name: 'adminAiExtensions',
              component: () => import('@/views/AdminAiExtensions.vue'),
            },
          ],
        },
        { path: 'profile', name: 'profile', component: () => import('@/views/Profile.vue') },
        { path: 'notifications', name: 'notifications', component: () => import('@/views/Notifications.vue') },
        { path: 'user/:id', name: 'userProfile', component: () => import('@/views/UserProfile.vue') },
      ],
    },
    {
      path: '/pet/profile/:id',
      name: 'petProfileEdit',
      component: () => import('@/views/PetProfileEdit.vue'),
      meta: { requiresAuth: true },
    },
    {
      // 宠物身份证页：可选 ID，未指定时展示首只已签发身份卡的宠物
      path: '/pet/identity/:id?',
      name: 'petIdentity',
      component: () => import('@/views/PetIdentity.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/my-spaces',
      name: 'mySpaces',
      component: () => import('@/views/MySpaces.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/merchant-apply',
      name: 'merchantApply',
      component: () => import('@/views/MerchantApply.vue'),
      meta: { requiresAuth: true },
    },
    {
      path: '/merchant-center',
      name: 'merchantCenter',
      component: () => import('@/views/MerchantCenter.vue'),
      meta: { requiresAuth: true, roles: ['MERCHANT', 'ADMIN'] },
    },
    {
      // 商家活动报名：平台发布活动后商家自助报名本店商品，设置活动价与活动库存
      path: '/merchant/activities',
      name: 'merchantActivities',
      component: () => import('@/views/MerchantActivities.vue'),
      meta: { requiresAuth: true, roles: ['MERCHANT', 'ADMIN'] },
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('@/views/Login.vue'),
    },
    {
      path: '/register',
      name: 'register',
      component: () => import('@/views/Register.vue'),
    },
  ],
})

// 全局路由守卫（后端网关也会校验，此处仅优化体验）：
// 游客可免登录浏览首页、圈子与商城（meta.public），进入其他页面才提示登录并记录回跳地址；
// 角色不足回首页。未登录跳登录页时带 redirect，登录成功后回到操作前那一页
router.beforeEach(async (to, from) => {
  // 导航前先本地校验令牌有效期：过期即按游客处理，不必等页面里某个请求 401 回来才纠正
  // （那段时间页面仍按已登录渲染，用户还会被推荐、轮询这些后台请求的 401 弹框打断）
  const token = getToken()
  if (token && isTokenExpired(token)) {
    clearAuth()
  }
  if (getToken()) {
    if (to.name === 'login' || to.name === 'register') {
      return safeRedirect(to.query.redirect) || { name: 'home' }
    }
    if (to.meta.roles) {
      // 用户可拥有多角色（role 为逗号分隔串），满足 meta.roles 中任一角色即可进入
      if (!to.meta.roles.some((r) => hasRole(r))) {
        return { name: 'home' }
      }
    }
    return true
  }
  if (!to.meta.requiresAuth || to.meta.public) {
    return true
  }
  const redirect = to.fullPath
  // 新标签页首次导航没有来源页，取消导航只会留下一张空白页，因此直接带去登录页
  if (!from.name) {
    return { name: 'login', query: { redirect } }
  }
  // 站内跳转：取消本次导航让用户留在当前页，确认「去登录」后再跳
  return (await confirmLogin()) ? { name: 'login', query: { redirect } } : false
})

export default router
