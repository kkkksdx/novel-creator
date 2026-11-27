export type ShortcutDestination = 'project' | 'bible' | 'outline' | 'history' | 'new';

export type ShortcutCommand =
  | { type: 'none' }
  | { type: 'help' }
  | { type: 'navigate'; to: ShortcutDestination };

export interface ShortcutState {
  /** 已经按过前缀键 g，等待第二个键 */
  pending: boolean;
}

const NAV_KEYS: Record<string, ShortcutDestination> = {
  p: 'project',
  b: 'bible',
  o: 'outline',
  h: 'history',
  n: 'new',
};

export const NAV_LABEL: Record<ShortcutDestination, string> = {
  project: '项目主页',
  bible: '故事圣经',
  outline: '大纲工作台',
  history: '版本历史',
  new: '新建项目',
};

/**
 * 纯函数：输入上一个状态和按键，输出新状态与命令。
 * 前缀键是 g（go），两键组合避免与浏览器快捷键冲突。
 */
export function handleKey(state: ShortcutState, key: string): { state: ShortcutState; command: ShortcutCommand } {
  const pressed = key.toLowerCase();

  if (key === '?') {
    return { state: { pending: false }, command: { type: 'help' } };
  }

  if (state.pending) {
    const destination = NAV_KEYS[pressed];
    return {
      state: { pending: false },
      command: destination ? { type: 'navigate', to: destination } : { type: 'none' },
    };
  }

  if (pressed === 'g') {
    return { state: { pending: true }, command: { type: 'none' } };
  }

  return { state: { pending: false }, command: { type: 'none' } };
}

export function destinationPath(projectId: string, to: ShortcutDestination): string {
  switch (to) {
    case 'project':
      return `/projects/${projectId}`;
    case 'bible':
      return `/projects/${projectId}/bible`;
    case 'outline':
      return `/projects/${projectId}/outline`;
    case 'history':
      return `/projects/${projectId}/history`;
    case 'new':
      return '/projects/new';
  }
}

export const SHORTCUT_HELP: Array<{ keys: string; label: string }> = [
  { keys: 'g o', label: NAV_LABEL.outline },
  { keys: 'g b', label: NAV_LABEL.bible },
  { keys: 'g h', label: NAV_LABEL.history },
  { keys: 'g p', label: NAV_LABEL.project },
  { keys: 'g n', label: NAV_LABEL.new },
  { keys: '?', label: '打开 / 关闭这份说明' },
  { keys: 'Esc', label: '关闭说明' },
];
