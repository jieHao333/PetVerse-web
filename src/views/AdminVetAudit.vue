<script setup>
import { onMounted, reactive, ref } from 'vue'
import { Search } from '@element-plus/icons-vue'
import { useIsMobile } from '@/utils/responsive'
import { auditVetApply, pageVetApply } from '@/api/clinic'
import { VET_APPLY_STATUS, notifyError, notifySuccess, notifyWarning } from '@/utils/clinic'

// 窄屏下 el-table 的 fixed 操作列会悬浮遮挡横向滚动内容，按端动态禁用
const isMobile = useIsMobile()

const applies = ref([])
const total = ref(0)
const pageNum = ref(1)
const pageSize = ref(10)
const status = ref('')
const keyword = ref('')
const loading = ref(false)

// 审批状态：0-待审核 1-已通过 2-已驳回
const statusOptions = [
  { value: 0, label: '待审核' },
  { value: 1, label: '已通过' },
  { value: 2, label: '已驳回' },
]

// 审批弹窗
const auditDialog = ref(false)
const current = ref(null)
const auditing = ref(false)
const auditForm = reactive({
  approved: true,
  rejectReason: '',
})

const loadApplies = async () => {
  loading.value = true
  try {
    const data = await pageVetApply({
      pageNum: pageNum.value,
      pageSize: pageSize.value,
      status: status.value === '' ? undefined : status.value,
      keyword: keyword.value.trim() || undefined,
    })
    applies.value = data.records || []
    total.value = Number(data.total || 0)
  } catch (e) {
    notifyError(e.message)
  } finally {
    loading.value = false
  }
}

onMounted(loadApplies)

const onSearch = () => {
  pageNum.value = 1
  loadApplies()
}

const onSizeChange = () => {
  pageNum.value = 1
  loadApplies()
}

const openAudit = (row) => {
  current.value = row
  auditForm.approved = true
  auditForm.rejectReason = ''
  auditDialog.value = true
}

const onAudit = async () => {
  if (!auditForm.approved && !auditForm.rejectReason.trim()) {
    notifyWarning('驳回时必须填写驳回原因')
    return
  }
  auditing.value = true
  try {
    await auditVetApply({
      id: current.value.id,
      approved: auditForm.approved,
      rejectReason: auditForm.approved ? undefined : auditForm.rejectReason.trim(),
    })
    notifySuccess(auditForm.approved ? '已通过，已生成宠医资料并开放问诊' : '已驳回')
    auditDialog.value = false
    loadApplies()
  } catch (e) {
    notifyError(e.message)
  } finally {
    auditing.value = false
  }
}
</script>

