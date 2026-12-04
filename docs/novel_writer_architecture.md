# 小说编写器系统架构设计文档

## 1. 核心设计理念与总体架构

设计一款兼顾**大纲设计**、**正文编写**与 **AI 协同**的小说编写器，核心在于**“结构化数据驱动 + 双向实时联动 + 上下文感知 AI”**：

```mermaid
flowchart TB
    A[大纲工作台<br/>树状 · 卡片 · 时间线] <--> B[统一节点数据层<br/>卷 / 章 / 场景 + 梗概]
    B <--> C[正文编辑器<br/>UniqueID · 双栏 · 专注模式]
    D[设定集与伏笔库<br/>独立工作台 · @引用] <--> B
    B --> E[持久化队列与导出<br/>task_queue · 加密备份 · EPUB]
```

* **统一文档树（Document Tree）**：将全书抽象为 `卷（Volume） → 章（Chapter） → 场景（Scene）` 的树形节点。每个节点同时持有大纲梗概（`synopsis`）、正文富文本（`content_json`）、纯文本副本（`content_text`）、软删除标记（`deleted_at`）与写作状态（`status`）。
* **本地优先（Local-First）**：数据存储在本地 SQLite 数据库中，配合持久化任务队列（`task_queue`）与独立归档快照，兼顾百万字长篇检索性能、崩溃恢复与防误删能力。
* **AI 协同而非聊天替代**：AI 能力（设计、审查、生成）通过统一的**上下文组装器（Context Assembler）**获取记忆，输出结构化 JSON 或编辑器行内 Diff，经作者确认后再回写数据库或正文。

---

## 2. 推荐技术栈

| 层级 | 推荐方案 | 选型理由 |
| :--- | :--- | :--- |
| **桌面端容器** | Tauri（或 Electron） | Tauri 安装包小、内存占用低，Rust 后端读写本地文件与 SQLite 性能极佳 |
| **前端框架** | React + TypeScript | 生态成熟，状态管理与富文本编辑器集成方案丰富 |
| **富文本引擎** | Tiptap（基于 ProseMirror） | 支持 `UniqueID` 块级标识、`transformPasted` 粘贴去重、`@引用`、Decoration 高亮与 Inline Diff |
| **本地存储** | SQLite + FTS5 外部内容表 | 触发器保障层级与同书约束；FTS5 `trigram` 外部内容表自动同步中文子串索引 |
| **AI 接入** | 多模型路由 + BYOK | 支持自带 API Key 或本地模型（Ollama），按任务复杂度自动分流推理与轻量模型 |

---

## 3. 完整数据库设计（SQLite Schema）

围绕核心节点表 `story_nodes` 串联书目、设定集、伏笔库、滚动摘要、版本快照、AI 审查记录与持久化任务队列，并通过外键与 `BEFORE INSERT / UPDATE` 触发器强制校验同书约束、角色类型与层级约束：

```mermaid
erDiagram
    books ||--o{ story_nodes : "包含"
    books ||--o{ lore_entries : "定义"
    books ||--o{ foreshadowings : "追踪"
    books ||--o{ node_snapshots : "归档"
    books ||--o{ task_queue : "调度"
    story_nodes ||--o{ node_lore_refs : "引用"
    lore_entries ||--o{ node_lore_refs : "被引用"
    story_nodes ||--o| chapter_summaries : "生成摘要"
    story_nodes |o--o{ node_snapshots : "关联快照"
    story_nodes ||--o{ ai_review_runs : "触发审查"
    ai_review_runs ||--o{ ai_review_issues : "产出问题"
```

