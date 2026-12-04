import { createHash } from 'node:crypto';
import type { AppDb } from '@/server/db/client';
import { appendTrace } from '@/server/db/repositories/traces';
import { logError } from '@/server/logging/logger';
import { computeCostMicros, type AiConfig } from './config';
import type { ChatMessage, Transport, TransportResponse } from './transport';

export type ModelTier = 'chat' | 'reasoner';

export interface CompletionRequest {
  /** 记录用：architect / outliner / writer / critic … */
  role: string;
  tier?: ModelTier;
  messages: ChatMessage[];
  json?: boolean;
  temperature?: number;
  maxTokens?: number;
}

export interface CompletionResult extends TransportResponse {
  model: string;
  costMicros: number;
  durationMs: number;
}

export interface GatewayOptions {
  config: AiConfig;
  transport: Transport;
  db?: AppDb;
  projectId?: string;
  now?: () => number;
  /** 调用方中止信号（客户端断开时触发），与超时合并 */
  signal?: AbortSignal;
}

export type AiErrorCode = 'NO_KEY' | 'TIMEOUT' | 'UPSTREAM' | 'EMPTY';

export class AiError extends Error {
  constructor(
    readonly code: AiErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'AiError';
  }
}

const SNAPSHOT_LIMIT = 4_000;

function hashMessages(messages: ChatMessage[]): string {
  return createHash('sha256').update(JSON.stringify(messages)).digest('hex').slice(0, 32);
}

export function createGateway(options: GatewayOptions) {
  const now = options.now ?? Date.now;

  async function complete(request: CompletionRequest): Promise<CompletionResult> {
    const model = request.tier === 'reasoner' ? options.config.reasonerModel : options.config.chatModel;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.config.timeoutMs);
    const forwardAbort = () => controller.abort();
    options.signal?.addEventListener('abort', forwardAbort);
    const startedAt = now();
    const inputHash = hashMessages(request.messages);

    const trace = (extra: {
      ok: boolean;
      result?: TransportResponse;
      error?: string;
    }) => {
      if (!options.db) return;
      const durationMs = now() - startedAt;
      appendTrace(options.db, {
        projectId: options.projectId ?? null,
        role: request.role,
        model,
        inputHash,
        inputSnapshot: JSON.stringify(request.messages).slice(0, SNAPSHOT_LIMIT),
        tokensIn: extra.result?.tokensIn ?? 0,
        tokensOut: extra.result?.tokensOut ?? 0,
        costMicros: extra.result
          ? computeCostMicros(extra.result.tokensIn, extra.result.tokensOut, options.config)
          : 0,
        durationMs,
        ok: extra.ok,
        error: extra.error ?? null,
      });
    };

    try {
      const result = await options.transport({
        model,
        messages: request.messages,
        json: request.json ?? false,
        temperature: request.temperature ?? 0.8,
        // 推理模型会先消耗思考 token，上限必须留足；未用完的额度不产生费用
        maxTokens: request.maxTokens ?? 16_000,
        signal: controller.signal,
      });

      if (!result.content.trim()) {
        const hint =
          result.finishReason === 'length'
            ? `输出被 max_tokens 截断（推理模型的思考 token 也算在内，已用 ${result.tokensOut}），请提高上限`
            : '模型返回空内容';
        throw new AiError('EMPTY', hint);
      }

      trace({ ok: true, result });

      return {
        ...result,
        model,
        costMicros: computeCostMicros(result.tokensIn, result.tokensOut, options.config),
        durationMs: now() - startedAt,
      };
    } catch (error) {
      const isAbort = error instanceof Error && error.name === 'AbortError';
      const message = isAbort
        ? `模型调用超时（${options.config.timeoutMs}ms）`
        : error instanceof Error
          ? error.message
          : String(error);

      trace({ ok: false, error: message });
      logError('ai.call.failed', error, {
        role: request.role,
        model,
        durationMs: now() - startedAt,
        code: error instanceof AiError ? error.code : isAbort ? 'ABORT' : 'UNKNOWN',
        // 只记条数与字数，不记内容
        messages: request.messages.length,
        promptChars: request.messages.reduce((sum, item) => sum + item.content.length, 0),
      });

      if (error instanceof AiError) throw error;
      throw new AiError(isAbort ? 'TIMEOUT' : 'UPSTREAM', message);
    } finally {
      clearTimeout(timer);
      options.signal?.removeEventListener('abort', forwardAbort);
    }
  }

  return { complete };
}

export type Gateway = ReturnType<typeof createGateway>;
