<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, ShoppingCart } from '@element-plus/icons-vue'
import { addCartItem, buyNowOrder, deleteReviewReply, getActivityPurchased, getProductDetail, getReviewSummary, pageProductReviews, pageReviewReplies, payOrder, previewActivityOrder, saveReviewReply } from '@/api/shop'
import { queryAvailableCoupons } from '@/api/coupon'
import { getProductActivity } from '@/api/activity'
import SeckillButton from '@/components/SeckillButton.vue'
import { summarizeProductReviews } from '@/api/ai'
import { DEFAULT_AVATAR } from '@/utils/avatar'
import { requireLogin, authUser } from '@/utils/auth'

const route = useRoute()
const router = useRouter()

const productId = computed(() => route.params.id)

/* ==================== 商品详情 ==================== */

const detail = ref(null)
const loading = ref(false)
const quantity = ref(1)

const categoryTagType = (code) => ({ 1: 'primary', 2: 'warning', 3: 'danger' })[code] || 'info'

// 店铺当前是否可售：营业中且不在撤销冷静期
const shopSelling = computed(() => !!detail.value && detail.value.shopSelling !== false)

const shopNotice = computed(() => {
  if (!detail.value) return null
  if (detail.value.shopWithdrawStatus === 1) {
    return {
      type: 'info',
      title: '店铺已停止营业',
      description: '该商品所属店铺已申请撤销商家身份，暂不可购买。',
    }
  }
  if (detail.value.shopStatus === 2) {
    return {
      type: 'error',
      title: '该商家已被封禁',
      description: '该商品所属商家已被平台封禁，商品暂不可购买。',
    }
  }
  if (detail.value.shopStatus === 0) {
    return {
      type: 'warning',
      title: '店铺休息中',
      description: '该商品所属店铺暂时打烊，商品暂不可购买，请稍后再来。',
    }
  }
  return null
})

const loadDetail = async () => {
  loading.value = true
  try {
    detail.value = await getProductDetail(productId.value)
    quantity.value = 1
  } catch (e) {
    ElMessage.error(e.message)
    detail.value = null
  } finally {
    loading.value = false
  }
}

// 点击店铺名进入店家页面
const goStore = () => {
  if (detail.value?.merchantId) {
    router.push(`/shop/store/${detail.value.merchantId}`)
  }
}

/* ==================== 营销活动（活动价 / 秒杀入口） ==================== */

const activity = ref(null)
const now = ref(Math.floor(Date.now() / 1000))

/** 该商品当前是否处于秒杀活动（秒杀商品不走常规加购/购买链路） */
const isSeckillProduct = computed(() => !!activity.value?.seckill)

/** 活动是否在可下单时间窗内（以服务端 epoch 为准，避免客户端时钟偏差） */
const activityInWindow = computed(() => {
  if (!activity.value) return false
  return now.value >= activity.value.beginTimeEpoch && now.value <= activity.value.endTimeEpoch
})

const loadActivity = async () => {
  try {
    const res = await getProductActivity(productId.value)
    // 拦截器已解包，无活动时返回 null
    activity.value = res || null
  } catch (e) {
    // 无活动或活动服务不可用时按普通商品展示，不影响常规购买
    activity.value = null
  }
  // 活动确定后再查已购数量，用于展示还可购买额度
  loadPurchased()
}

/**
 * 活动价是否直接用于本次下单：有生效活动且非秒杀
 * （秒杀走 SeckillButton 的 Redis 预扣链路，不参与常规计价；
 *  活动是否仍在售由后端下单时二次校验，避免客户端时钟偏差导致价格展示错误）
 */
const activityActive = computed(() => !!activity.value && !isSeckillProduct.value)

/** 成交单价（元）：活动生效取活动价，否则取商品售价；合计、优惠券试算、下单统一以它为准 */
const unitPrice = computed(() => {
  if (!detail.value) return 0
  // 满减活动不返回活动价（商品单价不变），此时按商品售价展示
  const activityPrice = activityActive.value ? activity.value.activityPrice : null
  const price = activityPrice != null ? activityPrice : detail.value.price
  return Number(price) || 0
})

/** 活动价是否严格低于原价：满减活动通常不设折后单价，此时不展示「活动价 + 划线价」 */
const showActivityPrice = computed(() => {
  if (!activity.value || activity.value.activityPrice == null) return false
  const origin = Number(activity.value.originPrice ?? detail.value?.price)
  const price = Number(activity.value.activityPrice)
  if (Number.isNaN(origin) || Number.isNaN(price)) return false
  return price < origin
})

/** 可购库存：活动商品同时受商品库存与活动库存约束，取二者较小值 */
const availableStock = computed(() => {
  if (!detail.value) return 0
  let stock = Math.max(Number(detail.value.stock) || 0, 0)
  if (!activityActive.value) return stock
  const activityStock = Number(activity.value.stock)
  if (activity.value.stock != null && !Number.isNaN(activityStock)) {
    stock = Math.min(stock, Math.max(activityStock, 0))
  }
  return stock
})

/** 购买数量上限：受可购库存、每人限购与剩余限购额度三重约束 */
const maxQuantity = computed(() => {
  let max = availableStock.value
  if (activityActive.value) {
    const limit = Number(activity.value.limitPerUser)
    if (Number.isFinite(limit) && limit > 0) max = Math.min(max, limit)
    if (remainingQuota.value !== null) max = Math.min(max, remainingQuota.value)
  }
  return Math.max(max, 1)
})

/** 我在当前活动商品上已购买的数量（游客按 0 处理） */
const purchasedQty = ref(0)

