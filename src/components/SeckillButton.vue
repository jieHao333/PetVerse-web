<script setup>
import { computed, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { getSeckillResult, seckillOrder } from '@/api/activity'
import { getToken } from '@/utils/auth'

/**
 * 秒杀按钮组件：点击后 Redis 预扣 → 排队弹窗 → 轮询结果
 * 轮询间隔递增（0.5s / 1s / 2s / 3s），最长 15 秒，超时提示到我的订单查看
 */
const props = defineProps({
  activityId: { type: Number, required: true },
  productId: { type: Number, required: true },
  stock: { type: Number, default: 0 },
  disabled: { type: Boolean, default: false },
  beginTimeEpoch: { type: Number, default: 0 },
  endTimeEpoch: { type: Number, default: 0 },
})

const router = useRouter()

const submitting = ref(false)
const queuing = ref(false)
const resultMessage = ref('')
const resultStatus = ref(0)

let pollTimer = null
let pollDeadline = 0

const soldOut = computed(() => Number(props.stock) <= 0)

const buttonText = computed(() => {
  if (soldOut.value) return '已售罄'
  if (props.disabled) return '暂不可抢'
  return '立即秒杀'
})

/** 递增间隔轮询，直到拿到终态或超时 */
const pollResult = (token, interval = 500) => {
  if (Date.now() > pollDeadline) {
    stopPolling()
    resultStatus.value = 0
    resultMessage.value = '订单处理中，请稍后到「我的订单」查看'
    return
  }
  pollTimer = setTimeout(async () => {
    try {
      // 拦截器已解包，返回值就是 SeckillResultVO
      const res = await getSeckillResult(token)
      const data = res || {}
      if (data.status === 1) {
        stopPolling()
        resultStatus.value = 1
        resultMessage.value = '下单成功，正在跳转支付'
        ElMessage.success('秒杀成功')
        setTimeout(() => router.push('/shop/orders'), 1200)
        return
      }
      if (data.status === 2) {
        stopPolling()
        resultStatus.value = 2
        resultMessage.value = data.message || '秒杀失败'
        ElMessage.error(resultMessage.value)
        return
      }
      // 仍在排队中，间隔递增后继续
      pollResult(token, Math.min(interval * 2, 3000))
    } catch (e) {
      stopPolling()
      resultStatus.value = 2
      resultMessage.value = e?.message || '查询秒杀结果失败，请稍后在「我的订单」确认'
    }
  }, interval)
}

const stopPolling = () => {
  if (pollTimer) {
    clearTimeout(pollTimer)
    pollTimer = null
  }
  queuing.value = false
}

const handleSeckill = async () => {
  if (!getToken()) {
    ElMessage.warning('请先登录')
    router.push('/login')
    return
  }
  submitting.value = true
  try {
    // 拦截器已解包，返回值就是 { token, status, statusDesc }
    const res = await seckillOrder(props.activityId, props.productId, 1)
    const data = res || {}
    if (!data.token) {
      ElMessage.error('秒杀请求异常，请重试')
      return
    }
    // 进入排队态：最长轮询 15 秒
    queuing.value = true
    resultStatus.value = 0
    resultMessage.value = '排队中，请稍候…'
    pollDeadline = Date.now() + 15000
    pollResult(data.token)
  } catch (e) {
    // 后端业务码已区分：已售罄 / 未开始 / 已结束 / 超出限购 / 请求过快
    const message = e?.message || '秒杀失败，请稍后再试'
    // 名下有未支付的秒杀订单：给个直达订单列表的入口，避免误以为被剥夺了参与资格
    if (message.includes('未支付')) {
      ElMessageBox.confirm(message, '暂时无法重复参与', {
        confirmButtonText: '去支付',
        cancelButtonText: '知道了',
        type: 'warning',
      })
        .then(() => router.push('/shop/orders'))
        .catch(() => {})
      return
    }
    ElMessage.error(message)
  } finally {
    submitting.value = false
  }
}

onUnmounted(() => {
  if (pollTimer) clearTimeout(pollTimer)
})
</script>

<template>
  <div class="seckill-button">
    <el-button
      type="danger"
      size="large"
      :loading="submitting"
      :disabled="disabled || soldOut || queuing"
      @click="handleSeckill"
    >
      {{ buttonText }}
    </el-button>

    <el-dialog
      v-model="queuing"
      title="秒杀排队中"
      width="360px"
      :close-on-click-modal="false"
      :show-close="false"
    >
      <div class="queuing-body">
        <el-icon v-if="resultStatus === 0" class="loading-icon"><Loading /></el-icon>
        <p class="msg">{{ resultMessage }}</p>
      </div>
      <template #footer>
        <el-button @click="stopPolling">稍后查看</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.queuing-body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 12px 0;
}

.loading-icon {
  font-size: 28px;
  color: var(--pv-ink);
  animation: rotate 1s linear infinite;
}

.msg {
  margin: 0;
  font-size: 14px;
  color: var(--pv-text-secondary);
  text-align: center;
}

@keyframes rotate {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}
</style>
