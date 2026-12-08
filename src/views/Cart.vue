<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowLeft, ShoppingCart } from '@element-plus/icons-vue'
import { createOrder, listCart, payOrder, previewActivityOrder, removeCartItem, updateCartItem } from '@/api/shop'
import { queryAvailableCoupons } from '@/api/coupon'

const router = useRouter()

const loading = ref(false)
const items = ref([])
// 勾选结算的购物车条目ID
const checkedIds = ref([])

const loadCart = async () => {
  loading.value = true
  try {
    items.value = (await listCart()) || []
    // 清理已不存在条目的勾选状态
    checkedIds.value = checkedIds.value.filter((id) => items.value.some((it) => String(it.id) === String(id)))
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    loading.value = false
  }
}

onMounted(loadCart)

// 按店铺分组展示
const groups = computed(() => {
  const map = new Map()
  for (const item of items.value) {
    const key = String(item.merchantId)
    if (!map.has(key)) {
      map.set(key, { merchantId: item.merchantId, shopName: item.shopName, items: [] })
    }
    map.get(key).items.push(item)
  }
  return Array.from(map.values())
})

const isChecked = (item) => checkedIds.value.some((id) => String(id) === String(item.id))

const toggleItem = (item, checked) => {
  const key = String(item.id)
  if (checked) {
    if (!checkedIds.value.some((id) => String(id) === key)) {
      checkedIds.value.push(item.id)
    }
  } else {
    checkedIds.value = checkedIds.value.filter((id) => String(id) !== key)
  }
}

// 店内全选/取消全选（秒杀商品不支持购物车结算，不参与全选）
const toggleGroup = (group, checked) => {
  for (const item of group.items) {
    if (item.valid && !item.seckill) {
      toggleItem(item, checked)
    }
  }
}

const isGroupAllChecked = (group) => {
  const validItems = group.items.filter((it) => it.valid && !it.seckill)
  return validItems.length > 0 && validItems.every((it) => isChecked(it))
}

// 店铺状态标签：方便买家一眼看出失效原因是店铺打烊/封禁
const groupStatusMeta = (group) => {
  const first = group.items[0]
  if (!first) return null
  if (first.shopWithdrawStatus === 1) return { label: '已停业', type: 'info' }
  if (first.shopStatus === 2) return { label: '商家已封禁', type: 'danger' }
  if (first.shopStatus === 0) return { label: '休息中', type: 'warning' }
  return null
}

// 修改数量（后端校验库存上限）
const onQuantityChange = async (item, quantity) => {
  try {
    await updateCartItem({ id: item.id, quantity })
    item.quantity = quantity
  } catch (e) {
    ElMessage.error(e.message)
    loadCart()
  }
}

const onRemove = async (item) => {
  try {
    await removeCartItem(item.id)
    ElMessage.success('已从购物车移除')
    loadCart()
  } catch (e) {
    ElMessage.error(e.message)
  }
}

const checkedItems = computed(() => items.value.filter((it) => isChecked(it)))

/* ==================== 活动价（与后端下单口径一致） ==================== */

// 成交单价：参与活动且有活动价时按活动价，否则按商品售价
const unitPriceOf = (item) => {
  const activityPrice = item.activityPrice != null ? Number(item.activityPrice) : null
  return activityPrice != null && !Number.isNaN(activityPrice) ? activityPrice : Number(item.price)
}

// 是否展示「活动价 + 划线原价」：只有活动价严格低于原价时才展示，满减活动不会重复显示原价
const showActivityPrice = (item) => {
  const activityPrice = item.activityPrice != null ? Number(item.activityPrice) : null
  return activityPrice != null && !Number.isNaN(activityPrice) && activityPrice < Number(item.price)
}

// 活动标签文案：秒杀 / 满减 / 活动价
const activityLabel = (item) => {
  if (item.seckill) return '秒杀'
  return item.activityType === 2 ? '满减' : '活动价'
}

// 购买数量上限：库存与活动库存、每人限购取更严格者
const maxQuantityOf = (item) => {
  let max = Math.max(Number(item.stock) || 0, 0)
  if (item.activityId) {
    const activityStock = Number(item.activityStock)
    if (item.activityStock != null && !Number.isNaN(activityStock)) max = Math.min(max, activityStock)
    const limit = Number(item.limitPerUser)
    if (Number.isFinite(limit) && limit > 0) max = Math.min(max, limit)
  }
  return Math.max(max, 1)
}

