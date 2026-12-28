import { db } from '../../db/client.js';
import { extractionAuditLogs } from '@festgrid/database';
import { scrubContactData } from '@festgrid/domain/contact';
import type { ExtractionAuditEventCompleteness } from '@festgrid/domain/events';
import type { PostGroupingReason, AiImageInput } from '@festgrid/domain/posts';

export interface WriteExtractionAuditLogParams {
  postId: string;
  geminiModel: string;
  isEvent: boolean;
  hasFaceImage: boolean | null;
  faceImageCount: number | null;
  minEventCount: number | null;
  actualEventCount: number;
  groupingReason: PostGroupingReason | null;
  eventsCompleteness: ExtractionAuditEventCompleteness[];
  // Story 3.21 (AC3) -- required: which image shape the AI actually saw for this attempt. All
  // 3 call sites in process-ai-job.ts must supply it.
  aiImageInput: AiImageInput;
  // Story 3.21 (AC3) -- optional ground-truth value known at insert time (distinct from the
  // later async backfill backfillFaceDetectionAuditResultSeam performs for the event-path-only
  // case). Omitted keeps the column's existing null/"not yet backfilled" behavior.
  actualFaceDetectionCount?: number | null;
}

// AD-29 -- one row per extraction attempt. DB-coupled (imports the Drizzle table), so this
// stays in apps/backend, never packages/domain, per project-context.md's Code Organization
// rule. No seam export: tests verify behavior by reading the row back from the real DB
// (this codebase's established integration-test convention), not by mocking this call.
// Returns the inserted row's id (amended 2026-10-03, AskUserQuestion at Story 3.6o's
// creation) so Story 3.6n/3.6o can target this exact row for their own
// actualFaceDetectionCount/faceDetectionSkippedReason backfills without a second query --
// this story itself never writes either of those two columns.
export async function writeExtractionAuditLog(
  params: WriteExtractionAuditLogParams,
  executor: Pick<typeof db, 'insert'> = db
): Promise<{ id: string }> {
  // Story 12.8 (AC 11, AD-29): the audit log holds no phone number. `expectedScheduleNames` is the only free text the model fills in it, so it
  // passes the contact scrub on the way in (the other fields are counts and ids).
  const eventsCompleteness = params.eventsCompleteness.map((entry) => ({
    ...entry,
    expectedScheduleNames: entry.expectedScheduleNames?.map((name) => scrubContactData(name).text) ?? null,
  }));
  const [row] = await executor.insert(extractionAuditLogs).values({ ...params, eventsCompleteness }).returning({ id: extractionAuditLogs.id });
  return row;
}
