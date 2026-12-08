/**
 * 液态玻璃的边缘折射（复刻自 elysia395/dsh-wallpaper-engine 的 glass-optics）。
 *
 * 原理：为每个目标元素生成一张「圆角矩形 SDF 位移贴图」——边缘一圈像素编码
 * 法线方向的偏移量，中圈为中性值 0.5。贴图喂给 SVG feDisplacementMap，
 * 作为元素 backdrop-filter 的第一个滤镜：背景在玻璃边缘被轻轻折弯，
 * 看起来像一块有厚度的透镜，而不是一张贴纸。
 *
 * 注意：
 * - 目标元素的祖先不能带 backdrop-filter（祖先滤镜会把 backdrop 重新定根，
 *   折射只能采样到祖先的滤镜结果）；页面样式里已按此约束清理。
 * - 只挂在「悬浮面」上（顶栏 / 弹窗 / 抽屉 / 通知浮层），不给正文卡片挂，
 *   避免滚动列表里出现一圈圈扭曲。
 */

const SVG_NS = 'http://www.w3.org/2000/svg'

const SURFACE_SELECTOR = [
  '[data-pv-optics]',
  '.el-dialog',
  '.el-message-box',
  '.el-drawer',
  '.el-message',
  '.el-notification',
  '.el-popper.notif-popover',
].join(',')

const FALLBACK_CHAIN = 'blur(0px) saturate(1.8) brightness(1.04) contrast(1.01)'

let serial = 0

function svgNode(tag, attrs) {
  const el = document.createElementNS(SVG_NS, tag)
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value))
  return el
}

function buildLensMap(w, h, radius, compact) {
  const pad = compact ? 18 : h < 64 ? 12 : 24
  const scale = compact ? 84 : 38
  const density = Math.min(
    compact ? 0.85 : 1,
    560 / (w + pad * 2),
    560 / (h + pad * 2),
  )
  const mw = Math.max(1, Math.ceil((w + pad * 2) * density))
  const mh = Math.max(1, Math.ceil((h + pad * 2) * density))
  const bevel = compact ? Math.min(16, h * 0.46) : Math.min(18, h * 0.22)
  const exponent = 1.65
  const strength = compact ? 40 : 29
  const eta = 1 / 1.45

  // 预先算好「入射角 → 偏移」响应，避免逐像素 pow/sqrt
  const response = new Float32Array(1025)
  for (let i = 0; i <= 1024; i++) {
    const slope = Math.pow(i / 1024, exponent) * 0.94
    const nz = Math.sqrt(1 - slope * slope)
    const rz = Math.sqrt(1 - eta * eta * (1 - nz * nz))
    response[i] = ((eta * nz - rz) * slope / Math.max(rz, 0.05)) * strength
  }

  const canvas = document.createElement('canvas')
  canvas.width = mw
  canvas.height = mh
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const pixels = ctx.createImageData(mw, mh)
  const data = pixels.data
  const r = Math.max(0, Math.min(radius, Math.min(w, h) / 2))

  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      // 元素局部坐标（原点在中心，单位 px）
      const px = (x + 0.5) / density - pad - w / 2
      const py = (y + 0.5) / density - pad - h / 2
      // 圆角矩形 SDF
      const qx = Math.abs(px) - (w / 2 - r)
      const qy = Math.abs(py) - (h / 2 - r)
      const ox = Math.max(qx, 0)
      const oy = Math.max(qy, 0)
      const len = Math.sqrt(ox * ox + oy * oy)
      const distance = len + Math.min(Math.max(qx, qy), 0) - r

      let nx = 0
      let ny = 0
      if (len > 0) {
        nx = (ox / len) * Math.sign(px)
        ny = (oy / len) * Math.sign(py)
      } else if (qx > qy) {
        nx = Math.sign(px)
      } else {
        ny = Math.sign(py)
      }

      const edge = Math.max(0, Math.min(1, 1 + distance / bevel))
      const bend = response[Math.round(edge * 1024)]
      const fade = distance > 0 ? Math.max(0, 1 - distance / 12) : 1
      // 小尺寸元素（胶囊 / 通知条）附带一点整体放大，接近实心透镜观感
      const zoomX = compact ? Math.max(-8, Math.min(8, -px * 0.08)) : 0
      const zoomY = compact ? -py * 0.18 : 0

      const offset = (y * mw + x) * 4
      data[offset] = Math.round(255 * (0.5 + (nx * bend * fade + zoomX) / scale))
      data[offset + 1] = Math.round(255 * (0.5 + (ny * bend * fade + zoomY) / scale))
      data[offset + 2] = 128
      data[offset + 3] = 255
    }
  }
  ctx.putImageData(pixels, 0, 0)
  return { canvas, pad, scale }
}

/** 读取元素当前的背景滤镜链，去掉旧的 url(#…) 前缀 */
function readChain(el) {
  const cs = getComputedStyle(el)
  let chain = cs.backdropFilter || cs.webkitBackdropFilter || 'none'
  chain = chain.replace(/url\([^)]*\)/g, '').trim()
  if (!chain || chain === 'none') chain = FALLBACK_CHAIN
  return chain
}

