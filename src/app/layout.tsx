import './globals.css';
import type { ReactNode } from 'react';
import { DevIndicator } from '@/components/dev-indicator';
import { Shortcuts } from '@/components/shortcuts';

export const metadata = {
  title: 'Novel Creator',
  description: '辅助写小说的 Agent 应用',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        {children}
        <Shortcuts />
        <DevIndicator />
      </body>
    </html>
  );
}
