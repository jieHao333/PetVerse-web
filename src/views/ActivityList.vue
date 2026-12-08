<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ShoppingBag } from '@element-plus/icons-vue'
import { getCurrentActivities } from '@/api/activity'

const router = useRouter()

const loading = ref(false)
const activities = ref([])
const now = ref(Math.floor(Date.now() / 1000))
let timer = null

const TYPE_LABEL = { 1: '限时折扣', 2: '满减', 3: '秒杀' }

/** 活动阶段：以服务端时间戳为准，避免客户端时钟偏差 */
const phaseOf = (activity) => {
  if (now.value < activity.beginTimeEpoch) return 'upcoming'
  if (now.value > activity.endTimeEpoch) return 'ended'
  return 'running'
}

const PHASE_LABEL = { upcoming: '即将开始', running: '进行中', ended: '已结束' }

/** 倒计时拆成天/时/分/秒：未开始显示距开抢，进行中显示距结束 */
const countdownCells = (activity) => {
  const upcoming = now.value < activity.beginTimeEpoch
  const target = upcoming ? activity.beginTimeEpoch : activity.endTimeEpoch
  let remain = Math.max(target - now.value, 0)
  const days = Math.floor(remain / 86400)
  remain %= 86400
  const hours = Math.floor(remain / 3600)
  remain %= 3600
  const minutes = Math.floor(remain / 60)
  const seconds = remain % 60
  const pad = (n) => String(n).padStart(2, '0')
  return {
    prefix: upcoming ? '距开抢' : '距结束',
    days,
    hours: pad(hours),
    minutes: pad(minutes),
    seconds: pad(seconds),
  }
}

/** 单行倒计时文案（优惠活动卡片用） */
const countdownText = (activity) => {
  const c = countdownCells(activity)
  const clock = `${c.hours}:${c.minutes}:${c.seconds}`
  return c.days > 0 ? `${c.prefix} ${c.days}天 ${clock}` : `${c.prefix} ${clock}`
}

/** 已抢进度：stock 是剩余库存，soldNum 是已售，合计即活动总库存 */
const soldPercent = (item) => {
  const stock = Number(item.stock || 0)
  const sold = Number(item.soldNum || 0)
  const total = stock + sold
  if (total <= 0) return 0
  return Math.min(100, Math.round((sold / total) * 100))
}

const soldOut = (item) => Number(item.stock || 0) <= 0

/** 折扣力度：原价 / 活动价 折算成「几折」，无折扣时返回空 */
const discountText = (item) => {
  const origin = Number(item.originPrice || 0)
  const current = Number(item.activityPrice || 0)
  if (origin <= 0 || current <= 0 || origin <= current) return ''
  const rate = (current / origin) * 10
  return `${rate >= 9.95 ? rate.toFixed(1) : rate.toFixed(1)}折`
}

const priceText = (value) => Number(value || 0).toFixed(2)

const formatTime = (value) => String(value || '').replace('T', ' ').slice(5, 16)

const seckillActivities = computed(() => activities.value.filter((a) => a.type === 3))
const normalActivities = computed(() => activities.value.filter((a) => a.type !== 3))

/**
 * 参与商品 ≤2 个时走「主推横条」布局：1 个铺满整行、2 个各占一半。
 * 少量商品用竖卡会左边挤一小块、右边空一大片，横条能把宽度用起来。
 */
const fewCols = (activity) => Math.min((activity.items || []).length, 2)

const goDetail = (activity) => router.push(`/activities/${activity.id}`)
const goProduct = (item) => router.push(`/shop/product/${item.productId}`)