<template>
  <div class="page clinic-world">
    <div class="page-container">
      <el-card shadow="never" class="section">
        <template #header>
          <div class="card-header">
            <span class="card-title">宠医入驻申请</span>
            <div class="filters">
              <el-select
                v-model="status"
                placeholder="全部状态"
                clearable
                style="width: 130px"
                @change="onSearch"
              >
                <el-option
                  v-for="s in statusOptions"
                  :key="s.value"
                  :label="s.label"
                  :value="s.value"
                />
              </el-select>
              <el-input
                v-model="keyword"
                placeholder="搜索姓名/执业编号/手机号"
                clearable
                style="width: 230px"
                :prefix-icon="Search"
                @keyup.enter="onSearch"
                @clear="onSearch"
              />
              <el-button type="primary" @click="onSearch">搜索</el-button>
            </div>
          </div>
        </template>

        <el-table v-loading="loading" :data="applies" stripe>
          <el-table-column prop="realName" label="姓名" width="100" show-overflow-tooltip />
          <el-table-column prop="contactPhone" label="联系方式" width="130" />
          <el-table-column prop="vetNo" label="执业兽医编号" min-width="160" show-overflow-tooltip />
          <el-table-column prop="specialty" label="擅长方向" min-width="150" show-overflow-tooltip />
          <el-table-column label="资格证年限" width="110" align="center">
            <template #default="{ row }">{{ row.certYears }} 年</template>
          </el-table-column>
          <el-table-column label="从业年限" width="100" align="center">
            <template #default="{ row }">{{ row.workYears }} 年</template>
          </el-table-column>
          <el-table-column label="线上接诊经验" width="120" align="center">
            <template #default="{ row }">
              <el-tag :type="row.onlineExperience === 1 ? 'success' : 'info'" effect="plain">
                {{ row.onlineExperience === 1 ? '有' : '无' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="createTime" label="申请时间" width="170" />
          <el-table-column label="状态" width="100">
            <template #default="{ row }">
              <el-tag :type="VET_APPLY_STATUS[row.status]?.type" effect="plain">
                {{ VET_APPLY_STATUS[row.status]?.label }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" :width="isMobile ? undefined : 110" :fixed="isMobile ? false : 'right'">
            <template #default="{ row }">
              <el-button v-if="row.status === 0" type="primary" link @click="openAudit(row)">
                审批
              </el-button>
              <el-button v-else link @click="openAudit(row)">详情</el-button>
            </template>
          </el-table-column>
        </el-table>

        <div class="pager">
          <span class="total-text">共 {{ total }} 条</span>
          <el-pagination
            v-model:current-page="pageNum"
            v-model:page-size="pageSize"
            :page-sizes="[10, 20, 50]"
            :total="Number(total)"
            layout="sizes, prev, pager, next"
            background
            @current-change="loadApplies"
            @size-change="onSizeChange"
          />
        </div>
      </el-card>
    </div>

    <!-- 审批/详情弹窗 -->
    <el-dialog v-model="auditDialog" :title="current?.status === 0 ? '审批宠医入驻申请' : '宠医入驻申请详情'" width="600px">
      <div v-if="current">
        <el-descriptions :column="1" border>
          <el-descriptions-item label="姓名">{{ current.realName }}</el-descriptions-item>
          <el-descriptions-item label="联系方式">{{ current.contactPhone }}</el-descriptions-item>
          <el-descriptions-item label="执业兽医编号">{{ current.vetNo }}</el-descriptions-item>
          <el-descriptions-item label="资格证领取年限">{{ current.certYears }} 年</el-descriptions-item>
          <el-descriptions-item label="线上接诊经验">
            {{ current.onlineExperience === 1 ? '有' : '无' }}
          </el-descriptions-item>
          <el-descriptions-item label="擅长方向">{{ current.specialty }}</el-descriptions-item>
          <el-descriptions-item label="从业年限">{{ current.workYears }} 年</el-descriptions-item>
          <el-descriptions-item label="执业机构">{{ current.clinicName || '-' }}</el-descriptions-item>
          <el-descriptions-item label="从业经验">{{ current.experience }}</el-descriptions-item>
          <el-descriptions-item v-if="current.certUrl" label="执业资格证">
            <el-image
              :src="current.certUrl"
              fit="cover"
              class="cert-thumb"
              :preview-src-list="[current.certUrl]"
              preview-teleported
            />
          </el-descriptions-item>
          <el-descriptions-item label="申请时间">{{ current.createTime }}</el-descriptions-item>
          <el-descriptions-item v-if="current.status === 2" label="驳回原因">
            {{ current.rejectReason }}
          </el-descriptions-item>
        </el-descriptions>

        <!-- 仅待审核状态展示审批操作 -->
        <div v-if="current.status === 0" class="audit-area">
          <el-radio-group v-model="auditForm.approved">
            <el-radio :value="true">通过（生成宠医资料并开放问诊）</el-radio>
            <el-radio :value="false">驳回</el-radio>
          </el-radio-group>
          <el-input
            v-if="!auditForm.approved"
            v-model="auditForm.rejectReason"
            type="textarea"
            :rows="3"
            maxlength="200"
            placeholder="请填写驳回原因，将展示给申请人"
            class="reject-input"
          />
        </div>
      </div>
      <template v-if="current?.status === 0" #footer>
        <el-button @click="auditDialog = false">取消</el-button>
        <el-button
          :type="auditForm.approved ? 'success' : 'danger'"
          :loading="auditing"
          @click="onAudit"
        >
          {{ auditForm.approved ? '确认通过' : '确认驳回' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.cert-thumb {
  width: 120px;
  height: 84px;
  border-radius: 8px;
  cursor: pointer;
}
.audit-area {
  margin-top: 18px;
  padding: 14px 16px;
  background: var(--pv-tint);
  border-radius: 10px;
}
.reject-input {
  margin-top: 12px;
}
@media (max-width: 768px) {
  .audit-area .el-radio-group {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }
  .audit-area .el-radio {
    white-space: normal;
    height: auto;
    margin-right: 0;
    align-items: flex-start;
  }
  .audit-area .el-radio .el-radio__label {
    line-height: 1.5;
  }
}
</style>
