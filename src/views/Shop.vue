<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Search, ShoppingCart } from '@element-plus/icons-vue'
import { pageProducts } from '@/api/shop'
import { getCurrentActivities } from '@/api/activity'
import { getRecommendations, readRecommendCache, writeRecommendCache } from '@/api/ai'
import { authVersion, isLoggedIn, requireLogin } from '@/utils/auth'
import { trackExposure, trackClick, trackSearch } from '@/utils/track'

const router = useRouter()

// 登录态走响应式 store：令牌失效后「猜你喜欢」需要立刻消失，不能让旧身份的个人化数据留在页面上
const loggedIn = computed(() => isLoggedIn())

const products = ref([])
const total = ref(0)
const pageNum = ref(1)
// 每页 14 条 = 宽屏 7 列 × 2 行，与下方 product-grid 列数对齐，保证每页恰好铺满整数行
const pageSize = ref(14)
const keyword = ref('')
const category = ref('')
const loading = ref(false)

// 商品类型：与后端 category 字段约定一致
const categories = [
  { value: 1, label: '宠物用品' },
  { value: 2, label: '宠物食品' },
  { value: 3, label: '活体宠物' },
]

const categoryTagType = (code) => ({ 1: 'primary', 2: 'warning', 3: 'danger' })[code] || 'info'

const loadProducts = async () => {
  loading.value = true
  try {
    const data = await pageProducts({
      pageNum: pageNum.value,
      pageSize: pageSize.value,
      keyword: keyword.value || undefined,
      category: category.value || undefined,
    })
    products.value = data.records || []
    // 后端 Long 统一序列化为字符串，total 需还原为数字供分页组件使用
    total.value = Number(data.total || 0)
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  loadProducts()
  loadActivities()
  // 「猜你喜欢」依赖个人画像走 ai-service，游客不请求：推荐接口不在网关 public-get-paths 里，
  // 带着过期令牌去请求必然 401，进商城就被弹登录框
  if (loggedIn.value) loadRecommend()
})

/* ==================== 大促活动入口 ==================== */

// 当前进行中/即将开始的活动，用于商城顶部活动条：让用户能发现秒杀与满减入口
const activities = ref([])

const loadActivities = async () => {
  try {
    const res = await getCurrentActivities()
    // 拦截器已解包，拿到的直接是活动数组
    activities.value = res || []
  } catch (e) {
    // 活动服务不可用时不展示活动条，不影响正常购物
    activities.value = []
  }
}

/** 秒杀活动优先展示（优惠力度最大），其次按后端返回顺序 */
const featuredActivity = computed(() => {
  if (!activities.value.length) return null
  return activities.value.find((a) => a.type === 3) || activities.value[0]
})

/* ==================== 猜你喜欢（LangGraph 个性化推荐） ==================== */

const recommendItems = ref([])
const recommendLoading = ref(false)

const resetRecommend = () => {
  recommendItems.value = []
  recommendLoading.value = false
}

// 停留期间登录态失效 → 清掉个人化推荐；重新登录 → 补拉一次
watch(loggedIn, (value) => {
  if (value) {
    loadRecommend()
    return
  }
  resetRecommend()
})

const loadRecommend = async () => {
  if (!loggedIn.value) return
  // 记录请求所属的登录态代次，身份变化后回来的结果不能写进游客界面
  const sessionVersion = authVersion.value

  // SWR：本地缓存命中先渲染（后台刷新期间不转圈），进页面即可秒出推荐；
  // 缓存按场景隔离在 api/ai.js 内部，这里存取的都是过滤后的商品类结果
  const cached = readRecommendCache('shop')
  if (cached) {
    recommendItems.value = cached.items
  }
  recommendLoading.value = !cached
  try {
    const data = await getRecommendations('shop')
    if (sessionVersion !== authVersion.value || !loggedIn.value) return
    // 商城场景只保留商品类推荐
    const items = (data.items || []).filter((i) => i.type === 'product')
    recommendItems.value = items
    writeRecommendCache('shop', { items, summary: data.summary })
    trackRecommendExposure(items)
  } catch (e) {
    if (e.isAuth) {
      resetRecommend()
      return
    }
    // 后台刷新失败：已展示的本地缓存内容保留不动；冷启动无缓存时静默降级为空态
    if (!cached) recommendItems.value = []
  } finally {
    recommendLoading.value = false
  }
}

const onSearch = () => {
  if (keyword.value) trackSearch(keyword.value, 'shop')
  pageNum.value = 1
  loadProducts()
}

const onSizeChange = () => {
  pageNum.value = 1
  loadProducts()
}

// 推荐曝光埋点：上报每条商品曝光（含位置与物种），供数据中台计算 CTR 与物种亲和度
const trackRecommendExposure = (items) => {
  (items || []).forEach((it, idx) => trackExposure('product', it.id, 'shop', idx, it.species))
}

// 点击商品新标签页打开商品详情页（加购/直接购买/评价均在详情页内完成）
const openDetail = (item) => {
  trackClick('product', item.id, 'shop', undefined, item.species)
  const { href } = router.resolve(`/shop/product/${item.id}`)
  window.open(href, '_blank')
}

