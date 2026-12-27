import test from 'node:test';
import * as assert from 'node:assert';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { manualExtractionJobs, users } from '@festgrid/database';
import type { ManualExtractionRequestPayload, ProcessingJobMessage } from '@festgrid/domain/posts';
import {
  processManualExtractionJob,
  setCallGeminiForManualExtractionSeam,
  callGeminiForManualExtractionSeam,
} from './process-manual-extraction-job.js';
import { AiGatewayExhaustedError, AiGatewayBusyError } from '../ai-gateway/adapter.js';
import { setDetectAndBlurFacesSeam, detectAndBlurFacesSeam } from './detect-and-blur-faces.js';

// Story 4.2b -- real-DB tests (local Postgres, seeded user) for the AI-Lambda half of the manual
// "AI-Assisted Correction" extraction. Gemini and the face-blur primitive are seams.

const GOOD_PAYLOAD = {
  isEvent: true,
  events: [
    {
      eventName: 'Manual Extraction Event',
      types: ['PERFORMANCE'],
      categories: ['MUSIC'],
      schedules: [{ isMainSchedule: true, eventStartDate: '2026-10-25', title: 'Day 1' }],
      confidenceScore: 0.9,
    },
  ],
};

function baseMessage(overrides: Partial<ProcessingJobMessage> = {}): ProcessingJobMessage {
  return {
    postId: '00000000-0000-4000-8000-000000000001',
    accountId: '',
    content: 'Manual extraction caption',
    postUrl: 'https://www.instagram.com/p/manual-4-2b/',
    publishedAt: '2026-08-29T10:24:17Z',
    ...overrides,
  };
}