```sql
PRAGMA foreign_keys = ON;

-- 1. 书目与全书核心设定（支持软删除回收站，防止误删整本书导致快照级联丢失）
CREATE TABLE books (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    genre TEXT,
    worldview_summary TEXT,          -- 全书核心世界观与主线纲要（Context Assembler 常驻）
    target_word_count INTEGER DEFAULT 0,
    deleted_at INTEGER DEFAULT NULL, -- 软删除时间戳（NULL = 正常；非空 = 在书库回收站）
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX idx_books_deleted ON books(deleted_at, updated_at DESC);

-- 2. 统一大纲树与正文节点（卷 / 章 / 场景，支持软删除回收站）
CREATE TABLE story_nodes (
    id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    parent_id TEXT REFERENCES story_nodes(id) ON DELETE CASCADE,
    node_type TEXT NOT NULL CHECK (node_type IN ('volume', 'chapter', 'scene')),
    title TEXT NOT NULL,
    sort_order REAL NOT NULL,        -- 浮点数中点排序，相邻差值 < 1e-6 时触发同级归一化重排
    synopsis TEXT DEFAULT '',        -- 大纲梗概
    content_json TEXT DEFAULT '',    -- Tiptap JSON（段落 attrs.blockId 存 nanoid）
    content_text TEXT DEFAULT '',    -- 纯文本副本，用于字数统计、AI 审查与全文检索
    word_count INTEGER DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'outline' CHECK (status IN ('outline', 'draft', 'final')),
    pov_character_id TEXT REFERENCES lore_entries(id) ON DELETE SET NULL,
    deleted_at INTEGER DEFAULT NULL, -- 软删除时间戳（NULL = 正常；非空 = 在回收站）
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX idx_nodes_book_parent ON story_nodes(book_id, parent_id, deleted_at, sort_order);

-- 3. 设定集（角色、地点、势力、道具、规则）
CREATE TABLE lore_entries (
    id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    category TEXT NOT NULL CHECK (category IN ('character', 'location', 'faction', 'item', 'rule')),
    name TEXT NOT NULL,
    aliases_json TEXT DEFAULT '[]',  -- 别名数组，用于 @自动补全 与正文实体识别
    summary TEXT DEFAULT '',         -- 一句话简介（超限裁剪时降级使用）
    attributes_json TEXT DEFAULT '{}', -- 扩展属性（境界、外貌、性格、当前持有者）
    is_core INTEGER DEFAULT 0,       -- 1 = 核心设定，优先注入 AI 上下文
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX idx_lore_book_cat ON lore_entries(book_id, category);

-- 4. 节点与设定的双向引用关系（反查角色出场章节）
CREATE TABLE node_lore_refs (
    node_id TEXT NOT NULL REFERENCES story_nodes(id) ON DELETE CASCADE,
    lore_id TEXT NOT NULL REFERENCES lore_entries(id) ON DELETE CASCADE,
    ref_source TEXT NOT NULL DEFAULT 'manual' CHECK (ref_source IN ('manual', 'mention', 'ai')),
    PRIMARY KEY (node_id, lore_id)
);
CREATE INDEX idx_refs_lore ON node_lore_refs(lore_id);

-- 5. 伏笔追踪库
CREATE TABLE foreshadowings (
    id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    tag TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'planted' CHECK (status IN ('planted', 'resolved', 'abandoned')),
    planted_node_id TEXT REFERENCES story_nodes(id) ON DELETE SET NULL,
    planned_resolve_node_id TEXT REFERENCES story_nodes(id) ON DELETE SET NULL,
    resolved_node_id TEXT REFERENCES story_nodes(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX idx_foreshadow_book_status ON foreshadowings(book_id, status);

-- 6. 滚动摘要与状态变更增量（章节定稿后异步更新）
CREATE TABLE chapter_summaries (
    node_id TEXT PRIMARY KEY REFERENCES story_nodes(id) ON DELETE CASCADE,
    timeline_marker TEXT DEFAULT '',
    plot_summary TEXT NOT NULL,
    character_deltas_json TEXT DEFAULT '[]', -- 入库前校验关联角色 ID 存在性
    source_hash TEXT NOT NULL,               -- 正文哈希，避免内容未变时重复调用 AI
    generated_at INTEGER NOT NULL
);

-- 7. 版本快照（独立归档：节点物理删除后快照仍保留）
CREATE TABLE node_snapshots (
    id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    node_id TEXT REFERENCES story_nodes(id) ON DELETE SET NULL,
    trigger_type TEXT NOT NULL CHECK (trigger_type IN ('auto', 'manual', 'pre_ai_edit')),
    title_snapshot TEXT NOT NULL,
    synopsis_snapshot TEXT NOT NULL,
    content_json_snapshot TEXT NOT NULL,
    word_count INTEGER NOT NULL,
    created_at INTEGER NOT NULL
);
CREATE INDEX idx_snapshots_node_time ON node_snapshots(book_id, node_id, created_at DESC);

-- 8. AI 审查批次与具体问题记录（持久化 block_id + quote + local_offset）
CREATE TABLE ai_review_runs (
    id TEXT PRIMARY KEY,
    node_id TEXT NOT NULL REFERENCES story_nodes(id) ON DELETE CASCADE,
    chapter_score INTEGER,
    summary TEXT,
    block_map_json TEXT DEFAULT '{}', -- 记录本次审查的 Pn <-> block_id 映射表
    model_name TEXT,
    created_at INTEGER NOT NULL
);

CREATE TABLE ai_review_issues (
    id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES ai_review_runs(id) ON DELETE CASCADE,
    node_id TEXT NOT NULL REFERENCES story_nodes(id) ON DELETE CASCADE,
    category TEXT NOT NULL CHECK (category IN ('lore_conflict', 'logic_hole', 'foreshadowing', 'pacing_style')),
    severity TEXT NOT NULL CHECK (severity IN ('error', 'warning', 'info')),
    block_id TEXT NOT NULL,           -- 编辑器段落持久化 attrs.blockId
    quote TEXT NOT NULL,              -- 原文精确片段，用于重开后校验高亮
    local_offset INTEGER DEFAULT -1,  -- 段落内字符起始偏移，加速二次定位
    reason TEXT NOT NULL,
    suggestion TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'accepted', 'ignored'))
);
CREATE INDEX idx_review_issues_node ON ai_review_issues(node_id, status);

-- 9. 持久化后台任务队列（支持崩溃恢复与指数退避重试）
CREATE TABLE task_queue (
    id TEXT PRIMARY KEY,
    book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    node_id TEXT REFERENCES story_nodes(id) ON DELETE CASCADE,
    task_type TEXT NOT NULL CHECK (task_type IN ('chunk_review', 'global_review', 'rolling_summary')),
    payload_json TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed', 'cancelled')),
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 3,
    next_retry_at INTEGER DEFAULT 0,
    last_error TEXT DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
);
CREATE INDEX idx_task_queue_sched ON task_queue(status, next_retry_at);

-- 10. 全书正文 FTS5 外部内容表 + 触发器自动同步（trigram 支持中文子串，1~2 字短词应用层 LIKE 兜底）
CREATE VIRTUAL TABLE story_nodes_fts USING fts5(
    title,
    synopsis,
    content_text,
    content='story_nodes',
    content_rowid='rowid',
    tokenize = 'trigram'
);

CREATE TRIGGER trg_fts_nodes_insert AFTER INSERT ON story_nodes
WHEN NEW.deleted_at IS NULL
BEGIN
    INSERT INTO story_nodes_fts(rowid, title, synopsis, content_text)
    VALUES (NEW.rowid, NEW.title, NEW.synopsis, NEW.content_text);
END;

CREATE TRIGGER trg_fts_nodes_delete AFTER DELETE ON story_nodes
WHEN OLD.deleted_at IS NULL
BEGIN
    INSERT INTO story_nodes_fts(story_nodes_fts, rowid, title, synopsis, content_text)
    VALUES ('delete', OLD.rowid, OLD.title, OLD.synopsis, OLD.content_text);
END;

CREATE TRIGGER trg_fts_nodes_update AFTER UPDATE ON story_nodes
BEGIN
    INSERT INTO story_nodes_fts(story_nodes_fts, rowid, title, synopsis, content_text)
    SELECT 'delete', OLD.rowid, OLD.title, OLD.synopsis, OLD.content_text
    WHERE OLD.deleted_at IS NULL;

    INSERT INTO story_nodes_fts(rowid, title, synopsis, content_text)
    SELECT NEW.rowid, NEW.title, NEW.synopsis, NEW.content_text
    WHERE NEW.deleted_at IS NULL;
END;

-- 11. 数据一致性触发器（覆盖 INSERT 与 UPDATE）：层级、同书、角色类型与快照归属校验
CREATE TRIGGER trg_nodes_validate_insert
BEFORE INSERT ON story_nodes
BEGIN
    SELECT RAISE(ABORT, 'volume cannot have parent_id')
    WHERE NEW.node_type = 'volume' AND NEW.parent_id IS NOT NULL;

    SELECT RAISE(ABORT, 'chapter parent must be a volume in the same book')
    WHERE NEW.node_type = 'chapter' AND (
        NEW.parent_id IS NULL OR NOT EXISTS (
            SELECT 1 FROM story_nodes p
            WHERE p.id = NEW.parent_id AND p.node_type = 'volume' AND p.book_id = NEW.book_id
        )
    );

    SELECT RAISE(ABORT, 'scene parent must be a chapter in the same book')
    WHERE NEW.node_type = 'scene' AND (
        NEW.parent_id IS NULL OR NOT EXISTS (
            SELECT 1 FROM story_nodes p
            WHERE p.id = NEW.parent_id AND p.node_type = 'chapter' AND p.book_id = NEW.book_id
        )
    );

    SELECT RAISE(ABORT, 'pov_character_id must reference a character in the same book')
    WHERE NEW.pov_character_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM lore_entries l
        WHERE l.id = NEW.pov_character_id AND l.category = 'character' AND l.book_id = NEW.book_id
    );
END;

CREATE TRIGGER trg_nodes_validate_update
BEFORE UPDATE OF parent_id, node_type, book_id, pov_character_id ON story_nodes
BEGIN
    SELECT RAISE(ABORT, 'volume cannot have parent_id')
    WHERE NEW.node_type = 'volume' AND NEW.parent_id IS NOT NULL;

    SELECT RAISE(ABORT, 'chapter parent must be a volume in the same book')
    WHERE NEW.node_type = 'chapter' AND (
        NEW.parent_id IS NULL OR NOT EXISTS (
            SELECT 1 FROM story_nodes p
            WHERE p.id = NEW.parent_id AND p.node_type = 'volume' AND p.book_id = NEW.book_id
        )
    );

    SELECT RAISE(ABORT, 'scene parent must be a chapter in the same book')
    WHERE NEW.node_type = 'scene' AND (
        NEW.parent_id IS NULL OR NOT EXISTS (
            SELECT 1 FROM story_nodes p
            WHERE p.id = NEW.parent_id AND p.node_type = 'chapter' AND p.book_id = NEW.book_id
        )
    );

    SELECT RAISE(ABORT, 'pov_character_id must reference a character in the same book')
    WHERE NEW.pov_character_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM lore_entries l
        WHERE l.id = NEW.pov_character_id AND l.category = 'character' AND l.book_id = NEW.book_id
    );
END;

CREATE TRIGGER trg_node_lore_refs_same_book_insert
BEFORE INSERT ON node_lore_refs
BEGIN
    SELECT RAISE(ABORT, 'node and lore_entry must belong to the same book')
    WHERE NOT EXISTS (
        SELECT 1 FROM story_nodes n
        JOIN lore_entries l ON l.id = NEW.lore_id
        WHERE n.id = NEW.node_id AND n.book_id = l.book_id
    );
END;

CREATE TRIGGER trg_node_lore_refs_same_book_update
BEFORE UPDATE OF node_id, lore_id ON node_lore_refs
BEGIN
    SELECT RAISE(ABORT, 'node and lore_entry must belong to the same book')
    WHERE NOT EXISTS (
        SELECT 1 FROM story_nodes n
        JOIN lore_entries l ON l.id = NEW.lore_id
        WHERE n.id = NEW.node_id AND n.book_id = l.book_id
    );
END;

CREATE TRIGGER trg_snapshots_same_book_insert
BEFORE INSERT ON node_snapshots
WHEN NEW.node_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'snapshot book_id must match node book_id')
    WHERE NOT EXISTS (
        SELECT 1 FROM story_nodes n
        WHERE n.id = NEW.node_id AND n.book_id = NEW.book_id
    );
END;

CREATE TRIGGER trg_snapshots_same_book_update
BEFORE UPDATE OF book_id, node_id ON node_snapshots
WHEN NEW.node_id IS NOT NULL
BEGIN
    SELECT RAISE(ABORT, 'snapshot book_id must match node book_id')
    WHERE NOT EXISTS (
        SELECT 1 FROM story_nodes n
        WHERE n.id = NEW.node_id AND n.book_id = NEW.book_id
    );
END;
```

