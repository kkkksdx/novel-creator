import { and, asc, eq, isNull } from 'drizzle-orm';
import type { AppDb } from '../client';
import { reviewFindings } from '../schema';
import type { ReviewFindingDraft, ReviewStatus } from '@/domain/review';

export type ReviewRow = typeof reviewFindings.$inferSelect;

export function listReviewFindings(db: AppDb, chapterNodeId: string): ReviewRow[] {
  return db
    .select()
    .from(reviewFindings)
    .where(and(eq(reviewFindings.chapterNodeId, chapterNodeId), isNull(reviewFindings.deletedAt)))
    .orderBy(asc(reviewFindings.createdAt))
    .all();
}

export function replaceReviewFindings(
  db: AppDb,
  projectId: string,
  chapterNodeId: string,
  drafts: ReviewFindingDraft[],
): ReviewRow[] {
  db.update(reviewFindings)
    .set({ deletedAt: new Date() })
    .where(
      and(eq(reviewFindings.chapterNodeId, chapterNodeId), isNull(reviewFindings.deletedAt)),
    )
    .run();

  return drafts.map((draft) =>
    db
      .insert(reviewFindings)
      .values({
        projectId,
        chapterNodeId,
        category: draft.category,
        severity: draft.severity,
        quote: draft.quote,
        issue: draft.issue,
        suggestion: draft.suggestion,
      })
      .returning()
      .get(),
  );
}

export function setReviewStatus(db: AppDb, id: string, status: ReviewStatus): void {
  db.update(reviewFindings)
    .set({ status, updatedAt: new Date() })
    .where(eq(reviewFindings.id, id))
    .run();
}
