import { NextResponse } from 'next/server';
import { getDb } from '@/server/db/client';
import { getProject } from '@/server/db/repositories/projects';
import { sumCostSince, sumCostSinceAll } from '@/server/db/repositories/traces';
import { dailyBudgetMicros } from '@/server/ai/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * 今日花费与日预算余量，供左下角挂件使用。
 * 带 projectId 统计单项目；不带则统计全部项目（首页用）。
 */
export async function GET(request: Request): Promise<Response> {
  const projectId = new URL(request.url).searchParams.get('projectId') ?? '';
  const db = getDb();

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  if (projectId) {
    const project = getProject(db, projectId);
    if (!project) return NextResponse.json({ error: '项目不存在' }, { status: 404 });
    const today = sumCostSince(db, project.id, startOfDay);
    return NextResponse.json({
      scope: 'project',
      todayMicros: today.costMicros,
      todayCalls: today.calls,
      limitMicros: dailyBudgetMicros(),
    });
  }

  const today = sumCostSinceAll(db, startOfDay);
  return NextResponse.json({
    scope: 'global',
    todayMicros: today.costMicros,
    todayCalls: today.calls,
    limitMicros: dailyBudgetMicros(),
  });
}