// 点击店铺名进入店家页面，浏览该店铺的全部商品
const goStore = (item) => {
  router.push(`/shop/store/${item.merchantId}`)
}

// 点击「我的评价」新标签页展示当前用户评价过的商品列表
const openMyReviews = async () => {
  // 新标签页打开前先拦一次，避免游客点开一个只能提示登录的空白标签页
  if (!(await requireLogin(router, '/shop'))) return
  const { href } = router.resolve('/shop/my-reviews')
  window.open(href, '_blank')
}
</script>

<template>
  <div class="page">
    <div class="page-container">
      <el-card shadow="never" class="section">
        <template #header>
          <div class="card-header">
            <span class="card-title">宠物商城</span>
            <div class="filters">
              <el-select
                v-model="category"
                placeholder="全部类型"
                clearable
                class="filter-select"
                @change="onSearch"
              >
                <el-option
                  v-for="c in categories"
                  :key="c.value"
                  :label="c.label"
                  :value="c.value"
                />
              </el-select>
              <el-input
                v-model="keyword"
                placeholder="搜索商品名/详情/店铺"
                clearable
                class="filter-input"
                :prefix-icon="Search"
                @keyup.enter="onSearch"
                @clear="onSearch"
              />
              <el-button type="primary" @click="onSearch">搜索</el-button>
              <el-button :icon="ShoppingCart" plain @click="router.push('/shop/cart')">购物车</el-button>
              <el-button plain @click="openMyReviews">我的评价</el-button>
            </div>
          </div>
        </template>

        <!-- 大促活动条：有进行中活动时展示，点击进入活动专区 -->
        <div v-if="featuredActivity" class="activity-bar" @click="router.push('/activities')">
          <span class="activity-badge">{{ featuredActivity.type === 3 ? '秒杀' : '大促' }}</span>
          <span class="activity-name">{{ featuredActivity.name }}</span>
          <span v-if="featuredActivity.ruleDesc" class="activity-rule">{{ featuredActivity.ruleDesc }}</span>
          <span class="activity-more">进入活动专区 ›</span>
        </div>

        <div v-loading="loading" class="product-grid">
          <div
            v-for="item in products"
            :key="item.id"
            class="product-card"
            @click="openDetail(item)"
          >
            <div class="product-img">
              <el-image :src="item.imageUrl || ''" fit="cover" class="img">
                <template #error>
                  <div class="img-placeholder">🛍️</div>
                </template>
              </el-image>
              <el-tag :type="categoryTagType(item.category)" size="small" class="category-tag" effect="dark">
                {{ item.categoryName }}
              </el-tag>
              <!-- 活动角标：活动信息由商品接口直接返回，商城天然展示，无需进入活动页 -->
              <span
                v-if="item.activityType"
                class="activity-corner"
                :class="{ seckill: item.seckill }"
              >
                {{ item.seckill ? '秒杀' : item.activityType === 2 ? '满减' : '活动价' }}
              </span>
            </div>
            <div class="product-body">
              <div class="product-name">{{ item.name }}</div>
              <div class="product-shop" @click.stop="goStore(item)">🏪 {{ item.shopName }}</div>
              <div class="product-bottom">
                <template v-if="item.activityPrice">
                  <span class="price activity-price">¥{{ item.activityPrice }}</span>
                  <s class="origin-price">¥{{ item.price }}</s>
                </template>
                <span v-else class="price">¥{{ item.price }}</span>
                <span class="stock">
                  库存 {{ item.seckill && item.activityStock != null ? item.activityStock : item.stock }}
                </span>
              </div>
            </div>
          </div>

          <el-empty v-if="!loading && products.length === 0" description="暂无商品" class="empty" />
        </div>

        <div class="pager">
          <span class="total-text">共 {{ total }} 件商品</span>
          <el-pagination
            v-model:current-page="pageNum"
            v-model:page-size="pageSize"
            :page-sizes="[14, 28, 56]"
            :total="Number(total)"
            layout="sizes, prev, pager, next"
            background
            @current-change="loadProducts"
            @size-change="onSizeChange"
          />
        </div>
      </el-card>

      <!-- 猜你喜欢：AI 结合宠物画像与浏览行为生成（失败/空态自动隐藏） -->
      <el-card v-if="recommendItems.length" shadow="never" class="section">
        <template #header>
          <div class="card-header">
            <span class="card-title">✨ 猜你喜欢</span>
          </div>
        </template>
        <div v-loading="recommendLoading" class="product-grid">
          <div
            v-for="item in recommendItems"
            :key="`rec-${item.id}`"
            class="product-card"
            @click="openDetail(item)"
          >
            <div class="product-img">
              <el-image v-if="item.image" :src="item.image" fit="cover" class="img">
                <template #error>
                  <div class="img-placeholder">🛍️</div>
                </template>
              </el-image>
              <div v-else class="img-placeholder">🛍️</div>
              <el-tag type="warning" size="small" class="category-tag" effect="dark">推荐</el-tag>
            </div>
            <div class="product-body">
              <div class="product-name">{{ item.title }}</div>
              <div class="recommend-reason" :title="item.reason">{{ item.reason }}</div>
              <div class="product-bottom">
                <span class="price">¥{{ item.price }}</span>
              </div>
            </div>
          </div>
        </div>
      </el-card>
    </div>
  </div>