const load = async () => {
  loading.value = true
  try {
    const res = await getCurrentActivities()
    // 拦截器已解包，拿到的直接是活动数组
    activities.value = res || []
  } catch (e) {
    activities.value = []
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  load()
  // 每秒刷新倒计时（服务端时间戳为基准，前端只做差值展示）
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
      <el-empty v-if="!loading && !activities.length" description="当前暂无进行中的活动" />

      <!-- ==================== 秒杀活动 ==================== -->
      <section v-if="seckillActivities.length" class="block">
        <div class="block-head">
          <span class="block-title">秒杀活动</span>
          <span class="block-sub">限时限量，先到先得</span>
        </div>

        <div class="sk-list">
          <article
            v-for="activity in seckillActivities"
            :key="activity.id"
            class="sk-card"
            @click="goDetail(activity)"
          >
            <div class="sk-top">
              <div class="sk-info">
                <div class="sk-badges">
                  <span class="badge badge-sk">秒杀</span>
                  <span v-if="activity.hot" class="badge badge-hot">热门</span>
                  <span v-if="activity.joinCoupon" class="badge badge-ghost">可叠加券</span>
                  <span class="badge badge-phase" :class="phaseOf(activity)">
                    {{ PHASE_LABEL[phaseOf(activity)] }}
                  </span>
                </div>
                <h2 class="sk-name">{{ activity.name }}</h2>
                <p v-if="activity.ruleDesc || activity.description" class="sk-desc">
                  {{ activity.ruleDesc || activity.description }}
                </p>
                <div class="sk-time">
                  {{ formatTime(activity.beginTime) }} ~ {{ formatTime(activity.endTime) }}
                </div>
              </div>

              <div class="sk-countdown">
                <span class="cd-label">{{ countdownCells(activity).prefix }}</span>
                <div class="cd-cells">
                  <div v-if="countdownCells(activity).days > 0" class="cd-unit">
                    <span class="cd-cell">{{ countdownCells(activity).days }}</span>
                    <i>天</i>
                  </div>
                  <div class="cd-unit">
                    <span class="cd-cell">{{ countdownCells(activity).hours }}</span>
                    <i>时</i>
                  </div>
                  <span class="cd-sep">:</span>
                  <div class="cd-unit">
                    <span class="cd-cell">{{ countdownCells(activity).minutes }}</span>
                    <i>分</i>
                  </div>
                  <span class="cd-sep">:</span>
                  <div class="cd-unit">
                    <span class="cd-cell">{{ countdownCells(activity).seconds }}</span>
                    <i>秒</i>
                  </div>
                </div>
              </div>
            </div>

            <div
              v-if="(activity.items || []).length"
              class="sk-items"
              :class="{ few: (activity.items || []).length <= 2 }"
              :style="{ '--few-cols': fewCols(activity) }"
            >
              <div
                v-for="item in (activity.items || []).slice(0, 5)"
                :key="item.id"
                class="sk-item"
                @click.stop="goProduct(item)"
              >
                <div class="sk-thumb">
                  <el-image :src="item.productImage || ''" fit="cover">
                    <template #error>
                      <div class="thumb-ph"><el-icon><ShoppingBag /></el-icon></div>
                    </template>
                  </el-image>
                  <span v-if="discountText(item)" class="thumb-off">{{ discountText(item) }}</span>
                  <span v-if="soldOut(item)" class="thumb-soldout">已抢光</span>
                </div>
                <div class="sk-item-body">
                  <div class="sk-item-main">
                    <div class="sk-item-name">{{ item.productName || `商品 #${item.productId}` }}</div>
                    <div class="sk-price">
                      <template v-if="activity.type === 2">
                        <span class="cur">¥{{ priceText(item.originPrice) }}</span>
                      </template>
                      <template v-else>
                        <span class="cur">¥{{ priceText(item.activityPrice) }}</span>
                        <s class="old">¥{{ priceText(item.originPrice) }}</s>
                      </template>
                    </div>
                  </div>
                  <div class="sk-item-progress">
                    <div class="sk-bar">
                      <div class="sk-bar-fill" :style="{ width: `${soldPercent(item)}%` }"></div>
                    </div>
                    <div class="sk-bar-text">
                      <span>{{ soldOut(item) ? '已抢光' : `已抢 ${soldPercent(item)}%` }}</span>
                      <span v-if="item.limitPerUser">限购 {{ item.limitPerUser }} 件</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div class="sk-foot">
              <span class="sk-count">共 {{ (activity.items || []).length }} 件商品参与</span>
              <span class="sk-cta">进入秒杀</span>
            </div>
          </article>
        </div>
      </section>

      <!-- ==================== 优惠活动 ==================== -->
      <section v-if="normalActivities.length" class="block">
        <div class="block-head">
          <span class="block-title">优惠活动</span>
          <span class="block-sub">折扣与满减，下单自动生效</span>
        </div>

        <div class="act-grid">
          <article
            v-for="activity in normalActivities"
            :key="activity.id"
            class="act-card"
            @click="goDetail(activity)"
          >
            <div class="act-top">
              <span class="act-type" :class="`t${activity.type}`">
                {{ TYPE_LABEL[activity.type] }}
              </span>
              <span class="act-phase" :class="phaseOf(activity)">
                {{ PHASE_LABEL[phaseOf(activity)] }}
              </span>
            </div>

            <h3 class="act-name">{{ activity.name }}</h3>
            <p v-if="activity.ruleDesc || activity.description" class="act-rule">
              {{ activity.ruleDesc || activity.description }}
            </p>

            <div class="act-foot">
              <span class="act-cd" :class="phaseOf(activity)">{{ countdownText(activity) }}</span>
              <span class="act-cta">查看详情</span>
            </div>
          </article>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
/* ==================== 页头 ==================== */
.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: flex-end;
  gap: 20px;
  flex-wrap: wrap;
  margin-bottom: 28px;
}

.head-stat {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 12px 20px;
  border-radius: var(--pv-radius);
  background-color: var(--pv-glass-2);
  backdrop-filter: var(--pv-glass-blur-sm);
  -webkit-backdrop-filter: var(--pv-glass-blur-sm);
  border: 1px solid var(--pv-glass-line);
  box-shadow: var(--pv-shadow-sm), var(--pv-glass-ring);
}

.stat {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.stat b {
  font-size: 22px;
  font-weight: 700;
  color: var(--pv-ink);
  font-variant-numeric: tabular-nums;
}

/* ==================== 区块 ==================== */
.block {
  margin-bottom: 32px;
}

.block-head {
  display: flex;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 14px;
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

/* ==================== 秒杀卡（墨色玻璃） ==================== */
.sk-list {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.sk-card {
  position: relative;
  overflow: hidden;
  padding: 24px 26px 18px;
  border-radius: var(--pv-radius-lg);
  color: #fff;
  cursor: pointer;
  background-color: rgba(24, 27, 34, 0.88);
  background-image: var(--pv-ink-glass);
  backdrop-filter: var(--pv-glass-blur);
  -webkit-backdrop-filter: var(--pv-glass-blur);
  border: 1px solid var(--pv-ink-glass-line);
  box-shadow: var(--pv-ink-glass-shadow);
  transition: transform 0.25s ease, box-shadow 0.25s ease;
}

/* 右上角一团降饱和的红光，只提示「这是秒杀」，不抢文字的戏 */
.sk-card::before {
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

.sk-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 34px 76px -20px rgba(12, 16, 28, 0.62), inset 0 1px 0 rgba(255, 255, 255, 0.16);
}

.sk-top {
  position: relative;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
  flex-wrap: wrap;
}

.sk-info {
  flex: 1;
  min-width: 260px;
}

.sk-badges {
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

.badge-hot {
  background: rgba(255, 255, 255, 0.16);
  color: #ffd9a8;
}

.badge-ghost {
  background: rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.78);
  font-weight: 500;
}

.badge-phase {
  background: rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.82);
  font-weight: 500;
}

.badge-phase.running {
  background: rgba(207, 107, 107, 0.24);
  color: #ffc9c4;
}

.sk-name {
  margin: 12px 0 0;
  font-size: 24px;
  font-weight: 700;
  letter-spacing: -0.01em;
  line-height: 1.3;
}

.sk-desc {
  margin: 8px 0 0;
  font-size: 14px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.7);
}

.sk-time {
  margin-top: 10px;
  font-size: 13px;
  color: rgba(255, 255, 255, 0.5);
  font-variant-numeric: tabular-nums;
}

/* ---------- 倒计时 ---------- */
.sk-countdown {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

.cd-label {
  font-size: 13px;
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
  background: rgba(255, 255, 255, 0.13);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.16);
  font-size: 22px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.cd-sep {
  height: 48px;
  display: inline-flex;
  align-items: center;
  font-size: 20px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.34);
}

/* ---------- 秒杀商品 ---------- */
.sk-items {
  position: relative;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 12px;
  margin-top: 20px;
}

/* 参与商品 ≤2 个：铺满整行的主推横条（1 个占满、2 个各一半），不把宽度浪费在空白上 */
.sk-items.few {
  grid-template-columns: repeat(var(--few-cols, 1), minmax(0, 1fr));
  gap: 14px;
}

.sk-items.few .sk-item {
  display: flex;
  align-items: center;
  gap: 22px;
  padding: 16px;
}

.sk-items.few .sk-thumb {
  flex-shrink: 0;
  width: 168px;
}

.sk-items.few .sk-item-body {
  flex: 1;
  min-width: 0;
  margin-top: 0;
  display: flex;
  align-items: center;
  gap: 32px;
}

.sk-items.few .sk-item-main {
  flex: 1;
  min-width: 0;
}

.sk-items.few .sk-item-progress {
  flex-shrink: 0;
  width: 300px;
  margin-top: 0;
}

.sk-items.few .sk-item-name {
  min-height: 0;
  font-size: 17px;
  -webkit-line-clamp: 1;
}

.sk-items.few .sk-price {
  margin-top: 10px;
}

.sk-items.few .sk-price .cur {
  font-size: 26px;
}

.sk-items.few .sk-price .old {
  font-size: 14px;
}

.sk-items.few .sk-bar {
  height: 6px;
}

.sk-items.few .sk-bar-text {
  margin-top: 8px;
  font-size: 12px;
}

.sk-item {
  padding: 10px;
  border-radius: var(--pv-radius-sm);
  background: rgba(255, 255, 255, 0.08);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.1);
  transition: background-color 0.2s ease, transform 0.2s ease;
}

.sk-item:hover {
  background: rgba(255, 255, 255, 0.14);
  transform: translateY(-2px);
}

.sk-thumb {
  position: relative;
  aspect-ratio: 1 / 1;
  border-radius: 10px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.08);
}

