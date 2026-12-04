import type { NextConfig } from 'next';

const config: NextConfig = {
  // 原生模块不进 bundle，否则构建期会把 .node 卷进去、运行时崩
  serverExternalPackages: ['better-sqlite3', '@huggingface/transformers'],

  // 关掉 Next 自带的英文开发指示器；左下角改用自己的花费挂件（BudgetBadge）
  devIndicators: false,

  // Next 16 默认拦截「跨域」的开发资源请求：dev server 自认 localhost，
  // 浏览器用 127.0.0.1 打开时，`/_next/static/*` 的 CSS 与 JS 全被挡，
  // 页面就成了裸 HTML（样式丢失、客户端组件不启动）。
  // 这里把两个写法都放行，免得换个地址就白屏一次。
  allowedDevOrigins: ['127.0.0.1', 'localhost'],

  experimental: {
    serverActions: {
      // Server Action 另有一道 CSRF 检查：Origin 的 host 必须等于 x-forwarded-host。
      // 本地用 127.0.0.1 打开时，浏览器可能只发 `http://127.0.0.1`（不带端口），
      // 与 `127.0.0.1:3000` 对不上，动作被当成攻击拒掉（报 "Invalid Server Actions request."）。
      // 单机单用户应用没有鉴权可保护，把这几个本地 host 列入白名单是安全的。
      allowedOrigins: ['127.0.0.1', '127.0.0.1:3000', 'localhost', 'localhost:3000'],
    },
  },
};

export default config;
