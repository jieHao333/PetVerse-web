<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { getVetWorkbench, pageVetConsults, updateMyVet } from '@/api/clinic'
import { useIsMobile } from '@/utils/responsive'
import {
  CONSULT_STATUS,
  fmtTime,
  notifyError,
  notifySuccess,
  notifyWarning,
  splitSpecialty,
  yuan,
} from '@/utils/clinic'

defineProps({
  /** 嵌入宠医问诊页标签时去掉外层页面容器，避免双重内边距 */
  embedded: { type: Boolean, default: false },
})

const router = useRouter()
const isMobile = useIsMobile()

const loading = ref(true)
const notVet = ref(false)
const workbench = ref(null)

const settingsForm = reactive({
  fee: 29,
  available: 1,
  intro: '',
})
const savingSettings = ref(false)

const consults = ref([])
const consultTotal = ref(0)
const pageNum = ref(1)
const pageSize = ref(6)
const statusFilter = ref('')
const loadingConsults = ref(false)

const loadWorkbench = async () => {
  loading.value = true
  try {
    const data = await getVetWorkbench()
    workbench.value = data
    notVet.value = false
    settingsForm.fee = Number(data.vet?.fee ?? 29)
    settingsForm.available = data.vet?.available ?? 1
    settingsForm.intro = data.vet?.intro || ''
  } catch (e) {
    if (String(e.message || '').includes('还不是入驻宠医')) {
      notVet.value = true
    } else {
      notifyError(e.message)
    }
  } finally {
    loading.value = false
  }
}

const loadConsults = async () => {
  if (notVet.value) return
  loadingConsults.value = true
  try {
    const status = statusFilter.value === '' || statusFilter.value == null ? undefined : statusFilter.value
    const data = await pageVetConsults({
      pageNum: pageNum.value,
      pageSize: pageSize.value,
      status,
    })
    consults.value = data.records || []
    consultTotal.value = Number(data.total || 0)
  } catch (e) {
    notifyError(e.message)
  } finally {
    loadingConsults.value = false
  }
}

const loadAll = async () => {
  await loadWorkbench()
  if (!notVet.value) await loadConsults()
}

onMounted(loadAll)

const onStatusChange = () => {
  pageNum.value = 1
  loadConsults()
}

const onSizeChange = () => {
  pageNum.value = 1
  loadConsults()
}

const saveSettings = async () => {
  const fee = Number(settingsForm.fee)
  if (!Number.isFinite(fee) || fee < 0.01 || fee > 9999.99) {
    notifyWarning('问诊费用需在 0.01 ~ 9999.99 元之间')
    return
  }
  savingSettings.value = true
  try {
    await updateMyVet({
      fee,
      available: settingsForm.available,
      intro: settingsForm.intro,
    })
    notifySuccess('执业设置已保存')
    await loadWorkbench()
  } catch (e) {
    notifyError(e.message)
  } finally {
    savingSettings.value = false
  }
}

const goConsult = (id) => {
  router.push(`/clinic/consult/${id}`)
}
</script>

