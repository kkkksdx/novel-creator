# Novel Creator

辅助写小说的 Agent 应用。核心资产是结构化的「故事圣经 + 大纲树」，不是生成出来的文字。

## 状态

设计完成，开发进行中。当前进度见 [开发计划](docs/开发计划.md) §6。

## 文档

| 文档 | 内容 |
|---|---|
| [应用创作约定](docs/应用创作约定.md) | 编号化的硬约束，**冲突时以它为准** |
| [应用大纲](docs/应用大纲.md) | 产品定位、数据模型、Agent 分工、里程碑 |
| [大纲模块设计](docs/大纲模块设计.md) | M1 的 schema、R01–R15、提示词骨架 |
| [技术栈](docs/技术栈.md) | 包与版本、必改配置、实测记录 |
| [开发计划](docs/开发计划.md) | 任务清单、交接协议、进度 |

## 快速开始

```bash
pnpm install
cp .env.example .env.local   # 填 DEEPSEEK_API_KEY
pnpm dev                     # http://localhost:3000
```

## 常用命令

```bash
pnpm test        # 单元测试
pnpm typecheck   # 类型检查
pnpm lint        # 静态检查
pnpm build       # 生产构建
```

## 目录

```
src/app/       Next.js 路由
src/domain/    纯逻辑：schema 与校验器（零 IO）
src/server/    数据库、模型网关、编排
docs/          设计与约定
```
