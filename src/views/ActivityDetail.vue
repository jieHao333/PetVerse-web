<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, ShoppingBag } from '@element-plus/icons-vue'
import { getActivityDetail } from '@/api/activity'
import SeckillButton from '@/components/SeckillButton.vue'

const route = useRoute()
const router = useRouter()

const loading = ref(false)
const activity = ref(null)
const now = ref(Math.floor(Date.now() / 1000))
let timer = null

const TYPE_LABEL = { 1: '限时折扣', 2: '满减', 3: '秒杀' }

const isSeckill = computed(() => activity.value?.type === 3)

// 满减活动不改商品单价：价格区只展示原价，优惠在结算时按阶梯抵扣
const isFullReduction = computed(() => activity.value?.type === 2)

/** 是否在可抢时间窗内（以服务端 epoch 为准） */
const inWindow = computed(() => {
  if (!activity.value) return false
  return now.value >= activity.value.beginTimeEpoch && now.value <= activity.value.endTimeEpoch
})

const phase = computed(() => {
  if (!activity.value) return 'ended'
  if (now.value < activity.value.beginTimeEpoch) return 'upcoming'
  if (now.value > activity.value.endTimeEpoch) return 'ended'
  return 'running'
})

const PHASE_LABEL = { upcoming: '即将开始', running: '进行中', ended: '已结束' }

const countdownCells = computed(() => {
  if (!activity.value) return null
  const upcoming = now.value < activity.value.beginTimeEpoch
  const target = upcoming ? activity.value.beginTimeEpoch : activity.value.endTimeEpoch
  let remain = Math.max(target - now.value, 0)
  const days = Math.floor(remain / 86400)
  remain %= 86400
  const pad = (n) => String(n).padStart(2, '0')
  return {
    prefix: upcoming ? '距开抢' : '距结束',
    days,
    hours: pad(Math.floor(remain / 3600)),
    minutes: pad(Math.floor((remain % 3600) / 60)),
    seconds: pad(remain % 60),
  }
})

/** 已抢进度：stock 为剩余库存，soldNum 为已售 */
const soldPercent = (item) => {
  const stock = Number(item.stock || 0)
  const sold = Number(item.soldNum || 0)
  const total = stock + sold
  if (total <= 0) return 0
  return Math.min(100, Math.round((sold / total) * 100))
}

const soldOut = (item) => Number(item.stock || 0) <= 0

const priceText = (value) => Number(value || 0).toFixed(2)

const formatTime = (value) => String(value || '').replace('T', ' ').slice(0, 16)

const load = async () => {
  loading.value = true
  try {
    const res = await getActivityDetail(route.params.id)
    // 拦截器已解包，返回值就是活动详情
    activity.value = res || null
  } catch (e) {
    activity.value = null
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  load()
  timer = setInterval(() => {
    now.value = Math.floor(Date.now() / 1000)
  }, 1000)
})

onUnmounted(() => {
  if (timer) clearInterval(timer)
})
</script>