### 3.1 `sort_order` 归一化与回收站恢复规则

* **`sort_order` 归一化策略**：DAO 层封装 `moveNode` 与拖拽排序方法，当检测到相邻兄弟节点 `sort_order` 差值小于 `1e-6` 时，在同一 SQLite 事务内按当前排序对同父节点下所有兄弟节点重新分配 `1000.0, 2000.0, 3000.0...` 整数间隔，彻底避免 double 精度耗尽。
* **回收站孤儿恢复策略**：恢复软删除节点时，若原父节点仍在回收站（`deleted_at IS NOT NULL`），则连同祖先节点一并恢复；若原父节点已被物理删除，则将章节自动挂入该书的“未归档恢复卷”（必要时自动创建兜底卷/章），确保严格满足层级触发器约束。

---

## 4. AI 协同层设计

### 4.1 三大核心 AI 模块、模型路由与持久化任务队列状态机

```mermaid
flowchart TB
    A[上下文组装器<br/>前文摘要 · 出场设定] --> B[AI 协同编排层<br/>模型路由 · task_queue]
    B --> C[AI 设计管线<br/>校验 · 修复 · 预览写库]
    B --> D[AI 分块审查<br/>分段并发 · 全局复核]
    B --> E[AI 续写与 Diff<br/>幽灵文本 · 改前快照]
```