.sk-thumb :deep(.el-image) {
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
  font-size: 28px;
  color: rgba(255, 255, 255, 0.3);
}

.thumb-off {
  position: absolute;
  left: 6px;
  top: 6px;
  padding: 2px 7px;
  border-radius: 6px;
  background: rgba(183, 77, 77, 0.92);
  font-size: 11px;
  font-weight: 600;
  color: #fff;
}

.thumb-soldout {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(18, 20, 26, 0.62);
  font-size: 13px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.86);
}

.sk-item-body {
  margin-top: 10px;
}

.sk-item-name {
  font-size: 13px;
  line-height: 1.45;
  color: rgba(255, 255, 255, 0.9);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: 38px;
}

.sk-price {
  margin-top: 6px;
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.sk-price .cur {
  font-size: 18px;
  font-weight: 700;
  color: #f4867f;
  font-variant-numeric: tabular-nums;
}

.sk-price .old {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.36);
}

.sk-item-progress {
  margin-top: 8px;
}

.sk-bar {
  height: 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.14);
  overflow: hidden;
}

.sk-bar-fill {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #cf6b6b, #e79a6b);
  transition: width 0.4s ease;
}

.sk-bar-text {
  margin-top: 6px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.5);
}

/* ---------- 卡底 ---------- */
.sk-foot {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
}

