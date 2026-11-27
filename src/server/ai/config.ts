export interface AiConfig {
  apiKey: string;
  baseUrl: string;
  chatModel: string;
  reasonerModel: string;
  /** 推理模型的思考预算（low/high/max）；空串表示不传 */
  reasoningEffort: string;
  timeoutMs: number;
  /** 每百万 token 的美元单价 */
  priceInUsdPerMTok: number;
  priceOutUsdPerMTok: number;
  usdCny: number;
}

function num(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function loadAiConfig(env: NodeJS.ProcessEnv = process.env): AiConfig {
  return {
    apiKey: env.DEEPSEEK_API_KEY ?? '',
    baseUrl: env.DEEPSEEK_BASE_URL ?? 'https://api.deepseek.com',
    // 模型名走配置，不硬编码型号（AGT-08）
    chatModel: env.DEEPSEEK_MODEL_CHAT ?? 'deepseek-chat',
    reasonerModel: env.DEEPSEEK_MODEL_REASONER ?? 'deepseek-reasoner',
    reasoningEffort: env.DEEPSEEK_REASONING_EFFORT ?? '',
    timeoutMs: num(env.AI_TIMEOUT_MS, 120_000),
    priceInUsdPerMTok: num(env.PRICE_IN_USD_PER_MTOK, 0.28),
    priceOutUsdPerMTok: num(env.PRICE_OUT_USD_PER_MTOK, 0.42),
    usdCny: num(env.USD_CNY, 7.2),
  };
}

/** 成本以「人民币微元」记账，避免浮点误差；1 元 = 1_000_000 微元 */
export function computeCostMicros(
  tokensIn: number,
  tokensOut: number,
  config: Pick<AiConfig, 'priceInUsdPerMTok' | 'priceOutUsdPerMTok' | 'usdCny'>,
): number {
  const usd = (tokensIn / 1_000_000) * config.priceInUsdPerMTok + (tokensOut / 1_000_000) * config.priceOutUsdPerMTok;
  return Math.round(usd * config.usdCny * 1_000_000);
}

export const BUDGET_PER_CHAPTER_MICROS = Math.round(0.3 * 1_000_000);
export const BUDGET_PER_OUTLINE_MICROS = Math.round(1.0 * 1_000_000);

/** 每日预算，供「今日花费」挂件显示余量；默认 2 元 */
export function dailyBudgetMicros(env: NodeJS.ProcessEnv = process.env): number {
  return Math.round(num(env.BUDGET_PER_DAY, 2.0) * 1_000_000);
}
