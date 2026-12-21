/** 宠医问诊业务通用常量与格式化工具 */
import { ElMessage } from 'element-plus'

/** 宠物疾病症状分类：用户发起问诊必选，同时作为宠医擅长方向预设选项 */
export const SYMPTOM_CATEGORY_OPTIONS = [
  '呼吸系统',
  '消化系统',
  '骨科/外科',
  '皮肤毛发',
  '眼耳口鼻',
  '泌尿生殖',
  '寄生虫防治',
  '异宠诊疗',
  '行为训练',
]

/** 宠医擅长方向预设选项（与入驻申请表单保持一致） */
export const SPECIALTY_OPTIONS = SYMPTOM_CATEGORY_OPTIONS

/** 公开问诊记录症状分类筛选选项（按用户发起问诊时选择的疾病症状精确筛选） */
export const RECORD_CATEGORY_OPTIONS = SYMPTOM_CATEGORY_OPTIONS

/** 宠医入驻申请审批状态：0-待审核 1-已通过 2-已驳回 */
export const VET_APPLY_STATUS = {
  0: { label: '待审核', type: 'warning', pill: 'butter' },
  1: { label: '已通过', type: 'success', pill: '' },
  2: { label: '已驳回', type: 'danger', pill: 'coral' },
}

/** 问诊单状态：0-待支付 1-待接诊 2-问诊中 3-已完成 4-已取消 */
export const CONSULT_STATUS = {
  0: { label: '待支付', type: 'warning', pill: 'butter' },
  1: { label: '待接诊', type: 'primary', pill: 'sky' },
  2: { label: '问诊中', type: 'success', pill: '' },
  3: { label: '已完成', type: 'info', pill: 'muted' },
  4: { label: '已取消', type: 'danger', pill: 'coral' },
}

/** 拆分逗号分隔的擅长方向 */
export const splitSpecialty = (specialty) =>
  String(specialty || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)

/** 金额格式化（元，保留两位小数） */
export const yuan = (value) => (Number(value) || 0).toFixed(2)

/** 时间格式化：去掉后端 ISO 的 T，保留到分钟 */
export const fmtTime = (value) => (value ? String(value).replace('T', ' ').slice(0, 16) : '-')

/** 时间格式化：仅日期 */
export const fmtDate = (value) => (value ? String(value).replace('T', ' ').slice(0, 10) : '-')

const toast = (type, message) => {
  ElMessage({ type, message, customClass: 'clinic-toast', duration: 2600 })
}

export const notifySuccess = (message) => toast('success', message)
export const notifyError = (message) => toast('error', message)
export const notifyWarning = (message) => toast('warning', message)