/** 限购剩余额度：活动未配置限购时返回 null 表示不限购 */
const remainingQuota = computed(() => {
  if (!activityActive.value) return null
  const limit = Number(activity.value.limitPerUser)
  if (!Number.isFinite(limit) || limit <= 0) return null
  return Math.max(limit - purchasedQty.value, 0)
})

/** 是否已用满限购额度：用满后按钮禁用，避免走到下单才被后端拒绝 */
const reachedLimit = computed(() => remainingQuota.value !== null && remainingQuota.value <= 0)

/** 查询已购数量：后端按未取消订单汇总，真正拦截仍在下单时执行 */
const loadPurchased = async () => {
  purchasedQty.value = 0
  if (!activityActive.value || !authUser.value?.id) {
    return
  }
  try {
    const purchased = await getActivityPurchased(activity.value.activityId, productId.value)
    purchasedQty.value = Number(purchased) || 0
  } catch {
    // 查询失败按 0 处理，不影响正常下单（后端仍会限购校验）
    purchasedQty.value = 0
  }
}

// 商品详情与活动信息是两次请求，活动库存/限购到达后可能收缩上限，需要把已选数量拉回合法区间
watch(maxQuantity, (max) => {
  if (quantity.value > max) quantity.value = max
})

/* ==================== 加入购物车 / 立即购买 ==================== */

const addingCart = ref(false)

const onAddToCart = async () => {
  if (!shopSelling.value) {
    ElMessage.warning(shopNotice.value?.title || '店铺暂不可购买')
    return
  }
  // 提交前再夹一次数量，防止手动输入绕过输入框上限
  if (quantity.value > maxQuantity.value) quantity.value = maxQuantity.value
  if (reachedLimit.value) {
    ElMessage.warning(`该活动商品每人限购 ${activity.value.limitPerUser} 件，你已达上限`)
    return
  }
  // 游客可浏览商品与评价，加购、下单、评价互动都需要先登录
  if (!(await requireLogin(router, route.fullPath))) return
  addingCart.value = true
  try {
    await addCartItem({ productId: detail.value.id, quantity: quantity.value })
    ElMessage.success('已加入购物车')
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    addingCart.value = false
  }
}

// 直接购买：先确认订单（可填备注、选优惠券），下单后进入模拟支付
const buyDialog = ref(false)
const buying = ref(false)
const buyRemark = ref('')

// 可用优惠券方案（仅展示单券方案，与下单接口的单张券入参一致）
const couponOptions = ref([])
const couponLoading = ref(false)
const selectedCouponId = ref('')

// 活动优惠试算结果：满减的抵扣金额由后端按规则计算，前端不重复实现规则
const activityPreview = ref(null)
const previewLoading = ref(false)

const loadActivityPreview = async () => {
  activityPreview.value = null
  if (!activityActive.value) {
    return
  }
  previewLoading.value = true
  try {
    activityPreview.value = await previewActivityOrder({
      activityId: activity.value.activityId,
      items: [{ productId: detail.value.id, quantity: quantity.value }],
    })
  } catch {
    // 试算失败不阻断下单，提交后由支付弹窗展示真实应付金额
    activityPreview.value = null
  } finally {
    previewLoading.value = false
  }
}

const loadAvailableCoupons = async () => {
  const products = [
    {
      id: detail.value.id,
      categoryId: detail.value.category != null ? Number(detail.value.category) : null,
      // 券门槛按成交价（活动价优先）计算，与后端下单试算口径保持一致
      price: Math.round(unitPrice.value * quantity.value * 100),
    },
  ]
  couponLoading.value = true
  try {
    const solutions = (await queryAvailableCoupons(products)) || []
    couponOptions.value = solutions
      .filter((s) => (s.ids || []).length === 1 && Number(s.discountAmount) > 0)
      .map((s) => ({
        id: s.ids[0],
        rule: (s.rules && s.rules[0]) || '优惠券',
        discount: Number(s.discountAmount) / 100,
      }))
  } catch (e) {
    // 优惠券试算失败不阻断下单，用户仍可按成交价购买
    couponOptions.value = []
  } finally {
    couponLoading.value = false
  }
}

const openBuyDialog = async () => {
  if (!shopSelling.value) {
    ElMessage.warning(shopNotice.value?.title || '店铺暂不可购买')
    return
  }
  if (reachedLimit.value) {
    ElMessage.warning(`该活动商品每人限购 ${activity.value.limitPerUser} 件，你已达上限`)
    return
  }
  if (quantity.value > maxQuantity.value) quantity.value = maxQuantity.value
  if (!(await requireLogin(router, route.fullPath))) return
  // 登录后再核对一次已购数量：游客态查不到已购，登录后才知剩余额度
  await loadPurchased()
  if (reachedLimit.value) {
    ElMessage.warning(`该活动商品每人限购 ${activity.value.limitPerUser} 件，你已达上限`)
    return
  }
  if (quantity.value > maxQuantity.value) quantity.value = maxQuantity.value
  buyRemark.value = ''
  selectedCouponId.value = ''
  couponOptions.value = []
  buyDialog.value = true
  // 券试算与活动试算并行，任一失败都不阻断下单
  await Promise.all([loadAvailableCoupons(), loadActivityPreview()])
}

