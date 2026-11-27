import type { NextConfig } from 'next';

const config: NextConfig = {
  // 原生模块不进 bundle，否则构建期会把 .node 卷进去、运行时崩
  serverExternalPackages: ['better-sqlite3', '@huggingface/transformers'],

  // 关掉 Next 自带的英文开发指示器；左下角改用自己的花费挂件（BudgetBadge）
  devIndicators: false,
};

export default config;
