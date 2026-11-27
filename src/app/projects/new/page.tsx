'use client';

import Link from 'next/link';
import { useActionState, useState } from 'react';
import { createProjectAction, type SeedActionState } from '@/app/actions';
import { TEMPLATES, getTemplate, templatesFor } from '@/server/ai/templates';

const initialState: SeedActionState = {};

type Profile = 'webnovel' | 'literary';

interface Fields {
  title: string;
  genre: string;
  logline: string;
  protagonistWant: string;
  mainObstacle: string;
}

const emptyFields: Fields = {
  title: '',
  genre: '',
  logline: '',
  protagonistWant: '',
  mainObstacle: '',
};

export default function NewProjectPage() {
  const [state, formAction, isPending] = useActionState(createProjectAction, initialState);
  const [profile, setProfile] = useState<Profile>('webnovel');
  const [fields, setFields] = useState<Fields>(emptyFields);
  const [templateId, setTemplateId] = useState<string>('');

  const templates = templatesFor(profile);
  const activeTemplate = getTemplate(templateId);

  const setField = (key: keyof Fields) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setFields((prev) => ({ ...prev, [key]: event.target.value }));

  const applyTemplate = (id: string) => {
    const template = getTemplate(id);
    if (!template) return;
    setTemplateId(id);
    setFields((prev) => ({
      ...prev,
      genre: template.genre,
      logline: template.loglineSample,
    }));
  };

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
        <input type="hidden" name="templateId" value={templateId} />

        <fieldset className="space-y-3">
          <legend className="text-sm font-medium text-neutral-300">1. 题材档位</legend>
          <div className="grid grid-cols-2 gap-3">
            {(['webnovel', 'literary'] as const).map((value) => (
              <label
                key={value}
                className={`cursor-pointer rounded-lg border p-3 transition ${
                  profile === value ? 'border-neutral-300' : 'border-neutral-800 hover:border-neutral-600'
                }`}
              >
                <input
                  type="radio"
                  name="profile"
                  value={value}
                  checked={profile === value}
                  onChange={() => {
                    setProfile(value);
                    setTemplateId('');
                  }}
                  className="mr-2"
                />
                <span className="text-sm">{value === 'webnovel' ? '网文' : '文学向'}</span>
                <span className="mt-1 block text-xs text-neutral-500">
                  {value === 'webnovel' ? '强节奏、章末钩子、爽点密度' : '语言与留白，不加爽点字段'}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-neutral-300">
            2. 选一套模板<span className="ml-2 text-xs font-normal text-neutral-500">可选</span>
          </legend>
          <div className="flex flex-wrap gap-2">
            {templates.map((template) => (
              <button
                key={template.id}
                type="button"
                onClick={() => applyTemplate(template.id)}
                className={`rounded-full border px-3 py-1 text-xs transition ${
                  templateId === template.id
                    ? 'border-neutral-300 bg-neutral-100 text-neutral-900'
                    : 'border-neutral-700 text-neutral-300 hover:border-neutral-500'
                }`}
              >
                {template.name}
              </button>
            ))}
          </div>

          {activeTemplate ? (
            <div className="mt-2 rounded-lg border border-neutral-800 p-3 text-xs">
              <p className="text-neutral-400">必备桥段</p>
              <p className="mt-1 text-neutral-300">{activeTemplate.requiredBeats.join(' → ')}</p>
              <p className="mt-2 text-neutral-400">最容易写坏的地方</p>
              <p className="mt-1 text-amber-500/80">{activeTemplate.antiPatterns.join('；')}</p>
            </div>
          ) : null}
        </fieldset>

        <div className="space-y-3">
          <label className="block text-sm font-medium text-neutral-300" htmlFor="title">
            3. 书名
          </label>
          <input
            id="title"
            name="title"
            required
            maxLength={60}
            value={fields.title}
            onChange={setField('title')}
            placeholder="末世旧书店"
            className="w-full rounded-md border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm outline-none focus:border-neutral-500"
          />
          <input
            name="genre"
            maxLength={40}
            value={fields.genre}
            onChange={setField('genre')}
            placeholder="类型，如 末世 / 悬疑 / 玄幻"
            className="w-full rounded-md border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm outline-none focus:border-neutral-500"
          />
        </div>

        <div className="space-y-4">
          <p className="text-sm font-medium text-neutral-300">4. 三问</p>

          <label className="block">
            <span className="text-xs text-neutral-500">一句话卖点：这书讲什么？</span>
            <input
              name="logline"
              maxLength={120}
              value={fields.logline}
              onChange={setField('logline')}
              placeholder="一个末世里守着一箱旧书的人"
              className="mt-1 w-full rounded-md border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm outline-none focus:border-neutral-500"
            />
          </label>

          <label className="block">
            <span className="text-xs text-neutral-500">主角最想要什么？</span>
            <input
              name="protagonistWant"
              maxLength={200}
              value={fields.protagonistWant}
              onChange={setField('protagonistWant')}
              placeholder="保住那些书"
              className="mt-1 w-full rounded-md border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm outline-none focus:border-neutral-500"
            />
          </label>

          <label className="block">
            <span className="text-xs text-neutral-500">最主要阻力是什么？</span>
            <input
              name="mainObstacle"
              maxLength={200}
              value={fields.mainObstacle}
              onChange={setField('mainObstacle')}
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

      <p className="mt-6 text-center text-xs text-neutral-600">
        共 {TEMPLATES.length} 套模板，当前档位 {templates.length} 套
      </p>
    </main>
  );
}
