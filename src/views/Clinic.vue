<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Search } from '@element-plus/icons-vue'
import VetWorkbench from '@/views/VetWorkbench.vue'
import { getPublicRecord, pageMyConsults, pagePublicRecords, pageVets } from '@/api/clinic'
import { isLoggedIn, requireLogin } from '@/utils/auth'
import { useVetIdentity } from '@/utils/vetIdentity'
import {
  CONSULT_STATUS,
  RECORD_CATEGORY_OPTIONS,
  SPECIALTY_OPTIONS,
  fmtTime,
  notifyError,
  splitSpecialty,
  yuan,
} from '@/utils/clinic'

const route = useRoute()
const router = useRouter()
const loggedIn = computed(() => isLoggedIn())

// 已通过入驻审批的宠医在「我的问诊」后展示「宠医工作台」
const { isVet } = useVetIdentity()

/* ==================== 找宠医 ==================== */

const activeTab = ref('records')
watch(
  [isVet, () => route.query.tab],
  ([vet, tab]) => {
    if (vet && tab === 'workbench') activeTab.value = 'workbench'
  },
  { immediate: true },
)
const keyword = ref('')
const specialty = ref('')
const vets = ref([])
const vetTotal = ref(0)
const vetPageNum = ref(1)
const vetPageSize = ref(9)
const loadingVets = ref(false)
let vetsLoaded = false

const loadVets = async () => {
  loadingVets.value = true
  try {
    const data = await pageVets({
      pageNum: vetPageNum.value,
      pageSize: vetPageSize.value,
      keyword: keyword.value.trim() || undefined,
      specialty: specialty.value || undefined,
    })
    vets.value = data.records || []
    vetTotal.value = Number(data.total || 0)
    vetsLoaded = true
  } catch (e) {
    notifyError(e.message)
  } finally {
    loadingVets.value = false
  }
}

const onSearchVet = () => {
  vetPageNum.value = 1
  loadVets()
}

const onVetSizeChange = () => {
  vetPageNum.value = 1
  loadVets()
}

/* ==================== 问诊记录（公开，游客可搜索查看） ==================== */

const recordKeyword = ref('')
const recordCategory = ref('')
const records = ref([])
const recordTotal = ref(0)
const recordPageNum = ref(1)
const recordPageSize = ref(6)
const loadingRecords = ref(false)
const recordDialog = ref(false)
const recordDetail = ref(null)
const recordDetailLoading = ref(false)

const loadRecords = async () => {
  loadingRecords.value = true
  try {
    const data = await pagePublicRecords({
      pageNum: recordPageNum.value,
      pageSize: recordPageSize.value,
      keyword: recordKeyword.value.trim() || undefined,
      symptomCategory: recordCategory.value || undefined,
    })
    records.value = data.records || []
    recordTotal.value = Number(data.total || 0)
  } catch (e) {
    notifyError(e.message)
  } finally {
    loadingRecords.value = false
  }
}

const onSearchRecord = () => {
  recordPageNum.value = 1
  loadRecords()
}

const onRecordCategoryChange = () => {
  recordPageNum.value = 1
  loadRecords()
}

const onRecordSizeChange = () => {
  recordPageNum.value = 1
  loadRecords()
}

const previewMessages = (record) => (record.messages || []).slice(0, 3)

const openRecord = async (record) => {
  recordDialog.value = true
  recordDetail.value = null
  recordDetailLoading.value = true
  try {
    recordDetail.value = await getPublicRecord(record.id)
  } catch (e) {
    recordDialog.value = false
    notifyError(e.message)
  } finally {
    recordDetailLoading.value = false
  }
}

/* ==================== 我的问诊 ==================== */

const consults = ref([])
const consultTotal = ref(0)
const consultPageNum = ref(1)
const consultPageSize = ref(6)
const consultStatus = ref('')
const loadingConsults = ref(false)

const loadConsults = async () => {
  if (!loggedIn.value) return
  loadingConsults.value = true
  try {
    const data = await pageMyConsults({
      pageNum: consultPageNum.value,
      pageSize: consultPageSize.value,
      status: consultStatus.value === '' ? undefined : consultStatus.value,
    })
    consults.value = data.records || []
    consultTotal.value = Number(data.total || 0)
  } catch (e) {
    notifyError(e.message)
  } finally {
    loadingConsults.value = false
  }
}

const onConsultStatusChange = () => {
  consultPageNum.value = 1
  loadConsults()
}

const onConsultSizeChange = () => {
  consultPageNum.value = 1
  loadConsults()
}

