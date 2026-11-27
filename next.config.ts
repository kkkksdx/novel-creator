import type { NextConfig } from 'next';

const config: NextConfig = {
  // 原生模块不进 bundle，否则构建期会把 .node 卷进去、运行时崩
  serverExternalPackages: ['better-sqlite3', '@huggingface/transformers'],
};

export default config;
