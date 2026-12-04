# 小说编写器待办事项与工程落地清单

在架构设计、数据库 Schema、AI 提示词与 UI 规范完成后，后续需要按以下四个阶段完成工程落地与编码实现。

```mermaid
flowchart LR
    S1[阶段一：本地存储基座<br/>SQLite + 触发器 + task_queue] --> S2[阶段二：多工作台与编辑器<br/>书库 + UniqueID + 设定 + 搜索]
    S2 --> S3[阶段三：AI 协同与任务队列<br/>路由 + 写回 + 分块审查]
    S3 --> S4[阶段四：安全同步与测试矩阵<br/>加密ZIP + WebDAV锁 + 全套测试]
```

## 阶段一：项目初始化与本地存储基座

* \[ \] **搭建桌面端脚手架**：初始化 `Tauri + React + TypeScript + Vite`（或 Electron）项目，配置全局快捷键、窗口状态记忆与深浅色主题切换。

* \[ \] **集成 SQLite 与完整触发器约束**：

  * \[ \] 接入 SQLite 驱动，写入建表 SQL 与版本迁移脚本，确保开启 `PRAGMA foreign_keys = ON`。

  * \[ \] 配置 `story_nodes` 的 `BEFORE INSERT / UPDATE` 触发器（校验 `volume → chapter → scene` 层级、同书约束及 `pov_character_id` 必须为 `category = 'character'`）。

  * \[ \] 配置 `node_lore_refs` 与 `node_snapshots` 的 `BEFORE INSERT / UPDATE` 同书校验触发器。

  * \[ \] 创建持久化后台任务队列表 `task_queue`。

* \[ \] **实现核心数据访问层（Repository / DAO）**：

  * \[ \] `books` 表增删改查、软删除（`deleted_at`）及当前活跃书籍切换接口。

  * \[ \] `story_nodes` 树的递归加载（过滤 `deleted_at IS NULL`）、`moveNode` 专用移动方法，以及相邻 `sort_order` 差值小于 `1e-6` 时的同级归一化重排（`1000, 2000...`）。

  * \[ \] `lore_entries` 增删改查及 `node_lore_refs` 双向引用维护；`chapter_summaries.character_deltas_json` 入库前的角色 ID 存在性校验。

  * \[ \] `foreshadowings` 状态流转（埋设 → 计划回收 → 已回收 / 废弃）查询接口。

  * \[ \] 配置 `story_nodes_fts` 外部内容表（`content='story_nodes'`, `tokenize='trigram'`）及 `AFTER INSERT / UPDATE / DELETE` 自动同步触发器，并在应用层补齐 1\~2 字短词 `LIKE` 兜底。

## 阶段二：书库入口、工作台与正文编辑器

* \[ \] **构建书库首页（多书管理入口）**：

  * \[ \] 书架视图支持新建/编辑/软删除书籍、书库回收站恢复、彻底删除前强制提示导出加密备份，以及展示全书目标字数进度条。

* \[ \] **构建独立设定集工作台与伏笔追踪面板**：

  * \[ \] 设定集工作台：按角色/地点/势力/道具/规则分类 CRUD，支持扩展属性编辑，并在右侧反查该设定出场的所有章节列表。

  * \[ \] 伏笔追踪面板：按 `planted / resolved / abandoned` 状态分组展示，支持绑定埋设章节与计划回收章节，写到对应章节时主动提醒。

* \[ \] **构建多视图大纲工作台**：

  * \[ \] 左侧分卷/分章树状导航（支持折叠、新建、重命名、拖拽排序与移入回收站）。

  * \[ \] 主区软木板卡片看板（Corkboard）：展示状态标签、梗概预览与关联角色，支持跨卷拖拽与双击进入正文。

  * \[ \] 故事线时间轴视图（按卷或 POV 角色泳道展示章节进度）。

* \[ \] **实现全局搜索命令面板（`Cmd/Ctrl + K`）**：

  * \[ \] 对接 FTS5 `trigram` 外部内容表与短词 `LIKE` 兜底，支持大纲、正文、设定的混合检索与点击结果高亮跳转。

