<script setup>
import { onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  createActivity,
  deleteActivity,
  getActivity,
  offlineActivity,
  pageActivities,
  publishActivity,
  updateActivity,
} from '@/api/activity'

const TYPE_OPTIONS = [
  { label: '限时折扣', value: 1 },
  { label: '满减', value: 2 },
  { label: '秒杀', value: 3 },
]

const STATUS_OPTIONS = [
  { label: '草稿', value: 0 },
  { label: '已发布', value: 1 },
  { label: '进行中', value: 2 },
  { label: '已结束', value: 3 },
  { label: '已下线', value: 4 },
]

const STATUS_TAG = { 0: 'info', 1: 'warning', 2: 'success', 3: 'info', 4: 'danger' }

/** 后端 LocalDateTime 序列化为 2026-12-05T20:07:36，列表只展示到分钟 */
const formatTime = (value) => {
  if (!value) return '-'
  return String(value).replace('T', ' ').slice(0, 16)
}

const loading = ref(false)
const list = ref([])
const total = ref(0)
const dialogVisible = ref(false)
const saving = ref(false)
const editing = ref(false)

const query = reactive({ pageNum: 1, pageSize: 10, name: '', type: null, status: null })

const form = reactive({
  id: null,
  name: '',
  type: 1,
  ruleJson: '',
  beginTime: '',
  endTime: '',
  preheatSeconds: 300,
  joinCoupon: false,
  hot: false,
  bannerUrl: '',
  description: '',
  items: [],
})

const resetForm = () => {
  Object.assign(form, {
    id: null,
    name: '',
    type: 1,
    ruleJson: '',
    beginTime: '',
    endTime: '',
    preheatSeconds: 300,
    joinCoupon: false,
    hot: false,
    bannerUrl: '',
    description: '',
    items: [],
  })
}

