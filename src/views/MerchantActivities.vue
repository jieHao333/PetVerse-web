<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  getMerchantAvailableActivities,
  getMyActivityItems,
  joinActivity,
  quitActivity,
  updateActivityItem,
} from '@/api/activity'
import { pageMyProducts } from '@/api/shop'

const router = useRouter()

const loading = ref(false)
const activities = ref([])
const myItems = ref([])
const myProducts = ref([])
const selectedActivityId = ref(null)

const TYPE_LABEL = { 1: '限时折扣', 2: '满减', 3: '秒杀' }
const TYPE_TAG = { 1: 'warning', 2: 'success', 3: 'danger' }

const dialogVisible = ref(false)
const saving = ref(false)
const editing = ref(false)

const form = reactive({
  id: null,
  activityId: null,
  productId: null,
  activityPrice: null,
  stock: null,
  limitPerUser: 1,
})

const currentActivity = computed(
  () => activities.value.find((a) => a.activityId === selectedActivityId.value) || null,
)

const isSeckill = computed(() => currentActivity.value?.type === 3)

// 满减是订单级阶梯优惠，商品单价保持不变：报名时不需要（也不允许）设置活动价
const isFullReduction = computed(() => currentActivity.value?.type === 2)

const loadActivities = async () => {
  try {
    // 拦截器已解包，拿到的直接是活动数组
    const res = await getMerchantAvailableActivities()
    activities.value = res || []
    if (!selectedActivityId.value && activities.value.length) {
      selectedActivityId.value = activities.value[0].activityId
    }
  } catch (e) {
    activities.value = []
  }
}

const loadMyItems = async () => {
  if (!selectedActivityId.value) {
    myItems.value = []
    return
  }
  try {
    const res = await getMyActivityItems(selectedActivityId.value)
    myItems.value = res || []
  } catch (e) {
    myItems.value = []
  }
}

/** 本店商品下拉：只取上架商品，报名后商城才展示 */
const loadMyProducts = async () => {
  try {
    const res = await pageMyProducts({ pageNum: 1, pageSize: 100 })
    // PageResult 的列表字段是 records
    myProducts.value = (res?.records || []).filter((p) => p.status === 1)
  } catch (e) {
    myProducts.value = []
  }
}

const load = async () => {
  loading.value = true
  try {
    await loadActivities()
    await loadMyItems()
  } finally {
    loading.value = false
  }
}

const onActivityChange = () => {
  loadMyItems()
}

const resetForm = () => {
  Object.assign(form, {
    id: null,
    activityId: selectedActivityId.value,
    productId: null,
    activityPrice: null,
    stock: null,
    limitPerUser: 1,
  })
}

const openJoin = () => {
  if (!selectedActivityId.value) return ElMessage.warning('请先选择活动')
  resetForm()
  editing.value = false
  dialogVisible.value = true
}

const openEdit = (row) => {
  Object.assign(form, {
    id: row.id,
    activityId: row.activityId,
    productId: row.productId,
    // 满减活动不展示活动价（历史数据可能存了折后价，这里不再带出）
    activityPrice: row.activityType === 2 ? null : row.activityPrice,
    stock: row.stock,
    limitPerUser: row.limitPerUser,
  })
  editing.value = true
  dialogVisible.value = true
}

const submit = async () => {
  if (!form.productId) return ElMessage.warning('请选择商品')
  // 满减活动不改商品单价，后端会按原价成交，这里不校验活动价
  if (!isFullReduction.value && !form.activityPrice) return ElMessage.warning('请填写活动价')
  if (!form.stock) return ElMessage.warning('请填写活动库存')
  saving.value = true
  try {
    if (editing.value) {
      await updateActivityItem(form.id, {
        productId: form.productId,
        activityPrice: isFullReduction.value ? undefined : form.activityPrice,
        stock: form.stock,
        limitPerUser: form.limitPerUser,
      })
      ElMessage.success('修改成功')
    } else {
      await joinActivity(selectedActivityId.value, {
        productId: form.productId,
        activityPrice: isFullReduction.value ? undefined : form.activityPrice,
        stock: form.stock,
        limitPerUser: form.limitPerUser,
      })
      ElMessage.success(
        isFullReduction.value ? '报名成功，商品已参与满减活动' : '报名成功，商品已在商城展示活动价',
      )
    }
    dialogVisible.value = false
    await load()
  } catch (e) {
    ElMessage.error(e?.message || '保存失败')
  } finally {
    saving.value = false
  }
}

const handleQuit = async (row) => {
  try {
    await ElMessageBox.confirm(
      `确认让「${row.productName}」退出该活动？退出后商城不再显示活动价。`,
      '提示',
      { type: 'warning' },
    )
    await quitActivity(row.id)
    ElMessage.success('已退出活动')
    await load()
  } catch (e) {
    if (e !== 'cancel') ElMessage.error(e?.message || '退出失败')
  }
}

onMounted(async () => {
  await loadMyProducts()
  await load()
})
</script>