</template>

<style scoped>
.page {
  min-height: 100vh;
}
.section {
  margin-bottom: 24px;
}
.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}
.card-title {
  font-weight: 700;
  font-size: 15px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.card-title::before {
  content: '';
  width: 4px;
  height: 16px;
  border-radius: 2px;
  background: var(--pv-ink);
}
.filters {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.filter-select {
  width: 140px;
}
.filter-input {
  width: 220px;
}

/* 商品网格 */
.product-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 16px;
  min-height: 120px;
  position: relative;
}

/* 大促活动条：与商品网格同宽，点击进入活动专区 */
.activity-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
  padding: 10px 14px;
  border-radius: var(--pv-radius);
  background: linear-gradient(90deg, #fff1f0, #fff7e6);
  border: 1px solid #ffccc7;
  cursor: pointer;
  transition: box-shadow 0.2s;
}
.activity-bar:hover {
  box-shadow: 0 2px 10px rgba(245, 108, 108, 0.18);
}
.activity-badge {
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: 4px;
  background: #f56c6c;
  color: #fff;
  font-size: 12px;
  font-weight: 500;
}
.activity-name {
  font-size: 14px;
  font-weight: 500;
  color: #303133;
}
.activity-rule {
  font-size: 13px;
  color: #f56c6c;
}
.activity-more {
  margin-left: auto;
  font-size: 13px;
  color: #909399;
}
/* 宽屏固定 7 列：auto-fill 在不同窗口宽度下列数会浮动，导致每页 14 条铺不满，
   这里 ≥1440px 锁定 7 列，与每页条数（14 = 7×2）严格对齐 */
@media (min-width: 1440px) {
  .product-grid {
    grid-template-columns: repeat(7, 1fr);
  }
}
.empty {
  grid-column: 1 / -1;
}
.product-card {
  border: 1px solid var(--pv-border);
  background: var(--pv-glass-2);
  border-radius: 14px;
  overflow: hidden;
  cursor: pointer;
  transition: transform 0.25s ease, box-shadow 0.25s ease, border-color 0.25s ease;
}
.product-card:hover {
  transform: translateY(-4px);
  border-color: #c9c8c4;
  box-shadow: var(--pv-shadow-lg);
}
.product-img {
  position: relative;
  height: 160px;
  background: var(--pv-tint);
}
.img {
  width: 100%;
  height: 100%;
  display: block;
}
.img-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 40px;
  background: var(--pv-tint);
}
.category-tag {
  position: absolute;
  top: 10px;
  left: 10px;
}
/* 活动角标：贴右上角，秒杀用红色实心以区分普通活动价 */
.activity-corner {
  position: absolute;
  top: 10px;
  right: 10px;
  padding: 1px 7px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 500;
  color: #fff;
  background: #e6a23c;
}
.activity-corner.seckill {
  background: #f56c6c;
}
/* 活动价：红色强调，原价划线置于其后 */
.activity-price {
  color: #f56c6c !important;
}
.origin-price {
  margin-left: 4px;
  font-size: 12px;
  color: var(--pv-text-secondary);
  text-decoration: line-through;
}
.product-body {
  padding: 12px 14px 14px;
}
.product-name {
  font-weight: 600;
  color: var(--pv-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.product-shop {
  font-size: 12px;
  color: var(--pv-text-secondary);
  margin-top: 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.product-shop:hover {
  color: var(--pv-ink);
  text-decoration: underline;
}
.product-bottom {
  margin-top: 10px;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}
.price {
  color: #d4380d;
  font-size: 17px;
  font-weight: 700;
}
.stock {
  font-size: 12px;
  color: var(--pv-text-secondary);
}
.pager {
  margin-top: 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}
.total-text {
  font-size: 13px;
  color: var(--pv-text-secondary);
}
/* 推荐理由：卡片内两行完整展示。
   后端已把理由收口到 20 字，两行内必然完整显示；保留两行 clamp 只是兜底，
  并配合 hover 的原生 title 提示，兼容旧缓存里残留的超长理由 */
.recommend-reason {
  margin-top: 4px;
  min-height: 36px;
  font-size: 12px;
  line-height: 18px;
  color: #6b4fd8;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  word-break: break-word;
}

@media (max-width: 768px) {
  .filter-select {
    width: 120px;
  }
  .filter-input {
    flex: 1;
    width: auto;
    min-width: 140px;
  }
  /* 窄屏固定两列商品卡，接近主流电商移动端布局 */
  .product-grid {
    grid-template-columns: repeat(2, 1fr);
    gap: 10px;
  }
  .product-img {
    height: 140px;
  }
  .product-body {
    padding: 10px 12px 12px;
  }
  /* 两列卡片较窄：商品名最多两行，避免只剩几个字 */
  .product-name {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    white-space: normal;
    line-height: 1.45;
    min-height: 2.9em;
  }
  .price {
    font-size: 15px;
  }
}
</style>
