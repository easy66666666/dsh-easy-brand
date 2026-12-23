// dsh-easy-brand 客户端：品牌可见面定制台。
// 1) 遮蔽官方品牌位（侧栏标/名、首页 hero 标、页签标题、全局品牌文案）——每项由配置开关
//    门控，配置由服务端 tapIndex 内联 window.__DSH_EASY_BRAND_CONFIG__，模块加载期**同步**
//    读取（异步 fetch 会先闪出官方面孔）。配置缺席=全部开启（fail-open）。
// 2) 设置分区「品牌与界面定制」：管理员逐项开关 + 编辑自动化任务空态的自定义推荐卡片；
//    非管理员打开是提示页（执法在服务端 API：管理员校验，403）。
// 3) 自动化任务空态推荐区：官方 8 条内置模板按测试锚整块隐藏（开关）；自定义卡片渲染在
//    官方锚点原位，点击 ctx.uiWorkspace.startSession 预填 prompt 开新会话。
// 样式只走注入 <style> + 官方设计令牌，不硬编码颜色；品牌标单色 currentColor。
window.__ModuleLoader__.load({
  id: `@easy66666666/dsh-easy-brand`,
  factory: require => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: `Module` })
    var React = require(`react`)
    var jsx = require(`react/jsx-runtime`).jsx
    var jsxs = require(`react/jsx-runtime`).jsxs
    var P = require(`@deepseek-ai/dsh-client-ui-primitives`)
    var useState = React.useState
    var useEffect = React.useEffect

    // ---- 配置读取（模块加载期，一次）----
    var INJ = (typeof window !== `undefined` && window.__DSH_EASY_BRAND_CONFIG__) || {}
    var TG = INJ.toggles || {}
    function tog(k) { return TG[k] !== false } // 缺省=开启（历史行为）
    var BRAND = INJ.brand || {}
    function brandStr(k, fallback) { return typeof BRAND[k] === `string` && BRAND[k] ? BRAND[k] : fallback }
    var BRAND_NAME = brandStr(`name`, `Easy`)
    var MARK_LETTER = brandStr(`markLetter`, `E`).slice(0, 1).toUpperCase()
    var ICON_DATA_URL = brandStr(`iconDataUrl`, ``)
    var HERO_ANIMATION = tog(`heroAnimation`)
    var HERO_NICKNAME = brandStr(`heroNickname`, `easy小可爱`)
    var REC = INJ.recommendations || {}
    var REC_HIDDEN = REC.hidden !== false
    var REC_HEADING = typeof REC.heading === `string` && REC.heading ? REC.heading : `推荐任务`
    var REC_CARDS = (Array.isArray(REC.cards) ? REC.cards : []).filter(function (c) { return c && c.title && c.prompt })

    // 品牌标：有自定义图标就直接用 <img>（SVG/PNG 均可，不内联进 DOM，避免脚本执行）；
    // 否则圆角方块 + 镂空配置字母，颜色取 --ebr-mark-color（与 favicon 双色同步，随主题切换）。
    // 用 SVG mask 实现任意 A-Z / 0-9 单字符镂空；每个实例独立 mask id，避免多实例冲突。
    var markSeq = 0
    function BrandMark(props) {
      var size = (props && props.size) || 24
      if (ICON_DATA_URL) {
        return jsx(`img`, {
          src: ICON_DATA_URL, width: size, height: size,
          className: props && props.className,
          style: { objectFit: `contain`, borderRadius: `4px` },
          alt: ``, 'aria-hidden': `true`,
        })
      }
      var maskId = `ebr-mark-` + (++markSeq)
      return jsxs(`svg`, {
        width: size,
        height: size,
        viewBox: `0 0 32 32`,
        className: props && props.className,
        'aria-hidden': `true`,
        children: [
          jsxs(`defs`, { children: jsxs(`mask`, { id: maskId, children: [
            jsx(`rect`, { width: 32, height: 32, rx: 8, fill: `#fff` }),
            jsx(`text`, { x: 16, y: 23, textAnchor: `middle`, fontFamily: `system-ui,-apple-system,sans-serif`, fontSize: 18, fontWeight: 700, fill: `#000`, children: MARK_LETTER }),
          ] }) }),
          jsx(`rect`, { width: 32, height: 32, mask: `url(#` + maskId + `)`, fill: `var(--ebr-mark-color, currentColor)` }),
        ],
      })
    }

    // 品牌名：继承容器字体，只换文字（官方 SidebarBrandNameOwnerProps 为空对象）。
    function BrandName() {
      return jsx(`span`, { children: BRAND_NAME })
    }

    // 首页鲸鱼动画替换：hoc 槽位必须原样渲染 children，不破坏首页布局。
    function HeroIconFrame(props) {
      if (!ICON_DATA_URL || !HERO_ANIMATION || !props.hero) return props.children
      return jsxs(`div`, { className: `ebr-hero-frame`, style: { display: `contents` }, children: [
        jsx(`img`, { className: `ebr-hero-icon`, src: ICON_DATA_URL, alt: ``, 'aria-hidden': `true` }),
        props.children,
      ] })
    }

    // single 槽：同 priority 重复注册直接抛异常；数值最低的渲染。
    // 官方品牌插件 dsh-client-ui-brand-official 以默认 priority 0 注册
    // sidebar.brand.mark/name。本包统一以 `priority: -1` 注册，数值最低者渲染。
    var BRAND_PRIORITY = -1

    // ---- 品牌词替换规则（渲染层，纯字符串函数，冒烟直接测 patchString）----
    // 模型名后缀豁免表：DeepSeek 后面（可隔空格/连字符/下划线）出现这些样式的，
    // 视为模型/接口名（DeepSeek-V3.2、DeepSeek R1、DeepSeek Chat、DeepSeek API …），不动。
    var MODEL_SUFFIX = /^[ \t\u00a0_-]*(V\d|R\d|M\d|G\d|Chat|Coder|Reasoner|Reasoning|Base|API|Api|api)/
    function patchString(s) {
      if (s.indexOf(`DeepSeek`) < 0) return s
      // 完整品牌名整体换成配置品牌名（避免拆开后 "<name> Harness" 残留）
      s = s.replace(/DeepSeek[ \t\u00a0]+Harness/g, BRAND_NAME)
      if (s.indexOf(`DeepSeek`) < 0) return s
      var out = ``, last = 0
      for (var i = s.indexOf(`DeepSeek`); i !== -1; i = s.indexOf(`DeepSeek`, i + 8)) {
        var prev = i > 0 ? s.charAt(i - 1) : ``
        if (/[-_.A-Za-z0-9]/.test(prev)) continue // deepseek-chat、XDeepSeek 之类不算品牌写法
        if (MODEL_SUFFIX.test(s.slice(i + 8, i + 24))) continue // 模型名/接口名保留
        out += s.slice(last, i) + BRAND_NAME
        last = i + 8
      }
      return last === 0 ? s : out + s.slice(last)
    }

    // 触碰范围：可见文本 + 常见可读属性；豁免容器（输入区/代码/表单控件/消息流）。
    var ATTRS = [`title`, `aria-label`, `aria-description`, `alt`, `placeholder`]
    var HARD = `code,pre,input,textarea,select,option,script,style,noscript,template`
    var REGION = `[data-conversation-region]`
    // 会话首页 hero（"探索未至之境 / 预览版"）虽挂在 chat 区内，但它是品牌面不是
    // 消息内容——按官方 CSS module 类名锚定放行（hash 前缀 + 局部名，锚点失配则
    // 补丁自然失效，fail-soft）。
    var HERO = `[class*=_headline],[class*=_previewBadge]`
    // hero 标题 8 语官方文案 → 统一换成产品昵称（徽标"预览版"不动）。
    var HERO_TEXT = [
      [`探索未至之境`, HERO_NICKNAME], [`Into the Unknown`, HERO_NICKNAME],
      [`未知への挑戦`, HERO_NICKNAME], [`Hacia lo desconocido`, HERO_NICKNAME],
      [`Dans l'inconnu`, HERO_NICKNAME], [`Ins Unbekannte`, HERO_NICKNAME],
      [`В неизвестность`, HERO_NICKNAME], [`Para o desconhecido`, HERO_NICKNAME],
    ]
    // zone：这个元素按哪种口径改。'brand'=全部品牌规则；'hero'=额外映射+品牌规则；
    // null=不碰（chat/composer 消息区与输入区、硬豁免容器）。
    function zone(el) {
      if (!el || !el.closest) return null
      if (el.closest(HARD)) return null
      if (el.closest(HERO)) return `hero`
      return el.closest(REGION) ? null : `brand`
    }
    function patchValue(v, z) {
      if (z === `hero`)
        for (var i = 0; i < HERO_TEXT.length; i++)
          if (v.indexOf(HERO_TEXT[i][0]) >= 0) v = v.split(HERO_TEXT[i][0]).join(HERO_TEXT[i][1])
      return v.indexOf(`DeepSeek`) >= 0 ? patchString(v) : v
    }
    function patchText(node, z) {
      var v = node.nodeValue
      if (v && (z === `hero` || v.indexOf(`DeepSeek`) >= 0)) {
        var n = patchValue(v, z)
        if (n !== v) node.nodeValue = n
      }
    }
    function patchEl(el, z) {
      for (var k = 0; k < ATTRS.length; k++) {
        if (!el.getAttribute) continue
        var v = el.getAttribute(ATTRS[k])
        if (v) {
          var n = patchValue(v, z)
          if (n !== v) el.setAttribute(ATTRS[k], n)
        }
      }
    }
    function patchSubtree(node) {
      if (!node) return
      if (node.nodeType === 3) {
        var zt = zone(node.parentElement)
        if (zt) patchText(node, zt)
        return
      }
      if (node.nodeType !== 1 || !node.closest) return
      if (node.closest(HARD)) return
      var z = zone(node)
      // chat/composer 区内部默认整棵跳过（消息流不逐节点白走）；仅当子树里可能
      // 住着 hero 锚点时才继续下钻（浏览器原生 querySelectorAll，成本可忽略）。
      if (!z && node.closest(REGION) && !(node.querySelectorAll && node.querySelectorAll(HERO).length)) return
      if (z) patchEl(node, z)
      for (var c = node.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) { var zc = zone(node); if (zc) patchText(c, zc) }
        else if (c.nodeType === 1) patchSubtree(c)
      }
    }

    // ---- 样式补丁（按配置生成；模块加载时注入，保存后由 syncStyle 即时更新）----
    // 自动化任务空态的推荐卡片（官方 dsh-client-ui-schedule 内置 8 条模板：天气、
    // 锻炼计划之类，与产品定位无关）：TaskManagerPage 不声明子插槽、官方 locale
    // 注册禁止第三方覆盖，注册表层面无路可走，退到渲染层。锚点用官方编译产物自带
    // 的测试锚 data-testid="schedule-recommendations"（官方自己的测试依赖，比 CSS
    // module 哈希类名稳定）；!important 压过同权重规则，不赌注入顺序；官方撤锚则
    // 补丁自然失效（fail-soft）。"新建任务"引导与任务列表本体不受影响。
    function buildCss(cfg) {
      var tg = (cfg && cfg.toggles) || {}
      var br = (cfg && cfg.brand) || {}
      var rc = (cfg && cfg.recommendations) || {}
      var isOn = function (k) { return tg[k] !== false }
      var str = function (k, fb) { return typeof br[k] === `string` && br[k] ? br[k] : fb }
      var heroIcon = !!(str(`iconDataUrl`, ``) && isOn(`heroAnimation`))
      return [
      // 品牌色：字母标与 favicon 共用同一套浅/深色，随系统主题切换。
      `:root{--ebr-mark-color:${str(`faviconColor`, `#3b82f6`)}}`,
      `@media (prefers-color-scheme: dark){:root{--ebr-mark-color:${str(`faviconDarkColor`, `#60a5fa`)}}}`,
      // 首页鲸鱼替换：仅当开了开关且配置了自定义图标时生效。
      ...(heroIcon ? [
        `[data-home-whale]{display:none!important}`,
        `.ebr-hero-icon{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;z-index:-1;pointer-events:none;opacity:.22;animation:ebr-hero-float 4.2s ease-in-out infinite}`,
        `@keyframes ebr-hero-float{0%,100%{transform:translateY(0) scale(.92)}45%{transform:translateY(-24px) scale(1.02)}70%{transform:translateY(-6px) scale(.98)}}`,
        `@media (prefers-reduced-motion: reduce){.ebr-hero-icon{animation:none}}`,
      ] : [
        // 运行时清除图标/关闭动画时，当前页面残留的 HeroIconFrame 图片立即隐藏，
        // 官方鲸鱼随 display:none 撤销而恢复（不必等刷新）。
        `.ebr-hero-icon{display:none!important}`,
      ]),
      rc.hidden !== false ? `[data-testid="schedule-recommendations"]{display:none!important}` : ``,
      // 自定义推荐卡片区（宿主锚点旁的自家区块）：全部走官方设计令牌。
      `.ebr-crec{max-width:720px;margin:16px 8px 8px;display:flex;flex-direction:column;gap:10px}`,
      `.ebr-crec-heading{font-size:13px;font-weight:600;color:var(--dsw-alias-label-secondary);margin:0}`,
      `.ebr-crec-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}`,
      `.ebr-crec-card{text-align:left;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg,12px);background:transparent;color:var(--dsw-alias-label-primary);padding:12px 14px;display:flex;flex-direction:column;gap:4px;cursor:pointer;font:inherit}`,
      `.ebr-crec-card:hover{background:var(--dsw-alias-bg-raised-secondary,transparent)}`,
      `.ebr-crec-title{font-size:13px;font-weight:600}`,
      `.ebr-crec-desc{font-size:12px;color:var(--dsw-alias-label-tertiary);line-height:18px}`,
      // 设置分区版式。
      `.ebr-section{max-width:820px;color:var(--dsw-alias-label-primary);flex-direction:column;gap:14px;display:flex;padding-bottom:8px}`,
      `.ebr-heading{font-size:18px;font-weight:600;margin:0}`,
      `.ebr-intro{color:var(--dsw-alias-label-tertiary);margin:0;font-size:13px;line-height:20px}`,
      `.ebr-row{border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg,12px);padding:12px 14px;flex-direction:column;gap:6px;display:flex}`,
      `.ebr-rowhead{align-items:center;gap:8px;display:flex}`,
      `.ebr-label{font-size:13px;font-weight:600;flex:1 1 auto}`,
      `.ebr-hint{color:var(--dsw-alias-label-tertiary);margin:0;font-size:12px;line-height:18px}`,
      `.ebr-card{border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,8px);padding:10px 12px;flex-direction:column;gap:6px;display:flex}`,
      `.ebr-grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}`,
      `.ebr-field{display:flex;flex-direction:column;gap:4px}`,
      `.ebr-field-label{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}`,
      `.ebr-color{display:flex;gap:6px;align-items:center}`,
      `.ebr-color-pick{width:34px;height:30px;padding:2px;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm,6px);background:transparent;cursor:pointer;flex:0 0 auto}`,
      `.ebr-color > *:last-child{flex:1 1 auto;min-width:0}`,
      `.ebr-iconrow{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:4px}`,
      `.ebr-icon-preview{width:32px;height:32px;object-fit:contain;border:.5px solid var(--dsw-alias-border-l2);border-radius:6px;background:var(--dsw-alias-bg-raised-secondary,transparent)}`,
      `.ebr-icon-btn{display:inline-flex;align-items:center;padding:5px 10px;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm,6px);font-size:12px;font-weight:600;cursor:pointer;color:var(--dsw-alias-label-primary)}`,
      `.ebr-icon-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}`,
      `.ebr-prompt{width:100%;resize:vertical;min-height:54px;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-primary);padding:6px 8px;font:inherit;font-size:12px}`,
      `.ebr-prompt::placeholder{color:var(--dsw-alias-label-tertiary)}`,
      `.ebr-acts{display:flex;gap:8px;align-items:center}`,
      `.ebr-empty{color:var(--dsw-alias-label-tertiary);margin:0;font-size:13px}`,
      `.ebr-errline{color:var(--dsw-alias-state-error-primary);margin:0;font-size:13px}`,
      `.ebr-okline{color:var(--dsw-alias-state-success-primary);margin:0;font-size:13px}`,
      ].filter(Boolean).join(`\n`)
    }
    // 同步内联配置 + 样式表：保存后立刻刷新当前页面的 CSS 型补丁
    // （品牌色、官网鲸鱼显隐、官方推荐区隐藏），其余品牌槽位/文案仍需刷新页面。
    function syncStyle(cfg) {
      if (typeof window !== `undefined`) window.__DSH_EASY_BRAND_CONFIG__ = cfg
      if (typeof document === `undefined`) return
      var tag = document.querySelector(`style[data-plugin-css="dsh-easy-brand/ui.css"]`)
      if (!tag) {
        tag = document.createElement(`style`)
        tag.setAttribute(`data-plugin-css`, `dsh-easy-brand/ui.css`)
        document.head.appendChild(tag)
      }
      tag.textContent = buildCss(cfg)
    }
    syncStyle(INJ)

    // ---- 设置分区数据面孔（宿主 API，仅管理员可达内容）----
    async function apiGet() {
      var r = await fetch(`/dsh-easy-brand/api/config`, { credentials: `same-origin` })
      var d = await r.json().catch(function () { return {} })
      if (!r.ok) throw new Error(d.error || `请求失败（` + r.status + `）`)
      return d
    }
    async function apiPut(cfg) {
      var r = await fetch(`/dsh-easy-brand/api/config`, {
        method: `PUT`, credentials: `same-origin`,
        headers: { 'content-type': `application/json` },
        body: JSON.stringify(cfg),
      })
      var d = await r.json().catch(function () { return {} })
      if (!r.ok) throw new Error(d.error || `请求失败（` + r.status + `）`)
      return d
    }
    function cloneCfg(c) {
      return {
        toggles: Object.assign({}, c.toggles),
        brand: {
          name: (c.brand && c.brand.name) || `Easy`,
          markLetter: (c.brand && c.brand.markLetter) || `E`,
          faviconColor: (c.brand && c.brand.faviconColor) || `#3b82f6`,
          faviconDarkColor: (c.brand && c.brand.faviconDarkColor) || `#60a5fa`,
          iconDataUrl: (c.brand && c.brand.iconDataUrl) || ``,
          heroNickname: (c.brand && c.brand.heroNickname) || `easy小可爱`,
        },
        recommendations: {
          hidden: !!c.recommendations.hidden,
          heading: c.recommendations.heading || ``,
          cards: (c.recommendations.cards || []).map(function (k) {
            return { title: k.title || ``, description: k.description || ``, prompt: k.prompt || `` }
          }),
        },
      }
    }

    // 颜色字段：原生取色器（点色块弹出系统拾色器/小笔）+ 可手输的 hex 文本框，
    // 两者双向同步；取色器只接受 6 位 hex，输入非法值时色块回落到 fallback 显示。
    function ColorField(props) {
      var pick = /^#[0-9a-fA-F]{6}$/.test(props.value || ``) ? props.value : (props.fallback || `#3b82f6`)
      return jsxs(`div`, { className: `ebr-color`, children: [
        jsx(`input`, {
          type: `color`, className: `ebr-color-pick`, value: pick,
          'aria-label': props.label + `（取色器）`, disabled: props.disabled,
          onChange: function (e) { props.onChange(e.target.value) },
        }),
        jsx(P.Input, {
          'aria-label': props.label, value: props.value, maxLength: 9, disabled: props.disabled,
          onChange: function (e) { props.onChange(e.target.value) },
        }),
      ] })
    }

    function ToggleRow(props) {
      // 官方 Switch 是 role=switch 按钮：onClick 里调 onChange(!checked)——参数直接是
      // 新值布尔（编译产物核实），不是事件对象；Checkbox 才是原生 input 事件语义。
      return jsxs(`div`, { className: `ebr-row`, children: [
        jsxs(`div`, { className: `ebr-rowhead`, children: [
          jsx(`span`, { className: `ebr-label`, children: props.label }),
          jsx(P.Switch, {
            label: props.value ? `开` : `关`, checked: !!props.value, disabled: props.disabled,
            onChange: function (next) { props.onChange(!!next) },
          }),
        ] }),
        props.hint ? jsx(`p`, { className: `ebr-hint`, children: props.hint }) : null,
      ] })
    }

    function Section(props) {
      var t = props.t
      var st = useState(null), data = st[0], setData = st[1]
      var fm = useState(null), form = fm[0], setForm = fm[1]
      var er = useState(``), err = er[0], setErr = er[1]
      var bz = useState(false), busy = bz[0], setBusy = bz[1]
      var sv = useState(``), saved = sv[0], setSaved = sv[1]
      useEffect(function () {
        apiGet().then(function (d) { setData(d); setForm(cloneCfg(d)) })
          .catch(function (e) { setErr(String(e && e.message || e)) })
      }, [])
      // 403 是预期路径：普通用户看得见入口但看不到内容，不渲染成故障
      if (err) return jsxs(`div`, { className: `ebr-section`, children: [
        jsx(`h1`, { className: `ebr-heading`, children: t(`nav`) }),
        jsx(`p`, { className: `ebr-empty`, children: err.indexOf(`管理员`) >= 0 ? t(`adminOnly`) : err }),
      ] })
      if (!data || !form) return jsxs(`div`, { className: `ebr-section`, children: [
        jsx(`h1`, { className: `ebr-heading`, children: t(`nav`) }),
        jsx(`p`, { className: `ebr-empty`, children: t(`loading`) }),
      ] })
      function patchToggle(k, v) {
        setForm(Object.assign({}, form, { toggles: Object.assign({}, form.toggles, (function () { var o = {}; o[k] = v; return o })()) }))
        setSaved(``)
      }
      function patchBrand(field, v) {
        setForm(Object.assign({}, form, { brand: Object.assign({}, form.brand, (function () { var o = {}; o[field] = v; return o })()) }))
        setSaved(``)
      }
      function onPickIcon(e) {
        var f = e.target.files && e.target.files[0]
        e.target.value = ``
        if (!f) return
        var type = f.type || (/\.svg$/i.test(f.name) ? `image/svg+xml` : ``)
        if (!/^image\/(svg\+xml|png|jpeg|webp)$/.test(type)) { setErr(t(`iconType`)); return }
        if (f.size > 96 * 1024) { setErr(t(`iconTooBig`)); return }
        var reader = new FileReader()
        reader.onload = function () { setErr(``); patchBrand(`iconDataUrl`, String(reader.result || ``)) }
        reader.onerror = function () { setErr(t(`iconReadFail`)) }
        reader.readAsDataURL(f)
      }
      function patchRec(field, v) {
        setForm(Object.assign({}, form, { recommendations: Object.assign({}, form.recommendations, (function () { var o = {}; o[field] = v; return o })()) }))
        setSaved(``)
      }
      function patchCard(i, field, v) {
        var cards = form.recommendations.cards.slice()
        cards[i] = Object.assign({}, cards[i]); cards[i][field] = v
        patchRec(`cards`, cards)
      }
      function save() {
        setBusy(true); setErr(``); setSaved(``)
        apiPut(form).then(function (d) {
          syncStyle(d)
          setData(d); setForm(cloneCfg(d)); setSaved(t(`saved`))
        })
          .catch(function (e) { setErr(String(e && e.message || e)) })
          .finally(function () { setBusy(false) })
      }
      function reloadPage() {
        if (typeof window !== `undefined` && window.location && typeof window.location.reload === `function`) {
          window.location.reload()
        }
      }
      var cards = form.recommendations.cards
      var dirty = JSON.stringify(form) !== JSON.stringify({
        toggles: data.toggles,
        brand: cloneCfg(data).brand,
        recommendations: { hidden: data.recommendations.hidden, heading: data.recommendations.heading || ``, cards: (data.recommendations.cards || []).map(function (k) { return { title: k.title || ``, description: k.description || ``, prompt: k.prompt || `` } }) },
      })
      return jsxs(`div`, { className: `ebr-section`, children: [
        jsxs(`header`, { children: [
          jsx(`h1`, { className: `ebr-heading`, children: t(`nav`) }, `h`),
          jsx(`p`, { className: `ebr-intro`, children: t(`sectionIntro`) }, `i`),
        ] }),
        jsx(`div`, { className: `ebr-hint`, children: t(`personaHint`) }),
        jsxs(`div`, { className: `ebr-row`, children: [
          jsx(`div`, { className: `ebr-rowhead`, children: jsx(`span`, { className: `ebr-label`, children: t(`brandHeading`) }) }),
          jsx(`p`, { className: `ebr-hint`, children: t(`brandHint`) }),
          jsxs(`div`, { className: `ebr-grid2`, children: [
            jsxs(`label`, { className: `ebr-field`, children: [
              jsx(`span`, { className: `ebr-field-label`, children: t(`bName`) }),
              jsx(P.Input, { 'aria-label': t(`bName`), value: form.brand.name, maxLength: 40, disabled: busy, onChange: function (e) { patchBrand(`name`, e.target.value) } }),
            ] }),
            jsxs(`label`, { className: `ebr-field`, children: [
              jsx(`span`, { className: `ebr-field-label`, children: t(`bMarkLetter`) }),
              jsx(P.Input, { 'aria-label': t(`bMarkLetter`), value: form.brand.markLetter, maxLength: 1, disabled: busy, onChange: function (e) { patchBrand(`markLetter`, e.target.value) } }),
            ] }),
            jsxs(`label`, { className: `ebr-field`, children: [
              jsx(`span`, { className: `ebr-field-label`, children: t(`bFaviconColor`) }),
              jsx(ColorField, { label: t(`bFaviconColor`), fallback: `#3b82f6`, value: form.brand.faviconColor, disabled: busy, onChange: function (v) { patchBrand(`faviconColor`, v) } }),
            ] }),
            jsxs(`label`, { className: `ebr-field`, children: [
              jsx(`span`, { className: `ebr-field-label`, children: t(`bFaviconDarkColor`) }),
              jsx(ColorField, { label: t(`bFaviconDarkColor`), fallback: `#60a5fa`, value: form.brand.faviconDarkColor, disabled: busy, onChange: function (v) { patchBrand(`faviconDarkColor`, v) } }),
            ] }),
            jsxs(`label`, { className: `ebr-field`, children: [
              jsx(`span`, { className: `ebr-field-label`, children: t(`bHeroNickname`) }),
              jsx(P.Input, { 'aria-label': t(`bHeroNickname`), value: form.brand.heroNickname, maxLength: 40, disabled: busy, onChange: function (e) { patchBrand(`heroNickname`, e.target.value) } }),
            ] }),
          ] }),
          jsxs(`div`, { className: `ebr-iconrow`, children: [
            form.brand.iconDataUrl
              ? jsx(`img`, { className: `ebr-icon-preview`, src: form.brand.iconDataUrl, alt: `` })
              : null,
            jsxs(`label`, { className: `ebr-icon-btn`, children: [
              jsx(`span`, { children: form.brand.iconDataUrl ? t(`bIconReplace`) : t(`bIconUpload`) }),
              jsx(`input`, {
                type: `file`, accept: `.svg,.png,.jpg,.jpeg,.webp,image/svg+xml,image/png,image/jpeg,image/webp`,
                disabled: busy, onChange: onPickIcon, style: { display: `none` },
              }),
            ] }),
            form.brand.iconDataUrl
              ? jsx(P.Button, { variant: `ghost`, size: `sm`, disabled: busy, onClick: function () { patchBrand(`iconDataUrl`, ``) }, children: t(`bIconClear`) })
              : null,
            jsx(`span`, { className: `ebr-hint`, children: t(`bIconHint`) }),
          ] }),
        ] }),
        jsx(ToggleRow, { key: `sidebarMark`, label: t(`t_sidebarMark`), hint: t(`h_sidebarMark`), value: form.toggles.sidebarMark, disabled: busy, onChange: function (v) { patchToggle(`sidebarMark`, v) } }),
        jsx(ToggleRow, { key: `sidebarName`, label: t(`t_sidebarName`), hint: t(`h_sidebarName`), value: form.toggles.sidebarName, disabled: busy, onChange: function (v) { patchToggle(`sidebarName`, v) } }),
        jsx(ToggleRow, { key: `heroMark`, label: t(`t_heroMark`), hint: t(`h_heroMark`), value: form.toggles.heroMark, disabled: busy, onChange: function (v) { patchToggle(`heroMark`, v) } }),
        jsx(ToggleRow, { key: `heroAnimation`, label: t(`t_heroAnimation`), hint: t(`h_heroAnimation`), value: form.toggles.heroAnimation, disabled: busy, onChange: function (v) { patchToggle(`heroAnimation`, v) } }),
        jsx(ToggleRow, { key: `tabTitle`, label: t(`t_tabTitle`), hint: t(`h_tabTitle`), value: form.toggles.tabTitle, disabled: busy, onChange: function (v) { patchToggle(`tabTitle`, v) } }),
        jsx(ToggleRow, { key: `brandText`, label: t(`t_brandText`), hint: t(`h_brandText`), value: form.toggles.brandText, disabled: busy, onChange: function (v) { patchToggle(`brandText`, v) } }),
        jsx(ToggleRow, { key: `favicon`, label: t(`t_favicon`), hint: t(`h_favicon`), value: form.toggles.favicon, disabled: busy, onChange: function (v) { patchToggle(`favicon`, v) } }),
        jsx(ToggleRow, { key: `manifest`, label: t(`t_manifest`), hint: t(`h_manifest`), value: form.toggles.manifest, disabled: busy, onChange: function (v) { patchToggle(`manifest`, v) } }),
        jsxs(`div`, { className: `ebr-row`, children: [
          jsx(`div`, { className: `ebr-rowhead`, children: jsx(`span`, { className: `ebr-label`, children: t(`recHeading`) }) }),
          jsx(`p`, { className: `ebr-hint`, children: t(`recHint`) }),
          jsx(P.Switch, {
            label: form.recommendations.hidden ? t(`recHideOn`) : t(`recHideOff`),
            checked: !!form.recommendations.hidden, disabled: busy,
            onChange: function (next) { patchRec(`hidden`, !!next) },
          }),
          jsxs(`div`, { className: `ebr-acts`, children: [
            jsx(`span`, { className: `ebr-label`, children: t(`recTitleCol`) }),
            jsx(P.Input, {
              "aria-label": t(`recTitleCol`), value: form.recommendations.heading, disabled: busy,
              onChange: function (e) { patchRec(`heading`, e.target.value) },
            }),
          ] }),
          cards.length === 0 ? jsx(`p`, { className: `ebr-empty`, children: t(`recEmpty`) }) : null,
          cards.map(function (c, i) {
            return jsxs(`div`, { className: `ebr-card`, children: [
              jsxs(`label`, { className: `ebr-field`, children: [
                jsx(`span`, { className: `ebr-field-label`, children: t(`cardTitle`) }),
                jsx(P.Input, { "aria-label": t(`cardTitle`), placeholder: t(`cardTitlePh`), value: c.title, maxLength: 60, disabled: busy, onChange: function (e) { patchCard(i, `title`, e.target.value) } }, `t`),
              ] }, `ft`),
              jsxs(`label`, { className: `ebr-field`, children: [
                jsx(`span`, { className: `ebr-field-label`, children: t(`cardDesc`) }),
                jsx(P.Input, { "aria-label": t(`cardDesc`), placeholder: t(`cardDescPh`), value: c.description, maxLength: 200, disabled: busy, onChange: function (e) { patchCard(i, `description`, e.target.value) } }, `d`),
              ] }, `fd`),
              jsxs(`label`, { className: `ebr-field`, children: [
                jsx(`span`, { className: `ebr-field-label`, children: t(`cardPrompt`) }),
                jsx(`textarea`, { className: `ebr-prompt`, "aria-label": t(`cardPrompt`), placeholder: t(`cardPromptPh`), value: c.prompt, rows: 3, disabled: busy, onChange: function (e) { patchCard(i, `prompt`, e.target.value) } }, `p`),
              ] }, `fp`),
              jsx(`div`, { className: `ebr-acts`, children: jsx(P.Button, { variant: `ghost`, size: `sm`, disabled: busy, onClick: function () { patchRec(`cards`, cards.filter(function (_, j) { return j !== i })) }, children: t(`removeCard`) }) }),
            ] }, i)
          }),
          jsx(`div`, { className: `ebr-acts`, children: jsx(P.Button, {
            variant: `outline`, size: `sm`, disabled: busy || cards.length >= 12,
            onClick: function () { patchRec(`cards`, cards.concat([{ title: ``, description: ``, prompt: `` }])) },
            children: t(`addCard`),
          }) }),
        ] }),
        jsxs(`div`, { className: `ebr-acts`, children: [
          jsx(P.Button, { variant: `primary`, size: `sm`, disabled: busy || !dirty, onClick: save, children: busy ? t(`saving`) : t(`save`) }),
          err ? jsx(`p`, { className: `ebr-errline`, children: err }, `e`) : null,
          saved && !err ? jsxs(`p`, { className: `ebr-okline`, children: [
            saved,
            jsx(P.Button, { variant: `ghost`, size: `sm`, disabled: busy, onClick: reloadPage, children: t(`reload`) }),
          ] }, `s`) : null,
        ] }),
      ] })
    }

    var zh = {
      nav: `品牌与界面定制`,
      description: `品牌可见面替换的逐项开关与自动化任务推荐区内容定制（仅管理员）`,
      sectionIntro: `逐项开关本插件的品牌补丁：关闭即恢复官方面孔。客户端补丁（品牌标/名、页签标题、界面文案）保存后刷新页面生效；页签图标与 manifest 保存即时生效。`,
      loading: `加载中…`,
      adminOnly: `此页仅管理员可管理。`,
      personaHint: `模型自我身份（系统提示词人设）采用品牌中立的通用表述，由部署配置管理（cordis.patch.yml 的 system-prompt 行），不随本页品牌名变化。`,
      brandHeading: `品牌身份`,
      brandHint: `品牌名用于侧栏、页签标题、PWA 安装名与界面品牌词替换；品牌色同时作用于字母标与 favicon（点色块用取色器选色，也可输入 #RGB / #RRGGBB），随系统深浅模式切换。上传自定义图标后，侧栏/hero 标、favicon 与首页动画一并替换为该图标；留空则使用字母标。客户端补丁保存后刷新页面生效，图标与 manifest 即时生效。`,
      bName: `品牌名`, bMarkLetter: `Logo 字母`, bFaviconColor: `品牌色（浅色模式）`, bFaviconDarkColor: `品牌色（深色模式）`, bHeroNickname: `首页 Hero 昵称`,
      bIconUpload: `上传自定义图标`, bIconReplace: `更换图标`, bIconClear: `清除图标`,
      bIconHint: `SVG / PNG / JPEG / WebP，≤96KB；留空用字母标`,
      iconType: `图标仅支持 SVG / PNG / JPEG / WebP`,
      iconTooBig: `图标文件不能超过 96KB`, iconReadFail: `读取图标失败`,
      t_sidebarMark: `侧栏品牌标`, h_sidebarMark: `侧边栏顶部 logo（官方鱼标 → 品牌标，字母由下方字段配置）`,
      t_sidebarName: `侧栏品牌名`, h_sidebarName: `侧边栏标题文字（跟随上方「品牌名」字段）`,
      t_heroMark: `会话首页品牌标`, h_heroMark: `新会话首页 hero 区域的品牌图形`,
      t_heroAnimation: `首页品牌图标动画`, h_heroAnimation: `开启且上传了自定义图标后，用该图标的浮动动画替换官方鲸鱼；关闭则保留官方鲸鱼`,
      t_tabTitle: `浏览器页签标题`, h_tabTitle: `index.html 源头与运行期动态覆写`,
      t_brandText: `界面品牌文案`, h_brandText: `全局文本观察器：官方语言包与代码字面量里的品牌词（含 hero 标题昵称）。消息流与输入区不碰`,
      t_favicon: `页签图标（favicon）`, h_favicon: `遮蔽官方静态图标（明/暗），保存即时生效`,
      t_manifest: `PWA manifest`, h_manifest: `安装名与图标，保存即时生效`,
      recHeading: `自动化任务空态推荐区`,
      recHint: `官方内置 8 条推荐模板（天气、锻炼计划等）整块隐藏（锚：官方测试锚，官方撤锚则补丁自然失效）。自定义卡片显示在同一位置，点击开新会话并预填对应内容。`,
      recHideOn: `隐藏官方`, recHideOff: `显示官方`,
      recTitleCol: `自定义区块标题`,
      recEmpty: `还没有自定义卡片。`,
      cardTitle: `卡片标题`, cardDesc: `一句话描述`, cardPrompt: `点击预填的内容`,
      cardTitlePh: `如：机器巡检`, cardDescPh: `如：一键查看远程机器健康状态`, cardPromptPh: `点击卡片后预填到新会话的任务内容`,
      addCard: `添加卡片`, removeCard: `删除`,
      save: `保存`, saving: `保存中…`, reload: `立即刷新`,
      saved: `已保存。品牌色、鲸鱼显隐与推荐区隐藏已即时更新；品牌标/名、页签标题与界面文案请刷新页面生效。`,
    }
    var en = {
      nav: `Brand & UI Customization`,
      description: `Per-item switches for brand surface patches and schedule empty-state recommendations (admins only)`,
      sectionIntro: `Toggle each brand patch individually; switching one off restores the official look. Client patches take effect after reload; favicon and manifest apply immediately.`,
      loading: `Loading…`,
      adminOnly: `Admins only.`,
      personaHint: `Model self-identity (system prompt persona) uses a brand-neutral generic wording managed by deployment config (the system-prompt line in cordis.patch.yml); it does not follow the brand name set here.`,
      brandHeading: `Brand identity`,
      brandHint: `Brand name drives sidebar, tab title, PWA install name and UI brand-word replacement; brand colors apply to both the letter mark and favicon (click the swatch to pick a color or type #RGB / #RRGGBB), following light/dark mode. With a custom icon uploaded, the sidebar/hero mark, favicon and home animation all use it; clear it to fall back to the letter mark. Client patches take effect after reload; favicon and manifest apply immediately.`,
      bName: `Brand name`, bMarkLetter: `Logo letter`, bFaviconColor: `Brand color (light)`, bFaviconDarkColor: `Brand color (dark)`, bHeroNickname: `Home hero nickname`,
      bIconUpload: `Upload custom icon`, bIconReplace: `Replace icon`, bIconClear: `Clear icon`,
      bIconHint: `SVG / PNG / JPEG / WebP, ≤96KB; empty uses the letter mark`,
      iconType: `Only SVG / PNG / JPEG / WebP icons are supported`,
      iconTooBig: `Icon must be ≤96KB`, iconReadFail: `Failed to read icon`,
      t_sidebarMark: `Sidebar brand mark`, h_sidebarMark: `Sidebar logo (official fish → brand mark, letter configured below)`,
      t_sidebarName: `Sidebar brand name`, h_sidebarName: `Sidebar title text (follows the "Brand name" field above)`,
      t_heroMark: `Home hero brand mark`, h_heroMark: `Brand glyph in the new-session hero`,
      t_heroAnimation: `Home brand icon animation`, h_heroAnimation: `When enabled with a custom icon, replaces the official whale with a floating icon animation; off keeps the official whale`,
      t_tabTitle: `Browser tab title`, h_tabTitle: `index.html source plus runtime override`,
      t_brandText: `UI brand wording`, h_brandText: `Global text observer for brand wording in official locales and code literals. Message streams and composer are untouched`,
      t_favicon: `Favicon`, h_favicon: `Shadows the official static icons (light/dark), applies immediately`,
      t_manifest: `PWA manifest`, h_manifest: `Install name and icon, applies immediately`,
      recHeading: `Schedule empty-state recommendations`,
      recHint: `Hides the 8 built-in official templates (weather, workout, …) via the official test anchor. Custom cards render in the same slot; clicking opens a new session with the prompt prefilled.`,
      recHideOn: `Hide official`, recHideOff: `Show official`,
      recTitleCol: `Custom block heading`,
      recEmpty: `No custom cards yet.`,
      cardTitle: `Card title`, cardDesc: `One-line description`, cardPrompt: `Prefilled prompt`,
      cardTitlePh: `e.g. Machine health check`, cardDescPh: `e.g. One-click remote machine status`, cardPromptPh: `Prompt prefilled into a new session when the card is clicked`,
      addCard: `Add card`, removeCard: `Remove`,
      save: `Save`, saving: `Saving…`, reload: `Reload now`,
      saved: `Saved. Brand colors, whale visibility and official recommendations updated immediately; reload for brand mark/name, tab title and UI wording.`,
    }

    // 自动化任务空态：自定义推荐卡片区渲染在官方锚点原位（官方块被 CSS 隐藏时，
    // 我们的块就是可见的那块）。生命周期跟随官方锚点：官方挂载（=列表为空）时插入，
    // 卸载（=已有任务）时移除；MutationObserver childList 批量回调里做幂等对账，
    // 自家插入再触发回调时不做任何 DOM 改动，不成环。
    var ANCHOR = `[data-testid="schedule-recommendations"]`
    function buildRecBlock(ctx) {
      var wrap = document.createElement(`div`)
      wrap.setAttribute(`data-dsh-easy-brand`, `custom-recommendations`)
      wrap.className = `ebr-crec`
      var h = document.createElement(`h2`)
      h.className = `ebr-crec-heading`
      h.textContent = REC_HEADING
      wrap.appendChild(h)
      var grid = document.createElement(`div`)
      grid.className = `ebr-crec-grid`
      REC_CARDS.forEach(function (c) {
        var b = document.createElement(`button`)
        b.type = `button`
        b.className = `ebr-crec-card`
        var ti = document.createElement(`span`)
        ti.className = `ebr-crec-title`
        ti.textContent = String(c.title || ``)
        b.appendChild(ti)
        if (c.description) {
          var d = document.createElement(`span`)
          d.className = `ebr-crec-desc`
          d.textContent = String(c.description)
          b.appendChild(d)
        }
        b.addEventListener(`click`, function () {
          try { ctx.uiWorkspace.startSession(undefined, { prompt: String(c.prompt || ``), whenDraftExists: `append` }) } catch (e) {}
        })
        grid.appendChild(b)
      })
      wrap.appendChild(grid)
      return wrap
    }

    function apply(ctx) {
      if (tog(`sidebarMark`))
        ctx.slots.inject(`sidebar.brand.mark`, () =>
          ctx.slots.register({ name: `sidebar.brand.mark`, priority: BRAND_PRIORITY }, BrandMark))
      if (tog(`sidebarName`))
        ctx.slots.inject(`sidebar.brand.name`, () =>
          ctx.slots.register({ name: `sidebar.brand.name`, priority: BRAND_PRIORITY }, BrandName))
      if (tog(`heroMark`))
        ctx.slots.inject(`conversation.hero.brand.mark`, () =>
          ctx.slots.register({ name: `conversation.hero.brand.mark`, priority: BRAND_PRIORITY }, BrandMark))
      if (ICON_DATA_URL && HERO_ANIMATION)
        ctx.slots.inject(`conversation.hero.frame`, () =>
          ctx.slots.register({ name: `conversation.hero.frame`, id: `ebr-hero-icon`, priority: BRAND_PRIORITY }, HeroIconFrame))
      // 页签标题：index.html 静态写死，且 dsh-client-ui-layout 用 useEffect 持续覆写
      // （无会话=硬编码 productTitle "DeepSeek Harness"；有会话="会话标题 — productTitle"），
      // 无 slot 无配置可走。这里用 MutationObserver 持续改写：命中旧品牌名才改，
      // 改写后不再命中，不会成环；卸载只断观察器（标题归 React 所有，不代为还原）。
      if (tog(`tabTitle`)) ctx.effect(function () {
        if (typeof document === `undefined` || typeof MutationObserver === `undefined`) return
        var BAD = `DeepSeek Harness`
        function patch() {
          if (document.title.indexOf(BAD) >= 0) document.title = document.title.split(BAD).join(BRAND_NAME)
        }
        patch()
        var mo = new MutationObserver(patch)
        mo.observe(document.head, { childList: true, subtree: true, characterData: true })
        return function () { mo.disconnect() }
      })
      // ---- 全局品牌文案补丁（界面可见文本面）----
      // 官方语言包文案打进各官方 bundle、个别提示语是代码字面量，且官方 locale 注册 API
      // 禁止第三方覆盖已注册字典——所以退到渲染层：DOM 文本观察器，凡渲染出来的品牌词
      // 就地替换。豁免规则见 patchSubtree/zone 注释。防环：回调内先 disconnect。
      if (tog(`brandText`)) ctx.effect(function () {
        if (typeof document === `undefined` || typeof MutationObserver === `undefined`) return
        var root = document.documentElement
        var OBS = { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS }
        var mo = new MutationObserver(function (muts) {
          mo.disconnect()
          for (var i = 0; i < muts.length; i++) {
            var m = muts[i]
            if (m.type === `childList`) {
              for (var j = 0; j < m.addedNodes.length; j++) patchSubtree(m.addedNodes[j])
            } else if (m.type === `characterData`) {
              var zc = zone(m.target.parentElement)
              if (zc) patchText(m.target, zc)
            } else if (m.type === `attributes`) {
              var za = zone(m.target)
              if (za) patchEl(m.target, za)
            }
          }
          mo.takeRecords()
          mo.observe(root, OBS)
        })
        patchSubtree(root)
        mo.observe(root, OBS)
        return function () { mo.disconnect() }
      })
      // 自定义推荐卡片区（配置有卡片才挂；生命周期跟随官方锚点）
      if (REC_CARDS.length > 0 && typeof document !== `undefined` && typeof MutationObserver !== `undefined`) ctx.effect(function () {
        var ours = null
        function syncDom() {
          var anchor = document.querySelector(ANCHOR)
          if (anchor && anchor.parentNode) {
            if (ours && ours.parentNode !== anchor.parentNode) { ours.remove(); ours = null }
            if (!ours) { ours = buildRecBlock(ctx); anchor.parentNode.insertBefore(ours, anchor.nextSibling) }
          } else if (ours) {
            ours.remove(); ours = null
          }
        }
        syncDom()
        var mo = new MutationObserver(syncDom)
        mo.observe(document.documentElement, { childList: true, subtree: true })
        return function () {
          mo.disconnect()
          if (ours) { ours.remove(); ours = null }
        }
      })
      // 设置分区：始终注册（内容按身份分派）：管理员拿到编辑台，普通用户拿到提示页
      // （执法在服务端 API，导航行删不掉是官方注册表边界）。
      ctx.effect(function () { ctx.locale.register(`dshEasyBrand`, { zh: zh, en: en }) })
      var t = ctx.locale.bind(`dshEasyBrand`)
      // 设置页双路接入：
      // 1) 有 dsh-easy-account 时进它的设置中心（easy-settings.tab / easy-settings.page，
      //    由 account 在 sidebar.footer.action 下声明 children）；
      // 2) 无 account 时降级到 DSH 官方设置中心的 settings.section（由官方
      //    dsh-client-ui-settings-general 常驻声明的 list 槽），复用同一个 Section。
      // 用 subscribeDeclaration 监听 account 槽位声明变化，两路互斥，且兼容任意加载顺序。
      ctx.effect(function () {
        ctx.slots.inject(`easy-settings.tab`, function () {
          return ctx.slots.register({ name: `easy-settings.tab`, id: `dsh-easy-brand`, order: 60 },
            function (p) { return p.Tab({ id: `dsh-easy-brand`, label: t(`nav`) }) })
        })
        ctx.slots.inject(`easy-settings.page`, function () {
          return ctx.slots.register({ name: `easy-settings.page`, key: `dsh-easy-brand` },
            function () { return Section({ t: t }) })
        })
        var fallbackOff = null
        function hasAccountHub() {
          return !!(typeof ctx.slots.specDynamic === `function`
            ? ctx.slots.specDynamic(`easy-settings.tab`)
            : (typeof ctx.slots.spec === `function` && ctx.slots.spec(`easy-settings.tab`)))
        }
        function syncFallback() {
          if (hasAccountHub()) {
            if (fallbackOff) { fallbackOff(); fallbackOff = null }
          } else if (!fallbackOff) {
            fallbackOff = ctx.slots.inject(`settings.section`, function () {
              return ctx.slots.register({
                name: `settings.section`, id: `dsh-easy-brand`, order: 60,
                label: function () { return t(`nav`) }, locale: `dshEasyBrand`,
              }, function () { return Section({ t: t }) })
            })
          }
        }
        var offDecl = typeof ctx.slots.subscribeDeclaration === `function`
          ? ctx.slots.subscribeDeclaration(`easy-settings.tab`, syncFallback)
          : function () {}
        syncFallback()
        return function () {
          offDecl()
          if (fallbackOff) { fallbackOff(); fallbackOff = null }
        }
      })
    }

    exports.apply = apply
    exports.inject = [`slots`, `locale`, `uiWorkspace`]
    exports._test = { patchString: patchString, zone: zone } // 冒烟用，运行时不依赖
    return module.exports
  },
})
