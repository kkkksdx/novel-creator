import {
  blob,
  index,
  integer,
  sqliteTable,
  text,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';

/** 可变实体共用的审计列（DAT-01 / DAT-03） */
const audited = {
  version: integer('version').notNull().default(1),
  createdAt: integer('created_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdateFn(() => new Date()),
  deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
};

export const profileValues = ['webnovel', 'literary'] as const;
export const bibleKindValues = ['character', 'world', 'glossary', 'style'] as const;
export const outlineLevelValues = ['premise', 'arc', 'chapter', 'beat'] as const;
export const outlineStatusValues = ['draft', 'checked', 'locked', 'stale'] as const;
export const foreshadowStatusValues = ['open', 'paid', 'abandoned'] as const;
export const revisionSourceValues = ['agent', 'human', 'system'] as const;

/** 项目：一本书一个 */
export const projects = sqliteTable('projects', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  title: text('title').notNull(),
  profile: text('profile', { enum: profileValues }).notNull().default('webnovel'),
  genre: text('genre').notNull().default(''),
  targetWords: integer('target_words').notNull().default(100_000),
  ...audited,
});

/** 故事圣经条目：人物 / 世界观 / 术语 / 文风 */
export const bibleEntities = sqliteTable(
  'bible_entities',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    kind: text('kind', { enum: bibleKindValues }).notNull(),
    name: text('name').notNull(),
    // 具体字段形态由 domain/schema.ts 的 zod 定义（T0.6），这里只做存储
    payload: text('payload', { mode: 'json' })
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    ...audited,
  },
  (t) => [index('bible_entities_project_kind_idx').on(t.projectId, t.kind)],
);

/** 大纲树：premise → arc → chapter → beat */
export const outlineNodes = sqliteTable(
  'outline_nodes',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    level: text('level', { enum: outlineLevelValues }).notNull(),
    parentId: text('parent_id').references((): AnySQLiteColumn => outlineNodes.id),
    sortIndex: integer('sort_index').notNull().default(0),
    status: text('status', { enum: outlineStatusValues }).notNull().default('draft'),
    // 按 level 分化的结构，zod 校验后写入（DAT-04 候选 → 正式）
    payload: text('payload', { mode: 'json' })
      .$type<Record<string, unknown>>()
      .notNull(),
    ...audited,
  },
  (t) => [
    index('outline_nodes_project_level_idx').on(t.projectId, t.level, t.sortIndex),
    index('outline_nodes_parent_idx').on(t.parentId),
  ],
);

/** 伏笔账本：埋在哪、计划在哪收 */
export const foreshadows = sqliteTable(
  'foreshadows',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    name: text('name').notNull(),
    setupNodeId: text('setup_node_id')
      .notNull()
      .references(() => outlineNodes.id),
    payoffNodeId: text('payoff_node_id').references(() => outlineNodes.id),
    status: text('status', { enum: foreshadowStatusValues }).notNull().default('open'),
    note: text('note').notNull().default(''),
    ...audited,
  },
  (t) => [index('foreshadows_project_idx').on(t.projectId, t.status)],
);

/** 语义检索用的文本块向量；BLOB 存 Float32，进程内算余弦 */
export const embeddings = sqliteTable(
  'embeddings',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    refType: text('ref_type', { enum: ['chapter', 'bible', 'draft'] }).notNull(),
    refId: text('ref_id').notNull(),
    chunkIndex: integer('chunk_index').notNull().default(0),
    text: text('text').notNull(),
    vector: blob('vector').notNull(),
    dims: integer('dims').notNull(),
    model: text('model').notNull(),
    ...audited,
  },
  (t) => [
    index('embeddings_project_ref_idx').on(t.projectId, t.refType, t.refId),
    index('embeddings_project_model_idx').on(t.projectId, t.model),
  ],
);

/** 每章结束后的世界状态：谁在哪、知道什么、拿着什么、关系变了什么 */
export const stateLedgers = sqliteTable(
  'state_ledgers',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    chapterNodeId: text('chapter_node_id')
      .notNull()
      .references(() => outlineNodes.id),
    payload: text('payload', { mode: 'json' })
      .$type<Record<string, unknown>>()
      .notNull(),
    ...audited,
  },
  (t) => [index('state_ledgers_chapter_idx').on(t.chapterNodeId)],
);

/** 审校意见：按条跟踪，可忽略可标记已修 */
export const reviewFindings = sqliteTable(
  'review_findings',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    chapterNodeId: text('chapter_node_id')
      .notNull()
      .references(() => outlineNodes.id),
    category: text('category', {
      enum: ['节奏', '逻辑', '文风', '毒点', '连续性'],
    }).notNull(),
    severity: text('severity', { enum: ['error', 'warn', 'info'] }).notNull(),
    quote: text('quote').notNull().default(''),
    issue: text('issue').notNull(),
    suggestion: text('suggestion').notNull().default(''),
    status: text('status', { enum: ['open', 'fixed', 'ignored'] }).notNull().default('open'),
    ...audited,
  },
  (t) => [index('review_findings_chapter_idx').on(t.chapterNodeId, t.status)],
);

/** 版本历史：谁在什么时候改了什么（DAT-05） */
export const revisions = sqliteTable(
  'revisions',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    source: text('source', { enum: revisionSourceValues }).notNull(),
    // 统一 diff 结构，便于回滚与展示
    diff: text('diff', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index('revisions_entity_idx').on(t.entityType, t.entityId, t.createdAt)],
);

/** 模型调用留痕：没有痕迹的生成等于没发生（AGT-02） */
export const runTraces = sqliteTable(
  'run_traces',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    projectId: text('project_id').references(() => projects.id),
    role: text('role').notNull(),
    model: text('model').notNull(),
    inputHash: text('input_hash').notNull(),
    inputSnapshot: text('input_snapshot'),
    outputRef: text('output_ref'),
    tokensIn: integer('tokens_in').notNull().default(0),
    tokensOut: integer('tokens_out').notNull().default(0),
    costMicros: integer('cost_micros').notNull().default(0),
    durationMs: integer('duration_ms').notNull().default(0),
    ok: integer('ok', { mode: 'boolean' }).notNull().default(true),
    failedRules: text('failed_rules', { mode: 'json' })
      .$type<string[]>()
      .notNull()
      .default([]),
    error: text('error'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index('run_traces_project_idx').on(t.projectId, t.createdAt)],
);

export type Project = typeof projects.$inferSelect;
export type NewProject = typeof projects.$inferInsert;
export type BibleEntity = typeof bibleEntities.$inferSelect;
export type OutlineNode = typeof outlineNodes.$inferSelect;
export type Foreshadow = typeof foreshadows.$inferSelect;
export type Revision = typeof revisions.$inferSelect;
export type RunTrace = typeof runTraces.$inferSelect;
