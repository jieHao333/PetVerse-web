<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Plus } from '@element-plus/icons-vue'
import { getMyVetApply, resubmitVetApply, submitVetApply, uploadClinicImage } from '@/api/clinic'
import {
  SPECIALTY_OPTIONS,
  VET_APPLY_STATUS,
  notifyError,
  notifySuccess,
  splitSpecialty,
} from '@/utils/clinic'

const router = useRouter()

const loading = ref(true)
const submitting = ref(false)
const uploading = ref(false)

/** 当前用户最新的申请单，null 表示从未申请过 */
const apply = ref(null)
/** 是否处于编辑态（首次申请 / 驳回后重新编辑） */
const editing = ref(false)

const formRef = ref()
const form = reactive({
  realName: '',
  contactPhone: '',
  vetNo: '',
  certYears: 1,
  onlineExperience: 1,
  specialty: [],
  workYears: 1,
  clinicName: '',
  certUrl: '',
  experience: '',
})

const statusInfo = computed(() => (apply.value ? VET_APPLY_STATUS[apply.value.status] : null))

const validateSpecialty = (rule, value, callback) => {
  if (!value || !value.length) {
    callback(new Error('请至少选择一个擅长方向'))
    return
  }
  callback()
}

const rules = {
  realName: [
    { required: true, message: '请输入姓名', trigger: 'blur' },
    { max: 30, message: '姓名不能超过30个字符', trigger: 'blur' },
  ],
  contactPhone: [
    { required: true, message: '请输入联系方式', trigger: 'blur' },
    { pattern: /^1[3-9]\d{9}$/, message: '联系方式格式不正确', trigger: 'blur' },
  ],
  vetNo: [
    { required: true, message: '请输入执业兽医编号', trigger: 'blur' },
    { max: 50, message: '执业兽医编号不能超过50个字符', trigger: 'blur' },
  ],
  certYears: [{ required: true, message: '请填写执业兽医资格证领取年限', trigger: 'change' }],
  onlineExperience: [{ required: true, message: '请选择是否有线上接诊经验', trigger: 'change' }],
  specialty: [{ validator: validateSpecialty, trigger: 'change' }],
  workYears: [{ required: true, message: '请填写从业年限', trigger: 'change' }],
  experience: [
    { required: true, message: '请填写从业经验', trigger: 'blur' },
    { max: 1000, message: '从业经验不能超过1000个字符', trigger: 'blur' },
  ],
}

const loadMyApply = async () => {
  loading.value = true
  try {
    apply.value = await getMyVetApply()
    editing.value = !apply.value
  } catch (e) {
    notifyError(e.message)
  } finally {
    loading.value = false
  }
}

onMounted(loadMyApply)

/** 驳回后修改重提：回填原申请内容进入编辑态 */
const startResubmit = () => {
  const data = apply.value
  Object.assign(form, {
    realName: data.realName || '',
    contactPhone: data.contactPhone || '',
    vetNo: data.vetNo || '',
    certYears: data.certYears ?? 1,
    onlineExperience: data.onlineExperience ?? 1,
    specialty: splitSpecialty(data.specialty),
    workYears: data.workYears ?? 1,
    clinicName: data.clinicName || '',
    certUrl: data.certUrl || '',
    experience: data.experience || '',
  })
  editing.value = true
}

const onCertChange = async (uploadFile) => {
  uploading.value = true
  try {
    form.certUrl = await uploadClinicImage(uploadFile.raw)
  } catch (e) {
    notifyError(e.message)
  } finally {
    uploading.value = false
  }
}