.sk-count {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.5);
}

.sk-cta {
  display: inline-flex;
  align-items: center;
  height: 34px;
  padding: 0 18px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.94);
  color: var(--pv-ink);
  font-size: 13px;
  font-weight: 600;
  transition: background-color 0.2s ease, transform 0.2s ease;
}

.sk-card:hover .sk-cta {
  background: #fff;
  transform: translateX(2px);
}

/* ==================== 优惠活动卡（浅色玻璃） ==================== */
.act-grid {
  display: grid;
  /* auto-fit 会折叠空轨道：只有一两个活动时卡片长到 720px，不会「一小张卡 + 整屏空白」；
     活动多起来自动回落成 4 列 */
  grid-template-columns: repeat(auto-fit, minmax(320px, 720px));
  justify-content: start;
  gap: 14px;
}

.act-card {
  display: flex;
  flex-direction: column;
  padding: 18px 20px;
  border-radius: var(--pv-radius);
  cursor: pointer;
  background-color: var(--pv-glass-2);
  background-image: var(--pv-glass-sheen);
  backdrop-filter: var(--pv-glass-blur);
  -webkit-backdrop-filter: var(--pv-glass-blur);
  border: 1px solid var(--pv-glass-line);
  box-shadow: var(--pv-glass-shadow), var(--pv-glass-ring);
  transition: transform 0.25s ease, box-shadow 0.25s ease, background-color 0.25s ease;
}