const selectedCoupon = computed(() =>
  couponOptions.value.find((c) => String(c.id) === String(selectedCouponId.value)),
)
const couponDiscount = computed(() => (selectedCoupon.value ? selectedCoupon.value.discount : 0))
// 满减抵扣金额（限时折扣/秒杀为 0，优惠已体现在单价里）
const activityDiscount = computed(() => {
  const amount = Number(activityPreview.value?.activityDiscountAmount)
  return Number.isFinite(amount) ? amount : 0
})
// 商品金额：优先用后端试算结果，保证与成单金额一致
const payableBase = computed(() => {
  const previewPayable = Number(activityPreview.value?.payAmount)
  return Number.isFinite(previewPayable) ? previewPayable : Number(buyTotal.value)
})
const buyPayable = computed(() =>
  Math.max(0, payableBase.value - couponDiscount.value).toFixed(2),
)

const payDialog = ref(false)
const paying = ref(false)
const pendingOrder = ref(null)

const onBuyNow = async () => {
  // 提交前再夹一次数量，防止手动输入绕过输入框上限
  if (quantity.value > maxQuantity.value) quantity.value = maxQuantity.value
  if (reachedLimit.value) {
    ElMessage.warning(`该活动商品每人限购 ${activity.value.limitPerUser} 件，你已达上限`)
    return
  }
  buying.value = true
  try {
    const order = await buyNowOrder({
      productId: detail.value.id,
      quantity: quantity.value,
      remark: buyRemark.value || undefined,
      userCouponId: selectedCouponId.value || undefined,
      // 带上活动ID，后端才会按活动价计价并扣减活动库存
      activityId: activityActive.value ? activity.value.activityId : undefined,
    })
    buyDialog.value = false
    pendingOrder.value = order
    payDialog.value = true
    // 待支付订单已占用限购额度，同步刷新还可购买数量
    loadPurchased()
  } catch (e) {
    ElMessage.error(e.message)
    loadDetail()
    loadPurchased()
  } finally {
    buying.value = false
  }
}

const onPay = async () => {
  paying.value = true
  try {
    pendingOrder.value = await payOrder(pendingOrder.value.id)
    ElMessage.success('支付成功，请凭取货码到店取货')
    payDialog.value = false
    // 支付后库存已扣减，刷新详情与还可购买数量
    loadDetail()
    loadActivity()
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    paying.value = false
  }
}

// 合计按成交单价计算：活动生效时用活动价，不再是商品原价
const buyTotal = computed(() => (detail.value ? (unitPrice.value * quantity.value).toFixed(2) : '0.00'))

/* ==================== 用户评价（只读展示，发表/修改在订单页的评价专用页） ==================== */

const activeTab = ref('intro')
const summary = ref(null)
const reviews = ref([])
const reviewTotal = ref(0)
const reviewPageNum = ref(1)
const reviewPageSize = ref(10)
// 星级筛选：0 表示全部
const ratingFilter = ref(0)
const reviewLoading = ref(false)

const loadSummary = async () => {
  try {
    summary.value = await getReviewSummary(productId.value)
  } catch {
    // 评价摘要加载失败不影响购买主流程，静默降级
    summary.value = null
  }
}

/* ==================== AI 评论总结（LangGraph 编排生成） ==================== */

const aiSummary = ref(null)
const aiSummaryLoading = ref(false)

const onAiSummary = async () => {
  if (aiSummaryLoading.value) return
  // AI 总结走 ai-service，同样需要登录身份
  if (!(await requireLogin(router, route.fullPath))) return
  aiSummaryLoading.value = true
  try {
    aiSummary.value = await summarizeProductReviews(productId.value)
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    aiSummaryLoading.value = false
  }
}

// 情感 -> 展示文案 / 标签色
const sentimentMeta = (s) =>
  ({
    positive: { text: '好评居多', type: 'success' },
    negative: { text: '差评居多', type: 'danger' },
  })[s] || { text: '评价中性', type: 'info' }

const loadReviews = async () => {
  reviewLoading.value = true
  try {
    const data = await pageProductReviews({
      productId: productId.value,
      pageNum: reviewPageNum.value,
      pageSize: reviewPageSize.value,
      rating: ratingFilter.value || undefined,
    })
    reviews.value = data.records || []
    // 后端 Long 统一序列化为字符串，total 需还原为数字供分页组件使用
    reviewTotal.value = Number(data.total || 0)
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    reviewLoading.value = false
  }
}

const onRatingFilter = (rating) => {
  ratingFilter.value = rating
  reviewPageNum.value = 1
  loadReviews()
}

const onReviewSizeChange = () => {
  reviewPageNum.value = 1
  loadReviews()
}

const formatTime = (time) => (time ? String(time).replace('T', ' ').slice(0, 16) : '')

/* ==================== 评价回复互动（所有登录用户可质询/回复，无需购买过该商品） ==================== */

// 当前登录用户ID（Long 已序列化为字符串，统一转字符串比较），用于判断本人回复可删除
const myId = computed(() => String(authUser.value?.id || ''))

const isMine = (userId) => !!myId.value && String(userId) === myId.value

// 每条评价独立的回复区状态：展开/列表/分页/输入框/回复对象
const replyStateMap = ref({})

const replyOf = (reviewId) => {
  if (!replyStateMap.value[reviewId]) {
    replyStateMap.value[reviewId] = {
      open: false,
      list: [],
      total: 0,
      pageNum: 1,
      pageSize: 10,
      loading: false,
      loaded: false,
      input: '',
      target: null,
      submitting: false,
    }
  }
  return replyStateMap.value[reviewId]
}

const toggleReplies = (item) => {
  const state = replyOf(item.id)
  state.open = !state.open
  if (state.open && !state.loaded) {
    loadReplies(item.id)
  }
}