const onMineTab = async () => {
  if (!loggedIn.value) {
    const ok = await requireLogin(router, '/clinic', '登录后查看我的问诊，现在去登录吗？')
    if (ok) {
      consultPageNum.value = 1
      loadConsults()
    } else {
      activeTab.value = 'vets'
    }
  }
}

const onTabChange = async (name) => {
  if (name === 'records') {
    if (!records.value.length) loadRecords()
    return
  }
  if (name === 'vets') {
    if (!vetsLoaded) loadVets()
    return
  }
  if (name === 'mine' && !loggedIn.value) {
    const ok = await requireLogin(router, '/clinic', '登录后查看我的问诊，现在去登录吗？')
    if (!ok) {
      activeTab.value = 'vets'
      return
    }
    consultPageNum.value = 1
    loadConsults()
  }
}

const goConsult = (id) => {
  router.push(`/clinic/consult/${id}`)
}

onMounted(() => {
  loadRecords()
})
</script>

<template>
  <div class="page clinic-world">
    <div class="page-container">
      <el-tabs v-model="activeTab" class="clinic-tabs" @tab-change="onTabChange">
        <!-- 全部问诊（公开，游客可搜索查看） -->
        <el-tab-pane label="全部问诊" name="records">
          <div class="toolbar">
            <el-input
              v-model="recordKeyword"
              class="search-input"
              placeholder="搜索症状、问诊问题或宠医姓名"
              clearable
              :prefix-icon="Search"
              @keyup.enter="onSearchRecord"
              @clear="onSearchRecord"
            />
            <el-button type="primary" @click="onSearchRecord">搜索</el-button>
            <span class="list-total">共 {{ recordTotal }} 条公开问诊</span>
          </div>
          <el-radio-group v-model="recordCategory" class="specialty-group" @change="onRecordCategoryChange">
            <el-radio-button value="">全部系统</el-radio-button>
            <el-radio-button v-for="item in RECORD_CATEGORY_OPTIONS" :key="item" :value="item">
              {{ item }}
            </el-radio-button>
          </el-radio-group>

          <div v-loading="loadingRecords" class="clinic-panel">
            <div v-if="records.length" class="record-list">
              <div v-for="record in records" :key="record.id" class="record-card">
                <div class="record-head">
                  <el-avatar :size="48" shape="square" class="vet-avatar">
                    {{ (record.vetName || '医').slice(0, 1) }}
                  </el-avatar>
                  <div class="record-vet">
                    <div class="record-title-line">
                      <span class="consult-vet">{{ record.vetName }}</span>
                      <el-tag :type="CONSULT_STATUS[record.status]?.type" effect="plain">
                        {{ CONSULT_STATUS[record.status]?.label }}
                      </el-tag>
                      <el-tag v-if="record.symptomCategory" type="info" effect="plain">
                        {{ record.symptomCategory }}
                      </el-tag>
                    </div>
                    <div class="consult-sub">
                      {{ record.vetSpecialty || '宠医' }} · {{ record.petName }}（{{ record.petType }}） ·
                      {{ fmtTime(record.createTime) }}
                    </div>
                  </div>
                  <el-button type="primary" link @click="openRecord(record)">查看完整对话</el-button>
                </div>

                <div class="record-dialogue">
                  <div
                    v-for="(msg, index) in previewMessages(record)"
                    :key="index"
                    class="record-line"
                    :class="{ vet: Number(msg.senderRole) === 1 }"
                  >
                    <span class="record-role">{{ Number(msg.senderRole) === 1 ? record.vetName : '宠主' }}</span>
                    <span class="record-text">{{ msg.content }}</span>
                  </div>
                  <div v-if="!record.messages || !record.messages.length" class="record-line">
                    <span class="record-role">宠主</span>
                    <span class="record-text">{{ record.symptom }}</span>
                  </div>
                </div>

                <div class="record-foot">
                  <span>共 {{ record.messages?.length || record.replyCount || 0 }} 条对话，{{ record.replyCount || 0 }} 条宠医回复</span>
                </div>
              </div>
            </div>
            <el-empty v-else-if="!loadingRecords" description="暂无相关问诊记录，换个关键词试试" />

            <div v-if="recordTotal > recordPageSize" class="pager">
              <span class="total-text">共 {{ recordTotal }} 条</span>
              <el-pagination
                v-model:current-page="recordPageNum"
                v-model:page-size="recordPageSize"
                :page-sizes="[6, 12, 24]"
                :total="recordTotal"
                layout="sizes, prev, pager, next"
                background
                @current-change="loadRecords"
                @size-change="onRecordSizeChange"
              />
            </div>
          </div>
        </el-tab-pane>

        <!-- 找宠医 -->
        <el-tab-pane label="找宠医" name="vets">
          <div class="toolbar">
            <el-input
              v-model="keyword"
              class="search-input"
              placeholder="搜索宠医姓名、擅长方向或执业机构"
              clearable
              :prefix-icon="Search"
              @keyup.enter="onSearchVet"
              @clear="onSearchVet"
            />
            <el-button type="primary" @click="onSearchVet">搜索</el-button>
          </div>
          <el-radio-group v-model="specialty" class="specialty-group" @change="onSearchVet">
            <el-radio-button value="">全部方向</el-radio-button>
            <el-radio-button v-for="item in SPECIALTY_OPTIONS" :key="item" :value="item">
              {{ item }}
            </el-radio-button>
          </el-radio-group>

          <div v-loading="loadingVets" class="clinic-panel">
            <div v-if="vets.length" class="vet-grid">
              <div v-for="vet in vets" :key="vet.id" class="vet-card">
                <div class="vet-head">
                  <el-avatar :size="52" shape="square" class="vet-avatar">
                    {{ (vet.realName || '医').slice(0, 1) }}
                  </el-avatar>
                  <div class="vet-info">
                    <div class="vet-name-line">
                      <span class="vet-name">{{ vet.realName }}</span>
                      <el-tag v-if="vet.onlineExperience === 1" type="success" effect="plain">
                        有线上接诊经验
                      </el-tag>
                    </div>
                    <div class="vet-clinic">{{ vet.clinicName || '独立执业宠医' }}</div>
                  </div>
                  <div class="vet-price">
                    ¥{{ yuan(vet.fee) }}<span class="price-unit">/次</span>
                  </div>
                </div>

                <div class="vet-tags">
                  <el-tag v-for="tag in splitSpecialty(vet.specialty)" :key="tag" type="info" effect="plain">
                    {{ tag }}
                  </el-tag>
                </div>

                <div class="vet-meta">
                  <span>从业 {{ vet.workYears }} 年</span>
                  <span>资格证 {{ vet.certYears }} 年</span>
                  <span>已接诊 {{ vet.servedCount || 0 }} 次</span>
                </div>

                <el-button type="primary" plain class="vet-btn" @click="router.push(`/clinic/vet/${vet.id}`)">
                  查看详情并问诊
                </el-button>
              </div>
            </div>
            <el-empty v-else-if="!loadingVets" description="暂无符合条件的宠医" />

            <div v-if="vetTotal > vetPageSize" class="pager">
              <span class="total-text">共 {{ vetTotal }} 位宠医</span>
              <el-pagination
                v-model:current-page="vetPageNum"
                v-model:page-size="vetPageSize"
                :page-sizes="[9, 18, 27]"
                :total="vetTotal"
                layout="sizes, prev, pager, next"
                background
                @current-change="loadVets"
                @size-change="onVetSizeChange"
              />
            </div>
          </div>
        </el-tab-pane>

        <!-- 我的问诊 -->
        <el-tab-pane label="我的问诊" name="mine">
          <div v-if="!loggedIn" class="need-login">
            <el-empty description="登录后查看我的问诊记录" />
            <el-button type="primary" @click="onMineTab">去登录</el-button>
          </div>
          <div v-else>
            <div class="toolbar">
              <el-radio-group v-model="consultStatus" @change="onConsultStatusChange">
                <el-radio-button value="">全部</el-radio-button>
                <el-radio-button
                  v-for="(item, code) in CONSULT_STATUS"
                  :key="code"
                  :value="Number(code)"
                >
                  {{ item.label }}
                </el-radio-button>
              </el-radio-group>
              <span class="list-total">共 {{ consultTotal }} 条</span>
            </div>

            <div v-loading="loadingConsults" class="clinic-panel">
              <div v-if="consults.length" class="consult-list">
                <div v-for="item in consults" :key="item.id" class="consult-card">
                  <el-avatar :size="48" shape="square" class="vet-avatar">
                    {{ (item.vetName || '医').slice(0, 1) }}
                  </el-avatar>
                  <div class="consult-main">
                    <div class="consult-title-line">
                      <span class="consult-vet">{{ item.vetName }}</span>
                      <el-tag :type="CONSULT_STATUS[item.status]?.type" effect="plain">
                        {{ CONSULT_STATUS[item.status]?.label }}
                      </el-tag>
                    </div>
                    <div class="consult-sub">
                      {{ item.petName }}（{{ item.petType }}） · {{ fmtTime(item.createTime) }}
                    </div>
                    <div class="consult-symptom">{{ item.symptom }}</div>
                  </div>
                  <div class="consult-side">
                    <div class="consult-fee">¥{{ yuan(item.fee) }}</div>
                    <el-button type="primary" link @click="goConsult(item.id)">查看问诊</el-button>
                  </div>
                </div>
              </div>
              <el-empty v-else-if="!loadingConsults" description="暂无问诊记录" />

              <div v-if="consultTotal > consultPageSize" class="pager">
                <span class="total-text">共 {{ consultTotal }} 条</span>
                <el-pagination
                  v-model:current-page="consultPageNum"
                  v-model:page-size="consultPageSize"
                  :page-sizes="[6, 12, 24]"
                  :total="consultTotal"
                  layout="sizes, prev, pager, next"
                  background
                  @current-change="loadConsults"
                  @size-change="onConsultSizeChange"
                />
              </div>
            </div>
          </div>
        </el-tab-pane>

        <!-- 宠医工作台：仅已入驻宠医可见，紧跟在「我的问诊」之后 -->
        <el-tab-pane v-if="isVet" label="宠医工作台" name="workbench" lazy>
          <VetWorkbench embedded />
        </el-tab-pane>
      </el-tabs>
    </div>

    <!-- 公开问诊记录详情：展示完整问答对话 -->
    <el-dialog v-model="recordDialog" title="问诊对话详情" width="640px">
      <div v-loading="recordDetailLoading" class="record-detail">
        <template v-if="recordDetail">
          <el-descriptions :column="1" border>
            <el-descriptions-item label="问诊宠医">{{ recordDetail.vetName }}</el-descriptions-item>
            <el-descriptions-item label="擅长方向">{{ recordDetail.vetSpecialty || '-' }}</el-descriptions-item>
            <el-descriptions-item label="宠物信息">
              {{ recordDetail.petName }} · {{ recordDetail.petType }}
            </el-descriptions-item>
            <el-descriptions-item label="疾病症状">{{ recordDetail.symptomCategory || '-' }}</el-descriptions-item>
            <el-descriptions-item label="问诊状态">
              <el-tag :type="CONSULT_STATUS[recordDetail.status]?.type" effect="plain">
                {{ CONSULT_STATUS[recordDetail.status]?.label }}
              </el-tag>
            </el-descriptions-item>
            <el-descriptions-item label="提交时间">{{ fmtTime(recordDetail.createTime) }}</el-descriptions-item>
          </el-descriptions>

          <div v-if="recordDetail.symptomImages && recordDetail.symptomImages.length" class="record-detail-images">
            <el-image
              v-for="(url, index) in recordDetail.symptomImages"
              :key="url"
              :src="url"
              fit="cover"
              class="record-detail-image"
              :preview-src-list="recordDetail.symptomImages"
              :initial-index="index"
              preview-teleported
            />
          </div>

          <div class="record-detail-sub">问诊对话</div>
          <div class="record-chat">
            <div
              v-for="(msg, index) in recordDetail.messages || []"
              :key="index"
              class="record-msg"
              :class="{ vet: Number(msg.senderRole) === 1 }"
            >
              <div class="record-msg-head">
                <span class="record-msg-role">{{ Number(msg.senderRole) === 1 ? recordDetail.vetName : '宠主' }}</span>
                <span>{{ fmtTime(msg.createTime) }}</span>
              </div>
              <div class="record-msg-content">{{ msg.content }}</div>
            </div>
            <el-empty
              v-if="!recordDetailLoading && !(recordDetail.messages || []).length"
              description="暂无对话内容"
              :image-size="60"
            />
          </div>
        </template>
        <el-empty v-else-if="!recordDetailLoading" description="暂无记录详情" />
      </div>
    </el-dialog>
  </div>