const onSubmit = async () => {
  try {
    await formRef.value.validate()
  } catch {
    return
  }
  submitting.value = true
  const payload = {
    realName: form.realName.trim(),
    contactPhone: form.contactPhone.trim(),
    vetNo: form.vetNo.trim(),
    certYears: form.certYears,
    onlineExperience: form.onlineExperience,
    specialty: form.specialty.join(','),
    workYears: form.workYears,
    clinicName: form.clinicName.trim(),
    certUrl: form.certUrl,
    experience: form.experience.trim(),
  }
  try {
    if (apply.value && apply.value.status === 2) {
      await resubmitVetApply({ id: apply.value.id, ...payload })
      notifySuccess('申请已重新提交，请耐心等待管理员审批')
    } else {
      await submitVetApply(payload)
      notifySuccess('申请已提交，请耐心等待管理员审批')
    }
    await loadMyApply()
  } catch (e) {
    notifyError(e.message)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="page clinic-world">
    <div class="page-container narrow">
      <div v-loading="loading">
        <!-- 已有申请：展示最新审批状态 -->
        <el-card v-if="apply && !editing" shadow="never" class="section">
          <template #header>
            <div class="card-header">
              <span class="card-title">我的宠医入驻申请</span>
              <el-tag :type="statusInfo?.type" effect="plain">{{ statusInfo?.label }}</el-tag>
            </div>
          </template>

          <el-alert
            v-if="apply.status === 0"
            title="申请已提交，管理员审核中，请耐心等待"
            type="warning"
            :closable="false"
            show-icon
            class="status-alert"
          />
          <el-alert
            v-else-if="apply.status === 1"
            title="入驻申请已通过，您可在宠医工作台设置问诊费用并开始接诊"
            type="success"
            :closable="false"
            show-icon
            class="status-alert"
          />
          <el-alert
            v-else-if="apply.status === 2"
            :title="`申请被驳回：${apply.rejectReason || '未填写原因'}`"
            type="error"
            :closable="false"
            show-icon
            class="status-alert"
          />

          <el-descriptions :column="1" border>
            <el-descriptions-item label="姓名">{{ apply.realName }}</el-descriptions-item>
            <el-descriptions-item label="联系方式">{{ apply.contactPhone }}</el-descriptions-item>
            <el-descriptions-item label="执业兽医编号">{{ apply.vetNo }}</el-descriptions-item>
            <el-descriptions-item label="资格证领取年限">{{ apply.certYears }} 年</el-descriptions-item>
            <el-descriptions-item label="线上接诊经验">
              {{ apply.onlineExperience === 1 ? '有' : '无' }}
            </el-descriptions-item>
            <el-descriptions-item label="擅长方向">
              <div class="tag-list">
                <el-tag v-for="tag in splitSpecialty(apply.specialty)" :key="tag" type="info" effect="plain">
                  {{ tag }}
                </el-tag>
              </div>
            </el-descriptions-item>
            <el-descriptions-item label="从业年限">{{ apply.workYears }} 年</el-descriptions-item>
            <el-descriptions-item label="从业经验">{{ apply.experience }}</el-descriptions-item>
            <el-descriptions-item label="执业机构">{{ apply.clinicName || '-' }}</el-descriptions-item>
            <el-descriptions-item v-if="apply.certUrl" label="执业资格证">
              <el-image
                :src="apply.certUrl"
                fit="cover"
                class="cert-thumb"
                :preview-src-list="[apply.certUrl]"
                preview-teleported
              />
            </el-descriptions-item>
            <el-descriptions-item label="申请时间">{{ apply.createTime }}</el-descriptions-item>
            <el-descriptions-item v-if="apply.auditTime" label="审批时间">{{ apply.auditTime }}</el-descriptions-item>
          </el-descriptions>

          <div v-if="apply.status === 2" class="actions">
            <el-button type="primary" size="large" @click="startResubmit">修改并重新提交</el-button>
          </div>
          <div v-else-if="apply.status === 1" class="actions">
            <el-button type="primary" size="large" @click="router.push({ path: '/clinic', query: { tab: 'workbench' } })">
              进入宠医工作台
            </el-button>
          </div>
        </el-card>

        <!-- 首次申请 / 驳回后重提 -->
        <el-card v-else-if="!loading" shadow="never" class="section">
          <template #header>
            <span class="card-title">{{ apply ? '修改宠医入驻申请' : '申请成为入驻宠医' }}</span>
          </template>
          <p class="tip">
            入驻后可为宠物主人提供在线问诊服务并自主设定问诊费用，请如实填写执业资质信息，提交后由管理员审批。
          </p>

          <el-form ref="formRef" :model="form" :rules="rules" label-position="top" class="apply-form">
            <el-form-item label="姓名" prop="realName">
              <el-input v-model="form.realName" maxlength="30" placeholder="请输入真实姓名" />
            </el-form-item>
            <el-form-item label="联系方式" prop="contactPhone">
              <el-input v-model="form.contactPhone" maxlength="11" placeholder="11位手机号" />
            </el-form-item>
            <el-form-item label="执业兽医编号" prop="vetNo">
              <el-input v-model="form.vetNo" maxlength="50" placeholder="执业兽医资格证书编号" />
            </el-form-item>
            <el-form-item label="执业兽医资格证领取年限" prop="certYears">
              <el-input-number v-model="form.certYears" :min="0" :max="60" :step="1" controls-position="right" class="num-input" />
              <span class="unit">年</span>
            </el-form-item>
            <el-form-item label="是否有线上接诊经验" prop="onlineExperience">
              <el-radio-group v-model="form.onlineExperience">
                <el-radio :value="1">有</el-radio>
                <el-radio :value="0">无</el-radio>
              </el-radio-group>
            </el-form-item>
            <el-form-item label="擅长方向（可多选）" prop="specialty">
              <el-checkbox-group v-model="form.specialty" class="specialty-group">
                <el-checkbox v-for="item in SPECIALTY_OPTIONS" :key="item" :value="item">
                  {{ item }}
                </el-checkbox>
              </el-checkbox-group>
            </el-form-item>
            <el-form-item label="从业年限" prop="workYears">
              <el-input-number v-model="form.workYears" :min="0" :max="60" :step="1" controls-position="right" class="num-input" />
              <span class="unit">年</span>
            </el-form-item>
            <el-form-item label="执业机构（选填）" prop="clinicName">
              <el-input v-model="form.clinicName" maxlength="100" placeholder="如：XX宠物医院 / 独立执业" />
            </el-form-item>
            <el-form-item label="执业资格证照片（选填）" prop="certUrl">
              <el-upload
                :show-file-list="false"
                :auto-upload="false"
                accept="image/jpeg,image/png,image/webp,image/gif"
                :on-change="onCertChange"
              >
                <div v-loading="uploading" class="cert-uploader">
                  <el-image v-if="form.certUrl" :src="form.certUrl" fit="cover" class="cert-img" />
                  <div v-else class="cert-empty">
                    <el-icon :size="24"><Plus /></el-icon>
                    <span>上传照片</span>
                  </div>
                </div>
              </el-upload>
            </el-form-item>
            <el-form-item label="从业经验" prop="experience">
              <el-input
                v-model="form.experience"
                type="textarea"
                :rows="4"
                maxlength="1000"
                placeholder="介绍您的从业经历、擅长诊疗领域与代表性经验"
              />
            </el-form-item>
            <el-form-item>
              <el-button type="primary" size="large" :loading="submitting" @click="onSubmit">
                {{ apply ? '重新提交申请' : '提交申请' }}
              </el-button>
              <el-button v-if="apply" size="large" @click="editing = false">取消</el-button>
            </el-form-item>
          </el-form>
        </el-card>
      </div>
    </div>
  </div>
</template>

<style scoped>
.narrow {
  max-width: 760px;
  margin: 0 auto;
}
.status-alert {
  margin-bottom: 16px;
}
.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.cert-thumb {
  width: 120px;
  height: 84px;
  border-radius: 8px;
  cursor: pointer;
}
.actions {
  margin-top: 20px;
  text-align: center;
}
.apply-form {
  max-width: 600px;
}
.num-input {
  width: 160px;
}
.unit {
  margin-left: 8px;
  font-size: 16px;
  color: var(--pv-text-secondary);
}
.specialty-group {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
}
.specialty-group :deep(.el-checkbox) {
  margin-right: 0;
}
.cert-uploader {
  width: 160px;
  height: 112px;
  border: 1px dashed var(--pv-border);
  border-radius: 10px;
  overflow: hidden;
  cursor: pointer;
  transition: border-color 0.2s;
}
.cert-uploader:hover {
  border-color: var(--pv-ink);
}
.cert-img {
  width: 100%;
  height: 100%;
  display: block;
}
.cert-empty {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--pv-text-secondary);
  font-size: 16px;
}
</style>
