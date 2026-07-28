# EasyMC Server Agent — 项目维护指南

> 本文档面向项目的二次开发与长期维护，逐文件给出架构定位、已知风险与改进建议。
> 生成时间：2026-07-09｜上次维护更新：2026-07-28

---

## 目录

- [项目总览](#项目总览)
- [启动与入口层](#启动与入口层)
- [后端：Express + Socket.IO 服务](#后端express--socketio-服务)
- [后端：Agent 模块（AI 核心）](#后端agent-模块ai-核心)
- [后端：Manager 层（业务管理器）](#后端manager-层业务管理器)
- [后端：Security 与 Permissions](#后端security-与-permissions)
- [后端：Sources 层（下载源解析）](#后端sources-层下载源解析)
- [后端：Download 层（下载服务与适配器）](#后端download-层下载服务与适配器)
- [后端：REST API 路由](#后端rest-api-路由)
- [前端：React SPA](#前端react-spa)
- [配置文件](#配置文件)
- [跨文件架构注意事项](#跨文件架构注意事项)

---

## 项目总览

EasyMC Server Agent 是一个本地运行的 Minecraft 服务器管理工具，集成 AI Agent 能力。技术栈：

| 层 | 技术 |
|---|---|
| 后端 | Node.js 18+, Express 4, Socket.IO 4 |
| 前端 | React 18, Vite, Tailwind CSS, lucide-react |
| AI | OpenAI SDK（兼容 DeepSeek 等接口） |
| 进程管理 | child_process spawn |
| 文件安全 | 自研 FileGuard 路径校验 |
| 权限 | 基于 ops.json 的 OP 等级系统 |

项目仅绑定 `127.0.0.1`，不对外暴露，是一个纯本地管理工具。

---

## 启动与入口层

### `start.js`（233 行）

**职责**：项目总入口，负责依赖检查、前端构建、配置初始化、Java 检测、启动 Express 服务并打开浏览器。

**维护建议**：
- `newestMtimeMs()` 递归比较 `src` 和 `dist` 的修改时间来判断是否需要重新 build，但如果 `dist/index.html` 被手动删除而 `src` 未改动，`ensureClientBuild()` 会因 `distTime >= sourceNewest` 判断跳过构建。需在条件中加 `!fs.existsSync(distIndex)` 的独立检查——目前代码逻辑是 `distTime >= sourceNewest && fs.existsSync(distIndex)`，已覆盖，但 `distTime` 在文件不存在时返回 0，逻辑是正确的。此处无问题，但建议加注释说明。
- `ensureDependencies()` 只检查 `node_modules` 是否存在，不验证依赖完整性。如果 `npm install` 中途中断，可能存在但不完整。建议加 `npm ci` 或 `npm verify` 作为可选校验。

### `start.bat` / `start.sh`

**职责**：平台启动脚本。

**维护建议**：
- `start.bat` 应检查 Node.js 是否安装，给出友好提示而非直接报错。
- `start.sh` 需确认在无 `xdg-open` 的环境下不会崩溃——当前已有 try/catch，可以。

---

## 后端：Express + Socket.IO 服务

### `server/index.js`（255 行，2026-07-28 从 685 行瘦身）

**职责**：Express + Socket.IO 主入口，实例化所有 Manager，注册初始状态推送与 Socket 域处理器注册，管理端口绑定。

**维护建议**：
- **Socket 事件已按域拆分**：所有 `socket.on()` 处理器迁至 `server/socket-handlers/`（terminal / server-control / java / agent-files / deploy / resources / chat 七个模块 + index.js 注册器）。index.js 只保留：初始状态推送（server:status / terminal:history / chat:sessions / download:queue）、chatMonitor 与 download queue 的事件转发、端口查找。新增事件请放入对应域模块。
- **`handle()` 包装器已删除**：它定义了但从未被任何处理器使用（此前的维护记录有误）。各处理器自行 try/catch 并 emit 特定错误事件，前端依赖这些特定事件名，改动时注意兼容。
- **`activeChatRun` 闭包陷阱**：`chat.js` 模块内 per-socket 闭包保存，在 `onConfirm` 回调中通过 `activeChatRun === chatRun` 做身份检查。这套模式可工作但脆弱——如果未来支持多 Socket 并发聊天，需要改为 per-session 跟踪。
- **`deepMerge` 不处理数组**：`config.local.json` 中的数组（如 `jvmArgs`）会被整体替换而非合并。这是当前设计意图（用户覆盖默认值），但需在文档中明确说明。
- **端口查找逻辑**：`findAvailablePort` 尝试 10 个端口，但只在启动时查找一次。如果运行中端口被占用（不太可能因为是本地），没有恢复机制。当前场景可接受。
- **`terminal:encoding` Socket 事件**（已迁至 `socket-handlers/terminal.js`）：前端 emit 后调用 `serverManager.setEncoding(encoding)`，成功后向历史插入"[EasyMC] 终端编码已切换为 X，仅对新输出生效"提示并重发 `terminal:history`。注意历史是旧编码解码的字符串，无法重解码。
- **`agent:upload_file` 曾坏的（2026-07-28 修复）**：`MAX_UPLOAD_BYTES` 常量此前被注释掉导致每次上传必抛 ReferenceError，拆分时在 `agent-files.js` 中定义了真实常量。
- **`app.get('*')` 通配路由**：将所有非 `/api` 请求交给前端 SPA。需确保新增加的静态资源路径（如字体）在 `express.static` 之前注册。当前顺序正确。
- **大体积 jar 上传（2026-07-28 修复）**：`/api/server/core/jar` 在全局 10MB json 解析器之前单独注册 150MB 解析器（body-parser 会跳过已解析的请求），服务端 jar（40-60MB，base64 膨胀 33%）可正常上传。

### `server/config.js`（91 行）

**职责**：默认配置定义，用户通过 `config.local.json` 覆盖。

**维护建议**：
- **`scheduler.tasks`**（2026-07-28 新增）：定时任务列表（restart/backup/broadcast），由 `scheduler-manager.js` 管理与校验，UI 可编辑。
- **`ui.avatarEmoji`**（2026-07-27 新增）：用户 emoji 头像，用于侧栏 API 设置按钮和聊天消息气泡。默认空串表示客户端随机选取；通过 `POST /config` 的 `ui` 分支保存。
- **`agent.ingameMemoryDir`** 支持相对路径和绝对路径。`IngameMemoryStore` 构造函数通过 `path.isAbsolute()` 判断：绝对路径直接使用，相对路径则拼接 `serverDir`。`server-manager.js` 和 `api.js` 中通过 `path.relative` 做了转换，确保一致性。
- **`agent.whisperMaxResponseLength`** 控制 whisper 模式下回复最大长度（默认 128）。与 `maxResponseLength`（默认 30）分开配置，避免记忆内容被截断。
- **`java.versionMap` 格式脆弱**：使用字符串范围如 `'1.20.5-1.21.11'` 作为 key，但 `JavaManager` 中的 `MC_JAVA_MAP` 使用函数式 `test` 做版本比较。两处定义可能不同步。建议统一为一处定义。
- **`agent.blockedCommands`** 与 `rules.js` 的 `PLAYER_BLACKLIST` 重复定义，且内容不完全一致。`config.js` 的列表包含 `'whitelist off'`（带参数），而 `rules.js` 的列表包含 `'save-off'`、`'defaultgamemode'` 等不在 config 中的条目。需统一到一处。
- **`download.curseForgeApiKey`** 依赖环境变量，但项目没有 `.env` 加载机制。如果用户不设置环境变量，CurseForge 永远不可用。建议在 `start.js` 中加 `dotenv` 支持或在 UI 提供输入。

---

## 后端：Agent 模块（AI 核心）

### `server/agent/agent-core.js`（405 行）

**职责**：AI Agent 核心，管理 OpenAI 客户端、chat 循环（工具调用循环）、玩家请求处理、重试逻辑。

**维护建议**：
- **双路径设计**：`chat()` 方法服务于 Web UI（admin 权限），`handlePlayerRequest()` 服务于游戏内 @agent 请求（受限权限）。两个方法的循环逻辑高度相似但各自独立，存在维护同步风险。建议提取共用的循环框架。
- **`conversationHistory` 内存泄漏**：`chat()` 方法在没有 `externalHistory` 时会往 `this.conversationHistory` 追加消息，但只在 `clearHistory()` / `reinit()` 时清空。如果用户长时间使用而不切换会话，数组会无限增长。当前代码主要走 `externalHistory` 路径（来自 ChatSessionManager），`conversationHistory` 分支是遗留代码，建议移除或标注为 deprecated。
- **工具调用循环上限**：`maxToolRounds` 默认 50，玩家请求固定 6 轮。建议将玩家请求的上限也改为配置化。
- **`_callWithRetry` 退避策略**：使用固定指数退避（1s, 2s, 4s），没有 jitter（随机抖动）。在高并发场景下可能导致重试风暴。当前为单用户本地工具，问题不大。
- **`handlePlayerRequest` 中 `onConfirmPlayer`** 永远返回 `false`——玩家无法通过游戏内确认高危操作。这是安全设计，但应在 prompts 中告知玩家"此操作需要在管理面板执行"。
- **错误处理粒度**：401 和 429 有专门处理，但其他 HTTP 状态码（如 403、500）统一走 generic 分支。建议增加 403（API key 权限不足）的提示。
- **`messages` 数组在循环中被 mutate**：`assistantMessage` 直接 push 到 messages，但 OpenAI SDK 返回的 message 对象可能包含不可序列化的属性。建议做一次浅拷贝再 push。

### `server/agent/chat-monitor.js`（275 行）

**职责**：监听 Minecraft 服务器终端输出，解析玩家聊天，检测 @agent 触发词和 /agentpm 私密消息，分发请求给 AgentCore，按消息类型选择广播或私聊回复。

**维护建议**：
- **`pmRegex` 与 `chatRegex` 并行**：`parseLine` 先尝试匹配 `pmRegex`（`[AgentPM]` 格式），失败再匹配 `chatRegex`（`<player> message` 格式）。如果未来新增更多消息入口（如 Discord 桥接），建议将解析器改为数组遍历模式，统一扩展。
- **回复路由依赖 `isWhisper` 布尔值**：`handleAgentRequest` 根据 `isWhisper` 选择 `tell` 或 `say`。如果未来需要更多回复方式（如 action bar、title），建议改为策略对象而非布尔分支。
- **自定义 Event 系统**：使用自己的 `on()`/`emit()` 实现（`this.listeners` 数组），而不是 Node.js `EventEmitter`。这导致不支持 `once()`、`removeAllListeners()` 等标准方法。建议继承 `EventEmitter`。
- **ANSI 正则**：`ANSI_REGEX` 在 `chat-monitor.js` 和 `server-manager.js` 中各定义了一次。应提取到共用模块（如 `shared/ansi.js`）。
- **冷却消息硬编码中文**：`say ${this.replyPrefix}: 请稍候再试` 和 `正在处理中，请稍候` 直接写死中文。如果项目要国际化，需提取到配置。
- **`processingTimeoutMs` 安全超时**：超时后只删除 `processing` Map 中的 key，但不取消正在进行的 API 调用。如果 API 调用最终返回，`handleAgentRequest` 的 `finally` 块会再次尝试删除（已删除，无副作用）。但广播回复可能在不期望的时间到达。建议在超时时也 abort 请求。
- **`stripLogPrefix` 多次 replace**：对同一行做了 4 次正则替换。性能影响可忽略（终端输出频率不高），但可合并为单次正则。
- **`isAgentReply` 检查**：通过检查 stripped line 是否以 `replyPrefix:` 开头来防止自回复。如果玩家名为 `[Agent]`（极端情况），会误判。概率极低但值得注意。

### `server/agent/tools.js`（614 行）

**职责**：定义 7 个 AI 可调用工具（execute_mc_command、server_manager、file_manager、broadcast_reply、server_properties、backup_world、ingame_memory）及执行逻辑。

**维护建议**：
- **`ingame_memory` 每次调用实例化 `IngameMemoryStore`**：无状态设计，每次调用重新读取 `usercache.json` 和文件系统。对低频调用可接受，但如果记忆操作频率增高（如每个 @agent 请求都读写记忆），建议改为单例 + 缓存。
- **`ingame_memory` 不做写入内容长度限制**：`content` 参数可以是任意长度字符串。如果 AI 生成了异常长的记忆内容，会直接写入文件。建议在写入前加最大长度检查（如 500 字符）。
- **工具定义与执行耦合**：`getToolDefinitions()` 返回 OpenAI function schema，`executeTool()` 用 switch-case 执行。新增工具需要改两处。建议用注册模式：每个工具一个对象 `{ name, schema, execute }`，自动生成定义列表。
- **`execute_mc_command` 输出轮询**：通过 100ms 轮询 TerminalManager 历史来捕获命令输出，最多等 2 秒。这种方式对即时反馈命令（如 `list`）有效，但对延迟输出的命令（如 `give` 后的日志）可能截断。建议改为事件驱动：注册一次性 listener 等待下一条匹配输出。
- **`file_manager` 的 `inspect_files`**：限制 12 个文件、每文件 12000 字节。这些限制应可配置。
- **`server_properties` 解析**：简单的 `key=value` 行解析，不处理多行值或注释行中的 `=`。Minecraft 的 `server.properties` 格式简单，当前实现可工作，但建议用 `js-yaml` 或专用 properties 解析器以更健壮。
- **`backup_world` 同步复制**：使用 `fs.cpSync` 递归复制世界目录。大世界可能阻塞事件循环。建议改为异步流式复制。
- **`backup_world` 的 `save-all` 等待**：固定等 2 秒，但 `save-all` 在大世界上可能需要更久。建议监听终端输出中的 "Saved the game" 消息。

### `server/agent/prompts.js`（135 行）

**职责**：定义 Admin 和 Player 的系统提示词，支持通过 `config.prompts` 自定义。包含游戏内记忆规则和私密消息模式提示。

**维护建议**：
- **提示词硬编码在代码中**：`DEFAULT_ADMIN_PROMPT` 和 `DEFAULT_PLAYER_PROMPT` 直接写在 JS 文件中。建议提取到外部 JSON/YAML 文件，便于非开发者修改。
- **Player prompt 中的 `preferably` 混用中英文**：`preferably 10-20 字` 中英文混排，应统一为中文。
- **`getAdminPrompt` 返回 `config.prompts?.admin || DEFAULT_ADMIN_PROMPT`**：如果用户在 config 中设了空字符串 `""`，会 fallback 到默认值（因为 `""` 是 falsy）。这可能不是用户意图。建议用 `config.prompts?.admin !== undefined ? config.prompts.admin : DEFAULT_ADMIN_PROMPT`。
- **Player prompt 模板替换**：使用简单的 `.replace()` 做模板变量替换。如果 `playerName` 包含 `{permissionLevel}` 等字符串，会导致错误替换。概率极低但建议用更安全的模板引擎或分步替换。
- **`{whisperHint}` 动态注入**：根据 `isWhisper` 参数替换为不同的中文提示。如果用户在 `config.prompts.player` 中自定义了 prompt 但没有包含 `{whisperHint}` 占位符，whisper 模式提示会被静默丢弃，玩家不会收到私密模式提醒。建议在文档中说明自定义 prompt 必须包含此占位符。

### `server/agent/ingame-memory-store.js`（358 行）

**职责**：游戏内记忆持久化存储，按玩家 UUID 隔离目录，管理公开/私有记忆文件，支持世界替换时自动归档。

**维护建议**：
- **`_resolveUuid` 每次读文件**：每次 UUID 解析都重新读取 `usercache.json`。在同一个 Agent 工具调用循环中如果多次读写记忆，会重复读取该文件。建议加内存缓存（TTL 或 per-request）。
- **`_readMemoryFile` 的 frontmatter 解析简单**：手写 `key: value` 按行解析。如果 value 中包含冒号（如 `createdAt: 2026-07-11T08:30:00Z`），`indexOf(':')` 取第一个冒号，后续内容作为 value，逻辑正确。但不支持多行值或嵌套结构。当前场景够用。
- **`archiveOldMemory` 使用 `fs.cpSync` + `fs.rmSync`**：先复制再删除，不是原子操作。如果在复制和删除之间崩溃，数据会同时存在于原位和归档中。重启后 `ensureStructure()` 会重建空结构，但旧数据可能残留。建议改为 `fs.renameSync`（原子操作），但跨目录 rename 在某些文件系统上不支持，`cpSync + rmSync` 是安全回退。
- **`isWorldReplaced` 时间对比逻辑**：比较 `level.dat` 的 `mtimeMs` 和 `meta.json` 的 `createdAt`。但如果用户手动修改了 `level.dat`（如用 NBT 编辑器），`mtime` 会更新，可能误判为世界替换。建议在 prompt 或文档中说明此限制。
- **`_writeMemory` 追加格式**：追加时在已有 body 后加 `\n- ${content}`。如果 body 为空，直接写 `- ${content}`。格式正确。但如果 AI 传入的 `content` 本身包含 `- ` 前缀，会出现 `- - xxx` 的双重前缀。建议在写入前 strip 掉前导 `- `。
- **`_cleanupOldArchives` 按 `ctimeMs` 排序**：`ctimeMs` 是文件创建时间。在某些文件系统上 `ctime` 是元数据变更时间而非创建时间。建议改为从目录名（ISO 时间戳）排序，更可靠。

---

## 后端：Manager 层（业务管理器）

### `server/managers/server-manager.js`（353 行）

**职责**：管理 Minecraft 服务器进程的启动、停止、重启、状态跟踪、stdin 通信。启动时自动部署内置插件和检测世界替换。支持终端编码热切换（iconv-lite）。

**维护建议**：
- **`ENCODING_JVM_ARGS`（2026-07-27 新增）**：启动 MC 时自动注入 `-Dfile.encoding=UTF-8`、`-Dstdout.encoding=UTF-8`、`-Dstderr.encoding=UTF-8`、`-Dsun.jnu.encoding=UTF-8` 等 6 个 JVM 参数，钉死 Java 端编码为 UTF-8（与 JDK 18+ JEP 400 默认一致），根治此前 GB2312 解码 UTF-8 字节流导致的中文乱码。用户 `jvmArgs` 中已含 `*-encoding=*` 参数时不注入（用户配置优先）。
- **`sendCommand()` stdin 编码对称（2026-07-27 修复）**：stdin 写入改用 `iconv.encode(command, this.encoding)`，此前固定以 UTF-8 写入而输出解码可切 GBK，导致中文命令乱码。
- **`setEncoding()` 未运行时保存选择（2026-07-27 修复）**：此前 `!this.process` 时静默丢弃新编码，现在始终保存 `this.encoding`，下次启动生效。
- **构造函数 4 个参数**：`config, javaManager, terminalManager, pluginAutoDeployer`。最后一个为可选参数（默认 null），向后兼容。但如果未来继续添加可选依赖，参数列表会变得冗长。建议改为 options 对象模式：`constructor(config, managers)`。
- **`archiveMemoryIfWorldReplaced` 每次启动都执行**：即使世界没有被替换，也会实例化 `IngameMemoryStore` 并调用 `ensureStructure()` 和 `isWorldReplaced()`。开销很小（几个文件 stat），但日志中不会留下"未检测到替换"的信息，调试时可加 verbose 日志。
- **`stop()` 的 Promise + 事件监听**：当前实现通过 `proc.on('exit', onExit)` 等待退出，避免了轮询。但 `proc.on('exit')` 在 `start()` 中已注册了一个 handler，此处再注册一个。Node.js 支持多 listener，可以工作，但调试时需注意。
- **`restart()` 固定等 2 秒**：等待端口释放。在大内存服务器上 stop 后端口释放可能更慢。建议改为轮询端口可用性。
- **`_setupTerminalStreams()` 提取方法**：iconv-lite 解码流 + readline 接口封装为独立方法，供 `start()` 和 `setEncoding()` 复用。每次切换编码时关闭旧 reader、重建新流。
- **`setEncoding(encoding)` 热切换**：返回 boolean 表示是否重建了解码流（进程未运行时仅保存选择、返回 false）。`index.js` 中 Socket handler 据此决定是否重发 terminal history。注意：历史缓冲里存的是已按旧编码解码的字符串，切换编码后旧乱码不可逆。
- **`archiveMemoryIfWorldReplaced` 处理 skipped**：`archiveOldMemory()` 返回 `{ skipped: true }` 时不再输出 undefined 路径，改为静默日志。

### `server/managers/plugin-auto-deployer.js`（59 行）

**职责**：服务器启动或 JAR 替换时，检测核心是否支持插件，自动从 `.easymc/plugins/` 复制内置插件到 `mc-server/plugins/`。

**维护建议**：
- **无条件覆盖已有插件**（设计意图）：`deployIfSupported()` 使用 `copyFileSync` 直接覆盖目标文件。这是期望行为——`.easymc/plugins/` 被视为内置插件的唯一权威源，确保每次启动后 `mc-server/plugins/` 中的内置插件与源一致。如果用户手动修改了同名插件，会被还原。如果需要用户自定义版本，应改用不同文件名。
- **`builtinPluginsDir` 可配置**：默认从 `<cwd>/.easymc/plugins/` 读取，可通过 `config.easymc.builtinPluginsDir` 覆盖。
- **无部署结果通知**：返回 `{ deployed, copied }` 对象但没有 emit 事件。Web UI 无法感知插件部署状态。如果需要 UI 展示，应集成到 Socket.IO 事件系统。

### `server/managers/terminal-manager.js`（157 行）

**职责**：终端输出管理，使用环形缓冲区存储历史，支持文件日志和搜索。

**维护建议**：
- **环形缓冲区设计优秀**：O(1) 追加和淘汰，适合高频终端输出。实现正确。
- **`_toArray()` 每次调用都分配新数组**：在 `getHistory()` 频繁调用时（如每个新连接的 Socket 都会 `getHistory()`），可能有性能开销。可以考虑缓存 `_toArray` 的结果，在 `addOutput` 时失效缓存。
- **`searchHistory` 线性扫描**：对大缓冲区（5000 条）做线性扫描可接受。如果需要更快的搜索，可以考虑维护一个倒排索引，但对当前规模不值得。

### `server/managers/java-manager.js`（381 行）

**职责**：Java 运行时检测、下载（Adoptium API）、版本映射、系统扫描。

**维护建议**：
- **`MC_JAVA_MAP` 与 `config.java.versionMap` 重复**：两处定义了 Minecraft 版本到 Java 版本的映射，且格式不同（一处用函数 test，一处用字符串范围 key）。应统一为单一数据源。
- **`detectJava` 使用 `execSync`**：同步阻塞 Node.js 事件循环。在服务器启动时可以接受，但如果 UI 触发重新检测（`/api/java/status`），会短暂阻塞所有 Socket 事件。建议改为 `exec` 异步版本。
- **`scanForJavas` 文件系统遍历**：对每个候选路径调用 `checkJavaAt`，而 `checkJavaAt` 执行 `java -version`。如果有大量候选路径，会串行执行多次子进程，耗时较长。建议用 `Promise.all` 并行化。
- **`downloadJre` 下载后不验证 SHA**：只验证了 Java 可执行性（`checkJavaAt`），但没有校验下载包的哈希。Adoptium API 返回的包有签名，但下载过程中可能被篡改。建议至少做文件大小校验。
- **`downloadJre` 的解压**：Windows 用 `extract-zip`，Linux/macOS 用 `tar`。但 Adoptium 对 macOS 也可能返回 zip。建议根据 `Content-Type` 或文件头判断格式而非仅靠 OS。
- **`getBundledJavaPath` 假设固定目录结构**：`jre-{version}/bin/java`。但 Adoptium 的 zip 解压后可能有一层嵌套目录（如 `jdk-21+35/bin/java`）。需要验证实际解压结构。

### `server/managers/deploy-manager.js`（229 行）

**职责**：一键部署流程——Java 检查、核心下载、目录创建、EULA 写入、SHA1 校验。

**维护建议**：
- **Forge fail-fast（2026-07-28 新增）**：Forge 官方发布的是 installer 而非服务端 jar，`deploy()` 开头直接返回明确错误（建议手动 `--installServer` 或改用 Fabric），不再静默部署不可启动的 jar。未来如需支持：运行 installer 生成 libraries 布局后改造 server-manager 的启动方式（run.bat/@win_args.txt）。
- **deploy 持久化（2026-07-28 修复）**：成功后通过 `utils/config-store.js` 的 `persistConfig` 写入 config.local.json（此前只改内存，重启丢失）；persist 失败不阻断部署。
- **`deploy()` 缺少原子性**：如果下载成功但目录创建失败，已下载的 jar 不会被清理。建议用 try-catch 在失败时回滚（删除已下载的 jar）。
- **`downloadCore` 的 SHA1 校验**：使用 `calculateSha1` 流式读取文件。实现正确。但 SHA256 校验只在 Paper 中有（来自 `paperScraper`），且 `deployManager` 只校验 SHA1。建议统一校验逻辑。
- **`setupDirectory` 创建固定目录列表**：`['plugins', 'mods', 'config', 'world', 'logs']`。但 Vanilla 服务器不需要 `plugins` 或 `mods` 目录。建议根据核心类型决定创建哪些目录。
- **`writeEula` 覆盖已有文件**：直接写 `eula=true\n`，不保留用户可能添加的注释。建议在文件已存在时不覆盖，或追加而非替换。
- **`isDeployed` 只检查 jar 存在**：不验证 jar 是否有效（可能是损坏的文件）。可以用 `CoreDetector` 做更深入的检查。

### `server/managers/plugin-manager.js`（137 行）

**职责**：Bukkit/Paper/Spigot 插件的安装、启用、禁用、删除、元数据读取。

**维护建议**：
- **`installFromUrl` 不验证 URL 安全性**：直接从任意 URL 下载 jar。恶意 URL 可能返回非 jar 文件。建议在下载后验证文件是否为有效 zip/jar。
- **`installFromUrl` 不做哈希校验**：与 `DownloadService.installJar` 不同，此处没有 SHA 校验。建议统一。
- **`readPluginMeta` 使用 `adm-zip` 同步读取**：`new AdmZip(jarPath)` 一次性加载整个 jar 到内存。大插件 jar 可能占用较多内存。建议用流式读取或限制文件大小。
- **`togglePlugin` 不检查服务器状态**：在服务器运行时重命名 jar 文件不会立即生效（需重启），但 UI 没有提示。建议在返回结果中加 `requiresRestart: true`。
- **`removePlugin` 移到 `.trash` 目录**：好的设计，可恢复。但 `.trash` 目录不会被自动清理。建议加一个定期清理或手动清空功能。
- **`PluginManager` 和 `ModManager` 代码几乎完全相同**：两者结构一模一样，只是目标目录不同。强烈建议提取一个 `JarManager` 基类。

### `server/managers/mod-manager.js`（150 行）

**职责**：Forge/Fabric Mod 的安装、启用、禁用、删除、元数据读取。

**维护建议**：
- **与 `PluginManager` 高度重复**：见上方建议，应提取基类。
- **Fabric metadata 解析正确**：`fabric.mod.json` 用 JSON.parse，没问题。
- **`installFromUrl` 的问题与 `PluginManager` 相同**：无 URL 验证、无哈希校验。

### `server/managers/chat-session-manager.js`（140 行）

**职责**：AI 聊天会话的持久化存储（JSON 文件），支持创建、加载、删除、重命名、追加消息、Token 用量统计。

**维护建议**：
- **`save()` 同步写文件**：每次 `appendMessage` 都触发 `save()`，将整个 sessions 数组序列化写入磁盘。当会话数量多、消息长时，会有性能问题。建议加 debounce 或改为增量写入。
- **无文件锁**：如果多个进程同时写 `.easymc/chat-sessions.json`，会损坏数据。当前是单进程工具，问题不大，但需注意。
- **`toModelHistory` 过滤**：只保留 `user` 和 `assistant` 角色的消息，丢弃 `tool` 和 `confirm` 消息。这是正确的——模型不需要看到中间工具调用记录。但如果有 `tool` 消息包含了重要的上下文（如命令执行结果），模型可能丢失上下文。建议考虑将 tool 结果摘要后包含在 user/assistant 消息中。
- **无会话数量限制**：sessions 数组无限增长。建议加上最大会话数限制（如 100），自动删除最旧的。
- **`titleFromMessage` 截断为 34 字符**：对中文消息可能截断在字中间（中文字符在 JS 中长度为 1，但显示宽度为 2）。建议按字节或显示宽度截断。
- **消息无大小限制**：单条消息可以是任意长度。如果 AI 返回超长回复，会增大存储文件。建议限制单条消息的最大长度。

### `server/managers/backup-manager.js`（167 行，2026-07-28 新增）

**职责**：世界备份生命周期——列表、创建、恢复、删除。备份是 `<serverDir>/backups/` 下的目录副本，新备份带 `meta.json`。

**维护建议**：
- **恢复的安全设计**：服务器运行中拒绝恢复；恢复前把当前世界挪为 `world-pre-restore-<时间戳>` 安全副本。`SAFE_NAME_REGEX` + 路径前缀检查防路径穿越（有测试覆盖）。
- **`_dirSize` 递归统计**：无 meta.json 的老备份在 `list()` 时实时计算大小，超大世界会慢（秒级）。如成为瓶颈，可给老备份补写 meta 或后台计算。
- **同步文件操作**：`fs.cpSync`/`rmSync` 阻塞事件循环，大世界备份/恢复时所有 Socket 事件会短暂停顿。与 tools.js 的 `backup_world` 同源问题，后续可统一改异步。

### `server/managers/scheduler-manager.js`（212 行，2026-07-28 新增）

**职责**：定时任务引擎（restart/backup/broadcast），30 秒 tick 检查 `nextRunAt`，任务持久化到 `config.scheduler.tasks`。

**维护建议**：
- **错过的任务不补跑**：`start()` 时所有任务向前重排，避免启动应用立即触发重启等破坏性动作。这是刻意设计，改动前想清楚。
- **tick 精度 30 秒**：`everyMinutes: 1` 的任务实际间隔 60–90 秒。如需更精准，缩小 TICK_MS 或改用 setTimeout 链。
- **任务执行无锁但有 `_running` 防重入**：长任务（如大备份）跨越多个 tick 不会并发重入，安全。
- **`computeNextRunAt` / `validateTaskInput` 已导出**：供测试直接使用，改动时同步更新 `__tests__/backup-scheduler.test.js`。

### `server/managers/core-detector.js`（205 行）

**职责**：检测 Minecraft 服务器核心类型和版本，通过读取 jar 内部文件或运行 `java -jar --version`。

**维护建议**：
- **缓存设计**：`_cache` 只在 `invalidateCache()` 时清空。如果 jar 被替换但没有调用 invalidate，会返回过期结果。`api.js` 中的 `POST /server/properties` 和 `POST /server/core/jar` 正确调用了 invalidate。
- **`_detectFromConsole` 运行 jar**：`java -jar server.jar --version` 会实际启动服务器进程（虽然 `--version` 参数会立即退出）。在某些核心上可能触发初始化逻辑。8 秒超时是合理的。
- **`_detectFromJar` 使用 `adm-zip`**：同 `plugin-manager` 的问题，大 jar 会占用内存。且如果 jar 损坏，`AdmZip` 可能抛异常。当前有 try-catch 保护。
- **检测优先级**：先从 jar 内部文件检测，失败再从控制台检测。但 Vanilla jar 的 `version.json` 可能在第一轮就成功，而 Paper jar 如果 `paper.yml` 不在根目录（在 `config/` 子目录），也可能被误判为 Vanilla。检测逻辑需要更细致的优先级排序。
- **`_inferNameFromPath`** 检查文件路径是否包含核心名称（如 "paper"、"forge"）。但如果用户重命名了 jar 为 `server.jar`，此方法无效。这是 fallback 手段，可以接受。

---

## 后端：Security 与 Permissions

### `server/security/file-guard.js`（106 行）

**职责**：路径安全校验，防止 AI Agent 读写项目敏感目录和文件。

**维护建议**：
- **`blockedDirs` 和 `blockedFiles` 硬编码**：列表在构造函数中写死。建议从配置读取，允许用户扩展。
- **符号链接检查**：`fs.realpathSync` 用于检测符号链接逃逸。但如果文件在检查后被替换为符号链接（TOCTOU 竞争），仍有风险。本地工具场景下可接受。
- **`validate` 在读模式下检查文件存在性**：`fs.realpathSync` 对不存在的路径会抛异常，被 catch 后返回 `allowed: false, reason: '路径不存在'`。但写模式下不检查存在性（因为可能要创建新文件）。逻辑正确。
- **`listWorkspaceFiles` 过滤不完整**：过滤了 `node_modules`、`.git`、`.claude`、`client`，但没有过滤 `.easymc`（包含聊天会话数据）和 `mc-server/logs`（可能很大）。建议加 `.easymc`。
- **Windows 路径分隔符**：`path.sep` 在 Windows 上是 `\`，`resolved.startsWith(this.projectRoot + path.sep)` 可以正确工作。但如果 `inputPath` 使用了 `/`（混合分隔符），`path.resolve` 会统一为 `\`，应该没问题。
- **未检查隐藏文件**：以 `.` 开头的文件（如 `.env`、`.gitignore`）部分被列入 `blockedFiles`，但不全面。建议添加规则：拒绝所有以 `.` 开头的文件（除了 `.easymc/` 下的会话文件）。

### `server/permissions/rules.js`（89 行）

**职责**：定义命令权限等级规则和玩家黑名单（唯一数据源）。

**维护建议**：
- **`isBlacklisted` 按词边界匹配（2026-07-28 修复）**：单词条目（`'op'`）匹配命令首词（`op Steve` 也拦截），多词条目（`'whitelist off'`）要求开头逐词一致。此前单词条目只做全串相等匹配，`op Steve` 会绕过黑名单落入"未知命令 OP2+"分支，构成 OP2 玩家提权漏洞。
- **未匹配命令默认要求 OP 2+**：这是一个安全默认值，好。但可能导致一些安全的命令（如 `seed`）被误拒。`seed` 已在 QUERY 规则中，没问题。但新命令出现时可能被误拒。

### `server/permissions/permission-manager.js`（117 行）

**职责**：从 `ops.json` 读取玩家 OP 等级，通过 chokidar 监听文件变化自动刷新。

**维护建议**：
- **`chokidar.watch` 可能监听不存在的文件**：如果 `ops.json` 不存在，chokidar 会在文件创建后才开始监听。需要确认 chokidar 的行为——默认会忽略不存在的文件。建议加 `awaitWriteFinish` 配置（已有）。
- **`opsCache` 直接存储 JSON.parse 结果**：`ops.json` 的格式是数组，直接存储为 `this.opsCache`。如果文件格式错误（不是数组），后续 `find` 调用会出错。`loadOps` 中有 try-catch，会回退为空数组，可以。
- **`getPlayerPermission` 大小写不敏感**：`op.name.toLowerCase() === playerName.toLowerCase()`。Minecraft 用户名大小写敏感但 Java 版用户名只允许特定字符，此实现是安全的。
- **`getLevelDescription` 描述与 `rules.js` 的描述不同**：`permission-manager.js` 中 level 1 描述为 "Moderator"，而 `rules.js` 中 BASIC level 1 描述为 "基础操作，需要 OP 1+"。建议统一描述来源。
- **`destroy` 关闭 watcher**：正确的资源清理。

---

## 后端：Sources 层（下载源解析）

### `server/sources/source-registry.js`（153 行）

**职责**：统一入口，为 Vanilla、Paper、Purpur、Fabric、Forge 提供版本列表和下载 URL。

**维护建议**：
- **各 API 超时统一为 10 秒**：在网络差的环境可能不够。建议从配置读取。
- **`getVanillaUrl` 发两次请求**：先获取 manifest，再获取版本详情。可以缓存 manifest 避免重复请求。
- **Paper 依赖 HTML 抓取**：`paperScraper.getLatestBuild` 通过解析 papermc.io 网页获取下载链接。网页结构变化会导致功能失效。建议监控 PaperMC 是否恢复了 API，或考虑使用社区维护的 API 代理。
- **Fabric URL 构造**：拼接 loader 和 installer 版本。如果 Fabric API 返回空数组（无稳定版本），`latestLoader` 为 `undefined`，URL 会包含 `undefined`。需加空值检查。
- **Forge 返回 installer jar**：`forge-{version}-installer.jar` 是安装器，不是服务端 jar。部署后需要运行安装器才能获得服务端。但 `deploy-manager.js` 的 `deploy()` 直接下载 jar 到 `server.jar` 位置，对 Forge 来说这是安装器而非服务端。这是一个已知的功能缺陷。

### `server/sources/mirror-detector.js`（已于 2026-07-28 删除）

经验证为死代码：仅在 `deploy-manager.js` 构造函数中被实例化，`getBestSource` / `detectAvailableSources` 从未被调用，BMCLAPI 镜像转换逻辑也未实现。已连同 deploy-manager 中的实例化一并移除；如需镜像选择功能，从 git 历史找回后需先实现官方 URL → 镜像 URL 的转换逻辑再接入 `deploy()`。

### `server/sources/paper-scraper.js`（79 行）

**职责**：通过 HTML 抓取 papermc.io 获取 Paper 下载链接。

**维护建议**：
- **HTML 抓取脆弱**：依赖 `fill-data.papermc.io` 域名和特定的 URL 格式。PaperMC 改版会导致失效。建议加错误降级提示。
- **`getLatestBuild` 返回类型不一致**：传 `targetVersion` 时返回单个对象或 null，不传时返回数组。这种多态返回容易导致调用方 bug。建议拆分为两个方法。
- **`getAvailableVersions` 调用 `getLatestBuild()` 不传参数**：获取所有版本的最新构建，然后提取版本号。但 `getLatestBuild()` 不传参数时返回的是数组而非单个对象，代码逻辑正确但容易混淆。
- **无版本号排序保证**：依赖 `papermc.io` 页面上链接的顺序。如果页面排序变化，版本列表顺序也会变。`.sort().reverse()` 做了客户端排序，可以。

### `server/sources/forge-parser.js`（82 行）

**职责**：解析 Forge Maven metadata XML 获取版本列表。

**维护建议**：
- **10 分钟缓存**：合理。Forge 版本不会频繁更新。
- **版本号解析正则**：`/^([\d.]+?)-/` 提取 MC 版本号。对 `1.20.1-47.4.5` 格式有效。但如果 Forge 改变版本号格式，需更新正则。
- **`getLatestBuildForMc` 取最后一个版本**：Maven metadata 中版本按时间排序，最后一个是最新的。但如果有 beta/alpha 版本混在中间，可能取到不稳定版本。建议加版本类型过滤。
- **XML 解析使用 `fast-xml-parser`**：同步解析。如果 XML 很大，会阻塞事件循环。Forge 的版本列表不会很大（几百个），可以接受。

---

## 后端：Download 层（下载服务与适配器）

### `server/download/download-service.js`（264 行）

**职责**：下载服务核心，管理适配器注册、搜索聚合、安装流程、哈希校验、安装并发控制。

**维护建议**：
- **适配器注册模式好**：`register()` 方法允许动态注册适配器。现有五个真实适配器：Modrinth、Server Core、Spiget、Hangar、CurseForge（2026-07-28 起，DisabledAdapter 占位已全部移除）。
- **安装并发控制（2026-07-28 落地）**：`maxConcurrentDownloads`（默认 2）通过信号量生效，超出的安装保持 queued 等待空位。此前配置存在但从未生效。
- **`search` 用 `Promise.allSettled`**：好的设计，单个适配器失败不影响其他结果。
- **`install` 的 `queueItem` 查找**：`this.queue.items.find(item => item.id === queueItem.id)` 在 success 和 error 分支都调用了。建议提取为局部变量。
- **`safeFileName` 清理不够全面**：替换了 `<>:"/\|?*`，但没有处理路径遍历（`..`）。虽然 `path.basename` 已经提取了文件名部分，应该安全。
- **`calculateHash` 流式读取**：正确的大文件哈希计算方式。
- **`installJar` 的 SHA1 校验**：只在 `file.hashes?.sha1` 存在时校验。Modrinth 返回 sha1 和 sha512，但手动 URL 安装的插件/Mod 没有哈希信息。

### `server/download/download-queue.js`（90 行）

**职责**：下载队列管理，基于 EventEmitter。

**维护建议**：
- **队列上限（2026-07-28 落地）**：100 条硬上限，`_trim()` 优先淘汰最旧的 complete/error 项，活跃项（queued/running）永不淘汰（有测试覆盖）。
- **`clearCompleted` 只过滤 `status !== 'complete'`**：不过滤 `status === 'error'` 的项目。错误项目会一直留在队列中（上限兜底）。
- **`update` 直接 mutate item**：`Object.assign(item, patch, { updatedAt: Date.now() })`。如果 patch 包含 `id` 或 `status` 等字段，会覆盖原有值。这可能是期望行为，但需注意。

### `server/download/download-cache.js`（57 行）

**职责**：TTL + LRU 缓存，支持 `get`、`set`、`wrap`。

**维护建议**：
- **LRU 淘汰（2026-07-28 落地）**：200 条硬上限，`get` 时刷新热度，Map 插入序即 LRU 序（有测试覆盖）。
- **不缓存 rejection（2026-07-28 修复）**：`wrap` 缓存的 Promise reject 后立即驱逐该 key，下次调用重试 loader。此前 rejected Promise 会在整个 TTL 内反复返回同一个错误。

### `server/download/adapters/core-adapter.js`（145 行）

**职责**：将 `DeployManager` 的核心部署能力包装为下载适配器。

**维护建议**：
- **`CORE_METADATA` 硬编码**：核心类型信息写死在代码中。如果新增核心类型（如 Folia），需要修改此处和 `deploy-manager.js` 的 `getCoreTypes()`。建议统一到一处定义。
- **`listFiles` 截断为 40 个版本**：某些核心（如 Vanilla）有数百个版本。只返回 40 个可能导致用户找不到需要的版本。建议加分页或增加限制。
- **`resolveFile` 的 fallback**：如果 `fileId` 不匹配，返回第一个文件。这可能导致安装错误的版本。建议在找不到匹配时抛异常。
- **`listFiles` 的缓存**：通过 `this.cache.wrap` 缓存版本列表。但 `DeployManager.getVersionList` 内部也有缓存（如 `ForgeParser` 的 10 分钟缓存）。双层缓存不是问题，但需注意一致性。

### `server/download/adapters/spiget-adapter.js`（161 行，2026-07-28 新增）

**职责**：SpigotMC 插件仓库（Spiget API v2，免 key）。仅 Plugins。

**维护建议**：
- **下载必须用 `/download/proxy`**：普通 `/download` 端点 302 到 spigotmc.org 后被 Cloudflare 403（实测）。proxy 端点有速率限制，单用户本地工具够用。
- **premium/external 资源被过滤**：无法经 API 下载，避免死安装。
- **文件名取自资源名**：`{插件名}-{版本}.jar`，`listFiles` 会额外拉一次资源详情（有缓存）。

### `server/download/adapters/hangar-adapter.js`（148 行，2026-07-28 新增）

**职责**：PaperMC Hangar 插件仓库（公开读 API，免 key）。仅 Plugins。

**维护建议**：
- **只装 Hangar CDN 直链**：`downloads[platform].downloadUrl` 为空（外部托管，如 GitHub 发布页）的版本返回 null 被过滤——外部 URL 指向 HTML 页面而非 jar。
- **平台优选 PAPER**：`normalizeVersion` 优先取 PAPER 下载，其次任意直链平台。

### `server/download/adapters/curseforge-adapter.js`（158 行，2026-07-28 新增）

**职责**：CurseForge 官方 API v1。需要 `download.curseForgeApiKey`（或 `CURSEFORGE_API_KEY` 环境变量），无 key 自动 disabled。

**维护建议**：
- **未经实网验证**：没有可用 key，代码按官方文档编写（gameId=432，classId 6=Mods/5=Bukkit Plugins）。首次配 key 使用后如遇问题优先检查 classId 与 modLoaderType 过滤。
- **distribution 受限文件被过滤**：`downloadUrl` 为 null 的文件无法经 API 下载。

### `server/download/adapters/modrinth-adapter.js`（186 行）

**职责**：Modrinth API v2 适配器，支持搜索、项目详情、版本文件列表。

**维护建议**：
- **`TYPE_MAP` 不完整**：只有 `Mods: 'mod'`。`Plugins` 没有映射到 `project_type: 'plugin'`，而是通过 `categories` facets 过滤。这可能导致搜索结果不够精确。Modrinth API 支持 `project_type=plugin`，建议加入 TYPE_MAP。
- **`inferType` 启发式判断**：通过 `categories` 是否包含 plugin loader 来判断类型。如果 Modrinth 数据不完整，可能误判。
- **`normalizeVersion` 的 `fileId`**：使用 `file.hashes?.sha512 || file.hashes?.sha1 || file.filename` 作为 fileId。这意味着 fileId 不稳定——如果 Modrinth 更新了文件的哈希，fileId 会变化。建议直接使用 Modrinth 的 version ID 作为 fileId。
- **`normalizeSearchHit` 的 `loaders`**：直接使用 `hit.categories` 作为 loaders。但 categories 包含非 loader 的标签（如 "fabric" 是 loader，"optimization" 不是）。建议用 `hit.loaders` 字段（如果 API 提供）。
- **无速率限制处理**：Modrinth API 有速率限制（300/min）。当前没有处理 429 响应。建议加重试逻辑或使用 `DownloadCache` 减少请求。
- **`sourceInfo` 的 `supports`**：写死为 `['Mods', 'Plugins']`。Modrinth 也支持 Shaders、Resource Packs 等，但项目当前不需要。

---

## 后端：REST API 路由

### `server/routes/api.js`（423 行）

**职责**：Express REST API 路由，提供配置管理、服务器状态、Java 检测、工作区文件列表、Agent 工具/提示词管理、下载搜索/安装、游戏内记忆归档、备份管理、定时任务等接口。

**维护建议**：
- **备份与定时任务路由（2026-07-28 新增）**：`/backups`（GET/POST + `/:name/restore` + DELETE）与 `/scheduler/tasks`（GET/POST + `/:id/toggle` + DELETE），分别委托 `backupManager` 与 `schedulerManager`，路由层只做错误码映射。
- **`POST /config` 的 `ui` 分支（2026-07-27 新增）**：支持保存 `ui.avatarEmoji`（emoji 头像）。`config.ui` 不存在时自动创建。
- **`POST /config` 直接修改内存中的 config 对象**：修改后调用 `agentCore.reinit()` 使新配置生效。但其他 Manager（如 `serverManager`、`terminalManager`）持有的 config 引用是否共享同一对象？如果 `loadConfig()` 返回的是 deepMerge 的新对象，各 Manager 可能持有不同副本。需确认——在 `index.js` 中，config 对象被传给所有 Manager，它们持有同一引用，所以 `api.js` 修改 `config.ai.apiKey` 会被所有 Manager 看到。可以工作。
- **`POST /config` 写入 `config.local.json`**：`JSON.stringify(config, null, 2)` 序列化整个 config 对象。但 config 对象可能被运行时添加了额外属性（如 `mc.version`、`mc.coreType` 在 deploy 时添加）。这些动态属性也会被写入文件，可能导致配置文件膨胀。
- **API Key 安全处理**：`GET /config` 返回 `apiKey: '***'`（已配置）或 `''`（未配置）。`POST /config` 只在 `apiKey !== '***' && apiKey !== ''` 时更新。设计正确，防止了前端回传掩盖的 key。
- **缺少输入验证**：`POST /server/properties` 接受任意 key-value 对。恶意输入可以写入 `key=../../../etc/passwd`。但 FileGuard 的 `validate` 会拦截路径逃逸。不过 key 本身会被写入 `server.properties` 文件，如果 key 包含换行符，可能注入额外的 properties 行。建议验证 key 只允许字母、数字、连字符。
- **`POST /server/core/jar` 上传**：接受 base64 编码的 jar 文件。`express.json({ limit: '10mb' })` 限制了请求体大小。但 base64 编码会使数据膨胀约 33%，所以实际文件大小限制约 7.5MB。对于 Minecraft 服务端 jar（通常 40-60MB）来说太小了。建议提高限制或使用 multipart 上传。
- **`GET /download/search` 无分页**：`downloadService.search` 返回最多 80 条结果。对于 REST API 应该支持分页参数。
- **缺少认证**：所有 API 端点无需认证。因为是本地工具（绑定 127.0.0.1），可以接受。但如果未来支持远程访问，需要加认证中间件。
- **`POST /server/archive-memory` 手动归档**：调用 `IngameMemoryStore.archiveOldMemory()`。`archiveOldMemory()` 会在归档前检查是否有实际玩家数据，空目录时跳过归档并返回 `{ skipped: true }`。
- **`GET /agent/prompts` 返回的 player prompt 包含模板占位符**：`getPlayerPrompt('{playerName}', '{permissionLevel}', '{permissionDescription}', config)` 会把占位符当 playerName 传入，输出中会包含替换后的内容。但占位符本身是大括号格式，`replace` 只会替换第一次出现的 `{playerName}`。如果 prompt 中有多个 `{playerName}`，都会被替换为字面量 `{playerName}`——等等，这不对。传入的 `playerName` 是 `'{playerName}'`，`replace` 会把 prompt 中的 `{playerName}` 替换为 `{playerName}`，结果不变。这实际上是对的——前端看到的 player prompt 保留了模板占位符。

---

### 前端：React SPA

### `client/src/App.jsx`（748 行）

**职责**：应用主组件（shell），管理 Socket.IO 状态中枢、sidebar 导航、页面路由。所有页面组件已提取到独立文件，通过 props-down 模式接收数据。

**维护建议**：
- **已从 2838 行拆分**：6 个页面域（Chat/Console/Download/Resource/Setup/Agent）均已独立。App.jsx 保留的是 App 层级固有职责——state 中枢、Socket 事件总注册、sidebar JSX、页面路由。
- **侧栏可拖拽调宽（2026-07-27 新增）**：aside 与 main 之间的分隔手柄（`role="separator"`）通过 `startSidebarDrag` 实现 pointer 拖拽，宽度限制 200–480px，持久化到 `localStorage`（`easymc-sidebar-width`），双击复位 288px。aside 宽度由 `sidebarWidth` state 以内联 style 控制（不再使用 `w-72`）。
- **API 设置中心入口（2026-07-27 新增）**：主题切换按钮右侧的圆形 emoji 按钮打开 `ApiSettingsModal`。`avatarEmoji` state 从 `GET /config` 的 `ui.avatarEmoji` 加载（空则随机），`saveApiSettings()` 把 AI 三项 + 头像一起 POST 到 `/config`。
- **状态管理**：App 组件持有所有核心状态（serverStatus、terminalLines、chatSessions 等）并通过 props 分发给子组件。自定义 Hook（`useDownloadQueue`、`useAgentStream`）已提取到 `hooks/` 目录。
- **Socket 事件监听**：master useEffect 在单处注册 15+ 事件监听器。虽然事件量大，但集中管理避免了遗漏清理。
- **`terminalEncoding` 同步**：useEffect 监听 `terminalEncoding` 状态变化，emit `terminal:encoding` 到后端触发 iconv-lite 解码流重建。
- **缺少 ErrorBoundary**：任何子组件抛异常仍会导致白屏。建议在 `main.jsx` 加全局 ErrorBoundary。
- **缺少代码分割**：所有组件在同一 bundle 中。建议使用 `React.lazy` + `Suspense` 做懒加载。

### `client/src/main.jsx`（14 行）

**职责**：React 应用入口，挂载到 DOM。

**维护建议**：
- 使用 `React.StrictMode`，在开发模式下会双重渲染。生产构建不受影响。可以。
- 缺少 ErrorBoundary 包裹。建议在 `<App />` 外层加一个全局 ErrorBoundary。

### `client/src/hooks/useSocket.js`（54 行）

**职责**：Socket.IO 连接管理 Hook，提供 `emit`、`on`、`connected` 状态。

**维护建议**：
- **Socket 单例在模块级创建**：`const socket = io(...)` 在模块加载时执行。如果页面在服务器启动前打开，会立即尝试连接并重试。`reconnectionAttempts: 10` 限制重试次数，之后不再重连。建议设为 `Infinity` 或更大值。
- **`on` 返回清理函数**：正确的设计，在 useEffect 中使用时会自动清理。
- **`emit` 不支持 Promise/ack**：只是简单的 `s.emit(event, data)`。如果需要服务端确认（如 `emit('event', data, callback)`），当前实现不支持。建议加 `emitWithAck` 方法。
- **Socket 连接 URL**：`window.location.origin` 在开发模式下（Vite dev server 端口 5173）会连接到 dev server 而非后端。需要配置 Vite proxy 或使用固定 URL。

### `client/src/hooks/`（3 个 Hook）

**文件**：`useSocket.js`、`useDownloadQueue.js`、`useAgentStream.js`

**职责**：Socket.IO 连接管理、下载队列管理、Agent Stream 消息管理。

**维护建议**：
- **`useSocket.js`**：Socket 单例在模块级创建，`on` 返回清理函数。`emit` 不支持 Promise/ack，如需服务端确认建议加 `emitWithAck` 方法。
- **`useDownloadQueue.js`**：从 App.jsx 提取的下载队列 Hook，管理下载进度和状态。
- **`useAgentStream.js`**：从 App.jsx 提取的 Agent Stream Hook，管理 stream 消息数组和连接状态。

### `client/src/utils/`（3 个工具文件）

**文件**：`download.js`、`format.js`、`fuzzySearch.js`

**职责**：下载资源装饰器、格式化辅助函数、模糊搜索算法。从 App.jsx 中提取的纯函数。

### `client/src/constants/`

**文件**：`app.js`（全局常量：`DOWNLOAD_TYPES`、`DOWNLOAD_SOURCE_OPTIONS`、`WELCOME_MESSAGES` 等）、`avatars.js`（2026-07-27 新增：emoji 头像候选列表 `AVATAR_EMOJIS` 与 `randomAvatarEmoji()`）。

### `client/src/components/` 目录结构

已按功能域拆分为 9 个子目录：

| 目录 | 包含组件 | 职责 |
|---|---|---|
| `agent/` | AgentStreamPage | Agent 实时活动流 |
| `chat/` | AgentChatPage, ChatMessage, ChatComposer, ChatInput, ToolActivityMessage, TypingBubble, buildChatItems | AI 聊天界面与会话管理；用户消息气泡显示 emoji 头像（`avatarEmoji` prop）；assistant 消息经 `MarkdownText` 渲染 Markdown（2026-07-28 起，react-markdown + remark-gfm，未启用 raw HTML） |
| `console/` | ServerConsolePage, ConsoleLine, InfoTile, ServerActionButton | 服务器终端、控制、状态面板 |
| `download/` | DownloadCenterPage, DownloadDetailsPanel, DownloadFilterButton, DownloadResultItem, DetailStat, ResourceIcon, SourceBadge | 下载中心（搜索、筛选、文件详情、安装） |
| `resource/` | ResourcePage, ResourceCard | Mods/Plugins 资源管理列表 |
| `server/` | BackupPage, SchedulerPage | 备份管理、定时任务（2026-07-28 新增，均懒加载） |
| `settings/` | ApiSettingsModal | API 设置中心弹窗（2026-07-27 新增）：emoji 头像选择 + AI Base URL/Model/API Key，高斯模糊背景，右下角保存 |
| `setup/` | BasicSetupPage, SetupRow, ToggleSwitch | 服务器基础设置（核心、Java、游戏模式等；AI 配置已迁入 settings/） |
| `ui/` | PageShell, Avatar, SidebarControls, ErrorBoundary, MarkdownText | 通用页面壳、侧栏控件、错误边界与 Markdown 渲染 |

### `client/src/styles/index.css`

**职责**：全局样式，Tailwind CSS 入口。

**维护建议**：
- **字体（2026-07-27 更换）**：全站 sans 字体已从 Roboto 换为 Google Sans Flex 可变字体（`public/fonts/GoogleSansFlex-Variable.ttf`，六轴可变，单文件覆盖 100–900 字重），通过 `truetype-variations` @font-face 注册（normal + italic）。SIL OFL 1.1 许可证文本随字体存放在 `public/fonts/OFL.txt`（OFL 要求分发时附带）。终端/代码仍使用等宽字体栈（JetBrains Mono → Consolas fallback）。
- 前端同时使用了 `mc-*` 前缀的自定义颜色和 `md-*` 前缀的 Material Design 颜色。建议统一颜色系统。

---

## 配置文件

### `config.local.json`

**职责**：用户本地配置，覆盖默认值。

**维护建议**：
- **包含明文 API Key**：`"apiKey": "sk-..."` 直接存储。虽然是本地文件，但如果不小心提交到 Git 会泄露。`.gitignore` 已包含此文件（已确认）。

### `package.json`

**职责**：项目依赖和脚本定义。

**维护建议**：
- **`postinstall` 脚本**：`cd client && npm install`。如果客户端依赖安装失败，根目录的 `npm install` 也会失败。这是期望行为。
- **版本号仍为 `1.0.0`**：与 `OUTPUT_TO_GITHUB` 中的版本（V0_0_4BETA）不一致。建议同步。

---

## 跨文件架构注意事项

### 0. ingame_memory 数据流

游戏内记忆系统涉及多个文件的协作，完整数据流如下：

```
游戏内消息:
  <playerA> @agent 记住我喜欢橡木           → chat-monitor.js (chatRegex, isWhisper=false)
  playerA: /agentpm 我的秘密基地在(100,20,300) → [AgentPM] 日志 → chat-monitor.js (pmRegex, isWhisper=true)

chat-monitor.js:
  handleAgentRequest(playerName, request, isWhisper)
    → agent-core.js: handlePlayerRequest(playerName, request, permission, isWhisper)
      → getContext(onConfirm, playerName, isWhisper) → context.callerPlayerName
      → getPlayerPrompt(..., isWhisper) → 注入 {whisperHint}
      → tools.js: executeTool('ingame_memory', args, context)
        → ingame-memory-store.js: readPublic/readPrivate/writePublic/writePrivate
          → usercache.json (name↔UUID)
          → mc-server/ingame_memory/<uuid>/public.md | private.md

回复路由:
  isWhisper=true  → serverManager.sendCommand('tell playerName ...')
  isWhisper=false → serverManager.sendCommand('say [Agent]: ...')

世界替换:
  server-manager.js: start() → archiveMemoryIfWorldReplaced()
    → ingame-memory-store.js: isWorldReplaced() → archiveOldMemory()

手动归档:
  POST /server/archive-memory → api.js → ingame-memory-store.js: archiveOldMemory()

插件部署:
  server-manager.js: start() → pluginAutoDeployer.deployIfSupported()
    → core-detector.js: detect() → supportsPlugins?
    → .easymc/plugins/*.jar → mc-server/plugins/*.jar
```

### 1. 重复定义统一情况（2026-07-28 已处理）

| 概念 | 现状 |
|---|---|
| 玩家黑名单 | ✅ 已统一：`permissions/rules.js` 的 `PLAYER_BLACKLIST` 为唯一数据源；`config.agent.blockedCommands` 是死配置（无任何消费方），已删除。同时修复两处 bug：`agent-core.js` 对 Set 误用 `.includes()` 导致玩家命令路径必抛 TypeError；`isBlacklisted` 单词条目只做全串匹配导致 `op Steve` 绕过黑名单（OP2 提权漏洞），现已改为按词边界匹配 |
| MC→Java 版本映射 | ✅ 已统一：`java-manager.js` 的 `MC_JAVA_MAP` 为唯一数据源；`config.java.versionMap` 是死配置，已删除 |
| ANSI 正则 | ✅ 已提取到共用模块 `server/utils/ansi.js`，`chat-monitor.js` 与 `server-manager.js` 均改为引用 |
| 核心类型列表 | ✅ 已统一到 `server/sources/core-types.js`（单一数组含部署向导中文字段与下载中心英文字段），`deploy-manager.js` 和 `core-adapter.js` 均改为引用 |

另：`sources/mirror-detector.js` 经验证为死代码（仅在 deploy-manager 构造函数实例化、无任何方法调用），已于 2026-07-28 删除；如需镜像选择功能可从 git 历史找回。

### 2. Plugin/Mod 代码重复

后端 `plugin-manager.js` 和 `mod-manager.js` 代码结构完全相同。应提取后端 `JarManager` 基类。前端已通过统一的 `ResourcePage` 组件合并了 Mods/Plugins 列表视图，消除了前端重复。

### 3. 前端组件拆分（已完成）

`App.jsx` 已从 2838 行拆分（当前 748 行，含侧栏拖拽与 API 设置中心入口逻辑），页面域已提取到独立目录。当前结构：
- `components/agent/` → AgentStreamPage
- `components/chat/` → AgentChatPage + 6 个子组件/工具
- `components/console/` → ServerConsolePage + 3 个子组件
- `components/download/` → DownloadCenterPage + 6 个子组件
- `components/resource/` → ResourcePage + ResourceCard
- `components/settings/` → ApiSettingsModal（2026-07-27 新增）
- `components/server/` → BackupPage + SchedulerPage（2026-07-28 新增）
- `components/setup/` → BasicSetupPage + SetupRow + ToggleSwitch
- `components/ui/` → PageShell + Avatar + SidebarControls
- `hooks/` → useSocket, useDownloadQueue, useAgentStream
- `utils/` → download, format, fuzzySearch
- `constants/` → app.js, avatars.js

App.jsx 保留 App 层级的固有职责（state 中枢、Socket 总注册、sidebar、路由）。

### 4. 错误处理一致性

后端 Socket.IO 事件处理器已通过 `handle()` 包装器统一捕获异步异常。需确认所有同步异常路径也已覆盖并 emit 错误事件。

### 5. 前端 ErrorBoundary 与代码分割（2026-07-28 已落地）

- `components/ui/ErrorBoundary.jsx`：全局错误边界，`main.jsx` 包裹整个 App，App.jsx 的 `<main>` 内再包一层页面级边界，组件崩溃显示可重试的回退 UI 而非白屏。
- 非默认页面（Stream/Tools/Prompts/Console/Resource/Setup/Download）已改为 `React.lazy` + `Suspense` 按需加载，主 bundle 从 287KB 降到 239KB；Chat 页保持直接引入以保证首屏速度。

### 6. 测试（2026-07-28 起已有基建）

已引入 Vitest（根目录 `npm test`），现有 49 个用例位于 `server/__tests__/`：
- `file-guard.test.js`（10）：路径校验（工作区逃逸、屏蔽目录/文件、写入限制、列表过滤）
- `rules.test.js`（11）：黑名单词边界匹配、OP 等级规则、未知命令默认 OP2+
- `terminal-manager.test.js`（9）：环形缓冲顺序/回绕/淘汰、监听器、清理与销毁
- `download-cache.test.js`（7）：TTL 过期、LRU 淘汰、in-flight 复用、rejection 不缓存、队列上限与活跃项保护
- `backup-scheduler.test.js`（12）：备份路径穿越拦截、恢复安全副本、运行时拒绝恢复、任务校验与 nextRunAt 计算

后续优先补充：`AgentCore` 的工具调用循环、`IngameMemoryStore` 读写与隐私鉴权、`ChatMonitor` 的 `chatRegex`/`pmRegex` 解析。
