import { describe, expect, it } from 'vitest';
import { destinationPath, handleKey, type ShortcutState } from '@/lib/shortcuts';

const idle: ShortcutState = { pending: false };

describe('快捷键状态机', () => {
  it('g 进入前缀态，不产生动作', () => {
    const result = handleKey(idle, 'g');
    expect(result.state.pending).toBe(true);
    expect(result.command.type).toBe('none');
  });

  it('g o 跳大纲', () => {
    const pressed = handleKey(idle, 'g');
    const result = handleKey(pressed.state, 'o');
    expect(result.command).toEqual({ type: 'navigate', to: 'outline' });
    expect(result.state.pending).toBe(false);
  });

  it('g 后接未定义的键回到空闲', () => {
    const pressed = handleKey(idle, 'g');
    const result = handleKey(pressed.state, 'z');
    expect(result.command.type).toBe('none');
    expect(result.state.pending).toBe(false);
  });

  it('单个 o 不触发导航', () => {
    expect(handleKey(idle, 'o').command.type).toBe('none');
  });

  it('问号打开说明', () => {
    expect(handleKey(idle, '?').command.type).toBe('help');
  });

  it('大写字母同样生效', () => {
    const pressed = handleKey(idle, 'G');
    expect(handleKey(pressed.state, 'B').command).toEqual({ type: 'navigate', to: 'bible' });
  });
});

describe('路径映射', () => {
  it('每个目的地都有确定路径', () => {
    expect(destinationPath('p1', 'outline')).toBe('/projects/p1/outline');
    expect(destinationPath('p1', 'bible')).toBe('/projects/p1/bible');
    expect(destinationPath('p1', 'history')).toBe('/projects/p1/history');
    expect(destinationPath('p1', 'project')).toBe('/projects/p1');
    expect(destinationPath('p1', 'new')).toBe('/projects/new');
  });
});
