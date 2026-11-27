import { describe, expect, it } from 'vitest';
import { TEMPLATES, getTemplate, templatesFor } from '@/server/ai/templates';

describe('题材模板库', () => {
  it('网文 6 套 + 文学向 4 套', () => {
    expect(templatesFor('webnovel')).toHaveLength(6);
    expect(templatesFor('literary')).toHaveLength(4);
    expect(TEMPLATES).toHaveLength(10);
  });

  it('id 唯一', () => {
    const ids = new Set(TEMPLATES.map((t) => t.id));
    expect(ids.size).toBe(TEMPLATES.length);
  });

  it('每套都有桥段与反模式，不是空壳', () => {
    for (const template of TEMPLATES) {
      expect(template.requiredBeats.length).toBeGreaterThanOrEqual(3);
      expect(template.antiPatterns.length).toBeGreaterThanOrEqual(2);
      expect(template.loglineSample.length).toBeGreaterThan(10);
      expect(template.genre.length).toBeGreaterThan(0);
    }
  });

  it('按 id 取回，取不到返回 undefined', () => {
    expect(getTemplate('apocalypse-survival')?.name).toBe('末世求生');
    expect(getTemplate('not-exist')).toBeUndefined();
  });

  it('文学向模板不带网文爽点字段', () => {
    for (const template of templatesFor('literary')) {
      expect(template.profile).toBe('literary');
      expect(JSON.stringify(template)).not.toContain('hookStrength');
    }
  });
});