* **模型路由策略**：按任务性质自动分流——**强推理模型**负责 AI 大纲设计、分块审查与全局复核；**低延迟模型**负责光标流式续写、片段润色与滚动摘要，支持用户在设置中按功能覆写绑定。
* **持久化任务队列（`task_queue`）状态机**：

```mermaid
stateDiagram-v2
    [*] --> pending : 入队(attempts=0)
    pending --> running : 调度器领取(并发槽位空闲)
    running --> completed : 执行成功并落库
    running --> pending : 应用崩溃重启恢复
    running --> failed : 超时 / API异常 / 校验失败
    failed --> pending : attempts < max_attempts (指数退避)
    failed --> [*] : 达到最大重试(状态栏告警)
    pending --> cancelled : 用户手动取消 / 章节删除
    running --> cancelled : AbortController 中断
    completed --> [*]
    cancelled --> [*]
```

| AI 模块 | 核心能力与交互形态 | 底层实现机制 |
| :--- | :--- | :--- |
| **AI 设计** | 世界观脑暴、分卷/分章大纲拆解、角色卡生成 | `JSON Schema 校验 → 畸形修复 → 预览勾选 → 事务写库` 完整闭环 |
| **AI 审查** | 设定冲突、逻辑漏洞、伏笔遗漏、节奏与错别字检测 | 滑动窗口分块扫描 + 全局复核，落库 `block_id + quote + local_offset` |
| **AI 生成** | 章纲扩写、光标处流式续写、选中段落润色/改视角 | Ghost Text 或 Inline Diff 展示，接受前自动写入 `pre_ai_edit` 快照 |