</template>

<style scoped>
.clinic-tabs :deep(.el-tabs__header) {
  margin-bottom: 16px;
}
.toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.search-input {
  width: 340px;
  max-width: 100%;
}
.specialty-group {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;
}
.clinic-panel {
  min-height: 180px;
}
.vet-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 16px;
}
.vet-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: 14px;
  background: var(--pv-glass-strong);
  border: 1px solid var(--pv-border);
  box-shadow: var(--pv-shadow-sm);
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}
.vet-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--pv-shadow);
}
.vet-head {
  display: flex;
  align-items: center;
  gap: 12px;
}
.vet-avatar {
  flex-shrink: 0;
  background: var(--pv-ink);
  color: #fff;
  font-size: 18px;
  font-weight: 700;
  border-radius: 10px;
}
.vet-info {
  flex: 1;
  min-width: 0;
}
.vet-name-line {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.vet-name {
  font-size: 17px;
  font-weight: 700;
  color: var(--pv-text);
}
.vet-clinic {
  margin-top: 4px;
  font-size: 16px;
  color: var(--pv-text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.vet-price {
  flex-shrink: 0;
  font-size: 20px;
  font-weight: 700;
  color: #d4380d;
  white-space: nowrap;
}
.price-unit {
  margin-left: 2px;
  font-size: 16px;
  font-weight: 400;
  color: var(--pv-text-secondary);
}
.vet-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.vet-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  padding-top: 12px;
  border-top: 1px solid var(--pv-border);
  margin-top: auto;
  font-size: 16px;
  color: var(--pv-text-secondary);
}
.vet-btn {
  width: 100%;
}
.record-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.record-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: 14px;
  background: var(--pv-glass-strong);
  border: 1px solid var(--pv-border);
  box-shadow: var(--pv-shadow-sm);
}
.record-head {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.record-vet {
  flex: 1;
  min-width: 0;
}
.record-title-line {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.record-dialogue {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--pv-tint);
}
.record-line {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 16px;
  line-height: 1.7;
}
.record-role {
  flex-shrink: 0;
  font-weight: 600;
  color: var(--pv-text);
  white-space: nowrap;
}
.record-line.vet .record-role {
  color: var(--pv-ink);
}
.record-text {
  color: var(--pv-text-secondary);
  word-break: break-word;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.record-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 16px;
  color: var(--pv-text-secondary);
}
.record-detail {
  min-height: 140px;
  font-size: 16px;
}
.record-detail-images {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 12px;
}
.record-detail-image {
  width: 96px;
  height: 96px;
  border-radius: 10px;
  border: 1px solid var(--pv-border);
  cursor: zoom-in;
}
.record-detail-sub {
  position: relative;
  margin: 20px 0 10px;
  padding-left: 10px;
  font-size: 16px;
  font-weight: 700;
  color: var(--pv-text);
}
.record-detail-sub::before {
  content: '';
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 4px;
  height: 16px;
  border-radius: 2px;
  background: var(--pv-ink);
}
.record-chat {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 360px;
  overflow-y: auto;
  padding: 14px;
  border-radius: 12px;
  background: var(--pv-tint);
}
.record-msg {
  max-width: 88%;
}
.record-msg.vet {
  align-self: flex-end;
}
.record-msg-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
  font-size: 16px;
  color: var(--pv-text-secondary);
}
.record-msg.vet .record-msg-head {
  justify-content: flex-end;
}
.record-msg-role {
  font-weight: 600;
  color: var(--pv-text);
}
.record-msg-content {
  padding: 9px 12px;
  border-radius: 8px;
  background: var(--pv-glass-strong);
  border: 1px solid var(--pv-border);
  font-size: 16px;
  line-height: 1.7;
  color: var(--pv-text);
  white-space: pre-wrap;
  word-break: break-word;
}
.record-msg.vet .record-msg-content {
  background: var(--pv-ink);
  border-color: var(--pv-ink);
  color: #fff;
}
.consult-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.consult-card {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 16px;
  border-radius: 14px;
  background: var(--pv-glass-strong);
  border: 1px solid var(--pv-border);
  box-shadow: var(--pv-shadow-sm);
}
.consult-main {
  flex: 1;
  min-width: 0;
}
.consult-title-line {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.consult-vet {
  font-size: 17px;
  font-weight: 700;
  color: var(--pv-text);
}
.consult-sub {
  margin-top: 4px;
  font-size: 16px;
  color: var(--pv-text-secondary);
}
.consult-symptom {
  margin-top: 8px;
  font-size: 16px;
  line-height: 1.65;
  color: var(--pv-text-secondary);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.consult-side {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
}
.consult-fee {
  font-size: 20px;
  font-weight: 700;
  color: #d4380d;
  white-space: nowrap;
}
.list-total {
  margin-left: auto;
  font-size: 16px;
  color: var(--pv-text-secondary);
}
.need-login {
  padding: 12px 0;
  text-align: center;
}
@media (max-width: 600px) {
  .vet-grid {
    grid-template-columns: 1fr;
  }
  .consult-card {
    flex-wrap: wrap;
  }
  .consult-side {
    width: 100%;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    padding-left: 60px;
  }
}
</style>
