/**
 * 主题清单。纯数据 + 纯函数，不碰 DOM 也不碰 cookie——
 * 界面只负责展示，服务端只负责读值，规则都在这里单测。
 *
 * 主题的实现在 `globals.css`：每套主题覆盖一组 `--color-neutral-*` 变量，
 * 因为界面颜色类统一走 neutral 色阶，覆盖变量就等于换肤。
 */

export const THEME_IDS = ['dark', 'light', 'paper', 'contrast'] as const;

export type ThemeId = (typeof THEME_IDS)[number];

/** cookie 名；一年有效，跟着浏览器走，不占数据库 */
export const THEME_COOKIE = 'theme';

export const DEFAULT_THEME: ThemeId = 'dark';

export interface ThemeInfo {
  id: ThemeId;
  name: string;
  description: string;
  /** 是否深色底，决定 color-scheme 与滚动条配色 */
  dark: boolean;
  /** 设置页的色卡：底 / 面 / 字 / 强调，用字面量而不是变量，才能预览到别的主题 */
  swatch: { bg: string; panel: string; text: string; accent: string };
}

export const THEMES: readonly ThemeInfo[] = [
  {
    id: 'dark',
    name: '深色',
    description: '默认。黑底冷灰字，夜里写不刺眼。',
    dark: true,
    swatch: { bg: '#0f1012', panel: '#0a0a0a', text: '#e7e7ea', accent: '#38bdf8' },
  },
  {
    id: 'light',
    name: '浅色',
    description: '白底黑字，白天或投屏时更清楚。',
    dark: false,
    swatch: { bg: '#f4f4f5', panel: '#ffffff', text: '#262626', accent: '#0369a1' },
  },
  {
    id: 'paper',
    name: '米黄纸',
    description: '暖色纸张底色，长时间读稿眼睛不累。',
    dark: false,
    swatch: { bg: '#f7f1e1', panel: '#fbf6e9', text: '#3f3628', accent: '#9a6b1f' },
  },
  {
    id: 'contrast',
    name: '高对比',
    description: '纯黑底纯白字，边框加亮，弱光环境下更易分辨。',
    dark: true,
    swatch: { bg: '#000000', panel: '#0d0d0d', text: '#ffffff', accent: '#7dd3fc' },
  },
];

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && (THEME_IDS as readonly string[]).includes(value);
}

/** cookie 里的值不可信：空的、删过的、手改的都回落到默认主题 */
export function resolveTheme(value: string | undefined | null): ThemeId {
  return isThemeId(value) ? value : DEFAULT_THEME;
}

export function findTheme(id: ThemeId): ThemeInfo {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0]!;
}
