import { describe, expect, it } from 'vitest';
import { canUnlock, generationBlocked, lockState } from '@/server/outline/lock';

const node = (status: 'draft' | 'checked' | 'locked') =>
  ({ status, level: 'chapter' }) as Parameters<typeof generationBlocked>[0];

describe('锁定状态', () => {
  it('三种状态映射正确', () => {
    expect(lockState({ status: 'locked' } as never)).toBe('locked');
    expect(lockState({ status: 'checked' } as never)).toBe('checked');
    expect(lockState({ status: 'draft' } as never)).toBe('draft');
  });

  it('锁定章节阻止生成', () => {
    expect(generationBlocked(node('locked'))).toContain('已锁定');
  });

  it('草稿与已校对章节允许生成', () => {
    expect(generationBlocked(node('draft'))).toBeNull();
    expect(generationBlocked(node('checked'))).toBeNull();
  });

  it('只有锁定状态才需要解锁', () => {
    expect(canUnlock({ status: 'locked' } as never)).toBe(true);
    expect(canUnlock({ status: 'draft' } as never)).toBe(false);
  });
});