### 4.2 AI 审查精准定位、粘贴去重与状态语义

编辑器接入 Tiptap `UniqueID` 扩展，统一使用 `nanoid` 生成并持久化于段落的 `attrs.blockId`：
* **粘贴与旧数据迁移**：通过 Tiptap `transformPasted` 钩子拦截外部粘贴和内部复制，自动为缺失或冲突的段落重新生成 `blockId`；打开旧章节检测到缺失 `blockId` 时，自动批量补全并静默回存 `content_json`。
* **定位与恢复管线**：

```mermaid
flowchart LR
    A[1. 映射 blockId ↔ Pn<br/>保存至 block_map_json] --> B[2. AI 结构化审查<br/>返回 paragraph_id + 原话]
    B --> C[3. 段落内精确锚定<br/>计算 local_offset 并落库]
    C --> D[4. 持久化高亮恢复<br/>blockId + quote 校验]
```

* **`accepted` 状态语义澄清**：`accepted` 明确定义为**“作者已处理该问题”**（而非系统自动应用修改）。UI 按钮区分为**“定位到原文修改”**与**“标记已处理（`accepted`）/ 忽略（`ignored`）”**，更新状态后即时消除对应波浪线。

### 4.3 长章节分块审查与全局复核策略

1. **按段落切分 Chunk**：以完整段落为边界切分为约 2,500 字的块，相邻块保留 **1~2 个重叠段落**。
2. **并发审查与合并去重**：各 Chunk 入 `task_queue` 并发审查；合并时若重叠段落出现相同 `(block_id, quote)` 或高度重叠片段，保留严重度更高的一条。
3. **全局一致性复核（独立无原文模式）**：全局复核**不送入正文原文**，仅传入 `System Prompt + 本章大纲 + 伏笔状态 + 各 Chunk 摘要与初筛问题列表`（总输入控制在 6,000 Tokens 以内），专门检查整章节奏与大纲伏笔遗漏。