const loadReplies = async (reviewId, append = false) => {
  const state = replyOf(reviewId)
  state.loading = true
  try {
    const data = await pageReviewReplies({
      reviewId,
      pageNum: state.pageNum,
      pageSize: state.pageSize,
    })
    const records = data.records || []
    state.list = append ? [...state.list, ...records] : records
    state.total = Number(data.total || 0)
    state.loaded = true
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    state.loading = false
  }
}

const loadMoreReplies = (reviewId) => {
  const state = replyOf(reviewId)
  state.pageNum += 1
  loadReplies(reviewId, true)
}

// 点击回复：reply 为空表示直接回复该评价（如质询“该商品真的这么好吗？”），否则回复某条回复
const startReply = async (reviewId, reply = null) => {
  if (!(await requireLogin(router, route.fullPath))) return
  const state = replyOf(reviewId)
  state.open = true
  if (!state.loaded) {
    loadReplies(reviewId)
  }
  state.target = reply
    ? { userId: reply.userId, nickname: reply.userNickname || `用户${reply.userId}` }
    : null
  state.input = ''
}

const cancelReplyTarget = (reviewId) => {
  replyOf(reviewId).target = null
}

const onSubmitReply = async (reviewId) => {
  if (!(await requireLogin(router, route.fullPath))) return
  const state = replyOf(reviewId)
  if (!state.input.trim()) {
    ElMessage.warning('请输入回复内容')
    return
  }
  state.submitting = true
  try {
    const reply = await saveReviewReply({
      reviewId,
      content: state.input,
      replyUserId: state.target?.userId || undefined,
    })
    // 时间正序展示，新回复直接追加到末尾
    state.list = [...state.list, reply]
    state.total += 1
    state.input = ''
    state.target = null
    ElMessage.success('回复成功')
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    state.submitting = false
  }
}

const onDeleteReply = (reviewId, reply) => {
  ElMessageBox.confirm('确定删除这条回复吗？', '删除回复', {
    type: 'warning',
    confirmButtonText: '删除',
    cancelButtonText: '取消',
  })
    .then(async () => {
      try {
        await deleteReviewReply(reply.id)
        const state = replyOf(reviewId)
        state.list = state.list.filter((it) => String(it.id) !== String(reply.id))
        state.total -= 1
        ElMessage.success('回复已删除')
      } catch (e) {
        ElMessage.error(e.message)
      }
    })
    .catch(() => {})
}

onMounted(() => {
  loadDetail()
  loadSummary()
  loadReviews()
  loadActivity()
})</script>