<template>
  <div :class="embedded ? 'workbench-embedded' : 'page clinic-world'">
    <div :class="embedded ? '' : 'page-container'">
      <el-card v-if="notVet && !loading" shadow="never" class="section">
        <el-empty description="您还不是入驻宠医，完成入驻审批后即可开通问诊服务">
          <el-button type="primary" @click="router.push('/clinic/apply')">去申请入驻</el-button>
          <el-button @click="router.push('/clinic')">返回宠医问诊</el-button>
        </el-empty>
      </el-card>

      <div v-else v-loading="loading">
        <template v-if="workbench">
          <!-- 宠医资料与统计 -->
          <el-card shadow="never" class="section">
            <template #header>
              <div class="card-header">
                <span class="card-title">我的宠医资料</span>
                <el-tag :type="workbench.vet?.available === 1 ? 'success' : 'info'" effect="plain">
                  {{ workbench.vet?.available === 1 ? '接诊中' : '暂停接诊' }}
                </el-tag>
              </div>
            </template>

            <div class="vet-summary">
              <el-avatar :size="64" shape="square" class="vet-avatar">
                {{ (workbench.vet?.realName || '医').slice(0, 1) }}
              </el-avatar>
              <div class="vet-main">
                <div class="vet-name-line">
                  <span class="vet-name">{{ workbench.vet?.realName }}</span>
                  <el-tag v-if="workbench.vet?.onlineExperience === 1" type="success" effect="plain">
                    有线上接诊经验
                  </el-tag>
                </div>
                <div class="vet-sub">
                  从业 {{ workbench.vet?.workYears }} 年 · 资格证 {{ workbench.vet?.certYears }} 年 ·
                  已接诊 {{ workbench.vet?.servedCount || 0 }} 次
                </div>
                <div class="vet-tags">
                  <el-tag v-for="tag in splitSpecialty(workbench.vet?.specialty)" :key="tag" type="info" effect="plain">
                    {{ tag }}
                  </el-tag>
                </div>
              </div>
              <div class="income-box">
                <div class="income-label">累计问诊收入</div>
                <div class="price income-value">¥{{ yuan(workbench.totalIncome) }}</div>
                <div class="income-sub">
                  今日 ¥{{ yuan(workbench.todayIncome) }} · 共 {{ workbench.totalConsultCount || 0 }} 单
                </div>
              </div>
            </div>

            <el-descriptions :column="isMobile ? 2 : 4" border class="stat-desc">
              <el-descriptions-item label="待接诊">{{ workbench.waitingCount || 0 }}</el-descriptions-item>
              <el-descriptions-item label="问诊中">{{ workbench.servingCount || 0 }}</el-descriptions-item>
              <el-descriptions-item label="已完成">{{ workbench.finishedCount || 0 }}</el-descriptions-item>
              <el-descriptions-item label="已支付问诊单">{{ workbench.totalConsultCount || 0 }}</el-descriptions-item>
            </el-descriptions>
          </el-card>

          <!-- 执业设置 -->
          <el-card shadow="never" class="section">
            <template #header>
              <div class="card-header">
                <span class="card-title">执业设置</span>
              </div>
            </template>

            <el-form label-width="140px" class="settings-form">
              <el-form-item label="单次问诊费用">
                <el-input-number
                  v-model="settingsForm.fee"
                  :min="0.01"
                  :max="9999.99"
                  :precision="2"
                  :step="5"
                  controls-position="right"
                  class="fee-input"
                />
                <span class="unit">元</span>
              </el-form-item>
              <el-form-item label="接诊状态">
                <el-radio-group v-model="settingsForm.available">
                  <el-radio-button :value="1">接诊中</el-radio-button>
                  <el-radio-button :value="0">暂停接诊</el-radio-button>
                </el-radio-group>
                <span class="hint">暂停接诊后不会出现在宠医列表</span>
              </el-form-item>
              <el-form-item label="个人简介">
                <el-input
                  v-model="settingsForm.intro"
                  type="textarea"
                  :rows="4"
                  maxlength="500"
                  placeholder="向宠主介绍您的诊疗特色与沟通风格"
                />
              </el-form-item>
              <el-form-item>
                <el-button type="primary" :loading="savingSettings" @click="saveSettings">保存设置</el-button>
              </el-form-item>
            </el-form>
          </el-card>

          <!-- 我的问诊单 -->
          <el-card shadow="never" class="section">
            <template #header>
              <div class="card-header">
                <span class="card-title">我的问诊单</span>
                <el-select
                  v-model="statusFilter"
                  placeholder="全部状态"
                  clearable
                  style="width: 150px"
                  @change="onStatusChange"
                >
                  <el-option label="待接诊" :value="1" />
                  <el-option label="问诊中" :value="2" />
                  <el-option label="已完成" :value="3" />
                  <el-option label="已取消" :value="4" />
                </el-select>
              </div>
            </template>

            <el-table v-loading="loadingConsults" :data="consults" stripe>
              <el-table-column label="宠物" width="150">
                <template #default="{ row }">
                  <span class="pet-name">{{ row.petName }}</span>
                  <span class="pet-type">（{{ row.petType }}）</span>
                </template>
              </el-table-column>
              <el-table-column prop="symptom" label="病情描述" min-width="240" show-overflow-tooltip />
              <el-table-column label="费用" width="110">
                <template #default="{ row }">
                  <span class="price">¥{{ yuan(row.fee) }}</span>
                </template>
              </el-table-column>
              <el-table-column label="状态" width="110">
                <template #default="{ row }">
                  <el-tag :type="CONSULT_STATUS[row.status]?.type" effect="plain">
                    {{ CONSULT_STATUS[row.status]?.label }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="提交时间" width="170">
                <template #default="{ row }">{{ fmtTime(row.createTime) }}</template>
              </el-table-column>
              <el-table-column label="操作" :width="isMobile ? undefined : 120" :fixed="isMobile ? false : 'right'">
                <template #default="{ row }">
                  <el-button type="primary" link @click="goConsult(row.id)">
                    {{ Number(row.status) === 1 ? '立即接诊' : '进入问诊' }}
                  </el-button>
                </template>
              </el-table-column>
            </el-table>

            <div class="pager">
              <span class="total-text">共 {{ consultTotal }} 条</span>
              <el-pagination
                v-model:current-page="pageNum"
                v-model:page-size="pageSize"
                :page-sizes="[6, 12, 24]"
                :total="consultTotal"
                layout="sizes, prev, pager, next"
                background
                @current-change="loadConsults"
                @size-change="onSizeChange"
              />
            </div>
          </el-card>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.vet-summary {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  flex-wrap: wrap;
}
.vet-avatar {
  flex-shrink: 0;
  background: var(--pv-ink);
  color: #fff;
  font-size: 24px;
  font-weight: 700;
  border-radius: 12px;
}
.vet-main {
  flex: 1;
  min-width: 220px;
}
.vet-name-line {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.vet-name {
  font-size: 20px;
  font-weight: 700;
  color: var(--pv-text);
}
.vet-sub {
  margin-top: 6px;
  font-size: 16px;
  color: var(--pv-text-secondary);
}
.vet-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}
.income-box {
  flex-shrink: 0;
  text-align: right;
  padding-left: 16px;
}
.income-label {
  font-size: 16px;
  color: var(--pv-text-secondary);
}
.income-value {
  margin-top: 2px;
  font-size: 26px;
  line-height: 1.2;
}
.income-sub {
  margin-top: 4px;
  font-size: 16px;
  color: var(--pv-text-secondary);
}
.stat-desc {
  margin-top: 20px;
}
.settings-form {
  max-width: 680px;
}
.fee-input {
  width: 180px;
}
.unit {
  margin-left: 8px;
  font-size: 16px;
  color: var(--pv-text-secondary);
}
.hint {
  margin-left: 12px;
  font-size: 16px;
  color: var(--pv-text-secondary);
}
.pet-name {
  font-size: 16px;
  font-weight: 600;
  color: var(--pv-text);
}
.pet-type {
  font-size: 16px;
  color: var(--pv-text-secondary);
}
@media (max-width: 600px) {
  .income-box {
    width: 100%;
    padding-left: 0;
    text-align: left;
  }
  .hint {
    display: block;
    margin-left: 0;
    margin-top: 6px;
  }
}
</style>
