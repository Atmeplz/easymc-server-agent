# Latest Changelog

> Updated on 2026-07-28

## Agent 回复 Markdown 渲染（2026-07-28）

此前聊天气泡按纯文本渲染，Agent 回复中的 `**粗体**`、表格、列表以原始标记裸露。

- **新增 `client/src/components/ui/MarkdownText.jsx`**：基于 `react-markdown` + `remark-gfm`（GFM 表格支持）。全部元素按 Material You 主题定制样式：粗体/标题/列表/行内代码（灰底圆角）/代码块（终端深色块）/表格（边框 + 表头底色）/引用/链接（主题色 + `target="_blank"` + `rel="noopener"`）。未启用 raw HTML，Agent 输出渲染安全。
- **应用范围**：`ChatMessage` 的 assistant 气泡、`AgentStreamPage` 的游戏内 @agent 回复。用户自己的消息保持纯文本，避免输入被误解析。
- **包体积影响**：主 bundle 240KB → 401KB（gzip 124KB），react-markdown 随首屏加载；聊天是核心界面，可接受。
- 新增依赖：`react-markdown@^10`、`remark-gfm@^4`。

---

## 备份管理与定时任务（2026-07-28）

### 备份管理（Server 侧栏新增 Backups 页）

- **新增 `server/managers/backup-manager.js`**：世界备份生命周期管理。
  - `list()`：读取 `<serverDir>/backups/`，新备份带 `meta.json`（名称/时间/大小/所属世界），老备份回退目录 mtime。
  - `create()`：服务器运行时先 `save-all` 刷盘再复制；写 meta.json。
  - `restore()`：安全设计——服务器运行中拒绝；恢复前先把当前世界挪为 `world-pre-restore-<时间戳>` 安全副本；备份名严格校验（`SAFE_NAME_REGEX` + 前缀检查）防路径穿越。
  - `delete()`：同样校验后删除。
- **REST API**：`GET/POST /api/backups`、`POST /api/backups/:name/restore`、`DELETE /api/backups/:name`。
- **新增 `client/src/components/server/BackupPage.jsx`**（懒加载）：备份卡片列表、立即备份、恢复/删除二次确认弹窗；恢复按钮在服务器运行时禁用。

### 定时任务（Server 侧栏新增 Tasks 页）

- **新增 `server/managers/scheduler-manager.js`**：定时任务引擎。
  - 三种任务：定时重启 / 定时备份 / 定时广播；两种计划：每 N 分钟（1–10080）/ 每天 HH:mm。
  - 30 秒 tick 检查 `nextRunAt`；任务持久化到 `config.scheduler.tasks`（config.local.json）。
  - 防惊吓设计：重启应用后错过的任务不补跑、只向前重排；服务器未运行时重启/广播自动 skip 并记录原因。
  - 输入校验：类型、间隔范围、每日时间格式、广播消息必填且 ≤200 字。
- **REST API**：`GET/POST /api/scheduler/tasks`、`POST /api/scheduler/tasks/:id/toggle`、`DELETE /api/scheduler/tasks/:id`。
- **新增 `client/src/components/server/SchedulerPage.jsx`**（懒加载）：创建表单 + 任务卡片（下次/上次执行与结果、启用开关、删除）。
- `config.js` 新增 `scheduler.tasks: []`；`app:shutdown` 时 `schedulerManager.destroy()`。

### 测试

- 新增 `server/__tests__/backup-scheduler.test.js`（12 用例）：备份路径穿越拦截、恢复安全副本、运行时拒绝恢复、任务输入校验、nextRunAt 计算、开关与删除。

## 下载源扩展：Spiget / Hangar / CurseForge（2026-07-28）

三个 DisabledAdapter 占位全部替换为真实实现，CurseForge 之外均免 API key。

- **新增 `server/download/adapters/spiget-adapter.js`**（SpigotMC 插件，免 key）：
  - 搜索 `/search/resources/{query}`，无关键词时按下载量浏览 `/resources?sort=-downloads`。
  - 过滤 premium/external 资源（无法经 API 下载，避免死安装）。
  - ⚠️ 下载必须用 `/download/proxy` 端点——普通 `/download` 302 到 spigotmc.org 后被 Cloudflare 403。
  - 文件命名 `{插件名}-{版本}.jar`（避免 `1.5.jar` 撞名）。
