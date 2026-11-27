import { NextResponse } from 'next/server';
import { getDb } from '@/server/db/client';
import { getProject } from '@/server/db/repositories/projects';
import { sumCostSince } from '@/server/db/repositories/traces';
import { dailyBudgetMicros } from '@/server/ai/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 今日花费与日预算余量，供左下角挂件轮询 */
export async function GET(request: Request): Promise<Response> {
  const projectId = new URL(request.url).searchParams.get('projectId') ?? '';
  if (!projectId) return NextResponse.json({ error: '缺少 projectId' }, { status: 400 });

  const db = getDb();
  const project = getProject(db, projectId);
  if (!project) return NextResponse.json({ error: '项目不存在' }, { status: 404 });

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const today = sumCostSince(db, project.id, startOfDay);

  return NextResponse.json({
    todayMicros: today.costMicros,
    todayCalls: today.calls,
    limitMicros: dailyBudgetMicros(),
  });
}
