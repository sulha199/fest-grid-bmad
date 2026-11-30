/*
 * Story 11.1 (AC 1) -- the seven made-up inputs of the production-request lock. Shared by the lock test
 * (build-gemini-request.request-lock.test.ts) and by whoever regenerates the fixtures in the story that
 * changes the prompt on purpose (Story 11.2's gate). All captions, account names and image bytes are made up.
 */
import type { ProcessingJobMessage } from '@festgrid/domain/posts';
import { buildGeminiExtractionRequest, type BuildGeminiExtractionRequestOptions } from './build-gemini-request.js';
import { detectAndBlurFacesSeam, setDetectAndBlurFacesSeam } from './detect-and-blur-faces.js';

export interface LockCase {
  id: string;
  message: ProcessingJobMessage;
  options?: BuildGeminiExtractionRequestOptions;
  env: { MAX_EXTRACTED_EVENTS_PER_POST: string; GEMINI_MAX_OUTPUT_TOKENS: string };
  /** URLs whose fetch fails (status 404); every other URL returns image bytes derived from the URL's last path segment. */
  failingUrls: string[];
}

const DEFAULT_ENV = { MAX_EXTRACTED_EVENTS_PER_POST: '10', GEMINI_MAX_OUTPUT_TOKENS: '8192' };
const NON_DEFAULT_ENV = { MAX_EXTRACTED_EVENTS_PER_POST: '3', GEMINI_MAX_OUTPUT_TOKENS: '4096' };

const base = (postId: string, publishedAt: string): ProcessingJobMessage => ({
  postId,
  accountId: 'account-lock',
  content: 'Test festival caption',
  postUrl: `https://test.example/${postId}`,
  publishedAt
});

export const LOCK_CASES: LockCase[] = [
  { id: 'L1', message: base('lock-1', '2026-08-10T12:00:00Z'), env: DEFAULT_ENV, failingUrls: [] },
  {
    id: 'L2',
    message: {
      ...base('lock-2', '2027-01-05T08:30:00Z'),
      content: 'Second made-up caption\nwith a second line',
      ownerDisplayName: 'Test Display Name',
      ownerUsername: 'test_username'
    },
    env: NON_DEFAULT_ENV,
    failingUrls: []
  },
  {
    id: 'L3',
    message: { ...base('lock-3', '2026-08-10T12:00:00Z'), content: '   ', ownerUsername: 'test_username' },
    env: DEFAULT_ENV,
    failingUrls: []
  },
  {
    id: 'L4',
    message: { ...base('lock-4', '2026-08-10T12:00:00Z'), imageUrl: 'https://img.test.example/fake-cover.jpg' },
    env: DEFAULT_ENV,
    failingUrls: []
  },
  {
    id: 'L5',
    message: {
      ...base('lock-5', '2026-08-10T12:00:00Z'),
      ownerDisplayName: 'Test Display Name',
      imageUrl: 'https://img.test.example/fake-cover.jpg',
      additionalImageUrls: ['https://img.test.example/fake-slide-1.jpg', 'https://img.test.example/fake-slide-2.jpg']
    },
    env: DEFAULT_ENV,
    failingUrls: []
  },
  {
    id: 'L6',
    message: {
      ...base('lock-6', '2026-08-10T12:00:00Z'),
      ownerUsername: 'test_username',
      imageUrl: 'https://img.test.example/fake-cover.jpg',
      additionalImageUrls: ['https://img.test.example/fake-slide-1.jpg', 'https://img.test.example/fake-slide-2.jpg']
    },
    options: { blurFacesBeforeAi: { isOwnerOptedIn: false } },
    env: DEFAULT_ENV,
    failingUrls: []
  },
  {
    id: 'L7',
    message: {
      ...base('lock-7', '2026-08-10T12:00:00Z'),
      imageUrl: 'https://img.test.example/fake-cover.jpg',
      additionalImageUrls: ['https://img.test.example/fake-slide-1.jpg', 'https://img.test.example/fake-slide-2.jpg']
    },
    options: { maxCarouselImages: 2, slidesWhenCoverFails: true },
    env: DEFAULT_ENV,
    failingUrls: ['https://img.test.example/fake-cover.jpg']
  }
];

/** Fixed bytes the stubbed fetch returns for a URL. */
export function fakeImageBytes(url: string): Buffer {
  return Buffer.from(`fake-bytes-of-${url.split('/').pop()}`);
}

/** Fixed bytes the stubbed blur seam returns for an image (so the blurred base64 is what is locked). */
export function fakeBlurredBytes(original: Buffer): Buffer {
  return Buffer.from(`blurred(${original.toString()})`);
}

export function stubFetch(failingUrls: string[]): typeof fetch {
  return (async (url: string | URL | Request) => {
    const u = String(url);
    if (failingUrls.includes(u)) return { ok: false, status: 404 } as unknown as Response;
    return {
      ok: true,
      headers: { get: (n: string) => (n.toLowerCase() === 'content-type' ? 'image/jpeg' : null) },
      arrayBuffer: async () => fakeImageBytes(u)
    } as unknown as Response;
  }) as typeof fetch;
}

/**
 * Build one case from the live builder: pins the two env values the case relies on, stubs the image fetch and the blur seam,
 * and restores all of them. Returns the serialized request (`JSON.stringify(result.request)`).
 */
export async function buildLockCaseSerialized(c: LockCase): Promise<{ serialized: string; request: Awaited<ReturnType<typeof buildGeminiExtractionRequest>>['request'] }> {
  const originalFetch = globalThis.fetch;
  const originalSeam = detectAndBlurFacesSeam;
  const originalEnv = { ...process.env };
  try {
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    process.env.MAX_EXTRACTED_EVENTS_PER_POST = c.env.MAX_EXTRACTED_EVENTS_PER_POST;
    // eslint-disable-next-line turbo/no-undeclared-env-vars
    process.env.GEMINI_MAX_OUTPUT_TOKENS = c.env.GEMINI_MAX_OUTPUT_TOKENS;
    globalThis.fetch = stubFetch(c.failingUrls);
    setDetectAndBlurFacesSeam(async (buffer: Buffer) => ({ buffer: fakeBlurredBytes(buffer), faceCount: 1 }) as never);
    const result = await buildGeminiExtractionRequest(c.message, c.options);
    return { serialized: JSON.stringify(result.request), request: result.request };
  } finally {
    globalThis.fetch = originalFetch;
    setDetectAndBlurFacesSeam(originalSeam);
    for (const k of ['MAX_EXTRACTED_EVENTS_PER_POST', 'GEMINI_MAX_OUTPUT_TOKENS']) {
      if (originalEnv[k] === undefined) delete process.env[k];
      else process.env[k] = originalEnv[k];
    }
  }
}