<template>
  <div class="page">
    <div class="page-container">
      <el-card shadow="never" class="section">
        <template #header>
          <div class="card-header">
            <span class="card-title">商品详情</span>
            <div class="header-actions">
              <el-button :icon="ShoppingCart" plain @click="router.push('/shop/cart')">购物车</el-button>
              <el-button :icon="ArrowLeft" @click="router.push('/shop')">返回商城</el-button>
            </div>
          </div>
        </template>

        <div v-loading="loading">
          <el-alert
            v-if="shopNotice"
            :type="shopNotice.type"
            show-icon
            :closable="false"
            :title="shopNotice.title"
            :description="shopNotice.description"
            class="shop-notice"
          />
          <el-empty v-if="!loading && !detail" description="商品不存在或已下架">
            <el-button type="primary" @click="router.push('/shop')">返回商城</el-button>
          </el-empty>

          <div v-else-if="detail" class="detail-layout">
            <!-- 左侧主图 -->
            <div class="detail-gallery">
              <el-image :src="detail.imageUrl || ''" fit="cover" class="main-img">
                <template #error>
                  <div class="img-placeholder">🛍️</div>
                </template>
              </el-image>
            </div>

            <!-- 右侧购买区 -->
            <div class="detail-info">
              <div class="info-name">{{ detail.name }}</div>
              <div class="info-tags">
                <el-tag :type="categoryTagType(detail.category)" size="small" effect="plain">
                  {{ detail.categoryName }}
                </el-tag>
              </div>
              <div class="info-price-box">
                <span class="price-label">{{ showActivityPrice ? '活动价' : '售价' }}</span>
                <span class="price">¥{{ showActivityPrice ? activity.activityPrice : detail.price }}</span>
                <s v-if="showActivityPrice" class="origin-price">¥{{ activity.originPrice }}</s>
                <span class="stock">库存 {{ activity ? activity.stock : detail.stock }}</span>
                <el-tag v-if="activity" type="danger" size="small" effect="dark">{{ activity.activityName }}</el-tag>
              </div>
              <div class="info-shop">
                <span class="shop-label">店铺</span>
                <span class="shop-name" @click="goStore">🏪 {{ detail.shopName || '未知店铺' }}</span>
                <el-button link type="primary" size="small" @click="goStore">进入店铺 ›</el-button>
              </div>
              <div class="info-buy">
                <span class="buy-label">数量</span>
                <el-input-number v-model="quantity" :min="1" :max="maxQuantity" />
                <span class="buy-total">合计：<em>¥{{ buyTotal }}</em></span>
                <span v-if="activityActive && activity.limitPerUser > 0" class="buy-limit">
                  每人限购 {{ activity.limitPerUser }} 件
                  <template v-if="remainingQuota !== null">，还可购买 {{ remainingQuota }} 件</template>
                </span>
              </div>
              <!-- 秒杀商品：隐藏常规加购/购买入口，改用秒杀链路 -->
              <div v-if="isSeckillProduct" class="info-actions">
                <SeckillButton
                  :activity-id="activity.activityId"
                  :product-id="detail.id"
                  :stock="activity.stock"
                  :disabled="!activityInWindow"
                  :begin-time-epoch="activity.beginTimeEpoch"
                  :end-time-epoch="activity.endTimeEpoch"
                />
                <span class="seckill-tip">秒杀商品限购 {{ activity.limitPerUser }} 件，不可用优惠券</span>
              </div>
              <div v-else class="info-actions">
                <el-button
                  size="large"
                  :icon="ShoppingCart"
                  :loading="addingCart"
                  :disabled="!shopSelling || !availableStock || reachedLimit"
                  @click="onAddToCart"
                >
                  加入购物车
                </el-button>
                <el-button
                  type="primary"
                  size="large"
                  :disabled="!shopSelling || !availableStock || reachedLimit"
                  @click="openBuyDialog"
                >
                  {{
                    !shopSelling
                      ? '暂不可购买'
                      : reachedLimit
                        ? '已达限购'
                        : availableStock
                          ? '立即购买'
                          : '已售罄'
                  }}
                </el-button>
              </div>
              <div class="info-tip">仅支持到店自取，支付后凭取货码到店取货</div>
              <div v-if="activityActive" class="info-tip activity-tip">
                活动商品加购后同样按活动价结算
              </div>
            </div>
          </div>
        </div>
      </el-card>

      <!-- 商品介绍 / 用户评价 -->
      <el-card v-if="detail" shadow="never" class="section">
        <el-tabs v-model="activeTab">
          <el-tab-pane label="商品介绍" name="intro">
            <div class="intro-body">
              <div v-if="detail.description" class="intro-desc">{{ detail.description }}</div>
              <el-empty v-else description="商家还没有填写商品介绍" :image-size="80" />
            </div>
          </el-tab-pane>

          <el-tab-pane label="用户评价" name="review">
            <!-- 评价摘要：平均分 + 总数 -->
            <div v-if="summary && summary.totalCount > 0" class="review-summary">
              <span class="summary-score">{{ summary.avgRating }}</span>
              <el-rate :model-value="Number(summary.avgRating)" disabled allow-half size="small" />
              <span class="summary-total">共 {{ summary.totalCount }} 条评价</span>
              <div class="summary-filters">
                <el-button
                  :type="ratingFilter === 0 ? 'primary' : 'default'"
                  size="small"
                  round
                  @click="onRatingFilter(0)"
                >
                  全部
                </el-button>
                <el-button
                  v-for="star in [5, 4, 3, 2, 1]"
                  :key="star"
                  :type="ratingFilter === star ? 'primary' : 'default'"
                  size="small"
                  round
                  @click="onRatingFilter(star)"
                >
                  {{ star }} 星
                </el-button>
              </div>
            </div>

            <!-- AI 评论总结：由 LangGraph 汇总真实评论，生成口碑概览 -->
            <div v-if="summary && summary.totalCount > 0" class="ai-review-box">
              <div class="ai-review-head">
                <span class="ai-review-title">✨ AI 评论总结</span>
                <el-button type="primary" plain size="small" round :loading="aiSummaryLoading" @click="onAiSummary">
                  {{ aiSummary ? '重新生成' : '生成总结' }}
                </el-button>
              </div>
              <div v-if="aiSummary && aiSummary.count > 0" class="ai-review-body">
                <div class="ai-review-oneline">
                  <el-tag :type="sentimentMeta(aiSummary.sentiment).type" size="small" effect="dark">
                    {{ sentimentMeta(aiSummary.sentiment).text }}
                  </el-tag>
                  <span>{{ aiSummary.one_line }}</span>
                </div>
                <div v-if="aiSummary.pros?.length" class="ai-review-cols">
                  <div class="ai-review-col">
                    <div class="ai-review-label good">👍 优点</div>
                    <ul><li v-for="(p, i) in aiSummary.pros" :key="i">{{ p }}</li></ul>
                  </div>
                  <div v-if="aiSummary.cons?.length" class="ai-review-col">
                    <div class="ai-review-label bad">👎 不足</div>
                    <ul><li v-for="(c, i) in aiSummary.cons" :key="i">{{ c }}</li></ul>
                  </div>
                </div>
                <div v-if="aiSummary.keywords?.length" class="ai-review-keywords">
                  <el-tag v-for="(k, i) in aiSummary.keywords" :key="i" size="small" effect="plain" type="info">
                    {{ k }}
                  </el-tag>
                </div>
                <div class="ai-review-note">基于 {{ aiSummary.count }} 条真实评论由 AI 生成，仅供参考</div>
              </div>
              <div v-else-if="aiSummary" class="ai-review-empty">该商品暂无足够评论可供 AI 总结</div>
              <div v-else class="ai-review-empty">点击「生成总结」，AI 将汇总真实评论帮你快速了解商品口碑</div>
            </div>

            <div v-loading="reviewLoading" class="review-list">
              <div v-for="item in reviews" :key="item.id" class="review-item">
                <el-avatar :size="40" :src="item.userAvatar || DEFAULT_AVATAR" class="review-avatar">
                  {{ (item.userNickname || '宠').slice(0, 1) }}
                </el-avatar>
                <div class="review-body">
                  <div class="review-head">
                    <span class="review-user">{{ item.userNickname || `用户${item.userId}` }}</span>
                    <el-rate :model-value="item.rating" disabled size="small" />
                    <span class="review-time">{{ formatTime(item.createTime) }}</span>
                  </div>
                  <div class="review-content">{{ item.content || '该用户没有填写评价内容' }}</div>
                  <!-- 晒单媒体：图片点击放大，视频内建播放控制 -->
                  <div
                    v-if="(item.imageUrls && item.imageUrls.length) || item.videoUrl"
                    class="review-media"
                  >
                    <el-image
                      v-for="(img, i) in item.imageUrls || []"
                      :key="img"
                      :src="img"
                      fit="cover"
                      class="review-media-img"
                      :preview-src-list="item.imageUrls"
                      :initial-index="i"
                      hide-on-click-modal
                    />
                    <video
                      v-if="item.videoUrl"
                      :src="item.videoUrl"
                      controls
                      preload="metadata"
                      class="review-media-video"
                    ></video>
                  </div>

                  <!-- 回复互动：所有登录用户均可质询/回复，无需购买过该商品 -->
                  <div class="review-actions">
                    <el-button link type="primary" size="small" @click="toggleReplies(item)">
                      {{
                        replyOf(item.id).open
                          ? '收起回复'
                          : replyOf(item.id).loaded && replyOf(item.id).total > 0
                            ? `回复 (${replyOf(item.id).total})`
                            : '回复'
                      }}
                    </el-button>
                  </div>

                  <div v-if="replyOf(item.id).open" class="reply-section">
                    <div v-loading="replyOf(item.id).loading" class="reply-list">
                      <div v-for="reply in replyOf(item.id).list" :key="reply.id" class="reply-item">
                        <el-avatar :size="28" :src="reply.userAvatar || DEFAULT_AVATAR" class="reply-avatar">
                          {{ (reply.userNickname || '宠').slice(0, 1) }}
                        </el-avatar>
                        <div class="reply-body">
                          <div class="reply-head">
                            <span class="reply-user">{{ reply.userNickname || `用户${reply.userId}` }}</span>
                            <template v-if="reply.replyUserId">
                              <span class="reply-arrow">回复</span>
                              <span class="reply-user">@{{ reply.replyUserNickname || `用户${reply.replyUserId}` }}</span>
                            </template>
                            <span class="reply-time">{{ formatTime(reply.createTime) }}</span>
                          </div>
                          <div class="reply-content">{{ reply.content }}</div>
                          <div class="reply-actions">
                            <el-button link type="primary" size="small" @click="startReply(item.id, reply)">回复</el-button>
                            <el-button
                              v-if="isMine(reply.userId)"
                              link
                              type="danger"
                              size="small"
                              @click="onDeleteReply(item.id, reply)"
                            >
                              删除
                            </el-button>
                          </div>
                        </div>
                      </div>

                      <div v-if="replyOf(item.id).list.length < replyOf(item.id).total" class="reply-more">
                        <el-button link type="primary" size="small" @click="loadMoreReplies(item.id)">
                          查看更多回复（已加载 {{ replyOf(item.id).list.length }}/{{ replyOf(item.id).total }}）
                        </el-button>
                      </div>
                      <div v-if="!replyOf(item.id).loading && replyOf(item.id).list.length === 0" class="reply-empty">
                        还没有人回复，来质询或追问吧~
                      </div>
                    </div>

                    <div class="reply-input">
                      <div v-if="replyOf(item.id).target" class="reply-target">
                        回复 @{{ replyOf(item.id).target.nickname }}
                        <el-button link size="small" @click="cancelReplyTarget(item.id)">取消</el-button>
                      </div>
                      <div class="reply-input-row">
                        <el-input
                          v-model="replyOf(item.id).input"
                          maxlength="500"
                          show-word-limit
                          placeholder="友善互动，比如：该商品真的这么好吗？"
                          @keyup.enter="onSubmitReply(item.id)"
                        />
                        <el-button
                          type="primary"
                          :loading="replyOf(item.id).submitting"
                          @click="onSubmitReply(item.id)"
                        >
                          发布
                        </el-button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <el-empty
                v-if="!reviewLoading && reviews.length === 0"
                description="暂无评价，购买并完成取货后即可评价"
                :image-size="80"
              />
            </div>

            <div v-if="reviewTotal > 0" class="pager">
              <el-pagination
                v-model:current-page="reviewPageNum"
                v-model:page-size="reviewPageSize"
                :page-sizes="[10, 15, 20, 50]"
                :total="Number(reviewTotal)"
                layout="sizes, prev, pager, next"
                background
                @current-change="loadReviews"
                @size-change="onReviewSizeChange"
              />
            </div>
          </el-tab-pane>
        </el-tabs>
      </el-card>
    </div>

    <!-- 确认直接购买 -->
    <el-dialog v-model="buyDialog" title="确认订单" width="460px">
      <div v-if="detail" class="confirm-body">
        <div class="confirm-shop">🏪 {{ detail.shopName }} · 到店自取</div>
        <div class="confirm-item">
          <span class="confirm-name">{{ detail.name }} × {{ quantity }}</span>
          <span class="confirm-amount">¥{{ buyTotal }}</span>
        </div>
        <div class="confirm-coupon">
          <span class="confirm-coupon-label">优惠券</span>
          <el-select
            v-model="selectedCouponId"
            :loading="couponLoading"
            :placeholder="couponOptions.length ? '不使用优惠券' : '暂无可用优惠券'"
            :disabled="!couponOptions.length"
            clearable
            style="flex: 1"
          >
            <el-option
              v-for="c in couponOptions"
              :key="c.id"
              :label="`${c.rule}（立减 ¥${c.discount.toFixed(2)}）`"
              :value="c.id"
            />
          </el-select>
        </div>
        <div v-if="activityDiscount > 0" class="confirm-discount">
          活动优惠（{{ activityPreview?.rule || '满减' }}）：<em>-¥{{ activityDiscount.toFixed(2) }}</em>
        </div>
        <div v-if="couponDiscount > 0" class="confirm-discount">
          券优惠：<em>-¥{{ couponDiscount.toFixed(2) }}</em>
        </div>
        <div class="confirm-total">实付金额：<em>¥{{ buyPayable }}</em></div>
        <el-input
          v-model="buyRemark"
          type="textarea"
          :rows="2"
          maxlength="200"
          show-word-limit
          placeholder="买家备注（选填），如期望取货时间等"
        />
      </div>
      <template #footer>
        <el-button @click="buyDialog = false">再想想</el-button>
        <el-button type="primary" :loading="buying" @click="onBuyNow">提交订单</el-button>
      </template>
    </el-dialog>

    <!-- 模拟支付 -->
    <el-dialog v-model="payDialog" title="订单支付" width="420px" :close-on-click-modal="false">
      <div v-if="pendingOrder" class="pay-body">
        <div class="pay-order-no">订单号：{{ pendingOrder.orderNo }}</div>
        <div class="pay-amount">¥{{ pendingOrder.payAmount ?? pendingOrder.totalAmount }}</div>
        <div v-if="Number(pendingOrder.discountAmount) > 0" class="pay-tip">
          已优惠 ¥{{ pendingOrder.discountAmount }}
        </div>
        <div class="pay-tip">模拟支付环境，点击下方按钮即视为支付成功；支付完成后生成取货码</div>
      </div>
      <template #footer>
        <el-button @click="router.push('/shop/orders')">稍后支付</el-button>
        <el-button type="primary" :loading="paying" @click="onPay">确认支付</el-button>
      </template>
    </el-dialog>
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
.header-actions {
  display: flex;
  align-items: center;
}
.shop-notice {
  margin-bottom: 16px;
}

