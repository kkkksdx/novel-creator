import './globals.css';
import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { BudgetBadge } from '@/components/budget-badge';
import { Shortcuts } from '@/components/shortcuts';
import { THEME_COOKIE, resolveTheme } from '@/lib/theme';

export const metadata = {
  title: 'Novel Creator',
  description: '辅助写小说的 Agent 应用',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // 主题在服务端就定好，首屏直接是对的颜色，不会先闪一下默认主题
  const theme = resolveTheme((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <html lang="zh-CN" data-theme={theme}>
      <body>
        {children}
        <Shortcuts />
        <BudgetBadge />
      </body>
    </html>
  );
}
