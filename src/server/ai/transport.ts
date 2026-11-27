import type { AiConfig } from './config';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface TransportRequest {
  model: string;
  messages: ChatMessage[];
  json: boolean;
  temperature: number;
  maxTokens: number;
  signal: AbortSignal;
}

export interface TransportResponse {
  content: string;
  tokensIn: number;
  tokensOut: number;
  /** stop / length / …；length 表示被 max_tokens 截断 */
  finishReason?: string;
}

export type Transport = (request: TransportRequest) => Promise<TransportResponse>;

interface OpenAiCompatibleResponse {
  choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

/** DeepSeek 走 OpenAI 兼容端点，原生 fetch 足够，不引 SDK */
export function createDeepSeekTransport(config: AiConfig): Transport {
  return async ({ model, messages, json, temperature, maxTokens, signal }) => {
    if (!config.apiKey) {
      throw new Error('缺少 DEEPSEEK_API_KEY，无法调用模型');
    }

    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
        ...(json ? { response_format: { type: 'json_object' } } : {}),
        ...(config.reasoningEffort ? { reasoning_effort: config.reasoningEffort } : {}),
      }),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error(`模型返回 ${response.status}：${detail.slice(0, 200)}`);
    }

    const data = (await response.json()) as OpenAiCompatibleResponse;
    const content = data.choices?.[0]?.message?.content ?? '';

    return {
      content,
      tokensIn: data.usage?.prompt_tokens ?? 0,
      tokensOut: data.usage?.completion_tokens ?? 0,
      finishReason: data.choices?.[0]?.finish_reason,
    };
  };
}