- **新增 `server/download/adapters/hangar-adapter.js`**（PaperMC Hangar 插件，免 key）：
  - 搜索 `/api/v1/projects`，版本 `/projects/{slug}/versions`。
  - 仅 Hangar CDN 直链可装（优选 PAPER 平台）；外部托管（如 GitHub 发布页）的版本自动跳过。
  - fileInfo 带 sha256 与文件大小。
- **新增 `server/download/adapters/curseforge-adapter.js`**（官方 API v1，需 key）：
  - `enabled` 取决于 `download.curseForgeApiKey`，无 key 自动 off 并返回空结果。
  - Minecraft gameId=432；classId 6=Mods / 5=Bukkit Plugins；跳过 distribution 受限（无 downloadUrl）的文件。
- `download-service.js`：删除 `DisabledAdapter` 类（无消费者），注册三个新适配器。
- 实测：聚合搜索 All+Plugins = Modrinth(20) + Spiget(16) + Hangar(20) 零错误；Spiget 端到端安装 jar 成功。

## 功能性 bug 修复与结构优化（2026-07-28）

### 第一批：功能 bug

| 修复 | 说明 |
|---|---|
| jar 上传 10MB 限制 | `/api/server/core/jar` 单独挂 150MB json 解析器（注册在全局 10MB 之前），服务端 jar（40-60MB，base64 膨胀 33%）可正常上传 |
| Forge 部署必然失败 | 官方发布的是 installer 而非服务端 jar。`deploy()` 开头 fail-fast 并给出指引（手动 --installServer 或改用 Fabric），不再静默部署不可启动的 jar |
| deploy 不持久化 | 新增 `server/utils/config-store.js`（persistConfig 共用助手），deploy 成功后写入 config.local.json；api.js 两处重复写入同步收敛 |
| 编码历史乱码误导 | 切换终端编码时插入提示 `[EasyMC] 终端编码已切换为 X，仅对新输出生效`（历史是旧编码解码的字符串，无法重解码） |

### 第三批：结构优化

- **`server/index.js` socket 事件拆分：685 → 247 行**。新建 `server/socket-handlers/` 七个域模块：terminal / server-control / java / agent-files / deploy / resources / chat，行为逐字保持不变。
  - 拆分中修复隐藏 bug：`agent:upload_file` 引用的 `MAX_UPLOAD_BYTES` 此前被注释掉，每次上传必抛 ReferenceError（文件上传一直是坏的），已定义真实常量。
  - 删除从未被调用的 `handle()` 死代码。
- **download 并发控制落地**：`config.download.maxConcurrentDownloads`（默认 2）此前配置了但未生效；`DownloadService.install` 加信号量，超出的安装保持 queued。
- **`DownloadCache` LRU + 不缓存失败**：200 条 LRU 淘汰；`wrap()` 缓存的 Promise reject 后立即驱逐，不再在整个 TTL 内反复返回同一个错误。
- **`DownloadQueue` 上限**：100 条硬上限，优先淘汰最旧的 complete/error 项，活跃项永不淘汰。

### 测试

- 新增 `server/__tests__/download-cache.test.js`（7 用例）：TTL 过期、LRU 淘汰、in-flight Promise 复用、rejection 不缓存、队列上限与活跃项保护。

## 代码质量强化（2026-07-28，commit c07c0c6）

- **重复定义统一**：ANSI 正则提取至 `server/utils/ansi.js`；核心类型统一至 `server/sources/core-types.js`（deploy-manager 与 core-adapter 共用，文案不变）；删除死配置 `agent.blockedCommands` 与 `java.versionMap`（均无消费方）。
- **修复两个真 bug**：
  - `agent-core.js` 对 Set 误用 `.includes()`，玩家走 execute_mc_command 必抛 TypeError → 改用 `isBlacklisted()`。
  - 🔴 提权漏洞：`isBlacklisted` 单词条目只做全串匹配，`op Steve` 绕过黑名单落入"未知命令 OP2+"分支 → 改为按词边界匹配（14 组用例验证）。
- **删除死代码** `sources/mirror-detector.js`（104 行，仅实例化从未调用）。
- **前端健壮性**：新增 `ErrorBoundary`（main.jsx 全局 + 页面级双层）；7 个非默认页面改 `React.lazy` 按需加载，主 bundle 287KB → 239KB。
- **测试基建**：引入 Vitest（`npm test`），`server/__tests__/` 首批 30 用例（FileGuard 10 / 权限规则 11 / 环形缓冲 9）。

---