<template>
  <div class="merchant-activities">
    <div class="head">
      <h2>活动报名</h2>
      <div class="head-actions">
        <el-button @click="router.push('/merchant-center')">返回商家中心</el-button>
        <el-button type="primary" :disabled="!selectedActivityId" @click="openJoin">报名商品</el-button>
      </div>
    </div>
    <p class="tip">
      平台发布活动后，商家可自助报名本店商品并设置活动价与活动库存。报名成功后商品在商城列表直接展示活动价与秒杀标签。
    </p>

    <el-empty v-if="!loading && !activities.length" description="当前暂无可报名的活动" />

    <template v-if="activities.length">
      <el-radio-group v-model="selectedActivityId" class="activity-picker" @change="onActivityChange">
        <el-radio-button v-for="a in activities" :key="a.activityId" :value="a.activityId">
          {{ a.name }}
          <el-tag :type="TYPE_TAG[a.type]" size="small" effect="dark" class="ml6">
            {{ TYPE_LABEL[a.type] }}
          </el-tag>
        </el-radio-button>
      </el-radio-group>

      <div v-if="currentActivity" class="activity-info">
        <span>活动时间：{{ String(currentActivity.beginTime).replace('T', ' ').slice(0, 16) }}
          ~ {{ String(currentActivity.endTime).replace('T', ' ').slice(0, 16) }}</span>
        <span v-if="currentActivity.ruleDesc" class="rule">{{ currentActivity.ruleDesc }}</span>
        <span class="joined">本店已报名 {{ currentActivity.joinedCount }} 件</span>
      </div>

      <el-table :data="myItems" v-loading="loading" border style="width: 100%">
        <el-table-column label="商品" min-width="220">
          <template #default="{ row }">
            <div class="product-cell">
              <el-image :src="row.productImage || ''" fit="cover" class="thumb">
                <template #error><div class="thumb-ph">🛍️</div></template>
              </el-image>
              <span>{{ row.productName || `商品 #${row.productId}` }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="原价" width="100">
          <template #default="{ row }">¥{{ row.originPrice }}</template>
        </el-table-column>
        <el-table-column label="活动价" width="110">
          <template #default="{ row }">
            <span v-if="row.activityType === 2" class="tip">按原价成交</span>
            <span v-else class="price">¥{{ row.activityPrice }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="stock" label="活动库存" width="100" />
        <el-table-column prop="soldNum" label="已售" width="80" />
        <el-table-column prop="limitPerUser" label="限购" width="80" />
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <el-tag :type="row.ended ? 'info' : 'success'" size="small">
              {{ row.ended ? '已结束' : '进行中' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="150" fixed="right">
          <template #default="{ row }">
            <el-button v-if="!row.ended" link type="primary" @click="openEdit(row)">修改</el-button>
            <el-button v-if="!row.ended" link type="danger" @click="handleQuit(row)">退出</el-button>
            <span v-else class="ended-text">—</span>
          </template>
        </el-table-column>
      </el-table>
    </template>

    <el-dialog v-model="dialogVisible" :title="editing ? '修改活动商品' : '报名活动商品'" width="520px">
      <el-form :model="form" label-width="100px">
        <el-form-item label="商品">
          <el-select
            v-model="form.productId"
            placeholder="选择本店已上架商品"
            :disabled="editing"
            filterable
            style="width: 100%"
          >
            <el-option
              v-for="p in myProducts"
              :key="p.id"
              :label="`${p.name}（原价 ¥${p.price}）`"
              :value="p.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item v-if="!isFullReduction" label="活动价">
          <el-input-number v-model="form.activityPrice" :min="0.01" :precision="2" :step="1" />
          <span class="tip">必须低于商品原价</span>
        </el-form-item>
        <el-form-item v-else label="活动价">
          <span class="tip">满减不改商品单价，按原价成交，优惠在结算时按 {{ currentActivity?.ruleDesc || '满减阶梯' }} 自动抵扣</span>
        </el-form-item>
        <el-form-item label="活动库存">
          <el-input-number v-model="form.stock" :min="1" :step="1" />
          <span class="tip">独立于商品常规库存</span>
        </el-form-item>
        <el-form-item label="每人限购">
          <el-input-number v-model="form.limitPerUser" :min="1" :disabled="isSeckill" />
          <span v-if="isSeckill" class="tip">秒杀活动固定限购 1 件</span>
          <span v-else-if="isFullReduction" class="tip">满减建议放宽限购，否则凑不到更高档位</span>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submit">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.merchant-activities {
  max-width: 1100px;
  margin: 0 auto;
  padding: 16px;
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}
.head h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 500;
}
.tip {
  margin: 0 0 14px;
  font-size: 13px;
  color: var(--pv-text-secondary);
  line-height: 1.6;
}
.activity-picker {
  margin-bottom: 12px;
  flex-wrap: wrap;
  gap: 6px;
}
.ml6 {
  margin-left: 6px;
}
.activity-info {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 12px;
  font-size: 13px;
  color: var(--pv-text-secondary);
}
.activity-info .rule {
  color: #f56c6c;
}
.activity-info .joined {
  color: #409eff;
}
.product-cell {
  display: flex;
  align-items: center;
  gap: 8px;
}
.thumb {
  width: 36px;
  height: 36px;
  border-radius: 4px;
  flex-shrink: 0;
}
.thumb-ph {
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f5f7fa;
  border-radius: 4px;
}
.price {
  color: #f56c6c;
  font-weight: 500;
}
.ended-text {
  color: var(--pv-text-secondary);
}
</style>