const load = async () => {
  loading.value = true
  try {
    // request 拦截器已拆掉 Result 外壳，这里拿到的就是 PageResult 本身
    const page = await pageActivities(query)
    list.value = page?.records || []
    total.value = page?.total || 0
  } catch (e) {
    list.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

const openCreate = () => {
  resetForm()
  editing.value = false
  dialogVisible.value = true
}

const openEdit = async (row) => {
  try {
    // 同上：拦截器已解包，返回值就是 ActivityVO
    const data = (await getActivity(row.id)) || {}
    Object.assign(form, {
      id: data.id,
      name: data.name || '',
      type: data.type ?? 1,
      ruleJson: data.ruleJson || '',
      beginTime: data.beginTime || '',
      endTime: data.endTime || '',
      preheatSeconds: data.preheatSeconds ?? 300,
      joinCoupon: !!data.joinCoupon,
      hot: !!data.hot,
      bannerUrl: data.bannerUrl || '',
      description: data.description || '',
      items: (data.items || []).map((item) => ({
        productId: item.productId,
        merchantId: item.merchantId,
        activityPrice: item.activityPrice,
        originPrice: item.originPrice,
        stock: item.stock,
        limitPerUser: item.limitPerUser,
        sort: item.sort,
      })),
    })
    editing.value = true
    dialogVisible.value = true
  } catch (e) {
    ElMessage.error('加载活动详情失败')
  }
}

const addItem = () => {
  form.items.push({
    productId: null,
    merchantId: null,
    activityPrice: null,
    originPrice: null,
    stock: 0,
    limitPerUser: 1,
    sort: 0,
  })
}

const removeItem = (index) => {
  form.items.splice(index, 1)
}

const submit = async () => {
  if (!form.name) return ElMessage.warning('请填写活动名称')
  if (!form.beginTime || !form.endTime) return ElMessage.warning('请选择活动起止时间')
  saving.value = true
  try {
    if (editing.value) {
      await updateActivity(form.id, form)
      ElMessage.success('修改成功')
    } else {
      await createActivity(form)
      ElMessage.success('创建成功')
    }
    dialogVisible.value = false
    load()
  } catch (e) {
    ElMessage.error(e?.message || '保存失败')
  } finally {
    saving.value = false
  }
}

const handlePublish = async (row) => {
  try {
    await publishActivity(row.id)
    ElMessage.success('已发布')
    load()
  } catch (e) {
    ElMessage.error(e?.message || '发布失败')
  }
}

const handleOffline = async (row) => {
  try {
    await ElMessageBox.confirm('下线后活动立即失效，已预热的 Redis 库存会被清理，确认下线？', '提示', {
      type: 'warning',
    })
    await offlineActivity(row.id)
    ElMessage.success('已下线')
    load()
  } catch (e) {
    if (e !== 'cancel') ElMessage.error(e?.message || '下线失败')
  }
}

const handleDelete = async (row) => {
  try {
    await ElMessageBox.confirm('仅草稿状态的活动可删除，确认删除？', '提示', { type: 'warning' })
    await deleteActivity(row.id)
    ElMessage.success('已删除')
    load()
  } catch (e) {
    if (e !== 'cancel') ElMessage.error(e?.message || '删除失败')
  }
}

onMounted(load)
</script>

<template>
  <div class="page">
    <div class="page-container">
      <el-card shadow="never" class="section">
        <template #header>
          <div class="card-header">
            <span class="card-title">活动列表</span>
            <div class="filters">
              <el-input
                v-model="query.name"
                placeholder="活动名称"
                clearable
                style="width: 180px"
                @change="load"
              />
              <el-select
                v-model="query.type"
                placeholder="活动类型"
                clearable
                style="width: 130px"
                @change="load"
              >
                <el-option v-for="opt in TYPE_OPTIONS" :key="opt.value" :label="opt.label" :value="opt.value" />
              </el-select>
              <el-select
                v-model="query.status"
                placeholder="活动状态"
                clearable
                style="width: 130px"
                @change="load"
              >
                <el-option v-for="opt in STATUS_OPTIONS" :key="opt.value" :label="opt.label" :value="opt.value" />
              </el-select>
              <el-button type="primary" @click="openCreate">新建活动</el-button>
            </div>
          </div>
        </template>

        <el-table
          :data="list"
          v-loading="loading"
          class="activity-table"
          empty-text="暂无活动，点击右上角「新建活动」创建"
        >
          <!-- 名称与 ID 合并成一列：19 位雪花 ID 单独占一列会被挤到换行 -->
          <el-table-column label="活动" min-width="240">
            <template #default="{ row }">
              <div class="cell-name">{{ row.name }}</div>
              <div class="cell-id">ID {{ row.id }}</div>
            </template>
          </el-table-column>
          <el-table-column label="类型" width="100">
            <template #default="{ row }">
              <el-tag size="small" :type="row.type === 3 ? 'danger' : row.type === 2 ? 'success' : 'warning'">
                {{ TYPE_OPTIONS.find((o) => o.value === row.type)?.label }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="100">
            <template #default="{ row }">
              <el-tag size="small" :type="STATUS_TAG[row.status]">
                {{ STATUS_OPTIONS.find((o) => o.value === row.status)?.label }}
              </el-tag>
            </template>
          </el-table-column>
          <!-- 起止时间分两行，比单行「开始 ~ 结束」更省宽度也更好读 -->
          <el-table-column label="活动时间" width="210">
            <template #default="{ row }">
              <div class="cell-time">{{ formatTime(row.beginTime) }}</div>
              <div class="cell-time is-end">至 {{ formatTime(row.endTime) }}</div>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="180" align="right">
            <template #default="{ row }">
              <div class="cell-ops">
                <template v-if="row.status === 0">
                  <el-button link type="primary" @click="openEdit(row)">编辑</el-button>
                  <el-button link type="success" @click="handlePublish(row)">发布</el-button>
                  <el-button link type="danger" @click="handleDelete(row)">删除</el-button>
                </template>
                <el-button
                  v-else-if="row.status === 1 || row.status === 2"
                  link
                  type="warning"
                  @click="handleOffline(row)"
                >
                  下线
                </el-button>
                <!-- 已结束 / 已下线是终态，没有可执行操作 -->
                <span v-else class="cell-muted">—</span>
              </div>
            </template>
          </el-table-column>
        </el-table>

        <el-pagination
          v-model:current-page="query.pageNum"
          v-model:page-size="query.pageSize"
          class="pager"
          :total="total"
          layout="total, prev, pager, next"
          @current-change="load"
        />
      </el-card>
      <el-dialog v-model="dialogVisible" :title="editing ? '编辑活动' : '新建活动'" width="760px">
        <el-form :model="form" label-width="110px">
          <el-form-item label="活动名称">
            <el-input v-model="form.name" maxlength="50" show-word-limit />
          </el-form-item>
          <el-form-item label="活动类型">
            <el-radio-group v-model="form.type">
              <el-radio v-for="opt in TYPE_OPTIONS" :key="opt.value" :value="opt.value">{{ opt.label }}</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item v-if="form.type === 2" label="满减规则">
            <el-input
              v-model="form.ruleJson"
              type="textarea"
              :rows="3"
              placeholder='{"tiers":[{"threshold":20000,"discount":3000}]}（金额单位：分）'
            />
          </el-form-item>
          <el-form-item label="开始时间">
            <el-date-picker v-model="form.beginTime" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss" />
          </el-form-item>
          <el-form-item label="结束时间">
            <el-date-picker v-model="form.endTime" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss" />
          </el-form-item>
          <el-form-item v-if="form.type === 3" label="预热秒数">
            <el-input-number v-model="form.preheatSeconds" :min="60" :max="3600" />
            <span class="tip">活动开始前多少秒把库存写入 Redis</span>
          </el-form-item>
          <el-form-item label="叠加优惠券">
            <el-switch v-model="form.joinCoupon" />
            <span class="tip">秒杀活动固定不可叠加</span>
          </el-form-item>
          <el-form-item label="热门活动">
            <el-switch v-model="form.hot" />
          </el-form-item>
          <el-form-item label="活动说明">
            <el-input v-model="form.description" type="textarea" :rows="2" maxlength="500" show-word-limit />
          </el-form-item>

          <el-form-item label="活动商品">
            <div class="items-tip">
              活动发布后由商家在「商家中心 → 活动报名」自助报名商品并设置活动价与库存；
              管理员也可在此直接指定商品（平台自营场景）
            </div>
            <el-button size="small" @click="addItem">添加商品</el-button>
            <div class="items-editor">
              <div v-for="(item, index) in form.items" :key="index" class="item-row">
                <el-input v-model.number="item.productId" placeholder="商品ID" style="width: 120px" />
                <el-input v-model.number="item.merchantId" placeholder="商家ID" style="width: 120px" />
                <el-input
                  v-if="form.type !== 2"
                  v-model.number="item.activityPrice"
                  placeholder="活动价(元)"
                  style="width: 110px"
                />
                <span v-else class="tip">满减按原价成交</span>
                <el-input v-model.number="item.originPrice" placeholder="原价(元)" style="width: 110px" />
                <el-input v-model.number="item.stock" placeholder="库存" style="width: 90px" />
                <el-button link type="danger" @click="removeItem(index)">移除</el-button>
              </div>
            </div>
          </el-form-item>
        </el-form>
        <template #footer>
          <el-button @click="dialogVisible = false">取消</el-button>
          <el-button type="primary" :loading="saving" @click="submit">保存</el-button>
        </template>
      </el-dialog>
    </div>
  </div>
</template>

<style scoped>
.section {
  margin-bottom: 24px;
}

/* 卡片头：标题在左，筛选与新建按钮在右，窄屏自动换行 */
.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}

.card-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
  font-weight: 700;
  color: var(--pv-ink);
}

.card-title::before {
  content: '';
  width: 4px;
  height: 16px;
  border-radius: 2px;
  background: var(--pv-ink);
}

.filters {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

/* 行高：默认 8px 竖向内边距太挤，两行内容需要更多呼吸空间 */
.activity-table :deep(.el-table__cell) {
  padding: 12px 0;
}

.cell-name {
  font-weight: 600;
  color: var(--pv-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 19 位雪花 ID 放在名称下方，小字号 + 等宽数字，避免单独成列被挤断行 */
.cell-id {
  margin-top: 2px;
  font-size: 12px;
  line-height: 1.4;
  color: var(--pv-text-secondary);
  font-variant-numeric: tabular-nums;
  word-break: break-all;
}

.cell-time {
  font-size: 13px;
  line-height: 1.6;
  color: var(--pv-ink);
  font-variant-numeric: tabular-nums;
}

.cell-time.is-end {
  color: var(--pv-text-secondary);
}

.cell-muted {
  font-size: 13px;
  color: var(--pv-text-secondary);
}

/* 操作按钮右对齐成一排，gap 统一间距（抵消 el-button 默认左外边距） */
.cell-ops {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
}

.cell-ops :deep(.el-button) {
  margin-left: 0;
  padding: 0;
  font-size: 13px;
}

.pager {
  margin-top: 16px;
  justify-content: flex-end;
}

.tip {
  margin-left: 8px;
  font-size: 12px;
  color: var(--pv-text-secondary);
}

.items-tip {
  width: 100%;
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--pv-text-secondary);
  line-height: 1.6;
}

.items-editor {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
}

.item-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
</style>
