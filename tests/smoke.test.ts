import { describe, expect, it } from 'vitest';
import { z } from 'zod';

describe('工具链冒烟', () => {
  it('zod 4 能定义并校验 schema', () => {
    const Project = z.object({
      title: z.string().min(1),
      targetWords: z.number().int().positive(),
    });

    expect(Project.safeParse({ title: '末世书店', targetWords: 100000 }).success).toBe(true);
    expect(Project.safeParse({ title: '', targetWords: 0 }).success).toBe(false);
  });

  it('拒绝未知字段时行为明确', () => {
    const Strict = z.object({ a: z.string() }).strict();
    expect(Strict.safeParse({ a: 'x', b: 1 }).success).toBe(false);
  });
});
