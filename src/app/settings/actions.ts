'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { THEME_COOKIE, resolveTheme } from '@/lib/theme';

/** 换主题：值不可信，一律过 resolveTheme；写 cookie 后回设置页 */
export async function setThemeAction(formData: FormData): Promise<void> {
  const theme = resolveTheme(String(formData.get('theme') ?? ''));
  const jar = await cookies();

  jar.set(THEME_COOKIE, theme, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
  });

  redirect('/settings?msg=' + encodeURIComponent('主题已切换'));
}
