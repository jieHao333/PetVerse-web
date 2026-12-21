import { computed, ref, watch } from 'vue'
import { getMyVet } from '@/api/clinic'
import { authVersion, isLoggedIn } from '@/utils/auth'

/**
 * 宠医身份（是否已通过入驻审批）的全局共享状态：
 * 顶栏入口与宠医问诊页共用，同一登录身份只请求一次 /clinic/vet/mine
 */
const myVet = ref(null)
const vetLoaded = ref(false)
let loadedVersion = -1
let pending = null

const resetVetIdentity = () => {
  myVet.value = null
  vetLoaded.value = false
  loadedVersion = -1
  pending = null
}

/** 加载当前用户的宠医资料，非入驻宠医返回 null */
const fetchVetIdentity = (force = false) => {
  if (!isLoggedIn()) {
    resetVetIdentity()
    return Promise.resolve(null)
  }
  const version = authVersion.value
  if (!force && vetLoaded.value && loadedVersion === version) {
    return Promise.resolve(myVet.value)
  }
  if (pending) return pending
  pending = getMyVet()
    .then((data) => {
      // 请求期间登录身份发生变化时丢弃旧结果
      if (authVersion.value === version) {
        myVet.value = data || null
        loadedVersion = version
        vetLoaded.value = true
      }
      return myVet.value
    })
    .catch(() => {
      if (authVersion.value === version) {
        myVet.value = null
        loadedVersion = version
        vetLoaded.value = true
      }
      return null
    })
    .finally(() => {
      pending = null
    })
  return pending
}

/** 组合式使用：登录/退出或切换账号时自动同步宠医身份 */
export const useVetIdentity = () => {
  const loggedIn = computed(() => isLoggedIn())
  const isVet = computed(() => loggedIn.value && !!myVet.value)

  watch(
    [loggedIn, authVersion],
    ([logged]) => {
      if (logged) {
        fetchVetIdentity()
      } else {
        resetVetIdentity()
      }
    },
    { immediate: true },
  )

  return { myVet, isVet, vetLoaded, loadMyVet: fetchVetIdentity }
}