test('processManualExtractionJob (Story 4.2b)', async (t) => {
  const originalGemini = callGeminiForManualExtractionSeam;
  const originalDetect = detectAndBlurFacesSeam;
  const originalFetch = globalThis.fetch;
  const originalBlur = process.env.BLUR_FACES_BEFORE_AI;

  const [user] = await db.select().from(users).limit(1);
  assert.ok(user, 'Must have at least one seeded user');
  const createdJobIds: string[] = [];

  async function insertJob(payload: ManualExtractionRequestPayload): Promise<string> {
    const [row] = await db
      .insert(manualExtractionJobs)
      .values({ requestedByUserId: user.id, sourceUrl: payload.message.postUrl, requestPayload: payload })
      .returning();
    createdJobIds.push(row.id);
    return row.id;
  }
  async function readJob(id: string) {
    const [row] = await db.select().from(manualExtractionJobs).where(eq(manualExtractionJobs.id, id));
    return row;
  }

  t.beforeEach(() => {
    process.env.BLUR_FACES_BEFORE_AI = 'true';
    setCallGeminiForManualExtractionSeam(async () => ({ text: JSON.stringify(GOOD_PAYLOAD) }) as any);
    setDetectAndBlurFacesSeam(detectAndBlurFacesSeam);
    globalThis.fetch = originalFetch;
  });

  t.after(async () => {
    setCallGeminiForManualExtractionSeam(originalGemini);
    setDetectAndBlurFacesSeam(originalDetect);
    globalThis.fetch = originalFetch;
    if (originalBlur === undefined) delete process.env.BLUR_FACES_BEFORE_AI;
    else process.env.BLUR_FACES_BEFORE_AI = originalBlur;
    for (const id of createdJobIds) {
      await db.delete(manualExtractionJobs).where(eq(manualExtractionJobs.id, id));
    }
  });

  function mockImageFetch() {
    globalThis.fetch = (async () => ({
      ok: true,
      headers: { get: (n: string) => (n.toLowerCase() === 'content-type' ? 'image/jpeg' : null) },
      arrayBuffer: async () => Buffer.from('original-cover-bytes'),
    })) as any;
  }

  await t.test('success: PENDING -> SUCCEEDED with the mapped first event as resultData', async () => {
    const id = await insertJob({ message: baseMessage() });
    await processManualExtractionJob(id);
    const row = await readJob(id);
    assert.strictEqual(row.status, 'SUCCEEDED');
    assert.strictEqual((row.resultData as any).eventName, 'Manual Extraction Event');
    assert.strictEqual(row.errorCode, null);
    assert.ok(row.completedAt);
  });

  await t.test('Story 11.34: a month row in a correction proposal is NOT normalised (corrections always write day): the model day stays, no precision, no log line', async () => {
    const withMonth = {
      isEvent: true,
      events: [{ ...GOOD_PAYLOAD.events[0], schedules: [{ isMainSchedule: true, eventStartDate: '2027-05-15', eventStartTime: '19:00:00', datePrecision: 'month' }] }],
    };
    setCallGeminiForManualExtractionSeam(async () => ({ text: JSON.stringify(withMonth) }) as any);
    const info = t.mock.method(console, 'info', () => {});
    const id = await insertJob({ message: baseMessage() });
    await processManualExtractionJob(id);
    const row = await readJob(id);
    assert.strictEqual(row.status, 'SUCCEEDED');
    const schedule = (row.resultData as any).schedules[0];
    assert.strictEqual(schedule.eventStartDate, '2027-05-15');
    assert.strictEqual(schedule.eventStartTime, '19:00:00');
    assert.ok(!('datePrecision' in schedule));
    assert.ok(!info.mock.calls.some((c) => String(c.arguments[0]).includes('month-precision')));
    info.mock.restore();
  });

  await t.test('Story 12.8 review round 3: the proposed correction holds no registration number (description, organizer, contact)', async () => {
    const withNumbers = {
      isEvent: true,
      events: [
        {
          ...GOOD_PAYLOAD.events[0],
          description: 'Lomba lari. Daftar lewat 0813-1111-2222 sebelum penuh.',
          organizerName: 'Panitia 0813-1111-2222',
          contactInfo: 'Kantor 021-555-0100 atau CP 0812-3456-7890 / 0813-1111-2222',
        },
      ],
    };
    setCallGeminiForManualExtractionSeam(async () => ({ text: JSON.stringify(withNumbers) }) as any);
    const id = await insertJob({ message: baseMessage({ content: 'Daftar: 0812-3456-7890' }) });
    await processManualExtractionJob(id);
    const row = await readJob(id);
    assert.strictEqual(row.status, 'SUCCEEDED');
    const result = row.resultData as any;
    assert.doesNotMatch(JSON.stringify(result), /0813|0812|81311112222|81234567890/);
    assert.match(result.description, /\[removed\]/);
    assert.match(result.organizerName, /\[removed\]/);
    assert.match(result.contactInfo, /021-555-0100/); // an office landline stays
  });

  await t.test('blur: mode on -> the cover is blurred before Gemini, with no opt-in path (AC5)', async () => {
    mockImageFetch();
    let detectCalls = 0;
    setDetectAndBlurFacesSeam(async () => {
      detectCalls++;
      return { buffer: Buffer.from('blurred-cover-bytes'), faceCount: 1 };
    });
    let sentInline: string | undefined;
    setCallGeminiForManualExtractionSeam(async (req: any) => {
      sentInline = req.contents[1]?.inlineData?.data;
      return { text: JSON.stringify(GOOD_PAYLOAD) } as any;
    });
    const id = await insertJob({ message: baseMessage({ imageUrl: 'https://test.com/cover.jpg' }) });
    await processManualExtractionJob(id);
    assert.strictEqual((await readJob(id)).status, 'SUCCEEDED');
    assert.strictEqual(detectCalls, 1);
    assert.strictEqual(sentInline, Buffer.from('blurred-cover-bytes').toString('base64'));
  });

  await t.test('blur: BLUR_FACES_BEFORE_AI=false -> original bytes, detection never called', async () => {
    process.env.BLUR_FACES_BEFORE_AI = 'false';
    mockImageFetch();
    let detectCalls = 0;
    setDetectAndBlurFacesSeam(async () => {
      detectCalls++;
      return { buffer: Buffer.from('x'), faceCount: 0 };
    });
    let sentInline: string | undefined;
    setCallGeminiForManualExtractionSeam(async (req: any) => {
      sentInline = req.contents[1]?.inlineData?.data;
      return { text: JSON.stringify(GOOD_PAYLOAD) } as any;
    });
    const id = await insertJob({ message: baseMessage({ imageUrl: 'https://test.com/cover.jpg' }) });
    await processManualExtractionJob(id);
    assert.strictEqual(detectCalls, 0);
    assert.strictEqual(sentInline, Buffer.from('original-cover-bytes').toString('base64'));
  });

  await t.test('blur fail-closed: a throwing blur sends text-only, never the original (AC5)', async () => {
    mockImageFetch();
    setDetectAndBlurFacesSeam(async () => {
      throw new Error('blur exploded');
    });
    let contents: any;
    setCallGeminiForManualExtractionSeam(async (req: any) => {
      contents = req.contents;
      return { text: JSON.stringify(GOOD_PAYLOAD) } as any;
    });
    const id = await insertJob({ message: baseMessage({ imageUrl: 'https://test.com/cover.jpg' }) });
    await processManualExtractionJob(id);
    assert.strictEqual((await readJob(id)).status, 'SUCCEEDED');
    assert.strictEqual(typeof contents, 'string');
  });

  await t.test('claim: a second invocation for the same job is a no-op (no second Gemini call)', async () => {
    let calls = 0;
    setCallGeminiForManualExtractionSeam(async () => {
      calls++;
      return { text: JSON.stringify(GOOD_PAYLOAD) } as any;
    });
    const id = await insertJob({ message: baseMessage() });
    await Promise.all([processManualExtractionJob(id), processManualExtractionJob(id)]);
    assert.strictEqual(calls, 1);
    assert.strictEqual((await readJob(id)).status, 'SUCCEEDED');
  });

  await t.test('unknown job id: resolves without throwing', async () => {
    await processManualExtractionJob('00000000-0000-4000-8000-0000000000ff');
  });

  await t.test('QUOTA_EXHAUSTED: new-post branch (no fallback account) fails after one attempt', async () => {
    let calls = 0;
    setCallGeminiForManualExtractionSeam(async () => {
      calls++;
      throw new AiGatewayExhaustedError('none');
    });
    const id = await insertJob({ message: baseMessage() });
    await processManualExtractionJob(id);
    const row = await readJob(id);
    assert.strictEqual(row.status, 'FAILED');
    assert.strictEqual(row.errorCode, 'QUOTA_EXHAUSTED');
    assert.strictEqual(calls, 1);
  });

  await t.test('TIER_2: existing-post branch retries with the account subscribers and can succeed', async () => {
    let calls = 0;
    setCallGeminiForManualExtractionSeam(async () => {
      calls++;
      if (calls === 1) throw new AiGatewayExhaustedError('tier1 empty');
      return { text: JSON.stringify(GOOD_PAYLOAD) } as any;
    });
    const id = await insertJob({
      message: baseMessage(),
      existingPostAccountId: '00000000-0000-4000-8000-0000000000aa',
    });
    await processManualExtractionJob(id);
    assert.strictEqual(calls, 2);
    assert.strictEqual((await readJob(id)).status, 'SUCCEEDED');
  });

  await t.test('PR #57 review: temporary key contention is NOT reported as QUOTA_EXHAUSTED', async () => {
    let calls = 0;
    setCallGeminiForManualExtractionSeam(async () => {
      calls++;
      throw new AiGatewayBusyError('all keys busy');
    });
    const id = await insertJob({ message: baseMessage() });
    await processManualExtractionJob(id);
    const row = await readJob(id);
    assert.strictEqual(row.status, 'FAILED');
    assert.notStrictEqual(row.errorCode, 'QUOTA_EXHAUSTED');
    assert.strictEqual(row.errorCode, 'EXTRACTION_FAILED');
    assert.match(String(row.errorMessage), /temporarily busy/i);
    assert.strictEqual(calls, 1, 'no fallback attempt on the shared tier for a busy outcome on the first tier of a new post');
  });

  await t.test('PR #57 review: busy on the TIER_2 fallback is also reported truthfully', async () => {
    let calls = 0;
    setCallGeminiForManualExtractionSeam(async () => {
      calls++;
      if (calls === 1) throw new AiGatewayExhaustedError('tier1 empty');
      throw new AiGatewayBusyError('tier2 keys busy');
    });
    const id = await insertJob({
      message: baseMessage(),
      existingPostAccountId: '00000000-0000-4000-8000-0000000000aa',
    });
    await processManualExtractionJob(id);
    const row = await readJob(id);
    assert.strictEqual(row.errorCode, 'EXTRACTION_FAILED');
    assert.match(String(row.errorMessage), /temporarily busy/i);
  });

  await t.test('TIER_2 exhausted too -> QUOTA_EXHAUSTED', async () => {
    setCallGeminiForManualExtractionSeam(async () => {
      throw new AiGatewayExhaustedError('none');
    });
    const id = await insertJob({
      message: baseMessage(),
      existingPostAccountId: '00000000-0000-4000-8000-0000000000aa',
    });
    await processManualExtractionJob(id);
    assert.strictEqual((await readJob(id)).errorCode, 'QUOTA_EXHAUSTED');
  });

  await t.test('unparseable / invalid / non-event responses -> EXTRACTION_FAILED', async () => {
    for (const text of ['not json', JSON.stringify({ nope: true }), JSON.stringify({ isEvent: false, events: [] })]) {
      setCallGeminiForManualExtractionSeam(async () => ({ text }) as any);
      const id = await insertJob({ message: baseMessage() });
      await processManualExtractionJob(id);
      const row = await readJob(id);
      assert.strictEqual(row.status, 'FAILED', text);
      assert.strictEqual(row.errorCode, 'EXTRACTION_FAILED', text);
    }
  });

  await t.test('review of Story 10.1a: a job the stale sweep already failed is not overwritten by the late worker', async () => {
    const id = await insertJob({ message: baseMessage() });
    setCallGeminiForManualExtractionSeam(async () => {
      // The 5-minute sweep ends the job while this worker is still inside Gemini.
      await db
        .update(manualExtractionJobs)
        .set({ status: 'FAILED', errorCode: 'EXTRACTION_FAILED', errorMessage: 'The extraction timed out. Please try again.', completedAt: new Date() })
        .where(eq(manualExtractionJobs.id, id));
      return { text: JSON.stringify(GOOD_PAYLOAD) } as any;
    });
    await processManualExtractionJob(id);
    const row = await readJob(id);
    assert.strictEqual(row.status, 'FAILED', 'a late SUCCEEDED must not overwrite a job the sweep ended');
    assert.strictEqual(row.resultData, null);
  });

  await t.test('review of Story 10.1a: a late failure does not overwrite a job that already finished either', async () => {
    const id = await insertJob({ message: baseMessage() });
    setCallGeminiForManualExtractionSeam(async () => {
      await db
        .update(manualExtractionJobs)
        .set({ status: 'SUCCEEDED', resultData: { done: true }, completedAt: new Date() })
        .where(eq(manualExtractionJobs.id, id));
      throw new Error('late boom');
    });
    await processManualExtractionJob(id);
    const row = await readJob(id);
    assert.strictEqual(row.status, 'SUCCEEDED');
    assert.deepStrictEqual(row.resultData, { done: true });
  });

  await t.test('unexpected throw is recorded as FAILED/EXTRACTION_FAILED, never left PROCESSING', async () => {
    setCallGeminiForManualExtractionSeam(async () => {
      throw new Error('boom');
    });
    const id = await insertJob({ message: baseMessage() });
    await processManualExtractionJob(id);
    const row = await readJob(id);
    assert.strictEqual(row.status, 'FAILED');
    assert.strictEqual(row.errorCode, 'EXTRACTION_FAILED');
  });
});
