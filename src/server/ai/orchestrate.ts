import type { z } from 'zod';
import type { ChatMessage } from './transport';
import type { CompletionRequest, CompletionResult } from './gateway';
import type { PromptSpec } from './prompts';
import { prompts } from './prompts';

export interface Issue {
  ruleId: string;
  message: string;
  /** 出问题的字段名；为空表示结构性问题，无法按字段修 */
  field?: string;
}

export type Validator<T> = (value: T) => Issue[];

export type Completer = (request: CompletionRequest) => Promise<CompletionResult>;

export interface GenerateOptions<I, T> {
  role: string;
  prompt: PromptSpec<I>;
  input: I;
  schema: z.ZodType<T>;
  validate?: Validator<T>;
  tier?: 'chat' | 'reasoner';
  /** 修复次数上限，默认 1（AGT-04：失败自动重试最多 1 次） */
  maxRepairs?: number;
}

export interface GenerateResult<T> {
  status: 'ok' | 'repaired' | 'needs_human';
  value?: T;
  issues: Issue[];
  attempts: number;
  /** 每次尝试的原始输出，便于排查 */
  raws: string[];
}

/** 模型爱在 JSON 外面套代码块，统一剥掉 */
export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced?.[1] ?? trimmed;
  return JSON.parse(body);
}

/**
 * 修复时只接受白名单字段：防止"修第 3 章钩子，顺手把主角改了"。
 * 未列入白名单的字段一律回落原值。
 */
export function mergeWhitelist(
  previous: Record<string, unknown>,
  next: Record<string, unknown>,
  whitelist: string[],
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...previous };
  for (const field of whitelist) {
    if (field in next) merged[field] = next[field];
  }
  return merged;
}

/**
 * json_object 模式不允许顶层数组，模型常把数组包进 {"items": [...]} 之类的对象。
 * 这里做一次归一：对象里恰好只有一个数组值时，取出那个数组。
 */
export function normalizePayload(value: unknown): unknown {
  if (Array.isArray(value)) return value;
  if (isRecord(value)) {
    const arrays = Object.values(value).filter(Array.isArray);
    if (arrays.length === 1) return arrays[0];
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function uniqueFields(issues: Issue[]): string[] {
  return [...new Set(issues.map((i) => i.field).filter((f): f is string => Boolean(f)))];
}

export async function generate<I, T>(
  complete: Completer,
  options: GenerateOptions<I, T>,
): Promise<GenerateResult<T>> {
  const maxRepairs = options.maxRepairs ?? 1;
  const baseMessages = options.prompt.build(options.input);
  const raws: string[] = [];

  const evaluate = (raw: string): { value?: T; issues: Issue[] } => {
    let json: unknown;
    try {
      json = normalizePayload(extractJson(raw));
    } catch {
      return { issues: [{ ruleId: 'PARSE', message: '输出不是合法 JSON' }] };
    }

    const parsed = options.schema.safeParse(json);
    if (!parsed.success) {
      return {
        issues: parsed.error.issues.map((issue) => ({
          ruleId: 'SCHEMA',
          message: `${issue.path.join('.') || '根节点'}：${issue.message}`,
          field: issue.path[0] === undefined ? undefined : String(issue.path[0]),
        })),
      };
    }

    return { value: parsed.data, issues: options.validate?.(parsed.data) ?? [] };
  };

  const run = async (messages: ChatMessage[]) => {
    const response = await complete({
      role: options.role,
      tier: options.tier,
      messages,
      json: true,
      temperature: 0.8,
    });
    raws.push(response.content);
    return { raw: response.content, ...evaluate(response.content) };
  };

  let current = await run(baseMessages);
  let attempts = 1;

  if (current.issues.length === 0) {
    return { status: 'ok', value: current.value, issues: [], attempts, raws };
  }

  for (let repair = 0; repair < maxRepairs; repair += 1) {
    const whitelist = uniqueFields(current.issues);
    // 纯 JSON 解析失败可以盲修一次；解析成功但结构不对、且没有可用值，直接交人
    const parseOnly = current.issues.every((issue) => issue.ruleId === 'PARSE');
    if (current.value === undefined && !parseOnly) break;
    if (current.value !== undefined && whitelist.length === 0) break;

    const repairMessages = buildRepairMessages(current.raw, current.issues);
    const next = await run(repairMessages);
    attempts += 1;

    if (next.value === undefined) {
      current = { ...next, issues: next.issues };
      break;
    }

    // 上一轮完全没有可用值时，整段接受修复结果
    if (current.value === undefined) {
      const remaining = options.validate?.(next.value) ?? [];
      if (remaining.length === 0) {
        return { status: 'repaired', value: next.value, issues: [], attempts, raws };
      }
      current = { value: next.value, issues: remaining, raw: next.raw };
      break;
    }

    const merged = isRecord(current.value) && isRecord(next.value)
      ? mergeWhitelist(current.value, next.value, whitelist)
      : next.value;

    const reparsed = options.schema.safeParse(merged);
    if (!reparsed.success) break;

    const remaining = options.validate?.(reparsed.data) ?? [];
    if (remaining.length === 0) {
      return { status: 'repaired', value: reparsed.data, issues: [], attempts, raws };
    }

    current = { value: reparsed.data, issues: remaining, raw: next.raw };
  }

  return { status: 'needs_human', issues: current.issues, attempts, raws };
}

function buildRepairMessages(previous: string, issues: Issue[]): ChatMessage[] {
  const whitelist = uniqueFields(issues);
  return prompts.repair.build({
    failedRules: issues.map((i) => `${i.ruleId} ${i.message}`),
    whitelistFields: whitelist.length ? whitelist : ['（整段）'],
    previous,
  });
}
