import { beforeEach, describe, expect, it } from 'vitest';
import type { AppDb } from '@/server/db/client';
import { createTestDb } from './helpers/db';
import { createProject } from '@/server/db/repositories/projects';
import { listTraces } from '@/server/db/repositories/traces';
import { computeCostMicros, loadAiConfig } from '@/server/ai/config';
import { AiError, createGateway } from '@/server/ai/gateway';
import type { Transport } from '@/server/ai/transport';

let db: AppDb;

beforeEach(() => {
  db = createTestDb();
});

const config = loadAiConfig({} as NodeJS.ProcessEnv);

const okTransport: Transport = async () => ({
  content: '{"ok":true}',
  tokensIn: 1_000,
  tokensOut: 500,
});

describe('成本计算', () => {
  it('按微元记账，避免浮点误差', () => {
    // 1000 in * 0.28/M + 500 out * 0.42/M = 0.00049 USD = 0.003528 CNY = 3528 微元
    expect(computeCostMicros(1_000, 500, config)).toBe(3_528);
  });
});

describe('网关', () => {
  it('返回内容并算出成本与耗时', async () => {
    const gateway = createGateway({ config, transport: okTransport });
    const result = await gateway.complete({
      role: 'outliner',
      messages: [{ role: 'user', content: '写第一章大纲' }],
      json: true,
    });

    expect(result.content).toBe('{"ok":true}');
    expect(result.model).toBe(config.chatModel);
    expect(result.costMicros).toBe(3_528);
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('reasoner 档用另一个模型名', async () => {
    const gateway = createGateway({ config, transport: okTransport });
    const result = await gateway.complete({ role: 'architect', tier: 'reasoner', messages: [] });
    expect(result.model).toBe(config.reasonerModel);
  });

  it('成功调用落一条 trace，记录 token 与成本', async () => {
    const project = createProject(db, { title: 'T' });
    const gateway = createGateway({ config, transport: okTransport, db, projectId: project.id });

    await gateway.complete({ role: 'outliner', messages: [{ role: 'user', content: 'hi' }] });

    const traces = listTraces(db, project.id);
    expect(traces).toHaveLength(1);
    expect(traces[0]?.ok).toBe(true);
    expect(traces[0]?.tokensIn).toBe(1_000);
    expect(traces[0]?.costMicros).toBe(3_528);
    expect(traces[0]?.role).toBe('outliner');
  });

  it('失败也留痕，且错误类型明确', async () => {
    const project = createProject(db, { title: 'T' });
    const failing: Transport = async () => {
      throw new Error('上游 500');
    };
    const gateway = createGateway({ config, transport: failing, db, projectId: project.id });

    await expect(gateway.complete({ role: 'outliner', messages: [] })).rejects.toBeInstanceOf(AiError);

    const traces = listTraces(db, project.id);
    expect(traces).toHaveLength(1);
    expect(traces[0]?.ok).toBe(false);
    expect(traces[0]?.error).toContain('上游 500');
  });

  it('空内容视为失败', async () => {
    const gateway = createGateway({
      config,
      transport: async () => ({ content: '   ', tokensIn: 1, tokensOut: 1 }),
    });

    await expect(gateway.complete({ role: 'outliner', messages: [] })).rejects.toMatchObject({
      code: 'EMPTY',
    });
  });

  it('超时被识别为 TIMEOUT 而不是上游错误', async () => {
    const slow: Transport = ({ signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });

    const gateway = createGateway({ config: { ...config, timeoutMs: 20 }, transport: slow });

    await expect(gateway.complete({ role: 'outliner', messages: [] })).rejects.toMatchObject({
      code: 'TIMEOUT',
    });
  });
});
