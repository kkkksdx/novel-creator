# Novel Creator

[![CI](https://github.com/kkkksdx/novel-creator/actions/workflows/ci.yml/badge.svg)](https://github.com/kkkksdx/novel-creator/actions/workflows/ci.yml)

辅助写小说的 Agent 应用。核心资产是结构化的「故事圣经 + 大纲树」，不是生成出来的文字。

介绍页：<https://kkkksdx.github.io/novel-creator/>（源码为 `public/intro.html`，本地可直接开 `localhost:3000/intro.html`）

## 状态

M0–M4 的功能开发已完成，**199 条测试全绿**，并已在真实模型上跑通完整链路（节拍 → 流式正文 → 审校），单章成本约 ￥0.046。

详见 [开发计划](docs/开发计划.md) 的进度表与断点说明。

## 能做什么

| 模块 | 能力 |
|---|---|
| 立项 | 选题材档位（网文 / 文学向）→ 10 套模板 → 三问落种子草稿 |
| 故事圣经 | 人物、世界观、术语、文风的增删改查 |
| 大纲 | 章节增删改、15 条确定性规则校验、按需查重 |
| 写作 | 场景节拍 → 流式正文 → 人工改字（带覆盖保护）→ 审校意见 → 状态回写 → 锁定 |
| 一致性 | 改设定后查影响面（关键词 + 语义混合召回） |
| 治理 | 版本历史与回滚、成本面板、整本 Markdown 导出 |

## 文档

| 文档 | 内容 |
|---|---|
| [应用创作约定](docs/应用创作约定.md) | 编号化的硬约束，**冲突时以它为准** |
| [应用大纲](docs/应用大纲.md) | 产品定位、数据模型、Agent 分工、里程碑 |
| [大纲模块设计](docs/大纲模块设计.md) | schema、R01–R15、提示词骨架 |
| [技术栈](docs/技术栈.md) | 包与版本、必改配置、实测记录 |
| [开发计划](docs/开发计划.md) | 任务清单、交接协议、进度 |
| [需求池](docs/需求池.md) | 后续需求的登记、优先级与状态 |

## 快速开始

```bash
pnpm install
cp .env.example .env.local   # 填 DEEPSEEK_API_KEY
pnpm db:migrate              # 建库
pnpm dev                     # http://localhost:3000
```

首次运行 embedding 会从 `hf-mirror.com` 下载模型（约 24MB）到 `data/models`，之后离线可用。

运行日志写在 `data/logs/app-YYYY-MM-DD.jsonl`（一行一个 JSON，保留 14 天），也可以在应用内打开 `/logs` 查看与筛选。可用环境变量调整：`LOG_LEVEL`（默认 `info`）、`LOG_KEEP_DAYS`（默认 `14`）、`LOG_DIR`、`LOG_ENABLED=false` 关闭。

## 常用命令

```bash
pnpm test          # 单元测试（199 条，不联网）
pnpm typecheck     # 类型检查
pnpm lint          # 静态检查
pnpm build         # 生产构建
pnpm db:generate   # 生成迁移
pnpm db:migrate    # 执行迁移
pnpm bench:embed   # embedding 基准
```

## 目录

```
src/app/       Next.js 路由与 server actions
src/domain/    纯逻辑：schema、校验规则（零 IO）
src/server/    数据库、模型网关、检索、编排
src/components/ 客户端组件
docs/          设计与约定
public/        静态资源（intro.html 即介绍页，同时由 Pages workflow 发布）
data/          运行时数据（SQLite 与模型缓存，不进版本库）
```

## 已知缺口

- 修改设定后的影响面提示是「查看」而非「强制」，不会阻断保存。
- 失败的模型调用在 `run_traces` 里记不到 token（上游错误时拿不到 usage），只知耗时与错误信息。
