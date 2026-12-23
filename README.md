# @easy66666666/dsh-easy-brand

dsh 品牌与界面定制插件：把品牌可见面默认统一为 Easy（可在设置页自定义品牌名、Logo 字母、favicon 颜色与 Hero 昵称），并在设置页提供逐项开关与自动化任务空态推荐区定制。配置读写仅限管理员，执法在服务端 API。

- npm：`https://www.npmjs.com/package/@easy66666666/dsh-easy-brand`
- 仓库：`https://github.com/easy66666666/dsh-easy-brand`
- cordis 插件 id：`dsh-easy-brand`

## 功能一览

| 品牌面 | 实现方式 |
|---|---|
| 模型自我身份（系统提示词人设） | bundle patch：`system-prompt` 设 `includeHarnessIdentity: false` + `personaPrefix` |
| 侧栏品牌标与品牌名 | client 槽位遮蔽 `sidebar.brand.mark` / `sidebar.brand.name`（`priority: -1`） |
| 会话首页 hero 品牌标 | client 槽位遮蔽 `conversation.hero.brand.mark` |
| 浏览器页签标题 | 服务端 `tapIndex` 在 index.html 源头替换 + client `MutationObserver` 持续改写 |
| 页签图标（favicon） | `webServer.register` exact 路由 `/favicon.svg`、`/favicon-dark.svg` |
| PWA manifest | exact 路由 `/manifest.webmanifest`，同源图标路径 |
| 界面品牌文案 | client 全局 DOM 文本观察器就地替换品牌词；消息流、代码、表单控件豁免 |
| 自动化任务空态推荐区 | 开关式隐藏官方模板，同位置渲染自定义卡片（最多 12 张，点击开新会话并预填） |
| 首启欢迎弹窗 | bundle patch：`ui-settings-general.welcomeNoticeVersion` 置为官方判定值 |

界面品牌文案观察器只处理可见文本及 `title` / `aria-label` / `aria-description` / `alt` / `placeholder` 属性：

- 小写 `deepseek`（模型 id / provider id / 配置值）大小写敏感，天然不命中；
- `DeepSeek` 后跟模型名样式后缀（V3/R1/Chat/Coder/API 等）不替换；
- `[data-conversation-region]`（消息流与输入区）整棵豁免，`code` / `pre` 不碰，表单控件 `value` 不是文本节点；
- `DeepSeek Harness` 先整体替换为配置品牌名（默认 `Easy`），避免残留 `Easy Harness`；
- 回调内先 `disconnect`、处理完 `takeRecords()` 再 `observe`，避免循环；
- hero 标题按官方 CSS module 类名 `[class*=_headline]` / `[class*=_previewBadge]` 锚定放行，替换为产品昵称，徽标保留；官方改版导致锚点失配时自然失效（fail-soft）。

页签标题由 `dsh-client-ui-layout` 在运行期用 `useEffect` 写入 `document.title`，无槽位无配置，因此采用服务端源头替换 + 客户端观察器双层方案：首帧即生效，运行期覆写时仅替换含旧品牌名的部分，不构成循环。

favicon 与 manifest 走 `webServer` 的 exact 路由，分发顺序为 exact 表 → 最长前缀 → fallback，因此可遮蔽前端静态位，无需改动部署层。

## 设置分区与配置

设置页提供「品牌与界面定制」分区：管理员可编辑品牌身份字段、逐项开关补丁、编辑空态推荐卡片；普通用户打开显示提示页。

- **双路插槽（不依赖 account）**：装有 `dsh-easy-account` 时接入它的设置中心（`easy-settings.tab` + `easy-settings.page`）；未安装 account 时自动降级到 DSH 官方设置中心 `settings.section`（id `dsh-easy-brand`、order 60），复用同一套编辑台。两路通过 `subscribeDeclaration('easy-settings.tab')` 互斥切换，兼容任意加载顺序。

