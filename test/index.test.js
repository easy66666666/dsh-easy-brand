import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { defaults, normalize, TOGGLE_KEYS, CARD_LIMITS } from '../lib/config.js'
import { iconAsset } from '../index.js'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

// 纯结构冒烟：不 import 服务端 index.js（它依赖宿主注入的 webServer 上下文），
// 只校验交付文件齐备、dsh bundle 契约正确、模块 id 与 patch 对齐。
test('包元信息正确', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  assert.equal(pkg.name, '@easy66666666/dsh-easy-brand')
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.main, 'index.js')
  assert.equal(pkg.repository.url, 'git+https://github.com/easy66666666/dsh-easy-brand.git')
  assert.equal(pkg.scripts.test, 'node --test')
  assert.equal(pkg.publishConfig.access, 'public')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.exports['./client'], './lib/client.js')
})

test('交付文件齐备', () => {
  const files = [
    'index.js', 'cordis.patch.yml', 'README.md', 'LICENSE',
    'lib/client.js', 'lib/config.js', 'locale/zh.json', 'locale/en.json',
    '.github/workflows/publish.yml',
  ]
  for (const f of files) {
    assert.ok(fs.existsSync(path.join(root, f)), `缺文件: ${f}`)
  }
})

test('模块挂载点与客户端 bundle id 一致', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  const patch = fs.readFileSync(path.join(root, 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /- id: dsh-easy-brand/)
  assert.ok(patch.includes(`name: '${pkg.name}'`))
  const entry = fs.readFileSync(path.join(root, 'index.js'), 'utf8')
  assert.match(entry, /export const name = 'dsh-easy-brand'/)
  assert.match(entry, /export const inject = \['webServer'\]/)
  const bundle = fs.readFileSync(path.join(root, 'lib', 'client.js'), 'utf8')
  assert.match(bundle, /window\.__ModuleLoader__\.load/)
  assert.ok(bundle.includes(`id: \`${pkg.name}\``))
})

test('locale 中英双语齐备', () => {
  for (const l of ['zh', 'en']) {
    const p = path.join(root, 'locale', `${l}.json`)
    const j = JSON.parse(fs.readFileSync(p, 'utf8'))
    assert.ok(j.meta && j.meta.title, `${l}.json 缺 meta.title`)
    assert.ok(j.meta.description, `${l}.json 缺 meta.description`)
  }
})

test('配置缺省与校验', () => {
  const d = defaults()
  assert.equal(d.version, 1)
  assert.deepEqual(Object.keys(d.toggles), TOGGLE_KEYS)
  assert.ok(TOGGLE_KEYS.every(k => d.toggles[k] === true))
  assert.equal(d.recommendations.hidden, true)
  assert.deepEqual(d.recommendations.cards, [])

  assert.throws(() => normalize({ toggles: { unknown: true } }), /未知开关/)
  assert.throws(() => normalize({ recommendations: { cards: [{ prompt: 'x' }] } }), /缺少标题/)
  assert.throws(() => normalize({ recommendations: { cards: [{ title: 't' }] } }), /缺少预填内容/)
  assert.throws(() => normalize({ recommendations: { cards: Array(CARD_LIMITS.max + 1).fill({ title: 't', prompt: 'p' }) } }), /最多/)

  const round = normalize({
    toggles: { favicon: false },
    recommendations: { hidden: false, heading: '自定义', cards: [{ title: '卡', description: '描述', prompt: '内容' }] },
  })
  assert.equal(round.toggles.favicon, false)
  assert.equal(round.toggles.manifest, true)
  assert.equal(round.recommendations.cards[0].prompt, '内容')
})