## 终端中文乱码根治（2026-07-27）

此前前端终端编码默认 GB2312，而运行在 JDK 18+（JEP 400）上的 MC 服务器实际输出 UTF-8，导致中文全部显示为 `���`；同时 stdin 固定以 UTF-8 写入，输入输出编码不对称，游戏内 `say 你好` 也会乱码。

- **后端 `server-manager.js`**：
  - 新增 `ENCODING_JVM_ARGS`：启动 MC 时自动注入 `-Dfile.encoding=UTF-8`、`-Dstdout.encoding=UTF-8`、`-Dstderr.encoding=UTF-8`、`-Dsun.jnu.encoding=UTF-8` 等 6 个 JVM 参数，钉死 Java 端编码；用户 jvmArgs 中已自行指定 encoding 参数时不注入（用户配置优先）。
  - 修复 `setEncoding()` bug：服务器未运行时切换编码此前会静默丢弃，现在始终保存选择，下次启动生效。
  - `sendCommand()` 的 stdin 写入改用 `iconv.encode(..., this.encoding)`，输入输出编码对称，中文命令（如 `say 你好世界`）在游戏内与控制台均正常显示。
- **前端 `App.jsx`**：终端默认编码 `gb2312` → `utf-8`（与 JDK 18+ 默认一致）。

## 侧栏可拖拽调宽（2026-07-27）

- 侧栏（aside）与主内容之间新增拖拽手柄（`role="separator"`），可拖动调整宽度。
- 宽度限制 200px–480px，拖松手后持久化到 `localStorage`（`easymc-sidebar-width`），刷新保持。
- 双击手柄恢复默认 288px；拖拽期间禁用文本选择。

## API 设置中心与 emoji 头像（2026-07-27）

- **新增 `components/settings/ApiSettingsModal.jsx`**（152 行）：API 设置弹窗，背景高斯模糊（`backdrop-blur-md`），右下角保存按钮，右上角关闭/点击背景关闭。
  - 头像选择区：30 个精选 emoji 网格 + 当前头像预览 + 随机换一个按钮。
  - AI 设置区：AI Base URL、AI Model、API Key（密码框，留空不修改），从 Server Basic Setup 页迁移而来。
- **新增 `constants/avatars.js`**：emoji 候选列表与 `randomAvatarEmoji()` 随机选取。
- **侧栏**：主题切换按钮右侧新增同尺寸（56×56）圆形按钮，显示当前头像 emoji，点击打开 API 设置中心。
- **聊天界面**：用户消息气泡右侧显示 emoji 头像（`ChatMessage` / `AgentChatPage` 新增 `avatarEmoji` prop）。
- **`components/setup/BasicSetupPage.jsx`**：移除 AI Base URL / AI Model / API Key 三个字段（已迁入弹窗）。
- **后端**：
  - `server/config.js` 新增 `ui.avatarEmoji`（默认空串，空表示客户端随机）。
  - `POST /config` 支持 `ui.avatarEmoji` 合并保存，持久化到 `config.local.json`。

## 全局字体替换：Roboto → Google Sans Flex（2026-07-27）

- **新增 `client/public/fonts/GoogleSansFlex-Variable.ttf`**：可变字体（GRAD/ROND/opsz/slnt/wdth/wght 六轴），单文件覆盖 100–900 全部字重。
- **新增 `client/public/fonts/OFL.txt`**：SIL Open Font License 1.1 许可证（随字体分发要求保留）。
- **`styles/index.css`**：4 个 Roboto @font-face 替换为 2 个 Google Sans Flex @font-face（normal + italic，`truetype-variations` 格式），全局 font-family 更新。
- **`tailwind.config.js`**：`fontFamily.sans` 首选改为 Google Sans Flex。
- **删除**：4 个旧 Roboto ttf 文件。
- 终端/代码的等宽字体（JetBrains Mono 栈）保持不变。

---

## App.jsx 拆分重构

将 2838 行的 App.jsx 拆分为 595 行的 shell 组件，6 个页面域提取到独立文件。

### 新增组件目录

| 目录 | 组件 | 职责 |
|---|---|---|
| `components/agent/` | AgentStreamPage | Agent 实时活动流 |
| `components/chat/` | ChatPage | AI 聊天界面 |
| `components/console/` | ConsolePage | 服务器终端与控制 |
| `components/download/` | DownloadCenterPage + 6 个子组件 | 下载中心 |
| `components/resource/` | ResourcePage, ResourceCard | Mods/Plugins 管理 |
| `components/setup/` | BasicSetupPage | 服务器基础设置 |
| `components/ui/` | PageShell | 通用页面壳 |

