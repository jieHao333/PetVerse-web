import request from './request'

/* ==================== 营销活动（管理端） ==================== */

/** 分页查询活动（名称/类型/状态筛选） */
export const pageActivities = (params) => request.get('/shop/admin/activities/page', { params })

/** 查询活动详情（含活动商品） */
export const getActivity = (id) => request.get(`/shop/admin/activities/${id}`)

/**
 * 新增活动（含活动商品）
 * type：1-限时折扣 2-满减 3-秒杀；满减需传 ruleJson
 * items 每项：productId / merchantId / activityPrice / originPrice / stock / limitPerUser / sort
 */
export const createActivity = (data) => request.post('/shop/admin/activities', data)

/** 修改草稿状态的活动（含活动商品，全量替换） */
export const updateActivity = (id, data) => request.put(`/shop/admin/activities/${id}`, data)

/** 发布活动（草稿 → 已发布，秒杀活动会立即预热 Redis） */
export const publishActivity = (id) => request.put(`/shop/admin/activities/${id}/publish`)

/** 紧急下线活动（清理 Redis 预热数据） */
export const offlineActivity = (id) => request.put(`/shop/admin/activities/${id}/offline`)

/** 删除草稿状态的活动 */
export const deleteActivity = (id) => request.delete(`/shop/admin/activities/${id}`)

/* ==================== 营销活动（用户端） ==================== */

/** 查询当前可见活动列表（已发布与进行中，游客可访问） */
export const getCurrentActivities = () => request.get('/shop/activities/current')

/** 查询活动详情（含活动商品，游客可访问） */
export const getActivityDetail = (id) => request.get(`/shop/activities/${id}`)

/**
 * 查询商品当前生效的活动（无活动返回 null）
 * 返回 activityPrice / originPrice / stock / beginTimeEpoch / endTimeEpoch / seckill
 */
export const getProductActivity = (productId) => request.get(`/shop/activities/product/${productId}`)

/* ==================== 秒杀 ==================== */

/**
 * 秒杀下单：Redis 预扣成功后异步落单，立即返回排队中 token
 * 返回 { token, status: 0, statusDesc }
 */
export const seckillOrder = (activityId, productId, quantity = 1) =>
  request.post(`/shop/seckill/${activityId}/items/${productId}/order`, { quantity })

/**
 * 轮询秒杀结果
 * status：0-排队中 1-下单成功(返回 orderId) 2-下单失败(返回 message)
 */
export const getSeckillResult = (token) => request.get(`/shop/seckill/result/${token}`)

/* ==================== 商家活动报名 ==================== */

/** 可报名的活动列表（含本店已报名数量） */
export const getMerchantAvailableActivities = () => request.get('/shop/merchant/activities/available')

/** 本店已报名的活动商品（可按活动筛选） */
export const getMyActivityItems = (activityId) =>
  request.get('/shop/merchant/activities/items', { params: { activityId } })

/**
 * 报名活动商品
 * data：{ productId, activityPrice, stock, limitPerUser }
 */
export const joinActivity = (activityId, data) =>
  request.post(`/shop/merchant/activities/${activityId}/items`, data)

/** 修改已报名的活动商品（活动价 / 库存 / 限购） */
export const updateActivityItem = (itemId, data) =>
  request.put(`/shop/merchant/activities/items/${itemId}`, data)

/** 退出活动（已产生订单的商品不允许退出） */
export const quitActivity = (itemId) => request.delete(`/shop/merchant/activities/items/${itemId}`)