// 勾选条目所属活动：全部同属一个活动时返回该活动ID，无活动返回空串，混合（多活动/活动+非活动）返回 null
const checkedActivityId = computed(() => {
  const ids = new Set(checkedItems.value.map((it) => (it.activityId ? String(it.activityId) : '')))
  return ids.size === 1 ? Array.from(ids)[0] : null
})

const totalAmount = computed(() =>
  checkedItems.value.reduce((sum, it) => sum + unitPriceOf(it) * it.quantity, 0).toFixed(2),
)

/* ==================== 结算下单 ==================== */

const checkoutDialog = ref(false)
const remark = ref('')
const creating = ref(false)

// 可用优惠券方案（仅展示单券方案，与下单接口的单张券入参一致）
const couponOptions = ref([])
const couponLoading = ref(false)
const selectedCouponId = ref('')

const loadAvailableCoupons = async () => {
  const products = checkedItems.value.map((item) => ({
    id: item.productId,
    categoryId: item.category != null ? Number(item.category) : null,
    // 券门槛按成交价（活动价优先）计算，与后端下单试算口径保持一致
    price: Math.round(unitPriceOf(item) * item.quantity * 100),
  }))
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
    // 优惠券试算失败不阻断结算，用户仍可按原价下单
    couponOptions.value = []
  } finally {
    couponLoading.value = false
  }
}

const openCheckout = async () => {
  if (checkedItems.value.length === 0) {
    ElMessage.warning('请先勾选要结算的商品')
    return
  }
  // 一次只能结算同一店铺的商品
  const merchantIds = new Set(checkedItems.value.map((it) => String(it.merchantId)))
  if (merchantIds.size > 1) {
    ElMessage.warning('一次只能结算同一店铺的商品，请分批勾选')
    return
  }
  // 秒杀商品走 Redis 预扣链路，必须在商品详情页下单，不能进购物车结算
  if (checkedItems.value.some((it) => it.seckill)) {
    ElMessage.warning('秒杀商品请在商品详情页下单，请从购物车移除后再结算')
    return
  }
  // 活动商品必须同属一个活动才能一起结算：混合勾选时后端会按活动ID校验商品范围直接报错
  if (checkedActivityId.value === null) {
    ElMessage.warning('活动商品与普通商品（或不同活动）需分开结算，请分批勾选')
    return
  }
  remark.value = ''
  selectedCouponId.value = ''
  couponOptions.value = []
  activityPreview.value = null
  checkoutDialog.value = true
  // 券试算与活动试算并行，任一失败都不阻断结算
  await Promise.all([loadAvailableCoupons(), loadActivityPreview()])
}

// 活动优惠试算：满减的抵扣金额由后端按规则计算（只算价，不落单）
const activityPreview = ref(null)

const loadActivityPreview = async () => {
  activityPreview.value = null
  if (!checkedActivityId.value) {
    return
  }
  try {
    activityPreview.value = await previewActivityOrder({
      activityId: checkedActivityId.value,
      items: checkedItems.value.map((it) => ({ productId: it.productId, quantity: it.quantity })),
    })
  } catch {
    // 试算失败不阻断结算，提交后由支付弹窗展示真实应付金额
    activityPreview.value = null
  }
}

// 活动优惠金额（限时折扣/秒杀为 0，优惠已体现在单价里）
const activityDiscountAmount = computed(() => {
  const amount = Number(activityPreview.value?.activityDiscountAmount)
  return Number.isFinite(amount) ? amount : 0
})

// 商品金额：优先用后端试算结果，保证与成单金额一致
const payableBase = computed(() => {
  const previewPayable = Number(activityPreview.value?.payAmount)
  return Number.isFinite(previewPayable) ? previewPayable : Number(totalAmount.value)
})

const selectedCoupon = computed(() =>
  couponOptions.value.find((c) => String(c.id) === String(selectedCouponId.value)),
)
const couponDiscount = computed(() => (selectedCoupon.value ? selectedCoupon.value.discount : 0))
const payableAmount = computed(() =>
  Math.max(0, Number(payableBase.value) - couponDiscount.value).toFixed(2),
)

// 下单后进入模拟支付
const payDialog = ref(false)
const paying = ref(false)
const pendingOrder = ref(null)

const onCreateOrder = async () => {
  creating.value = true
  try {
    const order = await createOrder({
      cartItemIds: checkedItems.value.map((it) => it.id),
      remark: remark.value || undefined,
      userCouponId: selectedCouponId.value || undefined,
      // 带上活动ID，后端才会按活动价计价并扣减活动库存
      activityId: checkedActivityId.value || undefined,
    })
    ElMessage.success('订单已创建，请在支付截止时间前完成支付')
    checkoutDialog.value = false
    pendingOrder.value = order
    payDialog.value = true
  } catch (e) {
    ElMessage.error(e.message)
    loadCart()
  } finally {
    creating.value = false
  }
}

