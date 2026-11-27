'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { createProjectAction, type SeedActionState } from '@/app/actions';

const initialState: SeedActionState = {};

export default function NewProjectPage() {
  const [state, formAction, isPending] = useActionState(createProjectAction, initialState);

  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <Link href="/" className="text-xs text-neutral-500 hover:text-neutral-300">
        ← 返回
      </Link>

      <h1 className="mt-4 text-xl font-semibold">新建项目</h1>
      <p className="mt-1 text-sm text-neutral-500">
        先答三问就能立起草稿。种子卡、故事弧和章节大纲后面再逐步长出来。
      </p>

      <form action={formAction} className="mt-8 space-y-6">
        <fieldset className="space-y-3">
          <legend className="text-sm font-medium text-neutral-300">1. 题材档位</legend>
          <div className="grid grid-cols-2 gap-3">
            <label className="cursor-pointer rounded-lg border border-neutral-800 p-3 hover:border-neutral-600 has-checked:border-neutral-300">
              <input type="radio" name="profile" value="webnovel" defaultChecked className="mr-2" />
              <span className="text-sm">网文</span>
              <span className="mt-1 block text-xs text-neutral-500">强节奏、章末钩子、爽点密度</span>
            </label>
            <label className="cursor-pointer rounded-lg border border-neutral-800 p-3 hover:border-neutral-600 has-checked:border-neutral-300">
              <input type="radio" name="profile" value="literary" className="mr-2" />
              <span className="text-sm">文学向</span>
              <span className="mt-1 block text-xs text-neutral-500">语言与留白，不加爽点字段</span>
            </label>
          </div>
        </fieldset>

        <div className="space-y-3">
          <label className="block text-sm font-medium text-neutral-300" htmlFor="title">
            2. 书名
          </label>
          <input
            id="title"
            name="title"
            required
            maxLength={60}
            placeholder="末世旧书店"
            className="w-full rounded-md border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm outline-none focus:border-neutral-500"
          />
          <input
            name="genre"
            maxLength={40}
            placeholder="类型，如 末世 / 悬疑 / 玄幻"
            className="w-full rounded-md border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm outline-none focus:border-neutral-500"
          />
        </div>

        <div className="space-y-4">
          <p className="text-sm font-medium text-neutral-300">3. 三问</p>

          <label className="block">
            <span className="text-xs text-neutral-500">一句话卖点：这书讲什么？</span>
            <input
              name="logline"
              maxLength={120}
              placeholder="一个末世里守着一箱旧书的人"
              className="mt-1 w-full rounded-md border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm outline-none focus:border-neutral-500"
            />
          </label>

          <label className="block">
            <span className="text-xs text-neutral-500">主角最想要什么？</span>
            <input
              name="protagonistWant"
              maxLength={200}
              placeholder="保住那些书"
              className="mt-1 w-full rounded-md border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm outline-none focus:border-neutral-500"
            />
          </label>

          <label className="block">
            <span className="text-xs text-neutral-500">最主要阻力是什么？</span>
            <input
              name="mainObstacle"
              maxLength={200}
              placeholder="配给制要求上交所有纸张"
              className="mt-1 w-full rounded-md border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm outline-none focus:border-neutral-500"
            />
          </label>
        </div>

        {state.error ? (
          <p className="rounded-md border border-red-900 bg-red-950/40 px-3 py-2 text-sm text-red-300">
            {state.error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={isPending}
          className="w-full rounded-md bg-neutral-100 px-4 py-2 text-sm font-medium text-neutral-900 hover:bg-white disabled:opacity-50"
        >
          {isPending ? '创建中…' : '创建草稿'}
        </button>
      </form>
    </main>
  );
}
