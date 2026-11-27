import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, THEMES, THEME_COOKIE, THEME_IDS, findTheme, isThemeId, resolveTheme } from '@/lib/theme';

describe('主题清单', () => {
  it('至少四套默认主题，id 唯一', () => {
    expect(THEMES.length).toBeGreaterThanOrEqual(4);
    expect(new Set(THEMES.map((theme) => theme.id)).size).toBe(THEMES.length);
  });

  it('每套主题都有名称、说明与四色色卡', () => {
    for (const theme of THEMES) {
      expect(theme.name.length).toBeGreaterThan(0);
      expect(theme.description.length).toBeGreaterThan(0);
      for (const value of Object.values(theme.swatch)) {
        expect(value).toMatch(/^#[0-9a-f]{6}$/i);
      }
    }
  });

  it('THEME_IDS 与 THEMES 一一对应', () => {
    expect([...THEME_IDS].sort()).toEqual(THEMES.map((theme) => theme.id).sort());
  });

  it('默认主题在清单里', () => {
    expect(isThemeId(DEFAULT_THEME)).toBe(true);
  });
});

describe('cookie 取值', () => {
  it('认识的值原样返回', () => {
    expect(resolveTheme('light')).toBe('light');
    expect(resolveTheme('contrast')).toBe('contrast');
  });

  it('没选过用默认主题', () => {
    expect(resolveTheme(undefined)).toBe(DEFAULT_THEME);
    expect(resolveTheme('')).toBe(DEFAULT_THEME);
  });

  it('失效或手改的值回落到默认，不抛错', () => {
    expect(resolveTheme('sepia-removed')).toBe(DEFAULT_THEME);
    expect(resolveTheme('../etc/passwd')).toBe(DEFAULT_THEME);
  });

  it('cookie 名固定，改名等于让所有人回默认', () => {
    expect(THEME_COOKIE).toBe('theme');
  });

  it('findTheme 对已知 id 返回对应项', () => {
    expect(findTheme('paper').name).toBe('米黄纸');
    expect(findTheme('paper').dark).toBe(false);
  });
});
