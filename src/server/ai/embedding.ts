import { pipeline, env } from '@huggingface/transformers';

export const EMBEDDING_MODEL = 'Xenova/bge-small-zh-v1.5';
export const EMBEDDING_DIMS = 512;

env.cacheDir = process.env.MODEL_CACHE_DIR ?? './data/models';
// HuggingFace 直连在 Node 里会被 DNS 污染，必须走镜像
env.remoteHost = 'https://hf-mirror.com';
env.remotePathTemplate = '{model}/resolve/{revision}/';

type Extractor = Awaited<ReturnType<typeof pipeline<'feature-extraction'>>>;

let extractorPromise: Promise<Extractor> | null = null;

/** 单例加载：模型只初始化一次，避免每个请求都吃 10 秒加载时间 */
export function getEmbedder(): Promise<Extractor> {
  if (!extractorPromise) {
    extractorPromise = pipeline('feature-extraction', EMBEDDING_MODEL, { dtype: 'q8' }).catch(
      (error) => {
        extractorPromise = null;
        throw error;
      },
    );
  }
  return extractorPromise;
}

/** 批量编码，归一化后的向量可直接用点积当余弦 */
export async function embedTexts(texts: string[]): Promise<Float32Array[]> {
  if (texts.length === 0) return [];
  const extractor = await getEmbedder();
  const output = await extractor(texts, { pooling: 'mean', normalize: true });
  const rows = output.tolist() as number[][];
  return rows.map((row) => Float32Array.from(row));
}

/** 归一化向量的余弦 = 点积 */
export function cosine(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) throw new Error(`维度不一致：${a.length} vs ${b.length}`);
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += a[i]! * b[i]!;
  return sum;
}

export function toBlob(vector: Float32Array): Buffer {
  return Buffer.from(vector.buffer, vector.byteOffset, vector.byteLength);
}

export function fromBlob(blob: Uint8Array): Float32Array {
  const copied = new Uint8Array(blob);
  return new Float32Array(copied.buffer, 0, copied.byteLength / 4);
}

/**
 * 按段落切块：优先空行，其次句号，最后硬切。
 * 目标 400 字，重叠 50 字，避免一句话被切成两半。
 */
export function chunkText(text: string, target = 400, overlap = 50): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  if (normalized.length <= target) return [normalized];

  const paragraphs = normalized.split(/\n\s*\n/).filter(Boolean);
  const chunks: string[] = [];
  let buffer = '';

  const flush = () => {
    if (!buffer.trim()) return;
    chunks.push(buffer.trim());
    buffer = buffer.slice(Math.max(0, buffer.length - overlap));
  };

  for (const paragraph of paragraphs) {
    if (paragraph.length > target) {
      const sentences = paragraph.split(/(?<=[。！？；])/);
      for (const sentence of sentences) {
        if ((buffer + sentence).length > target) flush();
        buffer += sentence;
      }
      continue;
    }
    if ((buffer + paragraph).length > target) flush();
    buffer += `${paragraph}\n`;
  }

  if (buffer.trim()) chunks.push(buffer.trim());
  return chunks;
}
