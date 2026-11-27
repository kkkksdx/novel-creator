/**
 * 本地 embedding 基准。
 * 用法：pnpm bench:embed [modelId] [dtype]
 * 目的：验证模型能下载、能编码，并给出本机吞吐，供选型与 R13 阈值校准参考。
 */
import { pipeline, env } from '@huggingface/transformers';

env.cacheDir = process.env.MODEL_CACHE_DIR ?? './data/models';
env.remoteHost = 'https://hf-mirror.com';
env.remotePathTemplate = '{model}/resolve/{revision}/';

const modelId = process.argv[2] ?? 'Xenova/bge-small-zh-v1.5';
const dtype = process.argv[3] ?? 'q8';

const base =
  '雨水顺着屋檐砸在青石板上，他把最后一册书用油纸裹好塞进怀里。街上已经没人了，远处传来铁皮被风掀翻的响动。他数了数口袋里的硬币，够买三天的干粮，不够买一张出城的车票。';

const texts = [
  base,
  base,
  '同样的雨夜里，她提着一盏快要灭的灯，站在书店门口没有进去。她想知道那扇门后面还剩下什么，又怕看见答案。',
  '他数了三遍硬币，还是差两枚。老板把书推回来，说这种年头没人要旧书了，纸比字值钱。',
  '远处的港口升起黑烟，炮声隔一阵响一次，像有人在天边砸门。',
];

try {
  const t0 = performance.now();
  const extractor = await pipeline('feature-extraction', modelId, { dtype });
  const loadMs = performance.now() - t0;

  const t1 = performance.now();
  const out = await extractor(texts, { pooling: 'mean', normalize: true });
  const encodeMs = performance.now() - t1;

  const vecs = out.tolist();
  const cos = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);

  const batch = Array.from({ length: 20 }, (_, i) => `${base}（第 ${i} 段）`);
  const t2 = performance.now();
  await extractor(batch, { pooling: 'mean', normalize: true });
  const batchMs = performance.now() - t2;

  console.log(
    JSON.stringify(
      {
        model: modelId,
        dtype,
        dims: vecs[0].length,
        loadMs: Math.round(loadMs),
        singleEncodeMs: Math.round(encodeMs / texts.length),
        batch20Ms: Math.round(batchMs),
        perTextInBatchMs: Math.round(batchMs / batch.length),
        cosine: {
          identical: +cos(vecs[0], vecs[1]).toFixed(4),
          unrelated: +cos(vecs[0], vecs[2]).toFixed(4),
          semiRelated: +cos(vecs[0], vecs[3]).toFixed(4),
        },
      },
      null,
      2,
    ),
  );
} catch (error) {
  console.error('embedding 基准失败：', error instanceof Error ? error.message : error);
  console.error('检查网络与镜像：https://hf-mirror.com 是否可达；模型缓存目录：' + env.cacheDir);
  process.exit(1);
}