/* 详情布局：左图右信息 */
.detail-layout {
  display: flex;
  gap: 28px;
  align-items: flex-start;
  flex-wrap: wrap;
}
.detail-gallery {
  width: 380px;
  flex-shrink: 0;
}
.main-img {
  width: 100%;
  height: 380px;
  border-radius: 14px;
  background: var(--pv-tint);
  display: block;
}
.img-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 72px;
  background: var(--pv-tint);
  border-radius: 14px;
}
.detail-info {
  flex: 1;
  min-width: 320px;
}
.info-name {
  font-size: 22px;
  font-weight: 700;
  color: var(--pv-text);
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.info-tags {
  margin-top: 10px;
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}
.info-price-box {
  margin-top: 16px;
  padding: 14px 18px;
  background: var(--pv-tint);
  border-radius: 12px;
  display: flex;
  align-items: baseline;
  gap: 12px;
}
.price-label {
  font-size: 13px;
  color: var(--pv-text-secondary);
}
.price {
  color: #d4380d;
  font-size: 30px;
  font-weight: 700;
}
.stock {
  font-size: 13px;
  color: var(--pv-text-secondary);
  margin-left: auto;
}
.info-shop {
  margin-top: 16px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 12px;
}
.shop-label {
  font-size: 13px;
  color: var(--pv-text-secondary);
}
.shop-name {
  min-width: 0;
  font-weight: 600;
  color: var(--pv-text);
  cursor: pointer;
  overflow-wrap: anywhere;
}
.shop-name:hover {
  color: var(--pv-ink);
  text-decoration: underline;
}
.info-buy {
  margin-top: 18px;
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}
.buy-label {
  font-size: 13px;
  color: var(--pv-text-secondary);
}
.buy-total {
  font-size: 14px;
  color: var(--pv-text);
}
.buy-total em {
  font-style: normal;
  color: #d4380d;
  font-size: 20px;
  font-weight: 700;
}
.buy-limit {
  font-size: 12px;
  color: #e6a23c;
}
.activity-tip {
  color: #d4380d;
}
.info-actions {
  margin-top: 22px;
  display: flex;
  gap: 14px;
}
.info-tip {
  margin-top: 14px;
  font-size: 12px;
  color: var(--pv-text-secondary);
}

/* 商品介绍 */
.intro-body {
  min-height: 120px;
}
.intro-desc {
  color: var(--pv-text);
  line-height: 1.8;
  white-space: pre-wrap;
}

/* 用户评价（只读展示） */
.review-summary {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.summary-score {
  font-size: 32px;
  font-weight: 700;
  color: #d4380d;
}
.summary-total {
  font-size: 13px;
  color: var(--pv-text-secondary);
}
.summary-filters {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.summary-filters .el-button + .el-button {
  margin-left: 0;
}

/* AI 评论总结 */
.ai-review-box {
  border: 1px solid #e4ddf7;
  border-radius: 12px;
  background: linear-gradient(180deg, #faf8ff 0%, #ffffff 100%);
  padding: 14px 16px;
  margin-bottom: 16px;
}
.ai-review-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.ai-review-title {
  font-size: 14px;
  font-weight: 700;
  color: #6b4fd8;
}
.ai-review-body {
  margin-top: 12px;
}
.ai-review-oneline {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--pv-text);
}
.ai-review-cols {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px 20px;
  margin-top: 10px;
}
.ai-review-label {
  font-size: 13px;
  font-weight: 700;
  margin-bottom: 4px;
}
.ai-review-label.good {
  color: #2ec7a0;
}
.ai-review-label.bad {
  color: #e8604c;
}
.ai-review-col ul {
  margin: 0;
  padding-left: 16px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--pv-text);
}
.ai-review-keywords {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}
.ai-review-note {
  margin-top: 10px;
  font-size: 12px;
  color: var(--pv-text-secondary);
}
.ai-review-empty {
  margin-top: 10px;
  font-size: 13px;
  color: var(--pv-text-secondary);
}
@media (max-width: 768px) {
  .ai-review-cols {
    grid-template-columns: 1fr;
  }
  /* 窄屏主图与信息区上下堆叠，380px 固定图区改为流式避免横向溢出 */
  .detail-gallery {
    width: 100%;
  }
  .main-img {
    height: 300px;
  }
  .detail-info {
    width: 100%;
    min-width: 0;
  }
  .info-name {
    font-size: 18px;
  }
  /* 店名占据剩余宽度，「进入店铺」保持同行；店名过长时自动换行/收进店铺按钮下一行 */
  .shop-name {
    flex: 1;
  }
  .price {
    font-size: 26px;
  }
  .info-actions {
    flex-wrap: wrap;
  }
  .info-actions .el-button {
    flex: 1;
    min-width: 120px;
  }
  .pager {
    justify-content: center;
  }
}
.review-list {
  min-height: 80px;
}
.review-item {
  display: flex;
  gap: 14px;
  padding: 16px 4px;
  border-bottom: 1px solid var(--pv-border);
}
.review-item:last-child {
  border-bottom: none;
}
.review-avatar {
  flex-shrink: 0;
  background: var(--pv-tint);
  color: var(--pv-text);
}
.review-body {
  flex: 1;
  min-width: 0;
}
.review-head {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.review-user {
  font-weight: 600;
  font-size: 13px;
  color: var(--pv-text);
}
.review-time {
  font-size: 12px;
  color: var(--pv-text-secondary);
  margin-left: auto;
}
.review-content {
  margin-top: 6px;
  font-size: 13px;
  color: var(--pv-text);
  line-height: 1.7;
  word-break: break-word;
}
.review-media {
  margin-top: 8px;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  flex-wrap: wrap;
}
.review-media-img {
  width: 88px;
  height: 88px;
  border-radius: 8px;
  cursor: zoom-in;
  background: var(--pv-tint);
}
.review-media-video {
  width: 200px;
  max-height: 200px;
  border-radius: 8px;
  background: #000;
  display: block;
}
.review-actions {
  margin-top: 6px;
  display: flex;
  align-items: center;
  gap: 4px;
}

/* 评价回复互动区 */
.reply-section {
  margin-top: 10px;
  padding: 10px 14px;
  background: var(--pv-tint);
  border-radius: 10px;
}
.reply-list {
  min-height: 20px;
}
.reply-item {
  display: flex;
  gap: 10px;
  padding: 8px 0;
}
.reply-item + .reply-item {
  border-top: 1px dashed var(--pv-border);
}
.reply-avatar {
  flex-shrink: 0;
  background: rgba(255, 255, 255, 0.55);
  color: var(--pv-text);
}
.reply-body {
  flex: 1;
  min-width: 0;
}
.reply-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.reply-user {
  font-size: 12px;
  font-weight: 600;
  color: var(--pv-text);
}
.reply-arrow {
  font-size: 12px;
  color: var(--pv-text-secondary);
}
.reply-time {
  font-size: 12px;
  color: var(--pv-text-secondary);
  margin-left: auto;
}
.reply-content {
  margin-top: 4px;
  font-size: 13px;
  color: var(--pv-text);
  line-height: 1.6;
  word-break: break-word;
}
.reply-actions {
  margin-top: 2px;
  display: flex;
  align-items: center;
  gap: 4px;
}
.reply-more {
  padding: 4px 0;
}
.reply-empty {
  padding: 6px 0;
  font-size: 12px;
  color: var(--pv-text-secondary);
}
.reply-target {
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--pv-text-secondary);
  display: flex;
  align-items: center;
  gap: 8px;
}
.reply-input-row {
  display: flex;
  gap: 10px;
  align-items: flex-start;
}
.reply-input-row .el-button {
  flex-shrink: 0;
}
.pager {
  margin-top: 16px;
  display: flex;
  justify-content: flex-end;
}

/* 确认订单弹窗 */
.confirm-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.confirm-shop {
  font-weight: 600;
  color: var(--pv-text);
}
.confirm-item {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  font-size: 13px;
  color: var(--pv-text-secondary);
}
.confirm-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.confirm-coupon {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13px;
  color: var(--pv-text-secondary);
}
.confirm-coupon-label {
  flex-shrink: 0;
}
.confirm-discount {
  text-align: right;
  font-size: 13px;
  color: #d4380d;
}
.confirm-discount em {
  font-style: normal;
  font-weight: 600;
}
.confirm-total {
  text-align: right;
  font-size: 14px;
}
.confirm-total em {
  font-style: normal;
  color: #d4380d;
  font-size: 18px;
  font-weight: 700;
}

/* 支付弹窗 */
.pay-body {
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.pay-order-no {
  font-size: 13px;
  color: var(--pv-text-secondary);
}
.pay-amount {
  font-size: 34px;
  font-weight: 700;
  color: #d4380d;
}
.pay-tip {
  font-size: 12px;
  color: var(--pv-text-secondary);
}

/* 活动价划线原价与秒杀提示 */
.origin-price {
  font-size: 14px;
  color: var(--pv-text-secondary);
  text-decoration: line-through;
  margin-left: 6px;
}
.seckill-tip {
  font-size: 12px;
  color: #e6a23c;
  margin-left: 8px;
}
</style>