export function installGlassOptics() {
  if (typeof window === 'undefined') return () => {}
  const supports = window.CSS && CSS.supports &&
    (CSS.supports('backdrop-filter', 'url("#pv-probe")') ||
      CSS.supports('-webkit-backdrop-filter', 'url("#pv-probe")'))
  if (!supports) return () => {}

  let svg
  let defs
  const seats = new Map()
  const filters = new Set()
  let discoverTimer = 0
  let closed = false

  function ensureSvg() {
    if (svg && svg.isConnected) return
    svg = svgNode('svg', { width: 0, height: 0, 'aria-hidden': 'true' })
    svg.style.cssText = 'position:absolute;pointer-events:none'
    defs = svgNode('defs', {})
    svg.append(defs)
    document.body.append(svg)
  }

  function apply(el, seat) {
    const w = el.offsetWidth
    const h = el.offsetHeight
    if (!w || !h) return false

    const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0
    const compact = h <= 56
    const map = buildLensMap(w, h, radius, compact)
    if (!map) return false

    ensureSvg()
    const id = 'pv-lens-' + Date.now().toString(36) + '-' + (++serial)
    const filter = svgNode('filter', {
      id,
      filterUnits: 'userSpaceOnUse',
      primitiveUnits: 'userSpaceOnUse',
      'color-interpolation-filters': 'sRGB',
      x: -map.pad,
      y: -map.pad,
      width: w + map.pad * 2,
      height: h + map.pad * 2,
    })
    filter.append(
      svgNode('feImage', {
        href: map.canvas.toDataURL(),
        x: -map.pad,
        y: -map.pad,
        width: w + map.pad * 2,
        height: h + map.pad * 2,
        preserveAspectRatio: 'none',
        result: 'lensMap',
      }),
      svgNode('feDisplacementMap', {
        in: 'SourceGraphic',
        in2: 'lensMap',
        scale: map.scale,
        xChannelSelector: 'R',
        yChannelSelector: 'G',
      }),
    )
    defs.append(filter)
    filters.add(filter)

    const chain = `url("#${id}") ${readChain(el)}`
    el.style.setProperty('backdrop-filter', chain)
    el.style.setProperty('-webkit-backdrop-filter', chain)
    el.dataset.pvOpticsOn = 'true'

    // 新滤镜就位后再回收旧滤镜，避免一帧无滤镜的闪烁
    const stale = seat.filter
    seat.filter = filter
    seat.width = w
    seat.height = h
    if (stale) setTimeout(() => {
      if (stale !== seat.filter) {
        stale.remove()
        filters.delete(stale)
      }
    }, 600)
    return true
  }

  function detach(el, seat) {
    seat.ro?.disconnect()
    if (seat.filter) {
      seat.filter.remove()
      filters.delete(seat.filter)
    }
    seats.delete(el)
    if (el.isConnected) {
      el.style.removeProperty('backdrop-filter')
      el.style.removeProperty('-webkit-backdrop-filter')
      delete el.dataset.pvOpticsOn
    }
  }

  function scheduleRebuild(el) {
    if (closed) return
    clearTimeout(discoverTimer)
    discoverTimer = setTimeout(() => {
      if (closed) return
      const seat = seats.get(el)
      if (seat && el.isConnected) apply(el, seat)
    }, 140)
  }

  function discover() {
    if (closed || !document.body) return
    for (const [el, seat] of seats) {
      if (!el.isConnected) detach(el, seat)
    }
    for (const el of document.querySelectorAll(SURFACE_SELECTOR)) {
      if (seats.has(el) || !el.isConnected) continue
      // 不嵌套：祖先已经是折射面时跳过，避免双重背景定根
      const parentSurface = el.parentElement && el.parentElement.closest(SURFACE_SELECTOR)
      if (parentSurface) continue
      const seat = { filter: null, ro: null, width: 0, height: 0 }
      seats.set(el, seat)
      if (window.ResizeObserver) {
        seat.ro = new ResizeObserver(() => {
          if (el.offsetWidth !== seat.width || el.offsetHeight !== seat.height) {
            scheduleRebuild(el)
          }
        })
        seat.ro.observe(el)
      }
      apply(el, seat)
    }
  }

  const queueDiscover = () => {
    clearTimeout(discoverTimer)
    discoverTimer = setTimeout(discover, 60)
  }

  const mutation = new MutationObserver(queueDiscover)
  mutation.observe(document.documentElement, { childList: true, subtree: true })

  const onResize = () => queueDiscover()
  window.addEventListener('resize', onResize)

  discover()

  return () => {
    closed = true
    clearTimeout(discoverTimer)
    mutation.disconnect()
    window.removeEventListener('resize', onResize)
    for (const [el, seat] of [...seats]) detach(el, seat)
    filters.clear()
    svg?.remove()
    svg = null
    defs = null
  }
}