test('品牌身份字段默认 Easy 且可配置校验', () => {
  const d = defaults()
  assert.equal(d.brand.name, 'Easy')
  assert.equal(d.brand.markLetter, 'E')
  assert.equal(d.brand.faviconColor, '#3b82f6')
  assert.equal(d.brand.faviconDarkColor, '#60a5fa')
  assert.equal(d.brand.heroNickname, 'easy小可爱')

  const custom = normalize({
    brand: {
      name: 'Lavender', markLetter: 'l', faviconColor: '#a78bfa',
      faviconDarkColor: '#c4b5fd', heroNickname: 'lavender小可爱',
    },
  })
  assert.equal(custom.brand.name, 'Lavender')
  assert.equal(custom.brand.markLetter, 'L')
  assert.equal(custom.brand.faviconColor, '#a78bfa')
  assert.equal(custom.brand.heroNickname, 'lavender小可爱')

  // 非法输入回落默认，不抛错、不污染配置
  const bad = normalize({ brand: { name: '', markLetter: '?!', faviconColor: 'red', faviconDarkColor: 'javascript:1' } })
  assert.equal(bad.brand.name, 'Easy')
  assert.equal(bad.brand.markLetter, 'E')
  assert.equal(bad.brand.faviconColor, '#3b82f6')
  assert.equal(bad.brand.faviconDarkColor, '#60a5fa')
})

test('自定义图标与首页鲸鱼替换开关', () => {
  const png = 'data:image/png;base64,' + Buffer.from('fake-png').toString('base64')
  const svg = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>').toString('base64')
  const ok = normalize({ brand: { iconDataUrl: png }, toggles: { heroAnimation: false } })
  assert.equal(ok.brand.iconDataUrl, png)
  assert.equal(ok.toggles.heroAnimation, false)
  assert.deepEqual(iconAsset(ok.brand), { body: png, contentType: 'image/png' })

  const empty = normalize({})
  assert.equal(empty.brand.iconDataUrl, '')
  assert.equal(empty.toggles.heroAnimation, true)
  assert.equal(iconAsset(empty.brand).contentType, 'image/svg+xml')
  assert.match(iconAsset(empty.brand).body, /^<svg/)

  // SVG 原样分发，脚本/外链实体被拒
  assert.equal(normalize({ brand: { iconDataUrl: svg } }).brand.iconDataUrl, svg)
  assert.throws(() => normalize({ brand: { iconDataUrl: 'data:text/html;base64,PHNjcmlwdD4=' } }), /仅支持/)
  const evil = 'data:image/svg+xml;base64,' + Buffer.from('<svg><script>alert(1)</script></svg>').toString('base64')
  assert.throws(() => normalize({ brand: { iconDataUrl: evil } }), /不安全/)
})

test('运行时命名统一为 dsh-easy-brand', () => {
  for (const f of ['index.js', 'lib/client.js', 'lib/config.js', 'README.md', 'cordis.patch.yml']) {
    const s = fs.readFileSync(path.join(root, f), 'utf8')
    assert.doesNotMatch(s, /easy-brand-replace|easyBrandReplace/, `${f} 残留旧命名`)
  }
  const entry = fs.readFileSync(path.join(root, 'index.js'), 'utf8')
  assert.match(entry, /\/dsh-easy-brand\/api/)
  const cfg = fs.readFileSync(path.join(root, 'lib/config.js'), 'utf8')
  assert.match(cfg, /'dsh-easy-brand'/)
  assert.match(cfg, /DSH_EASY_BRAND_DIR/)
  const client = fs.readFileSync(path.join(root, 'lib/client.js'), 'utf8')
  assert.match(client, /\/dsh-easy-brand\/api\/config/)
  assert.match(client, /id: `dsh-easy-brand`/)
  assert.match(client, /key: `dsh-easy-brand`/)
})