### 4.4 AI 设计结构化写回管线

```mermaid
flowchart LR
    A[模型输出 JSON] --> B[Zod Schema 强校验]
    B -->|校验失败| C[JSON Repair / 纠错重试]
    C --> B
    B -->|校验通过| D[预览与勾选抽屉]
    D --> E[SQLite 事务批量写入<br/>区间等分插值 sort_order]
```

* **批量插入 `sort_order` 算法**：向 `prevOrder` 与 `nextOrder` 之间批量插入 `N` 个节点时，按**区间 `N+1` 等分插值法**顺序计算（`prevOrder + (nextOrder - prevOrder) / (N + 1) * (i + 1)`）；若区间差值小于 `1e-6 * N`，则先在事务内触发同级归一化重排再插入。

---

## 5. Context Assembler（上下文组装器）

```mermaid
flowchart TB
    A[SQLite 状态库<br/>设定 · 摘要 · 大纲树] --> B[Token 预算分配器<br/>按模式动态配额]
    B --> C[最终 Prompt 载荷<br/>严控上限 · 零溢出]
    D[优先级裁剪队列<br/>超限先裁远期摘要] -.-> B
    E[章节定稿摘要器<br/>定稿触发 · 增量压缩] --> B
```

### 5.1 Token 预算分配方案

| 上下文槽位 | AI 设计（16K） | AI 分块审查（16K） | AI 全局复核（6K） | AI 续写（16K） |
| :--- | :--- | :--- | :--- | :--- |
| **System Prompt 与格式约束** | 10%（1,600） | 12%（1,920） | 15%（900） | 8%（1,280） |
| **全书核心世界观与主线** | 25%（4,000） | 10%（1,600） | 10%（600） | 7%（1,120） |
| **前文滚动摘要（近3章+远期卷）** | 30%（4,800） | 20%（3,200） | 0% | 18%（2,880） |
| **本章大纲与伏笔状态** | 20%（3,200） | 13%（2,080） | 25%（1,500） | 12%（1,920） |
| **出场角色卡与 `@引用` 设定** | 15%（2,400） | 15%（2,400） | 0% | 15%（2,400） |
| **正文 / Chunk 问题汇总** | 0% | 30%（4,800 单块正文） | 50%（3,000 摘要+问题） | 40%（6,400 光标前） |

