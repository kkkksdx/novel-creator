import type { OutlineNode } from '@/server/db/schema';

export type NodeLockState = 'locked' | 'checked' | 'draft';

export function lockState(node: Pick<OutlineNode, 'status'>): NodeLockState {
  if (node.status === 'locked') return 'locked';
  if (node.status === 'checked') return 'checked';
  return 'draft';
}

/**
 * 生成类操作的前置判断：锁定章节一律拒绝。
 * 返回 null 表示可以写，返回字符串表示拒绝原因（直接展示给用户）。
 */
export function generationBlocked(node: Pick<OutlineNode, 'status' | 'level'>): string | null {
  if (lockState(node) === 'locked') {
    return '这一章已锁定，先解锁再改';
  }
  return null;
}

/** 解锁是需要二次确认的破坏性操作 */
export function canUnlock(node: Pick<OutlineNode, 'status'>): boolean {
  return lockState(node) === 'locked';
}
