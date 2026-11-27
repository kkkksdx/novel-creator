import { describe, expect, it } from 'vitest';
import type { Completer } from '@/server/ai/orchestrate';
import type { CompletionRequest } from '@/server/ai/gateway';
import type { Arc, Chapter, Premise } from '@/domain/schema';
import { buildChapterInput, generateChapterBatch, type OutlineContext } from '@/server/ai/roles/outliner';

const premise: Premise = {
  profile: 'webnovel',
  genre: '末世',
  logline: '旧书店老板在末世里守着一箱书',
  theme: '守住东西的人最后要放弃它',
  antiTheme: '放弃就是背叛',
  protagonist: { want: '保住书', need: '被人记住', flaw: '拒绝改变' },
  antagonist: { want: '烧掉纸', power: '控制配给', whyNow: '下批配额审批' },
  endingDirection: '用书换人',
  tone: '冷峻',
  targetWords: 30_000,
};

const arc: Arc = {
  structure: 'three_act',
  turningPoints: {
    inciting: '配额令贴到书店门上',
    plotPoint1: '他为保书撒了第一次谎',
    midpoint: '书里夹着一本要命的账册',
    allIsLost: '藏书点被烧',
    climax: '他用账册换出邻居',
  },
  characterArcs: [],
  volumeStakes: [],
};

const validChapter = (index: number): Chapter => ({
  index,
  title: `第 ${index} 章`,
  purpose: '主角为护书与巡逻队交涉，付出三天口粮的代价',
  conflict: '巡逻队征收纸张',
  cost: '三天口粮',
  valueShift: { from: '还能撑', to: '撑不住了' },
  hook: '巡逻队在门上留下记号',
  hookStrength: 4,
  beatType: '虐点',
  pov: '陈默',
  time: '入冬第七天',
  place: '旧书店',
  cast: ['陈默'],
  setup: [],
  payoff: [],
  targetWords: 3_000,
  status: 'draft',
});

const baseContext = (chapters: Chapter[] = []): OutlineContext => ({
  profile: 'webnovel',
  premise,
  arc,
  chapters,
  foreshadows: [],
  characters: [{ id: 'c1', name: '陈默', role: 'protagonist' }],
});

function capturingCompleter(make: (request: CompletionRequest) => string) {
  const requests: CompletionRequest[] = [];
  const complete: Completer = async (request) => {
    requests.push(request);
    return {
      content: make(request),
      model: 'fake',
      tokensIn: 10,
      tokensOut: 10,
      costMicros: 1,
      durationMs: 1,
    };
  };
  return { complete, requests };
}

describe('上下文切片', () => {
  it('最近五章进 recent，更早的进 volumeSummary', () => {
    const chapters = Array.from({ length: 7 }, (_, i) => validChapter(i + 1));
    const input = buildChapterInput({ ...baseContext(chapters) }, 8, 10);
    expect(input.recentChapters).toContain('第 3 章');
    expect(input.recentChapters).not.toContain('第 1 章');
    expect(input.volumeSummary).toContain('第 1 章');
  });

  it('未回收伏笔写进上下文', () => {
    const input = buildChapterInput(
      {
        ...baseContext(),
        foreshadows: [
          { id: 'f1', name: '断笔', setupChapter: 2, payoffChapter: null, status: 'open', note: '' },
          { id: 'f2', name: '旧照片', setupChapter: 1, payoffChapter: 5, status: 'paid', note: '' },
        ],
      },
      4,
      10,
    );
    expect(input.openForeshadows).toContain('断笔');
    expect(input.openForeshadows).not.toContain('旧照片');
  });
});

describe('批量生成', () => {
  it('串行产出两章，后一章能看到前一章', async () => {
    let counter = 0;
    const { complete, requests } = capturingCompleter(() => {
      counter += 1;
      return JSON.stringify(validChapter(counter));
    });

    const result = await generateChapterBatch(complete, { context: baseContext(), count: 2 });

    expect(result.generated).toHaveLength(2);
    expect(result.generated.map((c) => c.index)).toEqual([1, 2]);
    expect(requests).toHaveLength(2);
    // 第二次请求应带上第一章的摘要
    expect(JSON.stringify(requests[1]?.messages)).toContain('第 1 章');
  });

  it('某章交给人工时立即停止，不继续往下写', async () => {
    let counter = 0;
    const { complete, requests } = capturingCompleter(() => {
      counter += 1;
      // 第二章的目的写得太短，两轮都不合格
      return counter === 1
        ? JSON.stringify(validChapter(1))
        : JSON.stringify({ ...validChapter(2), purpose: '太短' });
    });

    const result = await generateChapterBatch(complete, { context: baseContext(), count: 3 });

    expect(result.generated).toHaveLength(1);
    expect(result.stoppedAt).toBe(2);
    expect(result.reason).toBe('needs_human');
    // 第 1 章 1 次 + 第 2 章 2 次（含一次修复）= 3
    expect(requests).toHaveLength(3);
  });

  it('锁定章节作为只读输入参与上下文，不被改写', async () => {
    const locked: Chapter = { ...validChapter(3), status: 'locked' };
    const context = baseContext([locked]);

    const { complete, requests } = capturingCompleter(() =>
      JSON.stringify(validChapter(4)),
    );

    const result = await generateChapterBatch(complete, { context, count: 1 });

    expect(result.generated[0]?.index).toBe(4);
    expect(JSON.stringify(requests[0]?.messages)).toContain('第 3 章');
    // 入参对象未被修改
    expect(context.chapters).toHaveLength(1);
    expect(context.chapters[0]?.status).toBe('locked');
  });
});