* \[ \] **搭建 Tiptap 正文编辑器**：

  * \[ \] 基础排版与 `UniqueID` 块级标识：接入 `UniqueID`（`nanoid` 存入 `attrs.blockId`），配置 `transformPasted` 粘贴/复制去重与补全，以及打开旧章节缺失 `blockId` 时的自动补写回存。

  * \[ \] `@` 设定引用扩展（Mention）：输入 `@` 检索 `lore_entries` 名称与别名，插入行内标签并支持悬停预览设定卡。

  * \[ \] 专注模式（Zen Mode）：快捷键 `Cmd/Ctrl + \` 隐藏左右栏与顶部栏，仅保留居中 `65ch` 编辑区。

  * \[ \] 右侧联动面板：实现 `本章大纲 | 出场设定 | AI 审查 | 历史快照` 四个 Tab 页及与编辑器的双向联动。

## 阶段三：AI 协同管线、任务队列与编辑器插件

* \[ \] **模型配置、路由策略与密钥管理（BYOK）**：

  * \[ \] 设置页支持配置多个模型提供商（OpenAI 兼容接口、Gemini、Claude、本地 Ollama）及**模型路由策略**（大纲/审查默认走强推理模型，续写/摘要走低延迟模型，支持按功能覆写）。

  * \[ \] 使用系统安全存储（Keychain / Credential Manager）加密保存 API Key 与外部同步凭据。

* \[ \] **构建持久化后台任务队列（`task_queue`）**：

  * \[ \] 严格按 `task_queue` 状态机（`pending → running → completed / failed / cancelled`）调度分块审查与滚动摘要任务，支持并发限流、指数退避重试、取消中断，以及应用启动时将残留 `running` 重置为 `pending` 自动恢复。

* \[ \] **实现 Context Assembler（上下文组装器）**：

  * \[ \] 编写 Token 估算工具与四模式（设计 16K / 分块审查 16K / 全局复核 6K / 续写 16K）动态配额分配逻辑。

  * \[ \] 实现超限优先级裁剪队列（折叠远期摘要、降级配角简介、控制正文窗口）。

* \[ \] **实现 AI 设计结构化写回管线**：

  * \[ \] 编写大纲树与设定集输出的 Zod Schema 校验器，以及畸形 JSON 的 `JSON Repair` 容错修复与纠错重试逻辑。

  * \[ \] 实现“AI 脑暴预览与勾选抽屉”，支持勾选条目后通过 SQLite 事务批量写入，并采用**区间 `N+1` 等分插值法**计算 `sort_order`（区间过窄时先归一化）。

* \[ \] **接入流式生成与 Inline Diff 插件**：

  * \[ \] 封装流式 SSE 请求与 `AbortController` 中断控制。

  * \[ \] 编写 Tiptap Ghost Text（光标续写）与 Inline Diff（划词润色/扩写）扩展，绑定 `Tab` 接受、`Esc` 拒绝快捷键。

  * \[ \] 在“采纳 AI 修改”动作前强制触发写入 `node_snapshots`（`pre_ai_edit`）。

* \[ \] **实现长章节分块审查、持久化高亮与状态流转**：

  * \[ \] 实现滑动窗口分块审查（按完整段落切分为约 2,500 字/块，保留 1\~2 段重叠）、`(block_id, quote)` 合并去重与无原文全局一致性复核。

  * \[ \] 发送正文前建立 `Pn ↔ block_id` 映射并存入 `ai_review_runs.block_map_json`，问题落库持久化保存 `block_id + quote + local_offset`。

  * \[ \] 重开章节时先按 `block_id` 定位段落再用 `quote` 校验，生成 ProseMirror `Decoration.inline` 波浪线，并通过 `tr.mapping` 防止编辑漂移。

  * \[ \] 审查面板区分为**“定位到原文修改”**与**“标记已处理（`accepted`）/ 忽略（`ignored`）”**，更新状态后即时消除对应波浪线。

* \[ \] **接入后台滚动摘要任务**：

  * \[ \] 章节标记为 `final` 或 `source_hash` 变动时，推入 `task_queue` 异步生成摘要并写入 `chapter_summaries`。

## 阶段四：安全备份、防冲突同步与完整测试矩阵

* \[ \] **回收站与独立归档快照**：

  * \[ \] 实现基于 `deleted_at` 的回收站列表与恢复逻辑（祖先在回收站则连同恢复；祖先已物理删除则自动挂入“未归档恢复卷”）。

  * \[ \] 实现定时自动快照、手动存档点、历史快照面板的 Diff 对比回滚，以及节点物理删除后的独立快照归档恢复。

* \[ \] **多格式导出与加密备份**：

  * \[ \] 支持按卷或全书导出为 `TXT`、`Markdown`、`DOCX` 与 `EPUB`（含目录与封面元数据）。

  * \[ \] 实现**密码保护的加密 ZIP 备份包**导出与导入恢复；针对 SQLCipher 全库加密先做一次 Tauri `rusqlite` 技术 Spike 验证，确认可行性后再决定是否作为可选项开放。

* \[ \] **WebDAV 单写者锁与增量同步**：

  * \[ \] 严格按同步状态机实现 `Idle → AcquiringLock → SyncingPull → Merging → SyncingPush` 流程，禁止直接覆盖同步 SQLite 整库；远端锁被占用时自动降级为 `ReadOnlyFallback`。

  * \[ \] 实现双端新增节点 `sort_order` 冲突解决：按 `(sort_order ASC, updated_at ASC, id ASC)` 稳定排序并触发同级归一化重排，同节点内容冲突时弹可视化 Diff 合并 UI。

* \[ \] **完整测试与性能验证矩阵（逐项对照《数据一致性校验清单》）**：

  * \[ \] **数据库与触发器测试**：覆盖建表、迁移脚本、`BEFORE INSERT / UPDATE` 层级与同书触发器、`pov_character_id` 角色类型校验、`books` 软删除及回收站孤儿恢复边界。

  * \[ \] **DAO 与重排测试**：验证 `sort_order` 连续拖拽至 `< 1e-6` 触发归一化重排、AI 批量等分插值、双向引用清理与 FTS5 外部内容表实时一致。

  * \[ \] **AI Mock 与容错测试**：模拟流式中断、指数退避重试、畸形 JSON 修复与 Zod Schema 拦截。

  * \[ \] **分块审查合并去重集成测试**：Mock 多 Chunk 返回，验证重叠段落 `(block_id, quote)` 去重、高严重度保留及全局复核检出整章伏笔遗漏。

  * \[ \] **审查锚定偏移与粘贴测试**：验证复制粘贴/外部粘贴 `blockId` 去重补全，以及段落增删改后 `block_id + quote + local_offset` 的恢复准确率。

  * \[ \] **导出、WebDAV 与崩溃恢复测试**：校验 `EPUB/DOCX` 结构、加密 ZIP 加解密、租约锁抢占/只读降级、双端 `sort_order` 合并，以及强退重启后自动快照和 `task_queue` 未完成任务恢复。

  * \[ \] **百万字性能压测**：构造 300+ 章节测试集，验证大纲树渲染流畅度、FTS5 `trigram` 中文检索召回率与延迟、以及 Tiptap 长章节输入响应。