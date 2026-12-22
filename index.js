// dsh-easy-brand 服务端：品牌可见面定制台。
// 1) HTTP 路由席位顶掉静态品牌资产（favicon / PWA manifest）。webServer 分发顺序是
//    exact 表 → 最长前缀 → fallback 席位，dsh 的前端静态文件住在 fallback
//    （dsh-host-frontend-static），所以 exact 注册 /favicon.svg 等即可遮蔽，
//    不需要部署层动静态文件。席位随配置开关注销/重注册（关闭=官方静态位恢复）。
// 2) tapIndex（官方 HTML tap）：
//    a. 在 <head> 开头内联 window.__DSH_EASY_BRAND_CONFIG__（当前配置 JSON）——客户端
//       bundle 模块加载期**同步**读取，逐项开关首帧即生效，无异步 fetch 的品牌闪念；
//    b. tabTitle 开关开启时把 index.html 的 <title> 与 apple-mobile-web-app-title
//       换成 Easy，消灭首帧旧品牌闪念。运行期 React 动态写的 document.title 由
//       客户端观察器负责（同一开关门控）。
// 3) 配置读写 API：GET/PUT /dsh-easy-brand/api/config，仅管理员（身份服务校验；
//    身份服务缺席=单机自用，放行）。执法在服务端，UI 只是体验。
// 模型自我身份替换在 cordis.patch.yml（system-prompt 行），是部署配置，不在本台。
import { load, save, normalize, TOGGLE_KEYS, TOGGLE_LABELS, CARD_LIMITS } from './lib/config.js'

export const name = 'dsh-easy-brand'
export const inject = ['webServer']

// 软探测身份服务：按契约形状校验（有 rbac.userFrom 才算命中），
// 解析失败=null=不执法（单机自用口径）。
const rbacProbe = (async () => {
  for (const n of ['@easy66666666/dsh-easy-account', 'easy-rbac']) {
    try {
      const m = await import(n)
      if (m && m.rbac && typeof m.rbac.userFrom === 'function') return m.rbac
    } catch {}
  }
  return null
})()

// Easy 品牌标（favicon 用，静态资产允许固定色；内置媒体查询跟随系统深浅色）。
export const FAVICON_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">` +
  `<style>@media (prefers-color-scheme: dark){.bg{fill:#60a5fa}}</style>` +
  `<path class="bg" d="M8 0h16a8 8 0 0 1 8 8v16a8 8 0 0 1-8 8H8a8 8 0 0 1-8-8V8a8 8 0 0 1 8-8z" fill="#3b82f6"/>` +
  `<path d="M10 9h12v3.2h-8.8v2.2H20v3.2h-6.8v2.2H22V23H10Z" fill="#fff"/></svg>`

// PWA 清单：图标相对路径按清单自身 URL 解析（/manifest.webmanifest → /favicon.svg，
// 也已被上面的路由遮蔽），全程同源，可安装可离线。
export const MANIFEST_JSON = JSON.stringify({
  name: 'Easy',
  short_name: 'Easy',
  start_url: './',
  scope: './',
  display: 'standalone',
  background_color: '#ffffff',
  theme_color: '#ffffff',
  icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
})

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

function readBody(req, limit = 64 * 1024) {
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
      offs.push(ctx.webServer.register({ kind: 'exact', path: '/favicon.svg', auth: 'anonymous', handler: staticHandler(FAVICON_SVG, 'image/svg+xml') }))
      offs.push(ctx.webServer.register({ kind: 'exact', path: '/favicon-dark.svg', auth: 'anonymous', handler: staticHandler(FAVICON_SVG, 'image/svg+xml') }))
    }
    if (cfg.toggles.manifest) {
      offs.push(ctx.webServer.register({ kind: 'exact', path: '/manifest.webmanifest', auth: 'anonymous', handler: staticHandler(MANIFEST_JSON, 'application/manifest+json') }))
    }
  }

  ctx.effect(() => { sync(); return () => { for (const off of offs) { try { off() } catch (e) {} } } })

  ctx.effect(() => ctx.webServer.tapIndex(html => {
    let out = /<head>/i.test(html) ? html.replace(/<head>/i, `<head>` + inlineScript(cfg)) : inlineScript(cfg) + html
    if (cfg.toggles.tabTitle) out = out
      .replace(/<title>[^<]*<\/title>/, '<title>Easy</title>')
      .replace('content="DSH"', 'content="Easy"')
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
        const rbac = await rbacProbe
        if (rbac) {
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
