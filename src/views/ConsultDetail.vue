<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ConsultPayDialog from '@/components/ConsultPayDialog.vue'
import {
  cancelConsult,
  finishConsult,
  getConsultDetail,
  sendConsultMessage,
} from '@/api/clinic'
import { authUser, hasRole } from '@/utils/auth'
import { useIsMobile } from '@/utils/responsive'
import {
  CONSULT_STATUS,
  fmtTime,
  notifyError,
  notifySuccess,
  splitSpecialty,
  yuan,
} from '@/utils/clinic'

const route = useRoute()
const router = useRouter()
const isMobile = useIsMobile()

const consultId = route.params.id
const consult = ref(null)
const loading = ref(true)
const errorText = ref('')
const actionLoading = ref('')
const messageText = ref('')
const sending = ref(false)
const messagesBox = ref(null)
let pollTimer = null

const currentUserId = computed(() => String(authUser.value?.id ?? ''))
const isOwner = computed(
  () => !!consult.value && !!currentUserId.value && String(consult.value.userId) === currentUserId.value,
)
const isVet = computed(
  () => !!consult.value && !!currentUserId.value && String(consult.value.vetUserId) === currentUserId.value,
)
const isAdmin = computed(() => hasRole('ADMIN'))
const canChat = computed(
  () =>
    (isOwner.value || isVet.value) &&
    consult.value &&
    [1, 2].includes(Number(consult.value.status)),
)
const statusInfo = computed(() => CONSULT_STATUS[consult.value?.status] || { label: '未知状态', type: 'info' })

const alertType = computed(() => {
  const status = Number(consult.value?.status)
  if (status === 0) return 'warning'
  if (status === 2 || status === 3) return 'success'
  if (status === 4) return 'error'
  return 'info'
})

/** 顶部状态提示文案 */
const statusHint = computed(() => {
  if (!consult.value) return ''
  const status = Number(consult.value.status)
  if (status === 0) {
    return isOwner.value
      ? '问诊单尚未支付，支付后宠医立即接诊。'
      : '等待用户支付问诊费用，支付完成后会出现在宠医工作台。'
  }
  if (status === 1) {
    return isVet.value
      ? '用户已支付，等待您的首次回复；首次回复后问诊进入问诊中。'
      : '已通知宠医接诊，请耐心等待宠医回复，期间可继续补充宠物情况。'
  }
  if (status === 2) return '支付成功，宠医已接诊，问诊进行中，可继续沟通直到问题解决后结束问诊。'
  if (status === 3) return '本次问诊已完成，感谢使用宠医问诊服务。'
  if (status === 4) return '本次问诊已取消，已支付的费用将原路退回。'
  return ''
})

const scrollBottom = async () => {
  await nextTick()
  if (messagesBox.value) {
    messagesBox.value.scrollTop = messagesBox.value.scrollHeight
  }
}

