import type { NextConfig } from 'next';

const config: NextConfig = {
  // 原生模块不进 bundle，否则构建期会把 .node 卷进去、运行时崩
  serverExternalPackages: ['better-sqlite3', '@huggingface/transformers'],

  // 关掉 Next 自带的英文开发指示器，改用自己的中文版（见 src/components/dev-indicator.tsx）
  devIndicators: false,
};

export default config;
