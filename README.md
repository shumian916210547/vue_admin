# Shumian Vue Admin · Vue 3 低代码管理后台

> **最新正式版** 请核对 [API Releases](https://github.com/shumian916210547/admin_server/releases/latest) 与 [Web Releases](https://github.com/shumian916210547/vue_admin/releases/latest)。此版本配套文档为 [API v1.10.0](https://github.com/shumian916210547/admin_server/blob/v1.10.0/README.md) · [Web v0.11.0](https://github.com/shumian916210547/vue_admin/blob/v0.11.0/README.md) · [升级与回退](docs/UPGRADE_2026_12.md)。
>
> **master 可能包含未发布功能。** 即使 package 版本号相同，按标签安装也请核对相应标签文档。使用主干时记录两仓的完整提交号。

[![Web CI](https://github.com/shumian916210547/vue_admin/actions/workflows/ci.yml/badge.svg)](https://github.com/shumian916210547/vue_admin/actions/workflows/ci.yml)

一个使用 **Vue 3 + Vue Router + Vuex + Element Plus** 构建的低代码管理端。它通过 Schema、Module、Route 和权限元数据动态生成管理菜单、数据列表和编辑表单，并通过 Express BFF 安全访问后端数据。

> English: A Vue 3 low-code admin frontend for schema-driven CRUD, RBAC, multi-tenant organization scopes, customizable themes, and Element Plus.

**搜索关键词：** Vue 3 Admin、Vue Admin Template、企业后台管理系统、低代码平台、Schema 驱动 CRUD、动态表单、动态路由、RBAC、多租户、组织树、Element Plus、Parse Server、PostgreSQL。

界面统一采用简洁的细边框卡片、小圆角和一致的标题、表单、表格及弹窗间距；亮色、深色与自定义主题共用视觉令牌。窄屏下横向导航保留菜单入口，纵向导航默认折叠，筛选按钮可换行，表格支持内部横向滚动，弹窗宽度随视口收缩。

## 核心功能

- [个人清单模板](docs/SYSTEM_USAGE.md#个人清单模板)可从本人待办提取步骤，预览整批截止日、查看进度和回查已办。
- [来料表格整理](docs/SYSTEM_USAGE.md#来料表格整理)支持在浏览器核对分列、转码、合并格、日期与数字格式，暂缓重复行后再预检。
- [入账到复核](docs/SYSTEM_USAGE.md#入账到复核)支持按回执记录标识送审、核对当前变动和退回后重新送审。
- [业务卡片](docs/SYSTEM_USAGE.md#业务卡片)可随个人视图保存，用于手机查阅、按状态逐组核对与键盘浏览。
- 个人中心支持翻查登录记录、闲置和临期核对、按选择退出和活动变更保护。见 [核对个人登录](docs/SYSTEM_USAGE.md#核对个人登录)。
- 企业规则可检查跨列关系、包装倍数、文本开头、UTC 星期。见 [关联质量规则](docs/SYSTEM_USAGE.md#关联质量规则)。
- 讨论新增本页摘要、个人已读、定向回复和留言查找。见 [讨论跟进](docs/SYSTEM_USAGE.md#讨论跟进)。
- 业务页可按授权查询进行补货、计划差额、量价、加权均值及达成率试算。见 [经营试算](docs/SYSTEM_USAGE.md#经营试算)。
- 业务表导出支持交接标题、遮盖、结构化文件、清点单、分段预览与确认前复验。见 [导出说明](docs/SYSTEM_USAGE.md#业务数据交接)。
- 业务列表支持精确清单、自然日和临时检索助手。参阅 [查询及历史](docs/SYSTEM_USAGE.md#业务检索与临时历史)。
- 动态业务表支持连续录入、从本页参考行补空、改动核对与过期冲突处理。请配套升级两仓，详见 [业务表单](docs/SYSTEM_USAGE.md#业务表单与版本核对)。
- 独立「摄像头管理」模块：`/camera/organizations`、`/camera/devices`、`/camera/members`、`/camera/video` 提供三类组织树、设备归属与筛选、成员授权、1–16分屏视频墙和个人监控视图。视频中心支持流畅/标准、拖拽设备、暂停恢复、全屏和断线重试，离页释放全部连接；旧 `/system/camera` 跳转设备管理。见 [独立模块指南](docs/CAMERA_WORKSPACE_GUIDE.md)。

- 局域网 IPC 管理：`/camera/devices` 支持扫描关联、设备名称/封面配置、实时预览、服务器录像回放与 SD 卡/NVR 设备历史回放。Chrome/Edge 使用 HLS.js，Safari 使用原生 HLS；前端只访问同源 BFF。后端需 FFmpeg、设备加密密钥和 IPC 数据库迁移；萤石/小米仅支持开放本地协议的型号，详见 [IPC 指南](docs/IPC_CAMERA_GUIDE.md)。

- 登录、受保护会话、退出登录与个人资料维护。
- 横向/纵向布局、亮/深色模式、Logo、页签、刷新和全屏偏好。
- 5 套主题预设（深海蓝、翡翠绿、暮光紫、暖阳橙、石墨灰）、10 项颜色自定义和可切换毛玻璃效果。
- 企业工作台：首页检测并显示基础服务就绪状态、最近检测时间及手动重试；旧版后端和网络异常安全降级。首页展示当前账号的登录日历（登录日期蓝色标点）、连续/近 30 日活跃、会话时长、快捷入口、天气和位置服务。
- Module/Route 驱动的动态菜单与页面加载。
- Schema 驱动的动态 CRUD：筛选、分页、查看、新增、编辑、删除、CSV 导出（默认导出当前显示页，可主动选择全部授权记录；按可见字段自定义导出列、显示所选行列数）；编辑弹窗支持全屏和默认最小高度。
- 数据表建模：表、字段、关联、编辑组件、筛选/列表展示配置、页面路由生成与真实数据类运行状态检测。
- 统一界面规范：Element Plus 组件统一使用小尺寸，表单控件提供中文占位提示；桌面端表格操作列固定在右侧，窄屏通过表格内部横向滚动和必要换行保证按钮完整可达。
- 企业组织、成员与岗位：系统管理员分开维护组织树、成员和岗位；成员页采用组织树 + 成员表左右分栏，可切换直属/包含后代节点筛选；成员可关联多个组织、分配一个岗位，并配置多个组织数据范围。
- 在线成员管理：查看成员手机号、上线时间、在线时长和设备信息；支持强制下线与按分钟冻结账号。
- 在线协同表格：独立工作簿列表与编辑页、创建/导入/下载导出、创建者/时间/文件大小/容量上限元数据、逐次修改记录、成员分享、文件所有权转移、版本历史和软删除恢复；编辑页支持局部全屏；公开访问仅面向同 Company 内已登录且符合组织范围的成员，默认禁止导出。
- ONLYOFFICE 容器：后端配置 ONLYOFFICE 后加载简体中文真实在线编辑器，并由 Fast 协同模式显示其他成员选区姓名提示；未配置时显示“编辑器待部署”，当前不伪造自研 WebSocket/CRDT 协同。
- 岗位权限：岗位可配置可访问业务页面，以及页面内查询、新建、编辑、删除、强制下线和冻结等按钮权限；`v-auth`/`v-permission` 只负责显示优化，服务端会再次校验。
- 系统配置恢复：管理员登录时可幂等补齐模块管理、数据表管理、组织管理、成员管理和岗位管理入口，以及历史 Schema 中缺少的字段元数据，不覆盖已有自定义配置。
- 数据表组件配置：`ElSelect`、`ElTreeSelect`、`ElUpload`、日期、Pointer 等。
- 企业级体验：统一操作/搜索工具栏、可见公共滚动条、表格横向滚动、图标居中，以及自定义颜色下的 WCAG 对比度安全回退。
- 位置服务：高德地图、工具条和比例尺；未配置 Key 时不会阻塞首页其他功能。
- 可选受控运维看板：仅在配置内部 Dashboard URL 时展示 iframe，默认关闭。
- BFF 适配层：前端不保存 Parse Master Key、数据库凭据或 JWT 密钥。

## 技术栈

| 分类 | 技术 |
| --- | --- |
| 框架 | Vue 3、Vue Router 4、Vuex 4、Vite 8 |
| UI | Element Plus、Sass |
| 网络 | Axios、同源 `/api` BFF |
| 地图 | 高德地图 JavaScript API |
| 后端契约 | Express BFF、Parse Server、PostgreSQL |
| 协同编辑器 | 可选 ONLYOFFICE Document Server（由后端签发配置和短时令牌） |

## 快速开始

### 环境要求

- Node.js 24.24.0 或更高的 24.x
- 已运行的 `admin_server`（默认 `http://localhost:3000`）
- 可选：高德地图 Web JS API Key；天气功能默认使用公开无密钥服务，可按企业网络策略更换。

```powershell
Copy-Item .env.example .env.local
npm ci
npm run serve
```

开发服务器默认仅在 `http://localhost:4200` 监听，端口占用时直接报错。在可信局域网联调可用 `npm run serve -- --host <本机私网IP>`。`/api` 会代理到 `http://localhost:3000`。通过局域网地址访问时，请同步将后端 `admin_server/.env` 的 `PUBLIC_ORIGIN` 和 `CORS_ORIGINS` 设置为实际前端地址，并重启后端；如无法连接，还需检查 Windows 防火墙是否允许 TCP `4200`。浏览器只应知道 `VUE_APP_API_BASE=/api`；不要在 `.env.local` 或 `public/config.js` 写入数据库 URI、Parse Master Key、JWT 密钥等服务端机密。

```powershell
npm run build
node dist/app.js
```

`npm run build` 会生成生产产物，`node dist/app.js` 可运行内置的依赖无关静态服务器。

使用协同表格前，需先在 `admin_server` 执行 `npm run migrate:collab`。编辑器是否可用由后端 `OFFICE_*` 配置决定，前端不保存数据库 URI、内部 Office 地址或 JWT 密钥。

## 配置

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `VUE_APP_API_BASE` | `/api` | 浏览器访问的 BFF 基础路径。 |
| `VUE_APP_API_PROXY_TARGET` | `http://localhost:3000` | 本地开发代理目标。 |
| `VUE_APP_DASHBOARD_URL` | 空 | 可选、独立保护的 Parse Dashboard 地址；正常部署应保持为空。 |
| `VUE_APP_MAP_KEY` | 空 | 高德地图 Web JS API Key。 |

部署后可通过 `public/config.js`（构建产物中的 `dist/config.js`）设置浏览器安全的 `apiBase`、`dashboardUrl`、`mapKey`、`weather.apiBase`、`weather.ipApi`、`weather.latitude`、`weather.longitude`、`weather.location`，无需重新构建前端。运行时配置不得包含数据库 URI、Parse Master Key、JWT 密钥或其他服务端机密。

## 前端结构

```text
vue_admin/
├─ public/                       # index、运行时 config.js、图标和静态服务器
├─ scripts/                      # 安全检查脚本
├─ src/
│  ├─ assets/scss/               # tokens、全局视觉规范、布局样式
│  ├─ components/                # Layout、CommonPage、CommonTable、CommonForm、协同表格与摄像头组件
│  ├─ config/                    # 表格配置
│  ├─ mixins/                    # 页面导航、权限、筛选辅助逻辑
│  ├─ router/                    # 静态路由、动态路由与登录守卫
│  ├─ service/                   # api-client、parse-client、仪表盘、天气、在线成员和协同表格服务
│  ├─ store/                     # Vuex 系统状态
│  ├─ utils/                     # 主题、CSV、数据字典、通用工具
│  └─ views/                     # 登录、企业工作台、系统管理、协同表格及 camera/ 独立视频模块
├─ .env.example                  # 浏览器安全配置模板
└─ package.json
```

## 摄像头验证记录

- [最终27组验证记录](docs/CAMERA_WORKSPACE_TEST_REPORT.md)：权限、双来源录像、1–16分屏及资源释放；含硬件验收和现有依赖审计限制。
- [基础接入验证记录](docs/IPC_CAMERA_TEST_REPORT.md)：基础协议、设备模拟和录像回放。


## 质量检查

```powershell
npm run security:check
npm run build
npm run test:toolchain
npm run audit:prod
npm audit
```

## 文档

- [系统使用文档](docs/SYSTEM_USAGE.md)：登录、数据建模、模块、权限、上传、API 和运维。
- [后端仓库](https://github.com/shumian916210547/admin_server)：BFF、媒体服务、数据库迁移与部署配置。
- [前端开发约定](AGENTS.md)：组件、样式、安全边界与质量门禁。

通用使用指南和摄像头验收记录已纳入 `docs/`，可在 GitHub/Gitee 设置 `vue3`、`vue-admin`、`low-code`、`rbac`、`element-plus` 等 Topics。

## GitHub 项目主页建议

为方便 GitHub 搜索和技术选型时识别项目定位，建议在仓库 **About** 中使用：

> Vue 3 low-code admin frontend with schema-driven CRUD, RBAC, multi-tenant organization scopes, customizable themes, and Element Plus.

建议设置以下 Topics（按仓库实际能力维护）：

`vue3`、`vue-admin`、`admin-dashboard`、`admin-template`、`low-code`、`schema-driven`、`dynamic-form`、`dynamic-crud`、`rbac`、`multi-tenant`、`organization-tree`、`element-plus`、`parse-server`、`postgresql`、`enterprise-admin`。

## 通用功能回归

`npm run test:regression` 不连接真实 API，验证空值/日期复制、Schema 字段保存、Pointer 清空、1203 条数据完整分页、筛选、Axios 会话恢复及系统健康检测和组件刷新行为。运行前安装包含开发依赖的项目依赖。

通用表单、预览和导出优先显示 Schema 的中文别名；自动生成页面采用统一标题。列表查询从第一页开始并保护最新请求结果，失败保留已加载数据。保存期间禁止重复提交与关闭，手机和深色模式复用统一令牌。构建后使用 `node dist/app.js` 提供前端，由后端仓库的 `npm run test:admin-ui` 执行全部使用模拟 API 的浏览器回归。

完整修复范围、真实隔离集成验证及限制见 [质量记录](QUALITY_REPORT.md)。配套后端提供 `npm run test:integration`，可新建独立临时 PostgreSQL 集群运行真实持久化和界面回归。

## 个人登录设备管理（0.3.0）

打开“个人中心 → 登录设备”，按设备和登录时间辨认会话。可退出一条或列表中的其他登录，不会退出确认后新建的会话。撤销从下次请求起生效，写入异常时请刷新核对每一项。

设备页仅在打开时请求数据，支持刷新、单次退出及批量退出。操作需二次确认，保留正在使用的登录。列表只包含最近 50 次其他登录，更多记录将在退出后按需刷新。设备名由客户端类型概括，建议同时核对登录时间。同一设备可有多次登录。

在后端单独执行 `ADMIN_TEST_ACCOUNT=1 npm run test:integration`，检查普通成员权限、换租户、无 CSRF、跨企业、批量撤销、390px 取消和确认。领域回归另开临时集群执行，避免叠加登录尝试触发限流。

## 组织成员复核（0.4.0）

系统管理员在“成员管理”选择组织和是否包含下级，打开“成员复核”。同一成员在一个分类内只算一次，分类可以重叠。未设岗位指没有岗位指针，不代表没有任何权限。

复核面板提供分类计数、点击查看名单、按姓名或登录账号检索、重置与翻页。独立检索不会修改原成员页关键词。复核是只读操作，无需重新分配权限。

在后端执行 `ADMIN_TEST_REVIEW=1 npm run test:integration`。覆盖普通成员拒绝、跨企业组织、直属和下级、多组织去重、分页、姓名检索及 390px 展示。

## 动态表格查询与跨页导出（0.5.0）

在动态业务页勾选文本“精确匹配”或数值“区间”，可选择可见字段升降序，点击“查询”。打开“导出”时默认当前页。“本次查询全部页”会重新读取匹配条件的记录，“全部授权记录”忽略页面筛选。切换范围会清除选择，勾选需要的行和列后确认。

区间可留空一侧，包含端点，支持负数、小数和零。文本默认包含检索。编辑未提交时，翻页、保存后刷新及导出仍按最近成功的查询。列表出错保留已显示的记录。导出每次最多取 500 行并检查总数、重复或缺失 ID，超过 100500 行或分页冲突则终止。每页重新授权，不提供数据库事务快照。

在后端执行 `ADMIN_TEST_QUERY=1 npm run test:integration`，在隔离企业创建动态路由，检查双租户、错误参数、真实浏览器筛选与翻页，核对下载 CSV 的内容和顺序。

### 岗位变更预览

在“岗位管理 → 编辑权限”修改名称、勾选页面或调整按钮后，点击“预览变更”。按页面核对新增、移除和调整的权限，再翻页查看关联成员与停用人数。“返回编辑”保留草稿，“取消”放弃本次修改。预览只比较可配置页面，实际数据访问还受账号状态、系统管理员身份和组织范围约束。预览不会锁定配置；多人编辑时保存前请重新核对。

预览窗口与编辑草稿隔离，重新核对将重新读取服务端状态，旧版后端不支持时显示不可用。协同导入、导出、分享和历史权限补充中文名称。

在隔离后端独立执行 `ADMIN_TEST_POSITION=1 npm run test:integration`，验证普通成员、CSRF、跨租户、11 位成员分页、取消后数据不变、390px 与历史错配授权。不要把所有领域的登录测试叠加在同一集群，以免触发登录限流。

## 产品决策与工作流

[产品路线图](docs/PRODUCT_ROADMAP.md) 记录角色、公开产品依据、优先级和可验收条件。CI 使用 Node.js 24.24.0 构建，静态产物与原同源代理协议兼容。

## 个人业务视图

动态业务列表可保存已经执行的查询、显示列、行间距和每页大小，跨设备使用或设为默认。视图对同租户其他用户不可见。需要配套 API 的工作区迁移。见 [系统使用说明](docs/SYSTEM_USAGE.md)。

[个人工作台](docs/SYSTEM_USAGE.md) 支持键盘检索、固定授权入口、跨设备个人待办和自行启用的最近访问。桌面和移动布局共用服务端授权，不在浏览器持久化待办。

[物料台账首次使用指南与验收基线](docs/MATERIAL_QUICKSTART.md) 从空白测试企业走到只读账号的私有视图和跨浏览器 CSV。

[建表草稿](docs/SYSTEM_USAGE.md) 支持业务模板、表格粘贴、字段结构复用、JSON 草稿与提交前预检。使用配套 API 的预检接口。首次使用示例见 [物料台账](docs/MATERIAL_QUICKSTART.md)。

企业管理员可从首页按需检查建表、菜单、岗位和成员配置，参考[企业配置检查](docs/SYSTEM_USAGE.md#首页的企业配置检查)。

[数据核对](docs/SYSTEM_USAGE.md#从动态表格核对业务数据)支持按已提交条件查看统计、质量问题和记录差异。

[导入与质量](docs/SYSTEM_USAGE.md#导入与质量)支持个人映射、企业规则、批量新增及回执，升级前需运行工作区迁移。

### 生成业务页后开通

企业管理员可以从数据表行「引导开通」依次前往模块、岗位、成员设置。成员行「访问诊断」按当前权限核对普通成员。沿用个人工作区迁移，操作及限制见 [系统使用说明](docs/SYSTEM_USAGE.md)。

### 业务复核

动态业务表可按表开放送审，默认关闭。个人申请、站内回执、企业复核和事件记录均按原业务查询范围访问。先备份并执行 `npm run migrate:workspace`，见 [使用说明](docs/SYSTEM_USAGE.md)。

### 质量规则版本

在动态表「导入与质量 → 版本与移交」对照规则历史、回退或导出到另一个环境。管理员专用，需执行工作区 004 迁移。升级和安全边界见 [系统使用说明](docs/SYSTEM_USAGE.md)。

### 岗位与指标

在动态表发布有期限的岗位视图或建立个人指标。沿用已有业务查询权限，需执行工作区 005 迁移。见 [系统使用说明](docs/SYSTEM_USAGE.md)。

在首页「权限中心」自查授权、申请或交回写权限、人工核验与定期复查。先执行工作区 006 迁移，见 [使用说明](docs/SYSTEM_USAGE.md)。

业务表新增个人记录夹与逐行讨论。先完成 007 工作区迁移，讨论默认停用。见 [按记录追踪与讨论](docs/SYSTEM_USAGE.md#按记录追踪与讨论) 与 [变更及回退](CHANGELOG.md)。

动态表的「导入与质量」可就地修正、暂缓记录，并在保存规则前试算影响。见[操作与数据保留边界](docs/SYSTEM_USAGE.md#修正导入清单)。先更新配套 API，旧服务不提供试算。

权限中心可分页检索成员、查看待办概览、追溯申请与复查、比对两次复查并下载当前页结构化台账。[使用与回退](docs/SYSTEM_USAGE.md#权限待办和复查证据)

岗位视图支持分页、到期与历史查找、应用前对照、同岗位替换、成组撤回和目录导出。见[岗位发布管理](docs/SYSTEM_USAGE.md#岗位发布管理)。

业务复核支持按原记录追溯、期限与送审人条件、变更待办和按主题核对时效。见[清单范围和通知](docs/SYSTEM_USAGE.md#复核清单与通知)。

入口仅加载登录表单所需的管理控件，首次进入管理页再加载其余控件。新增组件请同步 `src/protected-elements.js` 和 `src/element-styles.js`，并在构建后运行 `npm run test:toolchain`。见[登录与快捷访问](docs/SYSTEM_USAGE.md#登录与快捷访问)。

操作员可以在[记录夹中安排个人跟进](docs/SYSTEM_USAGE.md#记录跟进)，批量收入、整理当前段，并在完成后原行变化时重新办理。

在业务页的「岗位与指标」进入「我的指标」，可试算、调整原条件、对照同类指标以及找出缺样项。见[指标检查](docs/SYSTEM_USAGE.md#指标检查)。

「数据核对」中可临时指定列、筛选汇总结果，并用[专项诊断](docs/SYSTEM_USAGE.md#专项诊断)排查对应冲突、缺项、相似写法及异常分布。只在已读取的授权快照中运行。

首页待办可用[个人排期](docs/SYSTEM_USAGE.md#个人排期)核对未来一周的工作量、预排周期任务、批量改期与完成、下载日历并处理多端编辑分歧。

首页企业配置检查支持[岗位交接试算](docs/SYSTEM_USAGE.md#岗位交接试算)，按页面查看人员覆盖与唯一写入岗，核对临时缺岗的影响，不自动变更权限。

### 组合建表

管理员可从单行表头和已有结构按列合并字段，整理显示与次序，下载字段字典。私人模板支持版本对照与上一版恢复。详见[使用手册](docs/SYSTEM_USAGE.md)。

### 个人运营监测

在「岗位与指标 → 我的指标」中按现有筛选主动核查填报、重复、日期、是值比例和库存波动等读数。见[操作手册](docs/SYSTEM_USAGE.md)。

### 主干增量 · 日期经营试算

业务查询后选择「经营试算」按 UTC 计算账龄、到期计划、等长期间变化、办理周期、履约进度或排程重叠。仍只读当前授权范围，需配套 API 与页面，升级先 API，无新迁移。口径与边界见 [使用说明](docs/SYSTEM_USAGE.md#日期经营试算)。

### 主干增量 · 成员开通交接

管理员在开通引导的成员页按预期动作核对同一批人员。实际授权仍需分别在岗位和成员编辑器保存。提供复验后的站内交接说明。见 [操作与限制](docs/SYSTEM_USAGE.md#成员开通交接)。

### 主干增量 · 可复用交接方案

业务导出支持独立于列表的列序、本人方案、必填及交付文件的组合标识校验。详见 [操作与限制](docs/SYSTEM_USAGE.md#可复用交接方案)。

### 主干增量 · 单条录入自查

在动态表单展开「录入规则与自查」，可查看本企业导入规则、选填允许值和检查本次草稿。仅本人主动检查，不自动保存或阻断原提交流程。使用及升级前检查见 [单条录入自查](docs/SYSTEM_USAGE.md#单条录入自查)。

### 主干增量 · 跨页读取与区间交付

导出时可以暂停或停止后续批次，在全部结果到达后按匹配序号增减选择。后端合并同进程的并发物理 Schema 目录读取，防止变更前的迟到结果覆盖新目录。详见 [操作边界](docs/SYSTEM_USAGE.md#跨页读取与区间交付)。

### 主干新增个人工时安排

在首页工作台记录估时与累计实耗，设置工作周和例外，按余量试排并确认无日期事项。已完成事项可对照估时。复用现有个人偏好，不收集其他成员工时。先升级 API，旧版不提供入口。详见 [使用说明](docs/SYSTEM_USAGE.md)。

### 主干业务质量规则

在企业规则中按业务列配置组合查重、互为备选、值确认、勾选后的补充资料、编码、格式字符与月末核对。试算与提交分别检查，单条表单仍需主动自查。首次启用前请阅读[升级和回退限制](docs/SYSTEM_USAGE.md)。

### 主干私人视图整理

业务页的「个人视图」可分类、固定常用项、另存副本、对照布局和选择保留一版再覆盖。已改为密码组件的列会使旧视图失效。升级及回退见[使用说明](docs/SYSTEM_USAGE.md)。

### 主干成员交接

管理员在组织范围业务页可指定应覆盖的具体组织，核查缺少、额外范围和可承接人数，避免把组织数量相同误当作范围一致。只作诊断，不更改实际权限。见[使用说明](docs/SYSTEM_USAGE.md)。

### 主干表单自查结果

单条表单可按规则核对检查状态和未执行原因。查重只在授权范围内，不保证全库唯一。见[使用说明](docs/SYSTEM_USAGE.md)。


## 复核本页保存

2026-12-27 PST。动态表上方的“本页保存记录”保留最近二十次成功新增或修改的标识、操作和版本，刷新或离开后清空。列表刷新失败时先重查，避免重复保存。用户可核对多个版本，或单独重读当前可复用的前十二列，超长值标为截断。输入的业务值不进入保存清单。

`POST /api/records` 的 `savedRows` 动作沿用当前会话、CSRF、企业、查询权限、组织范围和列白名单。批量只返回按次序排列的版本状态。删除和无权查看均显示不可用。按标识去重读取，无偏好写入。该清单用于本人即时核对，未保存长期审计记录。旧服务暂不能执行复核，普通保存仍可用。


## 从生成页起草开通配置

2026-12-27 PST。以工单从生成路由到首条记录为验收对象。管理员可在开通引导中携目标页起草模块，保存后自动核对挂载结果。可显式选择“起草本页查看岗位”或“起草本页查看和新增岗位”。复核树内所有勾选项后手动保存。新成员页提供单页岗位候选，点击只预填岗位，仍要填写账号、选择关联组织与数据范围并确认。

`POST /api/account/setup` 的 read 仅在管理员请求 seats 时附带已挂载页面的候选。只列当前企业中单模块、单页面、唯一受管授权配置且只允许查看或查看与新增的普通岗位。涉及四十个以上相关岗位或八十条以上候选权限记录，退回人工核对。成员提交前重新读取，页面、岗位、名称、动作或读取结果不一致时保留表单并要求重选。重新读取与成员写入为两次请求，不能保证并发配置不改变，请在交接后检查实际访问。旧服务无此入口，可照常使用原编辑器。


## 登录及会话恢复的最小返回范围

2026-12-27 PST。登录和会话恢复保留个人资料、主题、当前公司名称与标识、岗位名称、菜单指针及会话必要字段。企业管理员列表、嵌套成员资料、展开的路由或公司配置不再提供。页面权限仍按当前用户在服务端重算。使用旧客户端时请以 role.module 的指针和正常菜单查询为准。新版浏览器端也清理前一版本的冗余本地岗位副本。

身份查询不再递归展开关联记录。成员、企业或岗位底层读取故障时返回 503，不签发新凭据，不退回默认角色。不存在的成员、冻结和停用仍按原规则拒绝。当前调整仅限会话接口和页面上下文；与岗位配置、组织人员查询和用户自助编辑接口分别评估。


## 按需读取与数据表访问检测

2026-12-27 PST。管理员查看表清单时，检测只表示当前账号能否查询，空表同样正常。不验证每个字段的实际取值，不回传首行业务内容。前端通过 POST `/api/data/query` 发送 `resultMode`。默认仍返回列表和总数，`rows` 省略总数，`count` 不读取整行，`probe` 固定最多一行、仅取标识并只回传访问结论。所有模式保留原查询授权与组织范围，导出核验独立执行，不与模式混用。旧服务忽略模式，检测请求仍限制为标识列和一行。更新顺序为 API 后 Web，无迁移。

使用一次性集群运行 `ADMIN_TEST_NARROW=1 ADMIN_TEST_QUERY=1 npm run test:integration` 对比同一过滤区间，统计目标类 Parse 查询次数。搭配首次建表与物料模板测试可验证空表的实际页面状态。
