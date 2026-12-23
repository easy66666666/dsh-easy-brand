// dsh-easy-brand 服务端：品牌可见面定制台。
// 1) HTTP 路由席位顶掉静态品牌资产（favicon / PWA manifest）。webServer 分发顺序是
//    exact 表 → 最长前缀 → fallback 席位，dsh 的前端静态文件住在 fallback
//    （dsh-host-frontend-static），所以 exact 注册 /favicon.svg 等即可遮蔽，
//    不需要部署层动静态文件。席位随配置开关注销/重注册（关闭=官方静态位恢复）。
// 2) tapIndex（官方 HTML tap）：
//    a. 在 <head> 开头内联 window.__DSH_EASY_BRAND_CONFIG__（当前配置 JSON）——客户端
//       bundle 模块加载期**同步**读取，逐项开关首帧即生效，无异步 fetch 的品牌闪念；
//    b. tabTitle 开关开启时把 index.html 的 <title> 与 apple-mobile-web-app-title
//       换成配置中的品牌名（默认 Easy），消灭首帧旧品牌闪念。运行期 React 动态写的
//       document.title 由客户端观察器负责（同一开关门控）。
// 3) 配置读写 API：GET/PUT /dsh-easy-brand/api/config，仅管理员（身份服务校验；
//    身份服务缺席=单机自用，放行）。执法在服务端，UI 只是体验。
// 模型自我身份替换在 cordis.patch.yml（system-prompt 行），是部署配置，不在本台。
import { load, save, normalize, TOGGLE_KEYS, TOGGLE_LABELS, CARD_LIMITS } from './lib/config.js'

export const name = 'dsh-easy-brand'
export const inject = ['webServer']

// 品牌标（favicon 用，静态资产允许固定色；内置媒体查询跟随系统深浅色）。
// 字母与双色均来自配置（默认 E / #3b82f6 / #60a5fa），用 SVG mask 镂空以支持任意单字符；
// markLetter 已由 normalize 限定为单个 A-Z / 0-9，无需额外转义。
export function faviconSvg(brand) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">` +
    `<style>@media (prefers-color-scheme: dark){.bg{fill:${brand.faviconDarkColor}}}</style>` +
    `<mask id="ebr-fav"><rect width="32" height="32" rx="8" fill="#fff"/>` +
    `<text x="16" y="23" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="18" font-weight="700" fill="#000">${brand.markLetter}</text></mask>` +
    `<rect class="bg" width="32" height="32" mask="url(#ebr-fav)" fill="${brand.faviconColor}"/></svg>`
}

// 图标资产：设置过自定义图标就原样分发（data URL 自带 MIME），否则用字母标 SVG。
export function iconAsset(brand) {
  const url = brand.iconDataUrl || ''
  const m = /^data:(image\/[a-z0-9+.-]+);base64,/.exec(url)
  if (m) return { body: url, contentType: m[1] }
  return { body: faviconSvg(brand), contentType: 'image/svg+xml' }
}

// PWA 清单：图标相对路径按清单自身 URL 解析（/manifest.webmanifest → /favicon.svg，
// 也已被上面的路由遮蔽），全程同源，可安装可离线。安装名来自品牌配置。
export function manifestJson(brand) {
  return JSON.stringify({
    name: brand.name,
    short_name: brand.name,
    start_url: './',
    scope: './',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: [{ src: 'favicon.svg', sizes: 'any', type: iconAsset(brand).contentType, purpose: 'any' }],
  })
}

function htmlEscape(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}

function staticHandler(body, contentType) {
  const buf = Buffer.from(body)
  return (req, res) => {
    res.writeHead(200, {
      'content-type': contentType,
      'content-length': buf.length,
      'cache-control': 'public, max-age=3600',
    })
    res.end(req.method === 'HEAD' ? undefined : buf)
  }
}

function json(res, code, obj) {
  const buf = Buffer.from(JSON.stringify(obj))
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'content-length': buf.length })
  res.end(buf)
}

function readBody(req, limit = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', c => {
      size += c.length
      if (size > limit) { reject(new Error('请求体过大')); req.destroy(); return }
      chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

// 内联下发脚本：< 转义为 \u003c，防卡片文案里的 </script> 提前闭合标签。
function inlineScript(cfg) {
  return `<script>window.__DSH_EASY_BRAND_CONFIG__=${JSON.stringify(cfg).replace(/</g, '\\u003c')}</script>`
}

export function apply(ctx) {
  // ctx.effect(fn)：立即执行 fn，fn 返回的函数作为卸载 disposer。
  let cfg = load()
  let offs = []

  // 席位与配置同步：favicon/manifest 按开关注册/注销；重复调用先释放旧席位。
  function sync() {
    for (const off of offs) { try { off() } catch (e) {} }
    offs = []
    // 图标与 manifest 属公开静态资产：dsh >=0.2.3-alpha 起路由默认准入要求机器票，登录页
    // （未持票客户端）也要取到它们。旧宿主忽略 auth 字段。
    if (cfg.toggles.favicon) {
      const asset = iconAsset(cfg.brand)
      const handler = staticHandler(asset.body, asset.contentType)
      offs.push(ctx.webServer.register({ kind: 'exact', path: '/favicon.svg', auth: 'anonymous', handler }))
      offs.push(ctx.webServer.register({ kind: 'exact', path: '/favicon-dark.svg', auth: 'anonymous', handler }))
    }
    if (cfg.toggles.manifest) {
      offs.push(ctx.webServer.register({ kind: 'exact', path: '/manifest.webmanifest', auth: 'anonymous', handler: staticHandler(manifestJson(cfg.brand), 'application/manifest+json') }))
    }
  }

  ctx.effect(() => { sync(); return () => { for (const off of offs) { try { off() } catch (e) {} } } })

  ctx.effect(() => ctx.webServer.tapIndex(html => {
    let out = /<head>/i.test(html) ? html.replace(/<head>/i, `<head>` + inlineScript(cfg)) : inlineScript(cfg) + html
    if (cfg.toggles.tabTitle) {
      const name = htmlEscape(cfg.brand.name)
      out = out
        .replace(/<title>[^<]*<\/title>/, `<title>${name}</title>`)
        .replace('content="DSH"', `content="${name}"`)
    }
    return out
  }))

  // 配置 API：auth:'anonymous' 绕开机器票准入（由身份服务自行执法）。
  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: '/dsh-easy-brand/api',
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        const path = new URL(req.url, 'http://x').pathname
        if (!path.startsWith('/dsh-easy-brand/api/config')) return json(res, 404, { error: 'not found' })
        // 从 cordis 总线软取身份服务；无 dsh-easy-account 则不执法（单机自用口径）。
        const rbac = ctx.get('dsh-easy-account', false)
        if (rbac && typeof rbac.userFrom === 'function') {
          const user = rbac.userFrom(req)
          if (!user) return json(res, 401, { error: '未登录' })
          if (!rbac.isAdmin(user)) return json(res, 403, { error: '需要管理员' })
        }
        if (req.method === 'GET') return json(res, 200, cfg)
        if (req.method === 'PUT') {
          const next = normalize(JSON.parse(await readBody(req)))
          cfg = save(next)
          sync()
          return json(res, 200, cfg)
        }
        return json(res, 405, { error: 'method not allowed' })
      } catch (e) {
        json(res, 400, { error: String((e && e.message) || e) })
      }
    },
  }))
}

export const _test = { TOGGLE_KEYS, TOGGLE_LABELS, CARD_LIMITS }