### 提取的 Hook 与工具

- **`hooks/useDownloadQueue.js`**：下载队列状态管理
- **`hooks/useAgentStream.js`**：Agent Stream 消息管理
- **`utils/download.js`**：下载资源装饰器与工具函数
- **`utils/format.js`**：格式化辅助函数
- **`utils/fuzzySearch.js`**：模糊搜索算法
- **`constants/app.js`**：全局常量定义

### 删除的旧文件

- `client/src/components/AgentStreamPage.jsx`（已迁入 `components/agent/`）
- `client/src/components/DeployWizard.jsx`（功能合并入 ConsolePage）
- `client/src/components/ModManager.jsx`（已迁入 `components/resource/`）
- `client/src/components/PluginManager.jsx`（已迁入 `components/resource/`）
- `client/src/components/ServerControls.jsx`（功能合并入 ConsolePage）
- `client/src/components/SettingsModal.jsx`（已迁入 `components/setup/`）
- `client/src/components/WorkspacePanel.jsx`（已移除）

### 架构决策

- **Props-down 模式**：App 持有 Socket + 状态中枢，子组件纯 props
- **Socket 事件集中注册**：master useEffect 在 App 中统一注册 15+ 事件监听器
- **6 个孤儿文件清理**：所有已拆分组件的原文件已删除

---

## Bug 修复（2026-07-12）

| Bug | 修复内容 |
|------|----------|
| Download 文件列表不刷新 | 切换资源时立即清空旧 files，等待新请求完成 |
| ingame_memory 归档路径 undefined | `archiveOldMemory()` 返回 `skipped: true` 时不再输出 undefined |
| agent-pm-command.jar ClassNotFoundException | JAR 重新编译，修复 package 目录结构和 plugin.yml 版本占位符 |
| `streamEndRef` 死代码 | 从 App.jsx 和 AgentStreamPage 中完全移除 |

---

## 终端编码热切换（iconv-lite）

新增前端终端编码选择器（GB2312/UTF-8/GBK 等），支持运行时切换编码。

- **前端**：App.jsx useEffect 监听 `terminalEncoding` 变化，emit `terminal:encoding`
- **后端 `server/index.js`**：新增 `terminal:encoding` Socket handler，调用 `serverManager.setEncoding()`，成功后重发 terminal history
- **后端 `server-manager.js`**：
  - 新增 `_setupTerminalStreams()` 方法：iconv-lite 解码流 + readline 封装为独立方法
  - 新增 `setEncoding(encoding)` 方法：关闭旧 reader、重建新解码流，返回 boolean
  - 新增依赖 `iconv-lite`
- **agent-pm-command/pom.xml**：新增 `<resources>` 配置启用 Maven resource filtering（为未来 Maven 构建准备）

---

## ingame_memory 功能模块（2026-07-11）

新增游戏内记忆系统，支持 AI Agent 持久化玩家偏好、坐标、秘密等信息，并区分公开/私有记忆等级。

### 新增文件

- **`server/agent/ingame-memory-store.js`**（358 行）：
  - 记忆存储基础设施，管理 `mc-server/ingame_memory/` 目录。
  - 按玩家 UUID 隔离目录，每个玩家拥有 `public.md`（公开可读）和 `private.md`（仅本人可读）。
  - 提供 `readPublic`、`readPrivate`、`writePublic`、`writePrivate`、`listPlayers` 方法。
  - 通过 `usercache.json` 做 playerName ↔ UUID 双向解析。
  - 文件使用 frontmatter + markdown 列表格式存储。
  - `archiveOldMemory()` 实现旧世界记忆归档到 `old_memory/<timestamp>/`，保留最近 5 次归档。
  - `isWorldReplaced()` 通过比较 `world/level.dat` 修改时间与 `meta.json` 创建时间检测世界替换。

- **`server/managers/plugin-auto-deployer.js`**（59 行）：
  - 内置插件自动部署器，从 `.easymc/plugins/` 复制 JAR 到 `mc-server/plugins/`。
  - 通过 `CoreDetector` 检测核心是否支持插件（Paper/Spigot/Purpur 支持，Forge/Fabric/Vanilla 不支持）。
  - 服务器启动时自动执行，JAR 替换时也会重新触发。