// 客户端插槽双路接入冒烟：有 account 走 easy-settings.tab/page，无 account 降级到官方 settings.section。
function loadClientApply() {
  let factory
  const require = (name) => {
    if (name === 'react') return { useState: () => [null, () => {}], useEffect: () => {} }
    if (name === 'react/jsx-runtime') return { jsx: () => ({}), jsxs: () => ({}) }
    if (name === '@deepseek-ai/dsh-client-ui-primitives') return {}
    throw new Error(`unexpected require: ${name}`)
  }
  const sandbox = {
    window: { __ModuleLoader__: { load: (mod) => { factory = mod.factory } } },
    require, Symbol, Object, Array, String, Number, Math, RegExp, JSON, Error, Promise,
  }
  vm.runInNewContext(fs.readFileSync(path.join(root, 'lib', 'client.js'), 'utf8'), sandbox)
  return factory(require).apply
}

function mockSlotsCtx(initialDeclared) {
  const declared = new Set(initialDeclared)
  const listeners = new Set()
  const entries = []
  const fire = () => { for (const fn of [...listeners]) fn() }
  const slots = {
    specDynamic(name) { return declared.has(name) ? { kind: 'list' } : undefined },
    subscribeDeclaration(name, fn) { listeners.add(fn); return () => listeners.delete(fn) },
    inject(name, cb) {
      let off = null
      const sync = () => {
        if (declared.has(name) && !off) off = cb()
        else if (!declared.has(name) && off) { off(); off = null }
      }
      listeners.add(sync)
      sync()
      return () => { listeners.delete(sync); if (off) off() }
    },
    register(opts, comp) {
      const entry = { opts, comp }
      entries.push(entry)
      return () => { const i = entries.indexOf(entry); if (i >= 0) entries.splice(i, 1) }
    },
  }
  const ctx = {
    effect(fn) { return fn() || (() => {}) },
    locale: { register() {}, bind() { return (k) => k } },
    slots,
    uiWorkspace: {},
  }
  return {
    ctx, entries,
    setDeclared(name, on) { if (on) declared.add(name); else declared.delete(name); fire() },
  }
}

test('设置页双路插槽：无 account 降级到官方 settings.section', () => {
  const apply = loadClientApply()
  const { ctx, entries, setDeclared } = mockSlotsCtx(['settings.section'])

  apply(ctx)
  assert.ok(entries.some(e => e.opts.name === 'settings.section' && e.opts.id === 'dsh-easy-brand'))
  assert.equal(entries.filter(e => e.opts.name === 'easy-settings.tab').length, 0)

  // account 后加载：降级项撤掉，切到 account 设置中心
  setDeclared('easy-settings.tab', true)
  setDeclared('easy-settings.page', true)
  assert.equal(entries.filter(e => e.opts.name === 'settings.section' && e.opts.id === 'dsh-easy-brand').length, 0)
  assert.ok(entries.some(e => e.opts.name === 'easy-settings.tab' && e.opts.id === 'dsh-easy-brand'))
  assert.ok(entries.some(e => e.opts.name === 'easy-settings.page' && e.opts.key === 'dsh-easy-brand'))

  // account 卸载：自动回落到官方设置中心
  setDeclared('easy-settings.tab', false)
  setDeclared('easy-settings.page', false)
  assert.ok(entries.some(e => e.opts.name === 'settings.section' && e.opts.id === 'dsh-easy-brand'))
})

test('有 account 时不注册官方 settings.section 降级项', () => {
  const apply = loadClientApply()
  const { ctx, entries } = mockSlotsCtx(['settings.section', 'easy-settings.tab', 'easy-settings.page'])
  apply(ctx)
  assert.equal(entries.filter(e => e.opts.name === 'settings.section' && e.opts.id === 'dsh-easy-brand').length, 0)
  assert.ok(entries.some(e => e.opts.name === 'easy-settings.tab' && e.opts.id === 'dsh-easy-brand'))
  assert.ok(entries.some(e => e.opts.name === 'easy-settings.page' && e.opts.key === 'dsh-easy-brand'))
})

// 保存配置后动态重写 style 标签 + 提示重载：模拟 React hooks / DOM / fetch 走完一次「清除图标 → 保存」。
function walk(node, fn) {
  if (!node || typeof node !== 'object') return
  fn(node)
  const kids = node.props && node.props.children
  if (Array.isArray(kids)) kids.forEach(k => walk(k, fn))
  else if (kids) walk(kids, fn)
}

