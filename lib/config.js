// dsh-easy-brand 配置存储（服务端）：JSON 文件落盘 <DSH_HOME>/dsh-easy-brand/config.json
// （DSH_EASY_BRAND_DIR 可改目录；无 DSH_HOME 时回落 ~/.dsh/dsh-easy-brand）。
// 每项补丁一个开关 + 品牌身份字段 + 自动化任务空态推荐区的自定义内容。
// 缺省值为全部开启、品牌为 Easy（E 标 / 蓝色）、推荐区隐藏、无自定义卡片；
// 配置文件缺失/损坏一律回落缺省（fail-safe）。
// 配置在三个消费点现读：HTTP API（读写）、tapIndex（内联下发给客户端，客户端模块加载期
// 同步读取，避免异步 fetch 造成的品牌闪念）、服务端路由（favicon/manifest 席位随开关注销）。
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const DIR = process.env.DSH_EASY_BRAND_DIR
  || (process.env.DSH_HOME ? path.join(process.env.DSH_HOME, 'dsh-easy-brand')
    : path.join(os.homedir(), '.dsh', 'dsh-easy-brand'))
const FILE = path.join(DIR, 'config.json')

// 开关清单（键 → 中文名，API 校验与设置页都以此为准）：
//  - sidebarMark/sidebarName/heroMark：客户端 single 槽遮蔽（priority=-1 影子注册）
//  - tabTitle：页签标题（服务端 tapIndex 的 <title> 替换 + 客户端运行期观察器，一体开关）
//  - brandText：客户端全局品牌文案观察器（含 hero 标题文案映射）
//  - favicon/manifest：服务端 exact 路由席位（关闭即注销席位，官方静态位恢复可见）
export const TOGGLE_KEYS = ['sidebarMark', 'sidebarName', 'heroMark', 'heroAnimation', 'tabTitle', 'brandText', 'favicon', 'manifest']
export const TOGGLE_LABELS = {
  sidebarMark: '侧栏品牌标',
  sidebarName: '侧栏品牌名',
  heroMark: '会话首页 hero 品牌标',
  heroAnimation: '用品牌图标替换首页鲸鱼动画',
  tabTitle: '浏览器页签标题',
  brandText: '界面品牌文案（全局文本观察器）',
  favicon: '页签图标（favicon）',
  manifest: 'PWA manifest（安装名/图标）',
}

// 品牌身份字段（全部可在设置页编辑，默认 Easy）：
//  - name：侧栏名 / 页签标题 / PWA 安装名 / 全局品牌词替换目标
//  - markLetter：侧栏与 hero 品牌标、favicon 中的镂空单字符（A-Z / 0-9）
//  - faviconColor / faviconDarkColor：品牌色（浅色 / 深色模式），同时作用于字母标与 favicon
//  - iconDataUrl：自定义图标（SVG/PNG/JPEG/WebP 的 base64 data URL，留空用字母标）
//  - heroNickname：会话首页 hero 标题的替换文案
export const BRAND_LIMITS = { name: 40, heroNickname: 40, iconDataUrl: 160 * 1024, iconRaw: 96 * 1024 }
export const BRAND_DEFAULTS = {
  name: 'Easy',
  markLetter: 'E',
  faviconColor: '#3b82f6',
  faviconDarkColor: '#60a5fa',
  iconDataUrl: '',
  heroNickname: 'easy小可爱',
}

// 自定义推荐卡片上限与字段长度（服务端唯一口径，客户端不做二次放宽）
export const CARD_LIMITS = { max: 12, title: 60, description: 200, prompt: 4000 }

export function defaults() {
  const toggles = {}
  for (const k of TOGGLE_KEYS) toggles[k] = true
  return {
    version: 1,
    toggles,
    brand: { ...BRAND_DEFAULTS },
    recommendations: { hidden: true, heading: '推荐任务', cards: [] },
  }
}