- **权限**：`GET/PUT /dsh-easy-brand/api/config`，由身份服务校验管理员身份，非管理员 403；身份服务缺席时按单机自用放行。
- **存储**：`<DSH_HOME>/dsh-easy-brand/config.json`（无 `DSH_HOME` 时回落 `~/.dsh/dsh-easy-brand/config.json`；`DSH_EASY_BRAND_DIR` 可覆盖），写入走临时文件 + 原子替换；文件缺失或损坏时回落缺省配置（全开、品牌为 Easy、推荐区隐藏、无自定义卡片）。
- **品牌身份字段**（`brand`，全部可编辑，默认 Easy）：

  | 字段 | 默认 | 用途 | 校验 |
  |---|---|---|---|
  | `name` | `Easy` | 侧栏品牌名、页签标题、PWA 安装名、全局品牌词替换目标 | ≤40 字，非空 |
  | `markLetter` | `E` | 侧栏/hero 品牌标与 favicon 的镂空字符 | 单个 `A-Z` / `0-9` |
  | `faviconColor` | `#3b82f6` | 品牌色（浅色模式），同时作用于字母标与 favicon | `#RGB` / `#RRGGBB` |
  | `faviconDarkColor` | `#60a5fa` | 品牌色（深色模式），同时作用于字母标与 favicon | `#RGB` / `#RRGGBB` |
  | `iconDataUrl` | `''` | 自定义图标（侧栏/hero 标、favicon 与首页动画共用），留空用字母标 | SVG/PNG/JPEG/WebP 的 base64 data URL，原始 ≤96KB，SVG 禁脚本/外链实体 |
  | `heroNickname` | `easy小可爱` | 会话首页 hero 标题替换文案 | ≤40 字，非空 |

  品牌标与 favicon 用 SVG mask 镂空 `markLetter`，因此任意单字符都生效；颜色通过 `--ebr-mark-color` 与系统深浅色联动，不再只改 favicon。设置自定义图标后，客户端以 `<img src>` 渲染（不内联 SVG 进 DOM），服务端 `/favicon.svg` 按图标自身 MIME 分发，manifest 图标同步更新。服务端 `sync()` 在 PUT 后重注册 favicon/manifest 路由，`tapIndex` 用当前 `brand.name` 换标题，客户端模块加载期同步读取同一份配置。
- **下发**：服务端 `tapIndex` 在 `<head>` 开头内联 `window.__DSH_EASY_BRAND_CONFIG__`（JSON 中的 `<` 转义为 `\u003c`），客户端 bundle 模块加载期同步读取，首帧按开关装配，无异步 fetch 造成的品牌闪念。
- **生效时机**：服务端型（favicon / manifest 席位随开关注销或重注册、title 替换）保存即生效；CSS 型（品牌色 `--ebr-mark-color`、官方鲸鱼显隐、官方推荐区隐藏）保存后由 `syncStyle()` 动态重写 `style[data-plugin-css="dsh-easy-brand/ui.css"]` 与内联配置即时生效；槽位/文案型（品牌标与品牌名、hero 标、页签标题观察器、全局品牌文案观察器、自定义图标动画）刷新页面生效，保存成功提示旁提供「立即刷新」按钮。
- **开关清单**：`sidebarMark`、`sidebarName`、`heroMark`、`heroAnimation`（上传自定义图标后，用该图标的浮动动画替换官方 `conversation.hero.frame` 里的像素鲸鱼；关闭则保留官方鲸鱼）、`tabTitle`、`brandText`、`favicon`、`manifest`。
- **自定义推荐卡片**：标题必填（≤60 字）、预填内容必填（≤4000 字）、描述 ≤200 字，最多 12 张；点击调用 `ctx.uiWorkspace.startSession(undefined, { prompt, whenDraftExists: 'append' })` 开新会话并预填。生命周期跟随官方锚点 `[data-testid="schedule-recommendations"]`，官方挂载时插入、卸载时移除。
- **非开关项**：模型自我身份由 `cordis.patch.yml` 静态配置管理，采用品牌中立的通用人设（`You are a coding agent powered by the {{model}} model.`），不随设置页品牌名变化；如需定制，需改部署 patch。

## 模块与 patch 契约

`cordis.patch.yml` 包含三条配置：

- `system-prompt`：关闭宿主身份声明并设置 `personaPrefix`（`{{model}}` 为严格变量，不可删除）；
- `ui-settings-general`：屏蔽首启欢迎弹窗；
- `insert`：挂载点为 `id: dsh-easy-brand`、`name: '@easy66666666/dsh-easy-brand'`，其中 `id` 恒等于服务端 `export const name`，`name` 恒等于 `package.json` 的 `name`，服务端与客户端模块都按此说明符解析包。

客户端 `./client` 为 `window.__ModuleLoader__.load(...)` lazy-CJS 格式，`id` 与 `insert.name` 一致。single 类槽位统一以 `priority: -1` 注册，数值最低者渲染，避免与同 priority 注册冲突。

## 运行时契约

以下名称为当前功能在用的路径、目录与槽位，非配置项：

- HTTP：`/dsh-easy-brand/api/config`、`/favicon.svg`、`/favicon-dark.svg`、`/manifest.webmanifest`
- 数据目录：`~/.dsh/dsh-easy-brand/config.json`（`DSH_EASY_BRAND_DIR`）
- 客户端插槽：`sidebar.brand.mark`、`sidebar.brand.name`、`conversation.hero.brand.mark`、`conversation.hero.frame`、`easy-settings.tab`、`easy-settings.page`、`settings.section`（无 account 时降级）
- 插件 id：`dsh-easy-brand`；locale 命名空间：`dshEasyBrand`

## 安装

```sh
npm install @easy66666666/dsh-easy-brand
```

在 dsh profile 的 `dsh.profile.bundles` 与 `dependencies` 中登记 `@easy66666666/dsh-easy-brand` 后触发配置重载即可生效。

## 测试

```sh
npm test
```