<template>
  <div class="page">
    <div class="page-container" v-loading="loading">
      <el-empty v-if="!loading && !activity" description="活动不存在或已下线" />

      <template v-if="activity">
        <button class="back" @click="router.push('/activities')">
          <el-icon><ArrowLeft /></el-icon>
          <span>返回活动专区</span>
        </button>

        <!-- 秒杀用墨色玻璃头，优惠活动用浅色玻璃头 -->
        <header class="hero" :class="{ seckill: isSeckill }">
          <div class="hero-info">
            <div class="hero-badges">
              <span class="badge" :class="isSeckill ? 'badge-sk' : `badge-t${activity.type}`">
                {{ TYPE_LABEL[activity.type] }}
              </span>
              <span v-if="activity.hot" class="badge badge-ghost">热门</span>
              <span v-if="activity.joinCoupon" class="badge badge-ghost">可叠加优惠券</span>
              <span class="badge badge-phase" :class="phase">{{ PHASE_LABEL[phase] }}</span>
            </div>
            <h1 class="hero-name">{{ activity.name }}</h1>
            <p v-if="activity.ruleDesc" class="hero-rule">{{ activity.ruleDesc }}</p>
            <p v-if="activity.description" class="hero-desc">{{ activity.description }}</p>
            <div class="hero-time">{{ formatTime(activity.beginTime) }} ~ {{ formatTime(activity.endTime) }}</div>
          </div>

          <div v-if="countdownCells" class="hero-countdown">
            <span class="cd-label">{{ countdownCells.prefix }}</span>
            <div class="cd-cells">
              <div v-if="countdownCells.days > 0" class="cd-unit">
                <span class="cd-cell">{{ countdownCells.days }}</span>
                <i>天</i>
              </div>
              <div class="cd-unit">
                <span class="cd-cell">{{ countdownCells.hours }}</span>
                <i>时</i>
              </div>
              <span class="cd-sep">:</span>
              <div class="cd-unit">
                <span class="cd-cell">{{ countdownCells.minutes }}</span>
                <i>分</i>
              </div>
              <span class="cd-sep">:</span>
              <div class="cd-unit">
                <span class="cd-cell">{{ countdownCells.seconds }}</span>
                <i>秒</i>
              </div>
            </div>
          </div>
        </header>

        <div class="block-head">
          <span class="block-title">活动商品</span>
          <span class="block-sub">共 {{ (activity.items || []).length }} 件</span>
        </div>

        <el-empty v-if="!(activity.items || []).length" description="该活动暂未配置商品" />

        <div class="items">
          <div v-for="item in activity.items || []" :key="item.id" class="item">
            <div class="item-main" @click="router.push(`/shop/product/${item.productId}`)">
              <div class="item-thumb">
                <el-image :src="item.productImage || ''" fit="cover">
                  <template #error>
                    <div class="thumb-ph"><el-icon><ShoppingBag /></el-icon></div>
                  </template>
                </el-image>
                <span v-if="soldOut(item)" class="thumb-soldout">已抢光</span>
              </div>

              <div class="item-body">
                <div class="item-name">{{ item.productName || `商品 #${item.productId}` }}</div>
                <div class="price-row">
                  <template v-if="isFullReduction">
                    <span class="activity-price">¥{{ priceText(item.originPrice) }}</span>
                    <el-tag size="small" type="success" effect="plain">满减</el-tag>
                  </template>
                  <template v-else>
                    <span class="activity-price">¥{{ priceText(item.activityPrice) }}</span>
                    <s class="origin-price">¥{{ priceText(item.originPrice) }}</s>
                  </template>
                </div>
                <div class="stock-row">
                  <div class="bar">
                    <div class="bar-fill" :style="{ width: `${soldPercent(item)}%` }"></div>
                  </div>
                  <span class="stock-text">
                    {{ soldOut(item) ? '已抢光' : `已抢 ${soldPercent(item)}%` }} · 剩余 {{ item.stock }} 件
                  </span>
                  <span v-if="isSeckill && item.limitPerUser" class="limit">限购 {{ item.limitPerUser }} 件</span>
                </div>
              </div>
            </div>

            <div class="item-action">
              <!-- 秒杀商品走秒杀链路，隐藏常规购买入口 -->
              <SeckillButton
                v-if="isSeckill"
                :activity-id="activity.id"
                :product-id="item.productId"
                :stock="item.stock"
                :disabled="!inWindow"
                :begin-time-epoch="activity.beginTimeEpoch"
                :end-time-epoch="activity.endTimeEpoch"
              />
              <el-button v-else type="primary" @click="router.push(`/shop/product/${item.productId}`)">
                去购买
              </el-button>
            </div>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
/* ==================== 返回 ==================== */
.back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 16px;
  padding: 8px 14px;
  border: 1px solid var(--pv-border);
  border-radius: 999px;
  background: var(--pv-glass-3);
  backdrop-filter: var(--pv-glass-blur-sm);
  -webkit-backdrop-filter: var(--pv-glass-blur-sm);
  color: var(--pv-text);
  font-size: 13px;
  font-weight: 500;
  font-family: inherit;
  cursor: pointer;
  transition: color 0.2s ease, background-color 0.2s ease;
}

