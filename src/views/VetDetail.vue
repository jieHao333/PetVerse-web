<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Plus } from '@element-plus/icons-vue'
import PetOnboardingDialog from '@/components/PetOnboardingDialog.vue'
import ConsultPayDialog from '@/components/ConsultPayDialog.vue'
import { createConsult, getVetDetail, uploadClinicImage } from '@/api/clinic'
import { listMyPets } from '@/api/pet'
import { isLoggedIn, requireLogin } from '@/utils/auth'
import { useIsMobile } from '@/utils/responsive'
import { SYMPTOM_CATEGORY_OPTIONS, fmtDate, notifyError, notifyWarning, splitSpecialty, yuan } from '@/utils/clinic'

const route = useRoute()
const router = useRouter()
const isMobile = useIsMobile()
const loggedIn = computed(() => isLoggedIn())

const loading = ref(true)
const vet = ref(null)
const errorText = ref('')

const loadVet = async () => {
  loading.value = true
  try {
    vet.value = await getVetDetail(route.params.id)
    errorText.value = ''
  } catch (e) {
    vet.value = null
    errorText.value = e.message
  } finally {
    loading.value = false
  }
}

const specialtyList = computed(() => splitSpecialty(vet.value?.specialty))

/* ==================== 我的宠物 ==================== */

const pets = ref([])
const petsLoading = ref(false)
const onboardingVisible = ref(false)

// 加载当前用户名下的宠物，默认选中第一只
const loadPets = async () => {
  if (!loggedIn.value) {
    pets.value = []
    return
  }
  petsLoading.value = true
  try {
    const list = await listMyPets()
    pets.value = Array.isArray(list) ? list : []
    if (pets.value.length && !pets.value.some((p) => String(p.id) === String(form.petId))) {
      form.petId = pets.value[0].id
    }
  } catch (e) {
    notifyError(e.message)
  } finally {
    petsLoading.value = false
  }
}

const petLabel = (pet) => [pet.name, pet.species, pet.breed].filter(Boolean).join(' · ')

// 登记宠物成功后刷新列表并自动选中新登记的宠物
const onPetRegistered = async (pet) => {
  await loadPets()
  if (pet?.id) {
    form.petId = pet.id
  }
}

const onLogin = async () => {
  requireLogin(router, route.fullPath, '登录后选择宠物并发起问诊，现在去登录吗？')
}

onMounted(() => {
  loadVet()
  loadPets()
})

/* ==================== 问诊表单 ==================== */

const MAX_IMAGES = 3

const formRef = ref()
const form = reactive({
  petId: '',
  symptomCategory: '',
  symptom: '',
})
const images = ref([])
const uploading = ref(false)
const submitting = ref(false)

const rules = {
  petId: [{ required: true, message: '请选择问诊宠物', trigger: 'change' }],
  symptomCategory: [{ required: true, message: '请选择宠物疾病症状', trigger: 'change' }],
  symptom: [
    { required: true, message: '请描述宠物的症状', trigger: 'blur' },
    { min: 5, max: 1000, message: '病情描述需在5~1000个字符之间', trigger: 'blur' },
  ],
}

const onImageChange = async (uploadFile) => {
  if (images.value.length >= MAX_IMAGES) {
    notifyWarning(`病情图片最多上传${MAX_IMAGES}张`)
    return
  }
  uploading.value = true
  try {
    const url = await uploadClinicImage(uploadFile.raw)
    if (images.value.length >= MAX_IMAGES) {
      notifyWarning(`病情图片最多上传${MAX_IMAGES}张`)
      return
    }
    images.value.push(url)
  } catch (e) {
    notifyError(e.message)
  } finally {
    uploading.value = false
  }
}

const removeImage = (index) => {
  images.value.splice(index, 1)
}

const payDialog = ref(false)
const pendingConsult = ref(null)

// 支付完成或选择稍后支付，都进入问诊详情页；未支付时可在详情页继续支付
const goPendingConsult = () => {
  if (pendingConsult.value) {
    router.push(`/clinic/consult/${pendingConsult.value.id}`)
  }
}

const onSubmit = async () => {
  if (!vet.value) return
  if (vet.value.available !== 1) {
    notifyWarning('该宠医暂不接诊，请选择其他宠医')
    return
  }
  try {
    await formRef.value.validate()
  } catch {
    return
  }
  if (!(await requireLogin(router, route.fullPath, '登录后才能发起问诊，现在去登录吗？'))) return
  if (!pets.value.length) {
    notifyWarning('发起问诊前需要先登记你的宠物')
    return
  }

  submitting.value = true
  let created = null
  try {
    created = await createConsult({
      vetId: vet.value.id,
      petId: form.petId,
      symptomCategory: form.symptomCategory,
      symptom: form.symptom.trim(),
      images: images.value,
    })
  } catch (e) {
    notifyError(e.message)
    submitting.value = false
    return
  }
  // 问诊单创建成功后打开模拟支付弹窗，由用户确认支付或稍后支付
  pendingConsult.value = created
  payDialog.value = true
  submitting.value = false
}
</script>