const stopPolling = () => {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

const syncPolling = () => {
  const needPoll = consult.value && [1, 2].includes(Number(consult.value.status))
  if (needPoll && !pollTimer) {
    pollTimer = setInterval(() => loadDetail(true), 4000)
  } else if (!needPoll) {
    stopPolling()
  }
}

const loadDetail = async (silent = false) => {
  if (!silent) loading.value = true
  try {
    const prevLen = consult.value?.messages?.length || 0
    const data = await getConsultDetail(consultId)
    consult.value = data
    errorText.value = ''
    const newLen = data?.messages?.length || 0
    if (!silent || newLen > prevLen) {
      await scrollBottom()
    }
    syncPolling()
  } catch (e) {
    if (!silent) errorText.value = e.message
  } finally {
    if (!silent) loading.value = false
  }
}

onMounted(() => loadDetail())
onUnmounted(stopPolling)

const reloadAfterAction = async () => {
  await loadDetail(true)
  await scrollBottom()
}

const payDialog = ref(false)

// 打开模拟支付弹窗，支付成功后刷新问诊单状态
const onPay = () => {
  payDialog.value = true
}

const onPaid = async () => {
  await reloadAfterAction()
}

const onCancel = async () => {
  try {
    await ElMessageBox.confirm('取消后问诊将终止，已支付的费用将原路退回，确定取消吗？', '取消问诊', {
      type: 'warning',
      confirmButtonText: '确认取消',
      cancelButtonText: '再想想',
      customClass: 'clinic-message-box',
    })
  } catch {
    return
  }
  actionLoading.value = 'cancel'
  try {
    await cancelConsult(consultId)
    notifySuccess('问诊已取消')
    await reloadAfterAction()
  } catch (e) {
    notifyError(e.message)
  } finally {
    actionLoading.value = ''
  }
}

const onFinish = async () => {
  try {
    await ElMessageBox.confirm('结束后将无法继续在本次问诊中发送消息，确定结束本次问诊吗？', '结束问诊', {
      type: 'warning',
      confirmButtonText: '确认结束',
      cancelButtonText: '再想想',
      customClass: 'clinic-message-box',
    })
  } catch {
    return
  }
  actionLoading.value = 'finish'
  try {
    await finishConsult(consultId)
    notifySuccess('问诊已结束')
    await reloadAfterAction()
  } catch (e) {
    notifyError(e.message)
  } finally {
    actionLoading.value = ''
  }
}

const onSend = async () => {
  if (sending.value) return
  const content = messageText.value.trim()
  if (!content) {
    notifyError('请输入消息内容')
    return
  }
  sending.value = true
  try {
    await sendConsultMessage(consultId, { content })
    messageText.value = ''
    await reloadAfterAction()
  } catch (e) {
    notifyError(e.message)
    loadDetail(true)
  } finally {
    sending.value = false
  }
}

const isMine = (msg) => String(msg.senderId) === currentUserId.value
const senderName = (msg, c) => (Number(msg.senderRole) === 1 ? c.vetName || '宠医' : '宠主')
</script>

<template>
  <div class="page clinic-world">
    <div class="page-container" v-loading="loading">
      <el-card v-if="!loading && !consult" shadow="never" class="section">
        <el-empty :description="errorText || '问诊单不存在'">
          <el-button type="primary" @click="router.push('/clinic')">返回宠医问诊</el-button>
        </el-empty>
      </el-card>

      <template v-else-if="consult">
        <!-- 问诊单信息 -->
        <el-card shadow="never" class="section">
          <template #header>
            <div class="card-header">
              <span class="card-title">{{ consult.petName }} 的问诊</span>
              <el-tag :type="statusInfo.type" effect="plain">{{ statusInfo.label }}</el-tag>
            </div>
          </template>

          <el-alert :title="statusHint" :type="alertType" :closable="false" show-icon class="status-alert" />

          <div class="action-row">
            <el-button
              v-if="isOwner && Number(consult.status) === 0"
              type="primary"
              @click="onPay"
            >
              支付问诊费 ¥{{ yuan(consult.fee) }}
            </el-button>
            <el-button
              v-if="isOwner && [0, 1].includes(Number(consult.status))"
              :loading="actionLoading === 'cancel'"
              @click="onCancel"
            >
              取消问诊
            </el-button>
            <el-button
              v-if="(isOwner || isVet) && Number(consult.status) === 2"
              type="warning"
              plain
              :loading="actionLoading === 'finish'"
              @click="onFinish"
            >
              结束问诊
            </el-button>
          </div>

          <el-descriptions :column="isMobile ? 1 : 2" border>
            <el-descriptions-item label="问诊宠医">
              <span>{{ consult.vetName }}</span>
              <el-button type="primary" link class="inline-link" @click="router.push(`/clinic/vet/${consult.vetId}`)">
                查看资料
              </el-button>
            </el-descriptions-item>
            <el-descriptions-item label="擅长方向">
              <div class="tag-list">
                <el-tag v-for="tag in splitSpecialty(consult.vetSpecialty)" :key="tag" type="info" effect="plain">
                  {{ tag }}
                </el-tag>
              </div>
            </el-descriptions-item>
            <el-descriptions-item label="宠物信息">
              {{ consult.petName }}（{{ consult.petType }}）
            </el-descriptions-item>
            <el-descriptions-item label="疾病症状">
              {{ consult.symptomCategory || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="问诊费用">
              <span class="price">¥{{ yuan(consult.fee) }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="提交时间">{{ fmtTime(consult.createTime) }}</el-descriptions-item>
            <el-descriptions-item v-if="consult.payTime" label="支付时间">
              {{ fmtTime(consult.payTime) }}
            </el-descriptions-item>
            <el-descriptions-item v-if="consult.acceptTime" label="接诊时间">
              {{ fmtTime(consult.acceptTime) }}
            </el-descriptions-item>
            <el-descriptions-item v-if="consult.finishTime" label="结束时间">
              {{ fmtTime(consult.finishTime) }}
            </el-descriptions-item>
          </el-descriptions>

          <div class="text-block">
            <div class="sub-title">病情描述</div>
            <p>{{ consult.symptom }}</p>
            <div v-if="consult.symptomImages && consult.symptomImages.length" class="symptom-images">
              <el-image
                v-for="(url, index) in consult.symptomImages"
                :key="url"
                :src="url"
                fit="cover"
                class="symptom-image"
                :preview-src-list="consult.symptomImages"
                :initial-index="index"
                preview-teleported
              />
            </div>
          </div>
        </el-card>

        <!-- 问诊会话 -->
        <el-card shadow="never" class="section">
          <template #header>
            <div class="card-header">
              <span class="card-title">问诊会话</span>
              <el-tag v-if="canChat" type="success" effect="plain">在线沟通</el-tag>
              <el-tag v-else type="info" effect="plain">{{ statusInfo.label }}</el-tag>
            </div>
          </template>

          <div ref="messagesBox" class="messages-box">
            <div v-if="!consult.messages || !consult.messages.length" class="messages-empty">
              还没有会话消息
            </div>
            <div
              v-for="msg in consult.messages"
              :key="msg.id"
              class="msg-row"
              :class="{ mine: isMine(msg) }"
            >
              <el-avatar :size="36" shape="square" class="msg-avatar" :class="{ vet: Number(msg.senderRole) === 1 }">
                {{ senderName(msg, consult).slice(0, 1) }}
              </el-avatar>
              <div class="msg-main">
                <div class="msg-meta">
                  <span class="msg-sender">{{ isMine(msg) ? '我' : senderName(msg, consult) }}</span>
                  <span>{{ fmtTime(msg.createTime) }}</span>
                </div>
                <div class="msg-bubble">{{ msg.content }}</div>
              </div>
            </div>
          </div>

          <div class="chat-input-area">
            <template v-if="canChat">
              <el-input
                v-model="messageText"
                type="textarea"
                :rows="3"
                maxlength="1000"
                resize="none"
                :placeholder="isVet ? '输入诊疗建议或追问，Enter 发送' : '补充描述或追问宠医，Enter 发送'"
                @keydown.enter.exact.prevent="onSend"
              />
              <div class="send-row">
                <el-button type="primary" :loading="sending" @click="onSend">发送消息</el-button>
              </div>
            </template>
            <div v-else class="chat-disabled">
              <template v-if="Number(consult.status) === 0">
                {{ isOwner ? '支付问诊费用后即可与宠医沟通' : '等待用户支付问诊费用' }}
              </template>
              <template v-else-if="Number(consult.status) === 3">本次问诊已完成，无法继续发送消息</template>
              <template v-else-if="Number(consult.status) === 4">本次问诊已取消，无法发送消息</template>
              <template v-else-if="isAdmin && !isOwner && !isVet">管理员仅可查看问诊记录</template>
              <template v-else>暂无权限在该问诊单中发送消息</template>
            </div>
          </div>
        </el-card>
      </template>
    </div>

    <!-- 模拟支付弹窗 -->
    <ConsultPayDialog v-model="payDialog" :consult="consult" @paid="onPaid" />
  </div>
</template>

<style scoped>
.status-alert {
  margin-bottom: 16px;
}
.action-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 16px;
}
.action-row:empty {
  display: none;
}
.inline-link {
  margin-left: 6px;
}
.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.symptom-images {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 10px;
}
.symptom-image {
  width: 96px;
  height: 96px;
  border-radius: 10px;
  border: 1px solid var(--pv-border);
  cursor: zoom-in;
}
.messages-box {
  min-height: 260px;
  max-height: 480px;
  overflow-y: auto;
  padding: 14px;
  border-radius: 12px;
  background: var(--pv-tint);
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.messages-empty {
  margin: auto;
  font-size: 16px;
  color: var(--pv-text-secondary);
}
.msg-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}
.msg-row.mine {
  flex-direction: row-reverse;
}
.msg-avatar {
  flex-shrink: 0;
  background: var(--pv-ink);
  color: #fff;
  font-size: 16px;
  font-weight: 700;
  border-radius: 8px;
}
.msg-avatar.vet {
  background: var(--pv-glass-strong);
  color: var(--pv-text);
  border: 1px solid var(--pv-border);
}
.msg-main {
  max-width: 78%;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.msg-row.mine .msg-main {
  align-items: flex-end;
}
.msg-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  color: var(--pv-text-secondary);
}
.msg-sender {
  font-weight: 600;
  color: var(--pv-text);
}
.msg-bubble {
  padding: 8px 12px;
  border-radius: 4px 12px 12px 12px;
  background: var(--pv-glass-strong);
  border: 1px solid var(--pv-border);
  font-size: 16px;
  line-height: 1.7;
  color: var(--pv-text);
  white-space: pre-wrap;
  word-break: break-word;
}
.msg-row.mine .msg-bubble {
  border-radius: 12px 4px 12px 12px;
  background: var(--pv-ink);
  border-color: var(--pv-ink);
  color: #fff;
}
.chat-input-area {
  margin-top: 14px;
}
.send-row {
  display: flex;
  justify-content: flex-end;
  margin-top: 10px;
}
.chat-disabled {
  padding: 14px;
  border-radius: 10px;
  background: var(--pv-tint);
  text-align: center;
  font-size: 16px;
  color: var(--pv-text-secondary);
}
@media (max-width: 600px) {
  .msg-main {
    max-width: 84%;
  }
}
</style>