.back:hover {
  color: var(--pv-ink);
  background: #fff;
}

/* ==================== 头部 ==================== */
.hero {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 28px;
  flex-wrap: wrap;
  padding: 26px 28px;
  border-radius: var(--pv-radius-lg);
  background-color: var(--pv-glass-2);
  background-image: var(--pv-glass-sheen);
  backdrop-filter: var(--pv-glass-blur);
  -webkit-backdrop-filter: var(--pv-glass-blur);
  border: 1px solid var(--pv-glass-line);
  box-shadow: var(--pv-glass-shadow), var(--pv-glass-ring);
  color: var(--pv-text);
}

/* 秒杀：换成墨色玻璃，和列表页的秒杀卡保持同一套语言 */
.hero.seckill {
  position: relative;
  overflow: hidden;
  color: #fff;
  background-color: rgba(24, 27, 34, 0.88);
  background-image: var(--pv-ink-glass);
  border-color: var(--pv-ink-glass-line);
  box-shadow: var(--pv-ink-glass-shadow);
}

.hero.seckill::before {
  content: '';
  position: absolute;
  top: -120px;
  right: -80px;
  width: 340px;
  height: 340px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(207, 107, 107, 0.34) 0%, rgba(207, 107, 107, 0) 68%);
  pointer-events: none;
}

.hero-info {
  position: relative;
  flex: 1;
  min-width: 260px;
}

