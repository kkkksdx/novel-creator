import type { AiConfig } from './config';
import type { ChatMessage } from './transport';

/** 从单帧 SSE 文本里取出 data 负载；不是 data 帧返回 null */
export function parseSseFrame(frame: string): string | null {
  const line = frame
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.startsWith('data:'));
  if (!line) return null;
  return line.slice(5).trim();
}

/** 取增量文本；[DONE] 或空增量返回 null */
export function extractDelta(payload: string): string | null {
  if (!payload || payload === '[DONE]') return null;
  try {
    const json = JSON.parse(payload) as {
      choices?: Array<{ delta?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.delta?.content;
    return typeof content === 'string' && content.length > 0 ? content : null;
  } catch {
    return null;
  }
}

export interface StreamRequest {
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

/**
 * 流式补全：逐段产出文本增量。
 * 与网关不同，这里不做留痕——正文生成由调用方在流结束后统一记账。
 */
export async function* streamChat(config: AiConfig, request: StreamRequest): AsyncGenerator<string> {
  if (!config.apiKey) throw new Error('缺少 DEEPSEEK_API_KEY，无法调用模型');

  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    signal: request.signal,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.chatModel,
      messages: request.messages,
      stream: true,
      temperature: request.temperature ?? 0.9,
      max_tokens: request.maxTokens ?? 4_000,
    }),
  });

  if (!response.ok || !response.body) {
    const detail = await response.text().catch(() => '');
    throw new Error(`模型返回 ${response.status}：${detail.slice(0, 200)}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const frames = buffer.split('\n\n');
      buffer = frames.pop() ?? '';

      for (const frame of frames) {
        const payload = parseSseFrame(frame);
        if (!payload) continue;
        if (payload === '[DONE]') return;
        const delta = extractDelta(payload);
        if (delta) yield delta;
      }
    }
  } finally {
    reader.releaseLock();
  }
}
