import request from './request'

/* ==================== 宠医入驻申请（用户端） ==================== */

/** 提交宠医入驻申请 */
export const submitVetApply = (data) => request.post('/clinic/apply', data)

/** 驳回后修改并重新提交申请 */
export const resubmitVetApply = (data) => request.put('/clinic/apply', data)

/** 查询我最新的宠医入驻申请及审批结果 */
export const getMyVetApply = () => request.get('/clinic/apply/mine')

/* ==================== 宠医入驻审批（管理端） ==================== */

/** 分页查询宠医入驻申请（状态/关键词筛选，待审核置顶） */
export const pageVetApply = (params) => request.get('/clinic/admin/apply/page', { params })

/** 审批宠医入驻申请：{ id, approved, rejectReason } */
export const auditVetApply = (data) => request.post('/clinic/admin/apply/audit', data)

/* ==================== 宠医浏览与资料（用户端 / 宠医端） ==================== */

/** 分页查询接诊中的宠医（公开，支持关键词/擅长方向筛选） */
export const pageVets = (params) => request.get('/clinic/vet/list', { params })

/** 查询宠医公开详情 */
export const getVetDetail = (id) => request.get(`/clinic/vet/detail/${id}`)

/** 查询我的宠医资料（已通过入驻审批） */
export const getMyVet = () => request.get('/clinic/vet/mine')

/** 宠医修改问诊费用、接诊状态与个人简介 */
export const updateMyVet = (data) => request.put('/clinic/vet/mine', data)

/** 宠医工作台：资料、接诊统计与收入概览 */
export const getVetWorkbench = () => request.get('/clinic/vet/workbench')

/* ==================== 问诊（问诊用户端 / 宠医接诊端） ==================== */

/** 向宠医发起问诊（生成待支付问诊单） */
export const createConsult = (data) => request.post('/clinic/consult', data)

/** 支付问诊费用（模拟支付，成功后进入待接诊） */
export const payConsult = (id) => request.post(`/clinic/consult/${id}/pay`)

/** 取消问诊（仅待支付/待接诊可取消，已支付费用原路退回） */
export const cancelConsult = (id) => request.post(`/clinic/consult/${id}/cancel`)

/** 分页查询我的问诊单 */
export const pageMyConsults = (params) => request.get('/clinic/consult/page', { params })

/** 分页查询宠医接到的问诊单（宠医工作台） */
export const pageVetConsults = (params) => request.get('/clinic/consult/vet/page', { params })

/** 查询问诊单详情（含会话消息） */
export const getConsultDetail = (id) => request.get(`/clinic/consult/${id}`)

/** 发送问诊消息：{ content } */
export const sendConsultMessage = (id, data) => request.post(`/clinic/consult/${id}/message`, data)

/** 结束问诊 */
export const finishConsult = (id) => request.post(`/clinic/consult/${id}/finish`)

/* ==================== 公开问诊记录 ==================== */

/** 分页查询公开问诊记录（游客可读，隐藏问诊用户身份） */
export const pagePublicRecords = (params) => request.get('/clinic/consult/public/page', { params })

/** 查询公开问诊记录详情（含完整问答消息） */
export const getPublicRecord = (id) => request.get(`/clinic/consult/public/${id}`)

/* ==================== 文件上传 ==================== */

/** 上传图片（执业资格证 / 病情图片，≤5MB），返回OSS地址 */
export const uploadClinicImage = (file) => {
  const formData = new FormData()
  formData.append('file', file)
  return request.post('/clinic/file', formData)
}