.hero-badges {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.badge {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 9px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
}

.badge-sk {
  background: linear-gradient(145deg, #cf6b6b, #b74d4d);
  color: #fff;
}

.badge-t1 {
  background: linear-gradient(145deg, #c08a35, #a3701f);
  color: #fff;
}

.badge-t2 {
  background: linear-gradient(145deg, #4a8f6d, #367055);
  color: #fff;
}

.badge-ghost {
  background: rgba(116, 132, 160, 0.14);
  color: var(--pv-text-secondary);
  font-weight: 500;
}

.hero.seckill .badge-ghost {
  background: rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.78);
}

.badge-phase {
  background: rgba(116, 132, 160, 0.14);
  color: var(--pv-text-secondary);
  font-weight: 500;
}

.badge-phase.running {
  background: rgba(183, 77, 77, 0.12);
  color: #b74d4d;
}

.hero.seckill .badge-phase {
  background: rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.82);
}

.hero.seckill .badge-phase.running {
  background: rgba(207, 107, 107, 0.24);
  color: #ffc9c4;
}

.hero-name {
  margin: 12px 0 0;
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -0.01em;
  line-height: 1.3;
}

.hero-rule {
  margin: 10px 0 0;
  font-size: 14px;
  font-weight: 500;
  color: #b74d4d;
}

.hero.seckill .hero-rule {
  color: #f4a9a2;
}

.hero-desc {
  margin: 6px 0 0;
  font-size: 14px;
  line-height: 1.6;
  color: var(--pv-text-secondary);
}

.hero.seckill .hero-desc {
  color: rgba(255, 255, 255, 0.7);
}

.hero-time {
  margin-top: 12px;
  font-size: 13px;
  color: var(--pv-text-secondary);
  font-variant-numeric: tabular-nums;
}

.hero.seckill .hero-time {
  color: rgba(255, 255, 255, 0.5);
}

/* ---------- 倒计时 ---------- */
.hero-countdown {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

.cd-label {
  font-size: 13px;
  color: var(--pv-text-secondary);
}

.hero.seckill .cd-label {
  color: rgba(255, 255, 255, 0.62);
}

.cd-cells {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}

.cd-unit {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.cd-unit i {
  font-style: normal;
  font-size: 11px;
  color: var(--pv-text-secondary);
}

.hero.seckill .cd-unit i {
  color: rgba(255, 255, 255, 0.46);
}

.cd-cell {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 48px;
  height: 48px;
  padding: 0 8px;
  border-radius: 12px;
  background: rgba(116, 132, 160, 0.12);
  color: var(--pv-ink);
  font-size: 22px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.hero.seckill .cd-cell {
  background: rgba(255, 255, 255, 0.13);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.16);
  color: #fff;
}

.cd-sep {
  height: 48px;
  display: inline-flex;
  align-items: center;
  font-size: 20px;
  font-weight: 700;
  color: rgba(116, 132, 160, 0.5);
}

.hero.seckill .cd-sep {
  color: rgba(255, 255, 255, 0.34);
}

/* ==================== 商品列表 ==================== */
.block-head {
  display: flex;
  align-items: baseline;
  gap: 12px;
  margin: 28px 0 14px;
}

.block-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 17px;
  font-weight: 700;
  color: var(--pv-ink);
}

.block-title::before {
  content: '';
  width: 4px;
  height: 16px;
  border-radius: 2px;
  background: var(--pv-ink);
}

.block-sub {
  font-size: 13px;
  color: var(--pv-text-secondary);
}

.items {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 14px 18px;
  border-radius: var(--pv-radius);
  background-color: var(--pv-glass-2);
  background-image: var(--pv-glass-sheen);
  backdrop-filter: var(--pv-glass-blur);
  -webkit-backdrop-filter: var(--pv-glass-blur);
  border: 1px solid var(--pv-glass-line);
  box-shadow: var(--pv-glass-shadow), var(--pv-glass-ring);
  transition: transform 0.25s ease, box-shadow 0.25s ease, background-color 0.25s ease;
}

.item:hover {
  transform: translateY(-2px);
  background-color: var(--pv-glass-3);
  box-shadow: var(--pv-shadow-lg), var(--pv-glass-ring);
}

.item-main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 16px;
  cursor: pointer;
}

.item-thumb {
  position: relative;
  flex-shrink: 0;
  width: 88px;
  height: 88px;
  border-radius: 12px;
  overflow: hidden;
  background: rgba(116, 132, 160, 0.12);
}

.item-thumb :deep(.el-image) {
  width: 100%;
  height: 100%;
  display: block;
}

.thumb-ph {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 26px;
  color: rgba(116, 132, 160, 0.5);
}

.thumb-soldout {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(18, 20, 26, 0.62);
  font-size: 12px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.86);
}

.item-body {
  flex: 1;
  min-width: 0;
}

.item-name {
  font-size: 15px;
  font-weight: 500;
  color: var(--pv-ink);
  line-height: 1.45;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.price-row {
  margin-top: 8px;
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.activity-price {
  font-size: 20px;
  font-weight: 700;
  color: #b74d4d;
  font-variant-numeric: tabular-nums;
}

.origin-price {
  font-size: 13px;
  color: var(--pv-text-secondary);
  opacity: 0.7;
}

.stock-row {
  margin-top: 10px;
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.bar {
  width: 120px;
  height: 5px;
  border-radius: 999px;
  background: rgba(116, 132, 160, 0.18);
  overflow: hidden;
}

.bar-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #cf6b6b, #e79a6b);
  transition: width 0.4s ease;
}

.stock-text {
  font-size: 12px;
  color: var(--pv-text-secondary);
  font-variant-numeric: tabular-nums;
}

.limit {
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(192, 138, 53, 0.14);
  color: #a3701f;
  font-size: 12px;
  font-weight: 500;
}

.item-action {
  flex-shrink: 0;
}

/* ==================== 窄屏 ==================== */
@media (max-width: 768px) {
  .hero {
    padding: 20px 18px;
  }

  .hero-name {
    font-size: 21px;
  }

  .hero-countdown {
    align-items: flex-start;
  }

  .cd-cell {
    min-width: 42px;
    height: 42px;
    font-size: 19px;
  }

  .cd-sep {
    height: 42px;
  }

  .item {
    flex-direction: column;
    align-items: stretch;
    gap: 14px;
  }

  .item-action :deep(.el-button) {
    width: 100%;
  }

  .item-thumb {
    width: 72px;
    height: 72px;
  }
}
</style>
