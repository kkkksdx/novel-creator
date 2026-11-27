/**
 * R13 阈值校准：用真实模型量「同一事件的两种写法」与「不同事件」的余弦分布。
 *
 * 用法：pnpm tsx scripts/calibrate-r13.ts
 * 结论写进 src/domain/rules/thresholds.ts，不要凭感觉改。
 */
import { cosine, embedTexts } from '../src/server/ai/embedding';

const identical = '巡逻队上门征收纸张，陈默把书藏进地窖。';

const sameEvent = [
  identical,
  '征收队闯进书店清点纸张，陈默赶在清点前把藏书挪进了地窖。',
  '配额征收的人来了，他把那箱书提前转移到了地窖躲过一劫。',
];

const otherEvents = [
  '老周提着一袋米来换书，两人为价钱争执了半天。',
  '藏书点被邻居告发，半夜里起了火，他站在巷口没有进去。',
  '陈默在配给站排队时遇见了从前的同学，对方装作不认识。',
  '他把配给券数了三遍，还是不够换一张出城的车票。',
];

function stats(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, value) => acc + value, 0);
  return {
    min: +sorted[0]!.toFixed(4),
    max: +sorted.at(-1)!.toFixed(4),
    mean: +(sum / sorted.length).toFixed(4),
  };
}

function pairs<T>(items: T[]): Array<[T, T]> {
  const result: Array<[T, T]> = [];
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) result.push([items[i]!, items[j]!]);
  }
  return result;
}

async function main() {
  const all = [...sameEvent, ...otherEvents];
  const vectors = await embedTexts(all);

  const sameVectors = vectors.slice(0, sameEvent.length);
  const otherVectors = vectors.slice(sameEvent.length);

  const selfScore = cosine(sameVectors[0]!, (await embedTexts([identical]))[0]!);

  const sameScores = pairs(sameVectors).map(([a, b]) => cosine(a, b));
  const otherScores = pairs(otherVectors).map(([a, b]) => cosine(a, b));

  const crossScores = sameVectors.flatMap((a) => otherVectors.map((b) => cosine(a, b)));

  const sameStats = stats(sameScores);
  const otherStats = stats(otherScores);
  const crossStats = stats(crossScores);

  // 阈值取「同事件最低分」与「跨事件最高分」的中点
  const lower = Math.max(crossStats.max, otherStats.max);
  const upper = sameStats.min;
  const recommended = +(lower + (upper - lower) / 2).toFixed(2);

  console.log(
    JSON.stringify(
      {
        selfCosine: +selfScore.toFixed(4),
        sameEvent: sameStats,
        differentEvent: otherStats,
        crossEvent: crossStats,
        separation: +(upper - lower).toFixed(4),
        recommendedThreshold: recommended,
        note:
          upper <= lower
            ? '⚠️ 分布重叠，单一阈值不可靠，需要人工复核'
            : '分布可分离，阈值取之间中点',
      },
      null,
      2,
    ),
  );
}

await main();