**超限裁剪优先级**：`1. 合并远期章摘要为卷总纲 → 2. 非核心配角降级为一句话简介 → 3. 缩短光标前正文窗口（保留不少于 1,500 字）`。`System Prompt`、`本章大纲` 与 `近 2 章摘要` 永不裁剪。

---

## 6. UI 布局与核心交互规范

* **书库首页（多书管理入口）**：支持新建/编辑/软删除书籍、从书库回收站恢复、切换当前书目、展示全书目标字数进度条。
* **全局骨架与命令面板**：顶部导航栏支持切换 `[大纲 | 正文 | 设定集 | 伏笔库 | 回收站]`；全局 **`Cmd/Ctrl + K` 搜索命令面板**基于 FTS5 `trigram` 外部内容表 + 短词 `LIKE` 兜底，支持大纲、正文、设定的混合检索与高亮跳转。
* **独立设定集工作台与伏笔追踪面板**：设定集按角色/地点/势力/道具/规则分类管理并反查出场章节；伏笔面板按 `planted / resolved / abandoned` 流转追踪并在写作对应章节时主动提醒。
* **大纲视图与正文双栏视图**：

```mermaid
flowchart TB
    subgraph TopBar[顶部工具栏：树状 / 卡片看板 / 时间轴 · + 新建章 · AI 脑暴大纲]
    end
    subgraph Workspace[大纲工作区]
        direction LR
        Nav[分卷导航<br/>第一卷 · 起<br/>第二卷 · 承<br/>第三卷 · 转]
        subgraph Board[软木板卡片看板]
            direction LR
            C1[第1章 · 断崖<br/>状态：定稿<br/>梗概 + @人物]
            C2[第2章 · 密信<br/>状态：草稿<br/>拖拽重排中]
            C3[第3章 · 暗涌<br/>状态：大纲<br/>伏笔：玉佩]
        end
    end
    TopBar --- Workspace
```

```mermaid
flowchart TB
    subgraph Header[顶部栏：书名 · 大纲/正文/设定/伏笔/回收站 · Cmd+K搜索 · 专注模式 · 导出]
    end
    subgraph EditorLayout[三栏自适应写作工作区]
        direction LR
        Left[左栏：章节目录树<br/>第1章 · 断崖<br/>▶ 第2章 · 密信<br/>第3章 · 暗涌]
        subgraph Center[中栏：正文编辑区 65ch 居中]
            direction TB
            Rev[AI 审查波浪线高亮<br/>attrs.blockId + quote 定位]
            Diff[Inline Diff 预览块<br/>Tab 接受 · Esc 拒绝 · 重写]
        end
        Right[右栏：联动辅助面板<br/>Tab：大纲 / 设定 / AI审查<br/>定位修改 / 标记已处理 / 忽略]
    end
    Header --- EditorLayout
```

---

## 7. 数据安全、加密备份与 WebDAV 同步状态机

* **密钥与本地数据安全**：
  * 模型 API Key 与 WebDAV 凭据一律存入操作系统原生安全存储（Keychain / Credential Manager / Secret Service）。
  * 以**密码保护的加密 ZIP 备份包**为默认加密备份方案；SQLCipher 全库加密在阶段四先做技术 Spike 验证后再决定是否作为可选项开放。
  * 彻底物理删除一本书前，强制提示并默认导出一份加密备份包。
* **WebDAV 单写者锁与增量同步状态机**（严禁直接覆盖同步 SQLite 整库文件）：

```mermaid
stateDiagram-v2
    [*] --> Idle : 本地编辑模式
    Idle --> AcquiringLock : 触发同步 / 打开云端书目
    AcquiringLock --> SyncingPull : 远端无锁或租约已过期(抢占写入 lock.json)
    AcquiringLock --> ReadOnlyFallback : 远端锁被其他设备持有且未过期
    ReadOnlyFallback --> Idle : 提示仅只读或导出本地副本
    SyncingPull --> Merging : 拉取增量 JSON 快照包
    Merging --> ConflictPrompt : 同节点 source_hash 冲突
    ConflictPrompt --> SyncingPush : 用户完成 Diff 合并 + sort_order 归一化
    Merging --> SyncingPush : 无冲突(自动按时间戳合并与重排)
    SyncingPush --> LockRenewing : 上传本地增量包(心跳续期 lock.json)
    LockRenewing --> Idle : 主动释放锁或退出应用
```