.act-card:hover {
  transform: translateY(-2px);
  background-color: var(--pv-glass-3);
  box-shadow: var(--pv-shadow-lg), var(--pv-glass-ring);
}

.act-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.act-type {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 9px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  color: #fff;
  background: var(--pv-ink);
}

.act-type.t1 {
  background: linear-gradient(145deg, #c08a35, #a3701f);
}

.act-type.t2 {
  background: linear-gradient(145deg, #4a8f6d, #367055);
}

.act-phase {
  font-size: 12px;
  font-weight: 500;
  color: var(--pv-text-secondary);
}

.act-phase.running {
  color: #b74d4d;
}

.act-name {
  margin: 14px 0 0;
  font-size: 17px;
  font-weight: 700;
  color: var(--pv-ink);
  line-height: 1.4;
}

.act-rule {
  margin: 8px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--pv-text-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.act-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--pv-border);
}

.act-cd {
  font-size: 13px;
  font-weight: 500;
  color: #a3701f;
  font-variant-numeric: tabular-nums;
}

.act-cd.upcoming,
.act-cd.ended {
  color: var(--pv-text-secondary);
}

.act-cta {
  font-size: 13px;
  font-weight: 600;
  color: var(--pv-ink);
  transition: transform 0.2s ease;
}

.act-card:hover .act-cta {
  transform: translateX(2px);
}

/* ==================== 窄屏 ==================== */
@media (max-width: 768px) {
  .sk-card {
    padding: 20px 16px 16px;
  }

  .sk-name {
    font-size: 20px;
  }

  .sk-countdown {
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

  .sk-items {
    grid-template-columns: repeat(2, 1fr);
  }

  /* 手机上横条也退回竖排：168px 图 + 文字在 360px 里塞不下 */
  .sk-items.few {
    grid-template-columns: 1fr;
  }

  .sk-items.few .sk-item {
    gap: 14px;
    padding: 12px;
  }

  .sk-items.few .sk-thumb {
    width: 96px;
  }

  .sk-items.few .sk-item-body {
    flex-direction: column;
    align-items: stretch;
    gap: 0;
  }

  .sk-items.few .sk-item-progress {
    width: auto;
    margin-top: 8px;
  }

  .sk-items.few .sk-item-name {
    font-size: 14px;
    -webkit-line-clamp: 2;
  }

  .sk-items.few .sk-price .cur {
    font-size: 20px;
  }

  .sk-foot {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
  }

  .sk-cta {
    justify-content: center;
  }

  .act-grid {
    grid-template-columns: 1fr;
  }
}
</style>
