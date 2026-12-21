<script setup>
import { computed, ref, watch } from 'vue'
import { payConsult } from '@/api/clinic'
import { notifyError, notifySuccess, yuan } from '@/utils/clinic'

const props = defineProps({
  /** 是否显示支付弹窗，配合 v-model 使用 */
  modelValue: { type: Boolean, default: false },
  /** 待支付问诊单 */
  consult: { type: Object, default: null },
})
const emit = defineEmits(['update:modelValue', 'paid', 'later'])

const visible = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value),
})

// 支付方式（模拟渠道选择，不影响实际支付结果）
const payMethod = ref('wechat')
const paying = ref(false)

watch(
  () => props.modelValue,
  (value) => {
    if (value) {
      payMethod.value = 'wechat'
    }
  },
)

const onPay = async () => {
  if (!props.consult || paying.value) return
  paying.value = true
  try {
    // 模拟支付渠道处理耗时，避免点击后瞬间成功
    await new Promise((resolve) => setTimeout(resolve, 800))
    const paid = await payConsult(props.consult.id)
    notifySuccess('支付成功，宠医已接诊，可以开始沟通了')
    emit('paid', paid)
    visible.value = false
  } catch (e) {
    notifyError(e.message)
  } finally {
    paying.value = false
  }
}

const onLater = () => {
  if (paying.value) return
  emit('later')
  visible.value = false
}
</script>

<template>
  <el-dialog
    v-model="visible"
    title="问诊支付"
    width="460px"
    :close-on-click-modal="false"
    :close-on-press-escape="false"
    :show-close="false"
  >
    <div v-if="consult" class="pay-body">
      <div class="pay-line">
        <span>问诊单号</span>
        <strong>{{ consult.id }}</strong>
      </div>
      <div class="pay-line">
        <span>问诊宠医</span>
        <strong>{{ consult.vetName || '-' }}</strong>
      </div>
      <div class="pay-line">
        <span>问诊宠物</span>
        <strong>{{ consult.petName }}{{ consult.petType ? `（${consult.petType}）` : '' }}</strong>
      </div>

      <div class="pay-amount-wrap">
        <div class="pay-amount-label">应付金额</div>
        <div class="pay-amount">¥{{ yuan(consult.fee) }}</div>
      </div>

      <div class="pay-method-label">支付方式</div>
      <el-radio-group v-model="payMethod" :disabled="paying" class="pay-methods">
        <el-radio-button value="wechat">微信支付</el-radio-button>
        <el-radio-button value="alipay">支付宝</el-radio-button>
      </el-radio-group>

      <div class="pay-tip">模拟支付环境，点击「确认支付」即视为支付成功；宠医接诊中时支付完成后立即进入问诊。</div>
    </div>
    <template #footer>
      <el-button :disabled="paying" @click="onLater">稍后支付</el-button>
      <el-button type="primary" :loading="paying" @click="onPay">
        {{ paying ? '支付处理中...' : '确认支付' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.pay-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  font-size: 16px;
}
.pay-line {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  color: var(--pv-text-secondary);
}
.pay-line strong {
  font-weight: 600;
  color: var(--pv-text);
  text-align: right;
  word-break: break-word;
}
.pay-amount-wrap {
  margin-top: 4px;
  padding: 16px;
  border-radius: var(--pv-radius);
  background: var(--pv-tint);
  text-align: center;
}
.pay-amount-label {
  color: var(--pv-text-secondary);
}
.pay-amount {
  margin-top: 4px;
  font-size: 32px;
  font-weight: 700;
  line-height: 1.2;
  color: #d4380d;
}
.pay-method-label {
  margin-top: 4px;
  font-weight: 600;
  color: var(--pv-text);
}
.pay-methods {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.pay-tip {
  font-size: 16px;
  line-height: 1.6;
  color: var(--pv-text-secondary);
}
</style>