const onPay = async () => {
  paying.value = true
  try {
    const order = await payOrder(pendingOrder.value.id)
    pendingOrder.value = order
    ElMessage.success('支付成功，请凭取货码到店取货')
    payDialog.value = false
    loadCart()
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    paying.value = false
  }
}
</script>

<template>
  <div class="page">
    <div class="page-container">
      <el-card shadow="never">
        <template #header>
          <div class="card-header">
            <span class="card-title">我的购物车</span>
            <el-button text :icon="ArrowLeft" @click="router.push('/shop')">继续逛商城</el-button>
          </div>
        </template>

        <div v-loading="loading">
          <el-empty v-if="!loading && items.length === 0" description="购物车还是空的，快去挑选心仪的商品吧~">
            <el-button type="primary" :icon="ShoppingCart" @click="router.push('/shop')">去逛商城</el-button>
          </el-empty>

          <div v-for="group in groups" v-else :key="group.merchantId" class="shop-group">
            <div class="shop-group-header">
              <el-checkbox
                :model-value="isGroupAllChecked(group)"
                @change="(val) => toggleGroup(group, val)"
              >
                <span class="shop-name" @click="router.push(`/shop/store/${group.merchantId}`)">
                  🏪 {{ group.shopName }}
                </span>
              </el-checkbox>
              <el-tag
                v-if="groupStatusMeta(group)"
                :type="groupStatusMeta(group).type"
                size="small"
                effect="plain"
              >
                {{ groupStatusMeta(group).label }}
              </el-tag>
            </div>

            <div v-for="item in group.items" :key="item.id" class="cart-item" :class="{ invalid: !item.valid }">
              <el-checkbox
                :model-value="isChecked(item)"
                :disabled="!item.valid || item.seckill"
                @change="(val) => toggleItem(item, val)"
              />
              <el-image :src="item.productImage || ''" fit="cover" class="item-img">
                <template #error>
                  <div class="img-placeholder">🛍️</div>
                </template>
              </el-image>
              <div class="item-info">
                <div class="item-name">{{ item.productName }}</div>
                <div v-if="!item.valid" class="invalid-tip">
                  {{ item.invalidReason || '商品已失效（下架或售罄）' }}
                </div>
                <div v-else-if="item.seckill" class="invalid-tip">
                  秒杀商品请到商品详情页下单
                </div>
                <div class="item-price">
                  <template v-if="showActivityPrice(item)">
                    <span class="activity-price">¥{{ item.activityPrice }}</span>
                    <s class="origin-price">¥{{ item.price }}</s>
                  </template>
                  <template v-else>¥{{ item.price }}</template>
                  <el-tag
                    v-if="item.activityId"
                    :type="item.activityType === 2 ? 'warning' : 'danger'"
                    size="small"
                    effect="dark"
                    class="activity-tag"
                  >
                    {{ activityLabel(item) }}
                  </el-tag>
                </div>
              </div>
              <div class="item-ops">
                <el-input-number
                  :model-value="item.quantity"
                  :min="1"
                  :max="maxQuantityOf(item)"
                  :disabled="!item.valid"
                  size="small"
                  @change="(val) => val && onQuantityChange(item, val)"
                />
                <div class="item-subtotal">¥{{ (unitPriceOf(item) * item.quantity).toFixed(2) }}</div>
                <el-button type="danger" link @click="onRemove(item)">删除</el-button>
              </div>
            </div>
          </div>
        </div>

        <!-- 底部结算栏 -->
        <div v-if="items.length > 0" class="checkout-bar">
          <div class="checkout-tip">仅支持到店自取，支付后凭取货码到店取货</div>
          <div class="checkout-right">
            <span class="checkout-total">
              合计：<em>¥{{ totalAmount }}</em>
              <span class="checked-count">（已选 {{ checkedItems.length }} 件商品）</span>
            </span>
            <el-button type="primary" size="large" :disabled="checkedItems.length === 0" @click="openCheckout">
              去结算
            </el-button>
          </div>
        </div>
      </el-card>
    </div>

    <!-- 确认订单 -->
    <el-dialog v-model="checkoutDialog" title="确认订单" width="480px">
      <div class="confirm-body">
        <div class="confirm-shop">🏪 {{ checkedItems[0]?.shopName }} · 到店自取</div>
        <div v-for="item in checkedItems" :key="item.id" class="confirm-item">
          <span class="confirm-name">
            {{ item.productName }} × {{ item.quantity }}
            <el-tag v-if="item.activityId" :type="item.activityType === 2 ? 'warning' : 'danger'" size="small" effect="plain">
              {{ activityLabel(item) }}
            </el-tag>
          </span>
          <span class="confirm-amount">¥{{ (unitPriceOf(item) * item.quantity).toFixed(2) }}</span>
        </div>
        <div v-if="activityDiscountAmount > 0" class="confirm-discount">
          活动优惠（{{ activityPreview?.rule || '满减' }}）：<em>-¥{{ activityDiscountAmount.toFixed(2) }}</em>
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
        <div v-if="couponDiscount > 0" class="confirm-discount">
          券优惠：<em>-¥{{ couponDiscount.toFixed(2) }}</em>
        </div>
        <div class="confirm-total">
          实付金额：<em>¥{{ payableAmount }}</em>
        </div>
        <el-input
          v-model="remark"
          type="textarea"
          :rows="2"
          maxlength="200"
          show-word-limit
          placeholder="买家备注（选填），如期望取货时间等"
        />
      </div>
      <template #footer>
        <el-button @click="checkoutDialog = false">再想想</el-button>
        <el-button type="primary" :loading="creating" @click="onCreateOrder">提交订单</el-button>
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
.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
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

