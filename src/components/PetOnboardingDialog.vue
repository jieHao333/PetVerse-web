<script setup>
import { computed, reactive, ref } from 'vue'
import { registerPet } from '@/api/pet'
import { PET_SPECIES } from '@/data/petOptions'
import logo from '@/assets/logo.png'

const props = defineProps({
  /** 是否显示弹窗，配合 v-model 使用 */
  modelValue: { type: Boolean, default: false },
  /** 添加模式：名下已有宠物时为 true，文案切换为「添加宠物」而非新人欢迎引导 */
  addMode: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue', 'registered'])

const submitting = ref(false)
const form = reactive({ name: '', species: '', adoptionDate: '' })

// 根据名下是否已有宠物切换文案：无宠物为新人欢迎引导，有宠物为「添加宠物」
const dialogTitle = computed(() => (props.addMode ? '添加宠物' : '欢迎来到 PetVerse'))

const close = () => emit('update:modelValue', false)

// 提交登记宠物，成功后通知父组件刷新并关闭
const onSubmit = async () => {
  const name = form.name.trim()
  if (!name) {
    ElMessage.warning('请先给宠物取个名字')
    return
  }
  if (name.length > 50) {
    ElMessage.warning('宠物名称不能超过50个字符')
    return
  }
  // 种类必填，如：猫、狗
  const species = form.species?.trim()
  if (!species) {
    ElMessage.warning('请选择宠物种类，如：猫、狗')
    return
  }
  submitting.value = true
  try {
    const pet = await registerPet({
      name,
      species,
      adoptionDate: form.adoptionDate || undefined,
    })
    ElMessage.success(`已登记 ${name}，可在首页完善它的信息`)
    form.name = ''
    form.species = ''
    form.adoptionDate = ''
    emit('registered', pet)
    close()
  } catch (e) {
    ElMessage.error(e.message)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    width="460px"
    align-center
    :show-close="false"
    :close-on-click-modal="false"
    :close-on-press-escape="false"
    class="onboarding-dialog"
  >
    <template #header>
      <div class="ob-header">
        <img :src="logo" alt="PetVerse" class="ob-logo" />
        <span class="ob-title">{{ dialogTitle }}</span>
      </div>
    </template>

    <div class="ob-body">
      <p class="ob-tip">登记你的宠物，名称与种类必填，收养时间可选</p>
      <el-form label-position="top" size="large" @submit.prevent="onSubmit">
        <el-form-item label="宠物名称" required>
          <el-input v-model="form.name" maxlength="50" placeholder="给它取个名字吧" clearable />
        </el-form-item>
        <el-form-item label="宠物种类" required>
          <el-select
            v-model="form.species"
            placeholder="请选择或输入宠物种类"
            filterable
            allow-create
            default-first-option
            :reserve-keyword="false"
            clearable
            style="width: 100%"
          >
            <el-option v-for="item in PET_SPECIES" :key="item" :label="item" :value="item" />
          </el-select>
        </el-form-item>
        <el-form-item label="收养时间">
          <el-date-picker
            v-model="form.adoptionDate"
            type="date"
            placeholder="选择收养日期（可选）"
            value-format="YYYY-MM-DD"
            style="width: 100%"
          />
        </el-form-item>
      </el-form>
    </div>

    <template #footer>
      <el-button @click="close">稍后再说</el-button>
      <el-button type="primary" :loading="submitting" @click="onSubmit">完成登记</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.ob-header {
  display: flex;
  align-items: center;
  gap: 10px;
}
.ob-logo {
  width: 34px;
  height: 34px;
  border-radius: 6px;
  object-fit: cover;
  display: block;
}
.ob-title {
  font-size: 18px;
  font-weight: 700;
  color: var(--pv-text);
}
.ob-body {
  padding: 4px 0;
}
.ob-tip {
  color: var(--pv-text-secondary);
  margin: 0 0 18px;
}
</style>