function bool(v, fallback) { return typeof v === 'boolean' ? v : fallback }
function str(v, max) {
  if (v == null) return ''
  const s = String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim()
  return s.slice(0, max)
}
function color(v, fallback) {
  const s = str(v, 9)
  return /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(s) ? s : fallback
}
function letter(v, fallback) {
  const s = str(v, 2).slice(0, 1).toUpperCase()
  return /^[A-Z0-9]$/.test(s) ? s : fallback
}
const ICON_RE = /^data:image\/(svg\+xml|png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/
function iconDataUrl(v, fallback) {
  const s = typeof v === 'string' ? v.trim() : ''
  if (!s) return fallback
  if (s.length > BRAND_LIMITS.iconDataUrl) throw new Error('图标过大（base64 上限 160KB）')
  const m = ICON_RE.exec(s)
  if (!m) throw new Error('图标仅支持 SVG / PNG / JPEG / WebP 的 data URL')
  let raw
  try { raw = Buffer.from(m[2], 'base64').toString('utf8') } catch { throw new Error('图标数据损坏') }
  if (raw.length > BRAND_LIMITS.iconRaw) throw new Error('图标原始文件不能超过 96KB')
  // 仅 <img src> 使用，不内联进 DOM；再挡一遍脚本/外链实体，避免通过 favicon 独立打开时执行。
  if (m[1] === 'svg+xml' && /<script|on[a-z]+\s*=|javascript:|<foreignObject|<!ENTITY/i.test(raw)) {
    throw new Error('SVG 图标包含不安全的脚本或外部实体')
  }
  return s
}

// normalize：任意输入 → 规范配置；字段非法即抛错（API 层转 400），布尔宽松回落默认值。
// 卡片：title 必填；prompt 必填（卡片的全部意义就是预填这段文字，空 prompt 的卡片是摆设）。
export function normalize(input) {
  if (!input || typeof input !== 'object') throw new Error('配置必须是 JSON 对象')
  const d = defaults()
  const src = input
  const togglesIn = src.toggles && typeof src.toggles === 'object' ? src.toggles : {}
  for (const k of Object.keys(togglesIn)) {
    if (!TOGGLE_KEYS.includes(k)) throw new Error(`未知开关：${k}`)
  }
  const toggles = {}
  for (const k of TOGGLE_KEYS) toggles[k] = bool(togglesIn[k], d.toggles[k])

  const brandIn = src.brand && typeof src.brand === 'object' ? src.brand : {}
  const brand = {
    name: str(brandIn.name, BRAND_LIMITS.name) || d.brand.name,
    markLetter: letter(brandIn.markLetter, d.brand.markLetter),
    faviconColor: color(brandIn.faviconColor, d.brand.faviconColor),
    faviconDarkColor: color(brandIn.faviconDarkColor, d.brand.faviconDarkColor),
    iconDataUrl: iconDataUrl(brandIn.iconDataUrl, d.brand.iconDataUrl),
    heroNickname: str(brandIn.heroNickname, BRAND_LIMITS.heroNickname) || d.brand.heroNickname,
  }

  const recIn = src.recommendations && typeof src.recommendations === 'object' ? src.recommendations : {}
  const rawCards = Array.isArray(recIn.cards) ? recIn.cards : []
  if (rawCards.length > CARD_LIMITS.max) throw new Error(`推荐卡片最多 ${CARD_LIMITS.max} 条`)
  const cards = rawCards.map((c, i) => {
    if (!c || typeof c !== 'object') throw new Error(`第 ${i + 1} 张卡片格式不对`)
    const title = str(c.title, CARD_LIMITS.title)
    if (!title) throw new Error(`第 ${i + 1} 张卡片缺少标题`)
    const prompt = str(c.prompt, CARD_LIMITS.prompt)
    if (!prompt) throw new Error(`第 ${i + 1} 张卡片缺少预填内容`)
    return { title, description: str(c.description, CARD_LIMITS.description), prompt }
  })
  return {
    version: 1,
    toggles,
    brand,
    recommendations: {
      hidden: bool(recIn.hidden, d.recommendations.hidden),
      heading: str(recIn.heading, 60) || d.recommendations.heading,
      cards,
    },
  }
}

export function load() {
  try {
    return normalize(JSON.parse(fs.readFileSync(FILE, 'utf8')))
  } catch {
    return defaults()
  }
}

// save：先写临时文件再原子替换（进程崩溃不留半截 JSON）
export function save(cfg) {
  const normalized = normalize(cfg)
  fs.mkdirSync(DIR, { recursive: true })
  const tmp = FILE + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(normalized, null, 2))
  fs.renameSync(tmp, FILE)
  return normalized
}