test('保存后即时更新 style 标签并提示重载', async () => {
  const png = 'data:image/png;base64,' + Buffer.from('fake-png').toString('base64')
  let serverCfg = normalize({ brand: { iconDataUrl: png } })
  let factory
  const states = []
  let cursor = 0
  let effectRan = false
  let reloads = 0
  const styleTags = []
  const document = {
    head: { appendChild(el) { styleTags.push(el) } },
    createElement() {
      return {
        textContent: '', attrs: {},
        setAttribute(k, v) { this.attrs[k] = v },
      }
    },
    querySelector(sel) {
      return sel === 'style[data-plugin-css="dsh-easy-brand/ui.css"]' ? (styleTags[0] || null) : null
    },
  }
  const window = {
    __ModuleLoader__: { load: (mod) => { factory = mod.factory } },
    location: { reload() { reloads++ } },
  }
  const element = (type, props) => ({ type, props })
  const require = (name) => {
    if (name === 'react') return {
      useState(init) { const i = cursor++; if (!(i in states)) states[i] = init; return [states[i], v => { states[i] = typeof v === 'function' ? v(states[i]) : v }] },
      useEffect(fn, deps) { if (!deps || deps.length || effectRan) return; effectRan = true; fn() },
    }
    if (name === 'react/jsx-runtime') return { jsx: element, jsxs: element }
    if (name === '@deepseek-ai/dsh-client-ui-primitives') return new Proxy({}, { get: (_, k) => String(k) })
    throw new Error(`unexpected require: ${name}`)
  }
  const fetch = async (url, opts) => {
    assert.equal(url, '/dsh-easy-brand/api/config')
    if (opts && opts.method === 'PUT') serverCfg = JSON.parse(opts.body)
    return { ok: true, json: async () => serverCfg }
  }
  window.__DSH_EASY_BRAND_CONFIG__ = serverCfg
  const mod = { exports: {} }
  new Function('window', 'document', 'fetch', 'require', 'module', 'exports',
    fs.readFileSync(path.join(root, 'lib', 'client.js'), 'utf8'))(
    window, document, fetch, require, mod, mod.exports)
  const client = factory(require)
  assert.equal(styleTags.length, 1)
  assert.match(styleTags[0].textContent, /\[data-home-whale\]\{display:none!important\}/)

  const { ctx, entries } = mockSlotsCtx(['settings.section'])
  client.apply(ctx)
  const section = entries.find(e => e.opts.name === 'settings.section' && e.opts.id === 'dsh-easy-brand')
  const render = () => { cursor = 0; return section.comp() }
  const tick = () => new Promise(r => setImmediate(r))
  render() // 首次渲染触发 useEffect → apiGet()
  await tick()
  let tree = render()
  let clearBtn, saveBtn
  walk(tree, n => {
    if (n.props && n.props.children === 'bIconClear') clearBtn = n
    if (n.props && n.props.children === 'save') saveBtn = n
  })
  assert.ok(clearBtn && saveBtn)
  clearBtn.props.onClick()
  await tick()
  tree = render()
  walk(tree, n => { if (n.props && n.props.children === 'save') saveBtn = n })
  await saveBtn.props.onClick()
  await tick()
  // 样式即时撤销隐藏官方鲸鱼，并隐去当前页残留的自定义图标
  assert.doesNotMatch(styleTags[0].textContent, /\[data-home-whale\]\{display:none!important\}/)
  assert.match(styleTags[0].textContent, /\.ebr-hero-icon\{display:none!important\}/)
  assert.equal(window.__DSH_EASY_BRAND_CONFIG__.brand.iconDataUrl, '')
  tree = render()
  let reloadBtn
  walk(tree, n => { if (n.props && n.props.children === 'reload') reloadBtn = n })
  assert.ok(reloadBtn)
  reloadBtn.props.onClick()
  assert.equal(reloads, 1)
})