/* 店铺分组 */
.shop-group {
  border: 1px solid var(--pv-border);
  border-radius: 12px;
  margin-bottom: 16px;
  overflow: hidden;
}
.shop-group-header {
  padding: 10px 16px;
  background: var(--pv-tint);
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.shop-name {
  font-weight: 600;
  color: var(--pv-text);
  cursor: pointer;
}
.shop-name:hover {
  color: var(--pv-ink);
}

.cart-item {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 16px;
  border-top: 1px solid var(--pv-border);
}
.cart-item.invalid {
  opacity: 0.55;
}
.item-img {
  width: 64px;
  height: 64px;
  border-radius: 10px;
  flex-shrink: 0;
  background: var(--pv-tint);
}
.img-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 26px;
  background: var(--pv-tint);
}
.item-info {
  flex: 1;
  min-width: 0;
}
.item-name {
  font-weight: 600;
  color: var(--pv-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.invalid-tip {
  font-size: 12px;
  color: #f56c6c;
  margin-top: 4px;
}
.item-price {
  margin-top: 6px;
  color: var(--pv-text-secondary);
  font-size: 13px;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.activity-price {
  color: #d4380d;
  font-weight: 700;
  font-size: 15px;
}
.origin-price {
  color: var(--pv-text-secondary);
  font-size: 12px;
}
.activity-tag {
  transform: scale(0.9);
  transform-origin: left center;
}
.item-ops {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-shrink: 0;
}
.item-subtotal {
  color: #d4380d;
  font-weight: 600;
  min-width: 84px;
  text-align: right;
}

/* 结算栏 */
.checkout-bar {
  margin-top: 8px;
  padding: 14px 16px;
  border: 1px solid var(--pv-border);
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  background: var(--pv-tint);
}
.checkout-tip {
  font-size: 13px;
  color: var(--pv-text-secondary);
}
.checkout-right {
  display: flex;
  align-items: center;
  gap: 18px;
}
.checkout-total {
  font-size: 14px;
  color: var(--pv-text);
}
.checkout-total em {
  font-style: normal;
  color: #d4380d;
  font-size: 20px;
  font-weight: 700;
}
.checked-count {
  font-size: 12px;
  color: var(--pv-text-secondary);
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
  display: flex;
  align-items: center;
  gap: 6px;
}
.confirm-activity {
  font-size: 12px;
  color: #d4380d;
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

@media (max-width: 768px) {
  /* 窄屏购物车条目自动换行：首行勾选+图+名称价格，数量/小计/删除整体落到第二行右对齐 */
  .cart-item {
    flex-wrap: wrap;
    column-gap: 10px;
    row-gap: 10px;
    padding: 12px 14px;
  }
  .item-img {
    width: 56px;
    height: 56px;
  }
  /* 数量/小计/删除作为整体落到第二行右对齐，首行名称获得完整宽度 */
  .item-ops {
    flex-basis: 100%;
    justify-content: flex-end;
    gap: 10px;
  }
  .item-ops .el-input-number {
    width: 96px;
  }
  .item-subtotal {
    min-width: 0;
  }
  .checkout-right {
    width: 100%;
    flex-wrap: wrap;
    gap: 10px;
  }
  .checkout-right .el-button {
    flex: 1;
  }
}
</style>