- **`agent-pm-command/`**（Java 插件项目）：
  - 极简 Spigot 插件，注册 `/agentpm <message>` 命令。
  - 玩家执行后在控制台输出 `[AgentPM] <playerName> <message>`，供 chat-monitor.js 识别为私密消息。
  - `api-version: 1.16`，兼容主流 Bukkit/Paper/Spigot 服务端。
  - 构建产物：`.easymc/plugins/agent-pm-command.jar`。

### Agent 工具集成

- **`server/agent/tools.js`**（614 行）：
  - 新增 `ingame_memory` 工具定义，支持 `read_public`、`read_private`、`write_public`、`write_private`、`list_players` 五种操作。
  - 执行器通过 `context.callerPlayerName` 识别调用者身份，实施隐私鉴权。
  - 每次调用实例化 `IngameMemoryStore` 并调用 `ensureStructure()`，确保目录结构完整。

### 消息路由与回复路径

- **`server/agent/chat-monitor.js`**（275 行）：
  - 新增 `pmRegex`：匹配 `[AgentPM] <playerName> <message>` 格式，识别 `/agentpm` 命令触发的私密消息。
  - `handleAgentRequest` 新增 `isWhisper` 参数，传递给 `agent-core.js`。
  - 回复路由：whisper 请求走 `tell ${playerName}`（私聊），公开请求走 `say`（广播）。
  - 事件发射中增加 `isWhisper` 字段，供 Web UI 感知。

### AI 核心调整

- **`server/agent/agent-core.js`**（405 行）：
  - `getContext()` 新增 `callerPlayerName` 和 `isWhisper` 参数，注入工具执行上下文。
  - `handlePlayerRequest()` 新增 `isWhisper` 参数，传递给 prompt 和 context。
  - 回复长度限制：whisper 模式使用 `whisperMaxResponseLength`（默认 128 字），公开模式仍为 `maxResponseLength`（默认 30 字）。

### Prompt 更新

- **`server/agent/prompts.js`**（135 行）：
  - 玩家 prompt 新增游戏内记忆规则：公开/私有记忆区别、隐私保护要求、默认写入 private.md 的判断逻辑。
  - 新增 `{whisperHint}` 占位符，根据 `isWhisper` 动态替换为"私密消息模式"或"公共频道"提示。
  - 新增私密消息规则说明：whisper 回复走 `/tell`，公开回复走 `/say`。
  - 拒绝列表新增"读取或泄露其他玩家的 private.md"。

### 服务器管理器

- **`server/managers/server-manager.js`**（294 行）：
  - 构造函数新增 `pluginAutoDeployer` 参数（第 4 个参数）。
  - 启动流程中新增：插件自动部署（`pluginAutoDeployer.deployIfSupported()`）和世界替换检测（`archiveMemoryIfWorldReplaced()`）。
  - `archiveMemoryIfWorldReplaced()` 自动创建 `IngameMemoryStore` 并调用 `isWorldReplaced()` / `archiveOldMemory()`。

### REST API

- **`server/routes/api.js`**（350 行）：
  - 新增 `POST /server/archive-memory`：手动触发游戏内记忆归档。
  - `POST /server/core/jar` 替换 JAR 后自动触发内置插件重新部署。

### 服务入口

- **`server/index.js`**（665 行）：
  - 实例化 `PluginAutoDeployer` 和 `CoreDetector`，注入 `ServerManager` 和 API 路由。

### 配置

- **`server/config.js`**：
  - 新增 `agent.whisperMaxResponseLength: 128`（whisper 模式回复最大长度）。
  - 新增 `agent.ingameMemoryDir: './mc-server/ingame_memory'`（记忆目录路径）。
  - 新增 `agent.privateMessageCommand: '/agentpm'`（私密消息命令标识）。

### 降级与异常处理

| 场景 | 行为 |
|------|------|
| 服务器不支持插件（Forge/Fabric/Vanilla） | PluginAutoDeployer 跳过部署，private.md 和 /agentpm 不可用 |
| usercache.json 查不到 UUID | IngameMemoryStore 返回错误，不创建目录 |
| ingame_memory 目录被删除 | 下次工具调用时 `ensureStructure()` 自动重建 |
| 世界文件被替换 | 启动时自动归档旧记忆到 `old_memory/<timestamp>/` |
| 归档超过 5 次 | 自动清理最旧的归档 |

### 未修改的文件

本次变更**未修改任何前端文件**，保持现有界面完全一致。