<template>
  <div class="page clinic-world">
    <div class="page-container" v-loading="loading">
      <el-card v-if="!loading && !vet" shadow="never" class="section">
        <el-empty :description="errorText || '宠医不存在'">
          <el-button type="primary" @click="router.push('/clinic')">返回宠医问诊</el-button>
        </el-empty>
      </el-card>

      <template v-else-if="vet">
        <!-- 宠医资料 -->
        <el-card shadow="never" class="section">
          <div class="vet-summary">
            <el-avatar :size="72" shape="square" class="vet-avatar">
              {{ (vet.realName || '医').slice(0, 1) }}
            </el-avatar>
            <div class="vet-main">
              <div class="vet-name-line">
                <span class="vet-name">{{ vet.realName }}</span>
                <el-tag :type="vet.available === 1 ? 'success' : 'info'" effect="plain">
                  {{ vet.available === 1 ? '接诊中' : '暂停接诊' }}
                </el-tag>
              </div>
              <div class="vet-clinic">
                {{ vet.clinicName || '独立执业宠医' }} · 入驻于 {{ fmtDate(vet.createTime) }}
              </div>
              <div class="vet-tags">
                <el-tag v-for="tag in specialtyList" :key="tag" type="info" effect="plain">
                  {{ tag }}
                </el-tag>
              </div>
            </div>
            <div class="vet-fee">
              <div class="fee-label">问诊费</div>
              <div class="price fee-value">¥{{ yuan(vet.fee) }}<span class="fee-unit">/次</span></div>
            </div>
          </div>

          <el-descriptions :column="isMobile ? 2 : 4" border direction="vertical" class="vet-desc">
            <el-descriptions-item label="从业年限">{{ vet.workYears }} 年</el-descriptions-item>
            <el-descriptions-item label="资格证领取年限">{{ vet.certYears }} 年</el-descriptions-item>
            <el-descriptions-item label="已接诊">{{ vet.servedCount || 0 }} 次</el-descriptions-item>
            <el-descriptions-item label="线上接诊经验">
              {{ vet.onlineExperience === 1 ? '有' : '无' }}
            </el-descriptions-item>
          </el-descriptions>

          <div class="text-block">
            <div class="sub-title">个人简介</div>
            <p>{{ vet.intro || '这位宠医还没有填写个人简介' }}</p>
          </div>
          <div class="text-block">
            <div class="sub-title">从业经验</div>
            <p>{{ vet.experience }}</p>
          </div>
        </el-card>

        <!-- 发起问诊 -->
        <el-card shadow="never" class="section">
          <template #header>
            <div class="card-header">
              <span class="card-title">发起问诊</span>
              <span class="fee-text">
                本次问诊费用 <span class="price">¥{{ yuan(vet.fee) }}</span>
              </span>
            </div>
          </template>

          <el-alert
            v-if="vet.available !== 1"
            title="该宠医当前暂停接诊，暂时无法发起新的问诊"
            type="warning"
            :closable="false"
            show-icon
            class="order-alert"
          />

          <template v-if="!loggedIn">
            <el-empty description="登录后选择你的宠物并发起问诊">
              <el-button type="primary" @click="onLogin">去登录</el-button>
            </el-empty>
          </template>
          <template v-else>
            <div v-if="petsLoading" v-loading="true" class="pets-loading"></div>
            <el-empty v-else-if="!pets.length" description="发起问诊前需要先登记你的宠物">
              <el-button type="primary" @click="onboardingVisible = true">登记宠物</el-button>
            </el-empty>
            <template v-else>
              <el-form ref="formRef" :model="form" :rules="rules" label-position="top" class="order-form">
                <el-form-item label="问诊宠物" prop="petId">
                  <el-select v-model="form.petId" placeholder="请选择问诊宠物" class="pet-select">
                    <el-option v-for="pet in pets" :key="pet.id" :label="petLabel(pet)" :value="pet.id" />
                  </el-select>
                </el-form-item>

                <el-form-item label="疾病症状" prop="symptomCategory">
                  <el-select v-model="form.symptomCategory" placeholder="请选择宠物疾病症状" class="pet-select">
                    <el-option v-for="item in SYMPTOM_CATEGORY_OPTIONS" :key="item" :label="item" :value="item" />
                  </el-select>
                </el-form-item>

                <el-form-item label="病情描述" prop="symptom">
                  <el-input
                    v-model="form.symptom"
                    type="textarea"
                    :rows="5"
                    maxlength="1000"
                    placeholder="描述症状表现与持续时间，便于宠医判断"
                  />
                </el-form-item>

                <el-form-item :label="`病情图片（选填，最多${MAX_IMAGES}张）`">
                  <div class="image-list">
                    <div v-for="(url, index) in images" :key="url" class="image-item">
                      <el-image
                        :src="url"
                        fit="cover"
                        class="image-thumb"
                        :preview-src-list="images"
                        :initial-index="index"
                        preview-teleported
                      />
                      <button type="button" class="image-remove" aria-label="移除图片" @click="removeImage(index)">
                        ×
                      </button>
                    </div>
                    <el-upload
                      v-if="images.length < MAX_IMAGES"
                      :show-file-list="false"
                      :auto-upload="false"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      :on-change="onImageChange"
                    >
                      <div v-loading="uploading" class="image-add">
                        <el-icon :size="22"><Plus /></el-icon>
                        <span>上传图片</span>
                      </div>
                    </el-upload>
                  </div>
                </el-form-item>
              </el-form>

              <div class="submit-row">
                <span>问诊费用 <span class="price submit-price">¥{{ yuan(vet.fee) }}</span></span>
                <el-button
                  type="primary"
                  size="large"
                  :loading="submitting"
                  :disabled="vet.available !== 1"
                  @click="onSubmit"
                >
                  提交并支付
                </el-button>
              </div>
            </template>
          </template>
        </el-card>
      </template>
    </div>

    <!-- 登记宠物弹窗：问诊前必须有宠物，登记成功后自动选中 -->
    <PetOnboardingDialog
      v-model="onboardingVisible"
      :add-mode="pets.length > 0"
      @registered="onPetRegistered"
    />

    <!-- 模拟支付弹窗：问诊单创建后确认支付或稍后支付 -->
    <ConsultPayDialog
      v-model="payDialog"
      :consult="pendingConsult"
      @paid="goPendingConsult"
      @later="goPendingConsult"
    />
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
  font-size: 26px;
  font-weight: 700;
  border-radius: 12px;
}
.vet-main {
  flex: 1;
  min-width: 200px;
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
.vet-clinic {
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
.vet-fee {
  flex-shrink: 0;
  text-align: right;
  padding-left: 16px;
}
.fee-label {
  font-size: 16px;
  color: var(--pv-text-secondary);
}
.fee-value {
  margin-top: 2px;
  font-size: 26px;
  line-height: 1.2;
  white-space: nowrap;
}
.fee-unit {
  margin-left: 2px;
  font-size: 16px;
  font-weight: 400;
  color: var(--pv-text-secondary);
}
.vet-desc {
  margin-top: 20px;
}
.vet-desc :deep(.el-descriptions__content) {
  font-weight: 600;
}
.fee-text {
  font-size: 16px;
  color: var(--pv-text-secondary);
}
.order-alert {
  margin-bottom: 16px;
}
.order-form {
  max-width: 720px;
}
.pet-select {
  width: 100%;
}
.pets-loading {
  min-height: 160px;
}
.image-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.image-item {
  position: relative;
  width: 88px;
  height: 88px;
  border-radius: 10px;
  overflow: hidden;
  border: 1px solid var(--pv-border);
}
.image-thumb {
  width: 100%;
  height: 100%;
  display: block;
}
.image-remove {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 50%;
  background: rgba(18, 22, 32, 0.7);
  color: #fff;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}
.image-add {
  width: 88px;
  height: 88px;
  border-radius: 10px;
  border: 1px dashed var(--pv-border);
  background: var(--pv-tint);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  font-size: 16px;
  color: var(--pv-text-secondary);
  cursor: pointer;
  transition: border-color 0.2s, color 0.2s;
}
.image-add:hover {
  border-color: var(--pv-ink);
  color: var(--pv-text);
}
.submit-row {
  max-width: 720px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding-top: 8px;
  font-size: 16px;
  color: var(--pv-text-secondary);
}
.submit-price {
  margin-left: 6px;
  font-size: 22px;
}
@media (max-width: 600px) {
  .vet-fee {
    width: 100%;
    padding-left: 0;
    text-align: left;
    display: flex;
    align-items: baseline;
    gap: 8px;
  }
  .venue-fee-value {
    margin-top: 0;
  }
}
</style>