---

## 8. 数据一致性校验清单（跨模块硬约束汇总）

所有模块（Rust 后端、DAO 层、Tiptap 编辑器、AI 管线与同步模块）在编码时必须严格遵守下表约束，禁止绕过：

| 校验项 | 约束内容 | 强制执行层 | 违规/异常兜底策略 |
| :--- | :--- | :--- | :--- |
| **节点层级合法性** | `volume` 无父节点；`chapter` 父节点必须是同书 `volume`；`scene` 父节点必须是同书 `chapter` | SQLite `BEFORE INSERT / UPDATE` 触发器 + DAO `moveNode` | 触发器 `RAISE(ABORT)` 回滚事务；回收站孤儿自动挂入“未归档恢复卷” |
| **POV 角色合法性** | `story_nodes.pov_character_id` 必须指向同书且 `category = 'character'` 的设定 | SQLite `BEFORE INSERT / UPDATE` 触发器 | 触发器 `RAISE(ABORT)` 拦截非法写入；角色删除时自动 `SET NULL` |
| **设定引用同书约束** | `node_lore_refs` 中节点与设定必须同属一个 `book_id` | SQLite `BEFORE INSERT / UPDATE` 触发器 | 触发器 `RAISE(ABORT)` 拦截跨书脏引用 |
| **快照归属一致性** | `node_snapshots.node_id` 非空时，其所属 `book_id` 必须与快照 `book_id` 一致 | SQLite `BEFORE INSERT / UPDATE` 触发器 | 触发器 `RAISE(ABORT)` 拒绝跨书关联；节点物理删后 `node_id` 置空但保留快照 |
| **`sort_order` 精度保护** | 相邻兄弟节点差值 `< 1e-6` 时不允许继续二分；批量插入需用 `N+1` 等分插值 | DAO 层 `moveNode` / 批量插入事务 | 在同一事务内按当前顺序重写同父节点下兄弟为 `1000.0, 2000.0...` |
| **软删除与 FTS5 同步** | 删除书或节点默认写 `deleted_at`；`story_nodes_fts` 仅索引 `deleted_at IS NULL` | SQLite `AFTER` 触发器（外部内容表） | 触发器自动增删 FTS 索引；1\~2 字中文短词由应用层 `LIKE` 兜底 |
| **段落 `blockId` 唯一性** | 正文每段 `attrs.blockId` 必须全局唯一且持久化（`nanoid`） | Tiptap `UniqueID` + `transformPasted` | 粘贴重复/缺失时自动重写；打开旧章缺失时静默补全并回存 `content_json` |
| **AI 审查持久化定位** | 落库必须保存 `block_id + quote + local_offset`；`accepted` 仅代表已处理 | AI 审查模块 + Decoration 插件 | 重开按 `block_id` 定位并用 `quote` 校验；校验失败降级为整段左侧提示 |
| **AI 修改前快照保护** | 任何 AI 改写/替换正文生效前必须留存历史版本 | Inline Diff 接受动作（前置钩子） | 强制在事务内先写 `node_snapshots`（`trigger_type = 'pre_ai_edit'`） |
| **任务队列幂等与恢复** | `task_queue` 状态流转严格受控，崩溃重启不丢失未完成任务 | `task_queue` 调度器 + 启动扫描 | 重启将残留 `running` 重置为 `pending`；单节点仅保留最新一次摘要任务 |
| **WebDAV 并发写入安全** | 禁止多端无锁覆盖 SQLite；双端新增同级章节需消除 `sort_order` 交叉 | 同步状态机（`lock.json` + 增量包） | 无锁降级只读；合并时按 `(sort_order, updated_at, id)` 重排并归一化 |
