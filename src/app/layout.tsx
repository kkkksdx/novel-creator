import './globals.css';
import type { ReactNode } from 'react';

export const metadata = {
  title: 'Novel Creator',
  description: '辅助写小说的 Agent 应用',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
