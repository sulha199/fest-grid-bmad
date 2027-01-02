import test from 'node:test';
import * as assert from 'node:assert';
import { buildGeminiExtractionRequest } from './build-gemini-request.js';
import { geminiExtractionResponseSchema } from './production-extraction-variant.js';
import { type ProcessingJobMessage } from '@festgrid/domain/posts';
import { setDetectAndBlurFacesSeam, detectAndBlurFacesSeam } from './detect-and-blur-faces.js';

// Story 3.20 (Task 6.1) -- BLUR_FACES_BEFORE_AI now defaults ON (env.ts), but this file's tests
// never pass options.blurFacesBeforeAi UNLESS a case below opts in explicitly (per Task 6.2),
// so the default-on env var is irrelevant here: shouldBlur in build-gemini-request.ts is gated
// on the OPTIONS argument being present, never on the env var directly (the env var only decides
// whether process-ai-job.ts passes the option at all -- see process-ai-job.face-blur-before-ai.test.ts).

test('buildGeminiExtractionRequest unit tests', async (t) => {
  const originalFetch = globalThis.fetch;
  const originalDetectAndBlurFacesSeam = detectAndBlurFacesSeam;

  t.afterEach(() => {
    globalThis.fetch = originalFetch;
    setDetectAndBlurFacesSeam(originalDetectAndBlurFacesSeam);
  });

  await t.test('Case A: image-absent path uses text-only contents', async () => {
    const message: ProcessingJobMessage = {
      postId: 'post-1',
      accountId: 'account-1',
      content: 'This is an awesome concert on August 15th!',
      postUrl: 'https://test.com/post1',
      publishedAt: '2026-08-10T12:00:00Z'
    };

    const result = await buildGeminiExtractionRequest(message);

    assert.strictEqual(result.request.contents, message.content);
    assert.strictEqual(result.request.responseMimeType, 'application/json');
    assert.ok(result.request.systemInstruction?.includes('PERFORMANCE')); // verify systemInstruction exists and lists types
    assert.strictEqual(result.imageBytes, undefined);
    assert.strictEqual(result.imageContentType, undefined);
  });

  await t.test('Case A2: a post with no caption never sends an empty text part', async () => {
    const message: ProcessingJobMessage = {
      postId: 'post-empty',
      accountId: 'account-1',
      content: '',
      postUrl: 'https://test.com/post-empty',
      publishedAt: '2026-08-10T12:00:00Z'
    };

    const result = await buildGeminiExtractionRequest(message);
    assert.strictEqual(result.request.contents, '(no caption)');

    const withAccount = await buildGeminiExtractionRequest({ ...message, ownerUsername: 'someaccount' });
    assert.strictEqual(withAccount.request.contents, 'Account Name Metadata: "someaccount"\nPost Content:\n"(no caption)"');
  });

  await t.test('Case B: image-present success path uses multi-part contents with base64 data', async () => {
    const message: ProcessingJobMessage = {
      postId: 'post-2',
      accountId: 'account-2',
      content: 'Multi-part event caption!',
      imageUrl: 'https://test.com/poster.png',
      postUrl: 'https://test.com/post2',
      publishedAt: '2026-08-10T12:00:00Z'
    };

    // Mock fetch
    globalThis.fetch = async (url: string | URL | Request, init?: RequestInit) => {
      return {
        ok: true,
        headers: {
          get: (name: string) => (name.toLowerCase() === 'content-type' ? 'image/png' : null)
        },
        arrayBuffer: async () => Buffer.from('fake-image-bytes')
      } as any;
    };

    const result = await buildGeminiExtractionRequest(message);

    assert.ok(Array.isArray(result.request.contents));
    assert.strictEqual(result.request.contents.length, 2);
    assert.strictEqual(result.request.contents[0].text, message.content);
    assert.strictEqual(result.request.contents[1].inlineData.mimeType, 'image/png');
    assert.strictEqual(result.request.contents[1].inlineData.data, Buffer.from('fake-image-bytes').toString('base64'));
    assert.deepEqual(result.imageBytes, Buffer.from('fake-image-bytes'));
    assert.strictEqual(result.imageContentType, 'image/png');
  });

  await t.test('Case C: image-fetch-failure path falls back to text-only contents', async () => {
    const message: ProcessingJobMessage = {
      postId: 'post-3',
      accountId: 'account-3',
      content: 'Failed fetch image caption!',
      imageUrl: 'https://test.com/broken.png',
      postUrl: 'https://test.com/post3',
      publishedAt: '2026-08-10T12:00:00Z'
    };

    // Mock fetch to return a failure status
    globalThis.fetch = async (url: string | URL | Request, init?: RequestInit) => {
      return {
        ok: false,
        status: 404
      } as any;
    };

    const result = await buildGeminiExtractionRequest(message);

    assert.strictEqual(result.request.contents, message.content);
    assert.strictEqual(result.imageBytes, undefined);
    assert.strictEqual(result.imageContentType, undefined);
  });

  await t.test('Case D: systemInstruction contains the publish-date anchor and instructions', async () => {
    const message: ProcessingJobMessage = {
      postId: 'post-4',
      accountId: 'account-4',
      content: 'Get up to 20% off all your beauty faves from 27-30 Aug.',
      postUrl: 'https://test.com/post4',
      publishedAt: '2026-08-27T15:30:00Z'
    };

    const result = await buildGeminiExtractionRequest(message);

    assert.ok(result.request.systemInstruction?.includes('2026-08-27'));
    assert.ok(result.request.systemInstruction?.includes('anchor for date and year inference'));
    assert.ok(result.request.systemInstruction?.includes('never infer a year that would place the event further in the past'));
  });

  await t.test('Case E: uses ownerDisplayName as account name metadata in prompt', async () => {
    const message: ProcessingJobMessage = {
      postId: 'post-5',
      accountId: 'account-5',
      content: 'Event announcement!',
      postUrl: 'https://test.com/post5',
      publishedAt: '2026-08-27T15:30:00Z',
      ownerDisplayName: 'Fest Daily Plaza',
      ownerUsername: 'fest.daily'
    };

    const result = await buildGeminiExtractionRequest(message);

    assert.strictEqual(
      result.request.contents,
      'Account Name Metadata: "Fest Daily Plaza"\nPost Content:\n"Event announcement!"'
    );
    assert.ok(result.request.systemInstruction?.includes('Use the provided account name metadata (if present) to help disambiguate'));
  });

  await t.test('Case F: uses ownerUsername as account name metadata fallback in prompt', async () => {
    const message: ProcessingJobMessage = {
      postId: 'post-6',
      accountId: 'account-6',
      content: 'Event announcement 2!',
      postUrl: 'https://test.com/post6',
      publishedAt: '2026-08-27T15:30:00Z',
      ownerUsername: 'fest.daily'
    };

    const result = await buildGeminiExtractionRequest(message);

    assert.strictEqual(
      result.request.contents,
      'Account Name Metadata: "fest.daily"\nPost Content:\n"Event announcement 2!"'
    );
  });

  await t.test('Case G: systemInstruction contains private-contact classification guidance', async () => {
    const message: ProcessingJobMessage = {
      postId: 'post-7',
      accountId: 'account-7',
      content: 'Call us at 0812-3456-7890 or wa.me/6281234567890 for details.',
      postUrl: 'https://test.com/post7',
      publishedAt: '2026-08-27T15:30:00Z'
    };

    const result = await buildGeminiExtractionRequest(message);

    assert.ok(result.request.systemInstruction?.includes('hasPrivateContact'));
    assert.ok(result.request.systemInstruction?.includes('wa.me'));
    assert.ok(result.request.systemInstruction?.includes('private/individual'));
  });

  await t.test('Case H: systemInstruction contains the performer-contact/photo exclusion instruction', async () => {
    const message: ProcessingJobMessage = {
      postId: 'post-8',
      accountId: 'account-8',
      content: 'Live music by DJ Nova! Book this artist via 0812-3456-7890.',
      postUrl: 'https://test.com/post8',
      publishedAt: '2026-08-27T15:30:00Z'
    };

    const result = await buildGeminiExtractionRequest(message);

    assert.ok(result.request.systemInstruction?.includes('performer'));
    assert.ok(result.request.systemInstruction?.includes('must never be copied'));
  });

  // ---- Story 3.6l: multi-image (carousel/Sidecar) cases --------------------------------
  // Real `laridijogja` carousel fixture from
  // _bmad-output/implementation-artifacts/backlog/IDEA-001-multislide-extraction.md:
  // cover displayUrl + the 4 `childPosts[].displayUrl` values (slide order, cover excluded).
  // fetch is mocked per-URL below; the exact signed URL text is quoted verbatim from the
  // fixture purely for authenticity (they are stale by now and never actually reach Instagram).
  const coverUrl =
    'https://scontent-muc2-1.cdninstagram.com/v/t51.82787-15/789539050_17942805267298448_1496147388261312974_n.heic?stp=dst-jpg_e35_tt6&_nc_cat=107&ig_cache_key=Mzk3NDM0MjMzMzg4OTc2OTQ3OQ%3D%3D.3-ccb7-5&ccb=7-5&_nc_sid=58cdad&efg=eyJ2ZW5jb2RlX3RhZyI6IkNBUk9VU0VMX0lURU0ueHBpZHMuMTQ0MC5zZHIucmVndWxhcl9waG90by5DMyJ9&_nc_ohc=0pGxhDZ-_aEQ7kNvwEhYfAp&_nc_oc=AdpuJYZFerQa4LpaLKVCykX7x9DDg3sGcVaGIEZLizD4rGfxdqhE_ms1f4nY5sOTQb0&_nc_ad=z-m&_nc_cid=0&_nc_zt=23&_nc_ht=scontent-muc2-1.cdninstagram.com&_nc_gid=B6Am7kzFYi1ecWTSFDOH7w&_nc_ss=7a22e&oh=00_AQJtm51W424JReIFFkFIkliPdyoaGGIm2jSC8pAd8enVCg&oe=6AAB0FE9';
  const slide1Url =
    'https://scontent-muc2-1.cdninstagram.com/v/t51.82787-15/787796386_17942805276298448_8231738632001946622_n.heic?stp=dst-jpg_e35_tt6&_nc_cat=107&ig_cache_key=Mzk3NDM0MjMzNjc4MzY2NDk0NA%3D%3D.3-ccb7-5&ccb=7-5&_nc_sid=58cdad&efg=eyJ2ZW5jb2RlX3RhZyI6IkNBUk9VU0VMX0lURU0ueHBpZHMuMTQ0MC5zZHIucmVndWxhcl9waG90by5DMyJ9&_nc_ohc=oySK5Z-24_EQ7kNvwHeZPjH&_nc_oc=Adr3TkZZUuXDwDgknKIDsKUAFDVDYFR6YhJjAQXc0CWSnAJd-8K3Ha4JxjcYPwTAeD0&_nc_ad=z-m&_nc_cid=0&_nc_zt=23&_nc_ht=scontent-muc2-1.cdninstagram.com&_nc_gid=B6Am7kzFYi1ecWTSFDOH7w&_nc_ss=7a22e&oh=00_AQKXGRGO3bDoY7KgWAtpKo8LWxFgETueEkmMtJIE1KNkPw&oe=6AAAF6F0';
  const slide2Url =
    'https://scontent-muc2-1.cdninstagram.com/v/t51.82787-15/789013093_17942805297298448_973683974847290570_n.heic?stp=dst-jpg_e35_tt6&_nc_cat=108&ig_cache_key=Mzk3NDM0MjMzODk1NjI2NTMzMA%3D%3D.3-ccb7-5&ccb=7-5&_nc_sid=58cdad&efg=eyJ2ZW5jb2RlX3RhZyI6IkNBUk9VU0VMX0lURU0ueHBpZHMuMTQ0MC5zZHIucmVndWxhcl9waG90by5DMyJ9&_nc_ohc=5tJlWCvvOWQQ7kNvwEJs8JG&_nc_oc=Ado9sC0ycYpI8pfPwxpoh29EXo4AWC7l9miyflHB-U4zY39AKVGSwOaYdo1Kk557NCQ&_nc_ad=z-m&_nc_cid=0&_nc_zt=23&_nc_ht=scontent-muc2-1.cdninstagram.com&_nc_gid=B6Am7kzFYi1ecWTSFDOH7w&_nc_ss=7a22e&oh=00_AQIbGwyRAt-tHCn5TLqnwG8Lo_jJNQ03CFwogYsP4IjVMQ&oe=6AAB0B73';
  const slide3Url =
    'https://scontent-muc2-1.cdninstagram.com/v/t51.82787-15/787957175_17942805306298448_6459946509376416934_n.heic?stp=dst-jpg_e35_tt6&_nc_cat=109&ig_cache_key=Mzk3NDM0MjM0MDk0NDQwMzYzOA%3D%3D.3-ccb7-5&ccb=7-5&_nc_sid=58cdad&efg=eyJ2ZW5jb2RlX3RhZyI6IkNBUk9VU0VMX0lURU0ueHBpZHMuMTQ0MC5zZHIucmVndWxhcl9waG90by5DMyJ9&_nc_ohc=BUsykvq1aVoQ7kNvwH5uiiw&_nc_oc=Ado349ev2_N50SfKBtMrZXiVnnHWWhTcOPq47fSXVidO6R1aHUCn-5uctSWdAkZlKEw&_nc_ad=z-m&_nc_cid=0&_nc_zt=23&_nc_ht=scontent-muc2-1.cdninstagram.com&_nc_gid=B6Am7kzFYi1ecWTSFDOH7w&_nc_ss=7a22e&oh=00_AQJyBSxUKMCI9DwJj3VWPwnzj3P9S0mr2yYqI4CkEVWr1w&oe=6AAB1B8F';
  const slide4Url =
    'https://scontent-muc2-1.cdninstagram.com/v/t51.82787-15/788778670_17942805315298448_5687089647234921910_n.heic?stp=dst-jpg_e35_tt6&_nc_cat=102&ig_cache_key=Mzk3NDM0MjM0MzE3NTg4MzE4Nw%3D%3D.3-ccb7-5&ccb=7-5&_nc_sid=58cdad&efg=eyJ2ZW5jb2RlX3RhZyI6IkNBUk9VU0VMX0lURU0ueHBpZHMuMTQ0MC5zZHIucmVndWxhcl9waG90by5DMyJ9&_nc_ohc=GFfUkUWzd2MQ7kNvwF6NEif&_nc_oc=AdpeZpiCohdouJHFuPl9gcWyzFqPy6vLgq0fTkcfjx0Ox3BuY_zdtyvfMDYVGtuSPg4&_nc_ad=z-m&_nc_cid=0&_nc_zt=23&_nc_ht=scontent-muc2-1.cdninstagram.com&_nc_gid=B6Am7kzFYi1ecWTSFDOH7w&_nc_ss=7a22e&oh=00_AQKgm1mWPw6lCusnc8P_yPlKEa3EhlC2xm7X2FiFBdGh_Q&oe=6AAAF5A9';

  const multiImageMessage = (additionalImageUrls: string[]): ProcessingJobMessage => ({
    postId: 'post-carousel-1',
    accountId: 'account-carousel-1',
    content: 'Rangkuman event lari di Jogja 2026 (schedule on later slides)',
    imageUrl: coverUrl,
    postUrl: 'https://www.instagram.com/p/DcntzF0mB7z/',
    publishedAt: '2026-08-29T10:24:17Z',
    additionalImageUrls
  });

  // Ordered fetch mock over [cover, ...slides]; returns distinct bytes per call index so each
  // part is distinguishable, and can force a failure at a specific index (0=cover, 1..N=slides).
  const installOrderedFetchMock = (opts: { failIndex?: number; failAsThrow?: boolean } = {}) => {
    let callIndex = 0;
    globalThis.fetch = async () => {
      const cur = callIndex;
      callIndex++;
      if (cur === opts.failIndex) {
        if (opts.failAsThrow) throw new Error('slide fetch threw');
        return { ok: false, status: 403 } as any;
      }
      const contentType = cur === 0 ? 'image/png' : 'image/jpeg';
      return {
        ok: true,
        headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? contentType : null) },
        arrayBuffer: async () => Buffer.from(`carousel-bytes-${cur}`)
      } as any;
    };
    return () => callIndex;
  };

  await t.test('Case I: multi-image success batches cover + additional slides into one request (AC1)', async () => {
    installOrderedFetchMock();
    const msg = multiImageMessage([slide1Url, slide2Url, slide3Url, slide4Url]);
    const result = await buildGeminiExtractionRequest(msg);

    assert.ok(Array.isArray(result.request.contents));
    // [text, cover, slide1, slide2, slide3, slide4]
    assert.strictEqual(result.request.contents.length, 6);
    assert.strictEqual(result.request.contents[0].text, msg.content);
    assert.strictEqual(result.request.contents[1].inlineData.mimeType, 'image/png');
    assert.strictEqual(result.request.contents[1].inlineData.data, Buffer.from('carousel-bytes-0').toString('base64'));
    assert.strictEqual(result.request.contents[2].inlineData.mimeType, 'image/jpeg');
    assert.strictEqual(result.request.contents[2].inlineData.data, Buffer.from('carousel-bytes-1').toString('base64'));
    assert.strictEqual(result.request.contents[3].inlineData.data, Buffer.from('carousel-bytes-2').toString('base64'));
    assert.strictEqual(result.request.contents[4].inlineData.data, Buffer.from('carousel-bytes-3').toString('base64'));
    assert.strictEqual(result.request.contents[5].inlineData.data, Buffer.from('carousel-bytes-4').toString('base64'));
    // Task 6: return value still exposes ONLY the cover image's bytes/type — never a slide's.
    assert.deepStrictEqual(result.imageBytes, Buffer.from('carousel-bytes-0'));
    assert.strictEqual(result.imageContentType, 'image/png');
  });

  await t.test('Case J: more additional slides than MAX_CAROUSEL_IMAGES are capped in order (AC1)', async () => {
    const originalMaxCarouselImages = process.env.MAX_CAROUSEL_IMAGES;
    process.env.MAX_CAROUSEL_IMAGES = '2';
    try {
      const callCount = installOrderedFetchMock();
      const result = await buildGeminiExtractionRequest(multiImageMessage([slide1Url, slide2Url, slide3Url, slide4Url]));

      // text + cover + 2 capped slides
      assert.strictEqual(result.request.contents.length, 4);
      assert.strictEqual(result.request.contents[2].inlineData.data, Buffer.from('carousel-bytes-1').toString('base64'));
      assert.strictEqual(result.request.contents[3].inlineData.data, Buffer.from('carousel-bytes-2').toString('base64'));
      // Only cover + 2 slides were fetched (slide3/slide4 not fetched)
      assert.strictEqual(callCount(), 3);
    } finally {
      if (originalMaxCarouselImages === undefined) delete process.env.MAX_CAROUSEL_IMAGES;
      else process.env.MAX_CAROUSEL_IMAGES = originalMaxCarouselImages;
    }
  });

  await t.test('Case K: a failing middle slide is skipped, cover and other slides survive, no text-only fallback (AC2)', async () => {
    // failIndex 4 => cover=0, slide1=1, slide2=2, slide3=3, slide4=4 → the LAST slide fails.
    // This deterministically exercises the per-slide catch while keeping the cover intact.
    installOrderedFetchMock({ failIndex: 4 });
    const msg = multiImageMessage([slide1Url, slide2Url, slide3Url, slide4Url]);
    const result = await buildGeminiExtractionRequest(msg);

    // text + cover + slide1 + slide2 + slide3 (slide4 omitted); NOT text-only
    assert.strictEqual(result.request.contents.length, 5);
    assert.strictEqual(result.request.contents[0].text, msg.content);
    assert.strictEqual(result.request.contents[1].inlineData.data, Buffer.from('carousel-bytes-0').toString('base64'));
    assert.strictEqual(result.request.contents[2].inlineData.data, Buffer.from('carousel-bytes-1').toString('base64'));
    assert.strictEqual(result.request.contents[3].inlineData.data, Buffer.from('carousel-bytes-2').toString('base64'));
    assert.strictEqual(result.request.contents[4].inlineData.data, Buffer.from('carousel-bytes-3').toString('base64'));
    assert.deepStrictEqual(result.imageBytes, Buffer.from('carousel-bytes-0'));
  });

  await t.test('Case K-2: a THROWN slide fetch is also skipped without wiping the cover (AC2)', async () => {
    installOrderedFetchMock({ failIndex: 2, failAsThrow: true });
    const msg = multiImageMessage([slide1Url, slide2Url, slide3Url, slide4Url]);
    const result = await buildGeminiExtractionRequest(msg);

    // slide2 (index 2 fetch) threw → omitted; cover + slide1 + slide3 + slide4 remain
    assert.strictEqual(result.request.contents.length, 5);
    assert.strictEqual(result.request.contents[0].text, msg.content);
    assert.strictEqual(result.request.contents[1].inlineData.data, Buffer.from('carousel-bytes-0').toString('base64'));
    assert.strictEqual(result.request.contents[2].inlineData.data, Buffer.from('carousel-bytes-1').toString('base64'));
    assert.strictEqual(result.request.contents[3].inlineData.data, Buffer.from('carousel-bytes-3').toString('base64'));
  });

  await t.test('Case L: systemInstruction contains multi-slide sequential guidance and self-report fields (AC3)', async () => {
    installOrderedFetchMock();
    const result = await buildGeminiExtractionRequest(multiImageMessage([slide1Url]));

    assert.ok(result.request.systemInstruction?.includes('sequential slides'));
    assert.ok(result.request.systemInstruction?.includes('merge'));
    assert.ok(result.request.systemInstruction?.includes('minScheduleCount'));
    assert.ok(result.request.systemInstruction?.includes('expectedScheduleNames'));
  });

  await t.test('Case M: geminiExtractionResponseSchema declares the new fields but not as required (AC4)', async () => {
    // Story 3.6s — minScheduleCount/expectedScheduleNames moved onto the nested per-event item
    // schema (events.items.properties), not the post-level wrapper, since they are per-event
    // self-reported completeness signals.
    const eventItemSchema: any = (geminiExtractionResponseSchema.properties as any).events.items;
    assert.ok('minScheduleCount' in eventItemSchema.properties);
    assert.ok('expectedScheduleNames' in eventItemSchema.properties);
    assert.ok(!eventItemSchema.required.includes('minScheduleCount'));
    assert.ok(!eventItemSchema.required.includes('expectedScheduleNames'));
  });

  await t.test('Case N (Story 3.6s, AC1/AC2/AC3): geminiExtractionResponseSchema declares the events[] wrapper and post-level grouping fields', async () => {
    const props: any = geminiExtractionResponseSchema.properties;
    assert.ok('isEvent' in props);
    assert.ok('events' in props);
    assert.strictEqual(props.events.type, 'ARRAY');
    assert.ok(!('maxItems' in props.events), 'events must NOT carry a JSON-schema maxItems (breaks the real Gemini API, see Dev Notes)');
    assert.ok('groupingReason' in props);
    assert.ok('groupingRationale' in props);
    assert.ok('postTitle' in props, 'post-level headline persisted to posts.title');
    assert.ok(!geminiExtractionResponseSchema.required.includes('postTitle'));
    assert.ok('minEventCount' in props);
    assert.ok('skippedItems' in props);
    assert.deepStrictEqual(geminiExtractionResponseSchema.required, ['isEvent', 'events', 'groupingReason']);

    const eventItemSchema: any = props.events.items;
    assert.ok('organizerHandle' in eventItemSchema.properties);
    const scheduleItemSchema: any = eventItemSchema.properties.schedules.items;
    assert.ok('applicableDaysOfWeek' in scheduleItemSchema.properties);
    // Location keywords come from the separate keywords call, never from this response schema.
    assert.ok(!('locationKeywords' in scheduleItemSchema.properties));
    assert.ok(!('locationKeywords' in eventItemSchema.properties));
  });

  await t.test('Case O (Story 3.6s, AC2): system prompt encodes the ordered grouping rules and roundup cap', async () => {
    const message: ProcessingJobMessage = {
      postId: 'post-grouping',
      accountId: 'account-grouping',
      content: 'Multi-event grouping prompt check',
      postUrl: 'https://test.com/post-grouping',
      publishedAt: '2026-08-10T12:00:00Z'
    };

    const result = await buildGeminiExtractionRequest(message);
    const prompt = result.request.systemInstruction ?? '';

    assert.ok(prompt.includes('GROUPING DECISION'));
    assert.ok(prompt.includes('program-lineup'));
    assert.ok(prompt.includes('dependent-stages'));
    assert.ok(prompt.includes('separate-events'));
    assert.ok(prompt.includes('ROUNDUP HANDLING'));
    assert.ok(prompt.includes('skippedItems'));
    assert.ok(prompt.includes('organizerHandle'));
    // IDEA-068: organizerHandle is explicit-only, never a fallback to the posting account.
    assert.ok(prompt.includes('omit organizerHandle'));
    assert.ok(prompt.includes('do NOT fall back to the account that posted it'));
    assert.ok(!prompt.includes('the account that posted it, or an explicitly'));
    assert.ok(prompt.includes('applicableDaysOfWeek'));
    // Multi-date rows: one schedule per listed date, never a collapsed range (4c); 4a/4b stay.
    assert.ok(prompt.includes('4a. Set a schedule\'s applicableDaysOfWeek only when'));
    assert.ok(prompt.includes('4b. When a schedule runs past midnight'));
    assert.ok(prompt.includes('4c. When one row or line lists several explicit dates'));
    assert.ok(prompt.includes('one schedule per listed date'));
    assert.ok(prompt.includes('never collapse a list of dates into a start-to-end range'));
    // Per-date places (4d) and the event-level common-area rule (5): the Samsat flyer case.
    assert.ok(prompt.includes("4d. A schedule's location is the place of THAT date or session"));
    // Story 11.34: rule 4e (month-only dates) sits right after 4d, and the two ROUNDUP HANDLING clauses sit between the skippedItems sentence and the cap.
    assert.ok(prompt.includes('4e. When the source gives only a month for a schedule and no day (for example "May 2027", "Mei: ..."), set datePrecision to "month" and eventStartDate to the first day of that month (YYYY-MM-01)'));
    assert.ok(prompt.includes('never invent a day. Words such as early, mid or late in a month (awal, pertengahan, akhir) still mean "month".'));
    assert.ok(prompt.includes('a span of several months, a quarter, a season or "later this year" is not a readable date. Otherwise omit datePrecision.'));
    assert.ok(prompt.indexOf('4d. A schedule') < prompt.indexOf('4e. When the source') && prompt.indexOf('4e. When the source') < prompt.indexOf('5. location, organizerName'));
    assert.ok(prompt.includes('(e.g. "Jakarta Fun Run -- no date stated"). One calendar month with datePrecision "month" counts as a readable date. An item that is only a daily or weekly repeating pattern'));
    assert.ok(prompt.includes('add it to skippedItems ("<name> -- recurring, no date"). A pattern that repeats monthly or less often ("every first Saturday of the month", "every month") is extracted once'));
    assert.ok(prompt.includes('is dated and is extracted as rules 4a and 4c say. This also holds when the dates are written on the line below the name, and when the name itself contains words such as "all year" or "sepanjang tahun": read the text under and beside each item for its dates before you skip it. Do not extract more than 10 events total for the post'));
    // Parallel venues (one occasion at several branches at once) stay separate events: the live A/B showed the per-date rule alone collapsed them.
    assert.ok(prompt.includes('a2. The same occasion held at several venues, cities or branches AT ONCE'));
    assert.ok(prompt.includes('the event-level location is the area they share'));
    assert.ok(prompt.includes('performers (array), location, ticketPrice'));
    // Keywords are asked of the separate keywords call only: asking the main call collapsed multi-place posts.
    assert.ok(!prompt.includes('locationKeywords'));
  });

  await t.test('AD-46 Rule 2 (cursor extraction): the post plan is optional flat root fields in the response schema and described once in the prompt', async () => {
    const props: any = geminiExtractionResponseSchema.properties;
    assert.strictEqual(props.claimedItemCount.type, 'NUMBER');
    assert.strictEqual(props.slideRoles.type, 'ARRAY');
    assert.deepStrictEqual(props.slideRoles.items.enum, ['intro', 'list', 'outro', 'ad', 'other']);
    assert.strictEqual(props.itemsPerListSlide.type, 'NUMBER');
    assert.strictEqual(props.dateRangeCovered.type, 'STRING');
    assert.strictEqual(props.moreItemsLikely.type, 'BOOLEAN');
    for (const field of ['claimedItemCount', 'slideRoles', 'itemsPerListSlide', 'dateRangeCovered', 'moreItemsLikely']) {
      assert.ok(!geminiExtractionResponseSchema.required.includes(field), `${field} must stay optional`);
    }
    assert.deepStrictEqual(geminiExtractionResponseSchema.required, ['isEvent', 'events', 'groupingReason']);

    const result = await buildGeminiExtractionRequest({
      postId: 'post-plan',
      accountId: 'account-plan',
      content: 'Plan prompt check',
      postUrl: 'https://test.com/post-plan',
      publishedAt: '2026-08-10T12:00:00Z',
    } as ProcessingJobMessage);
    const prompt = result.request.systemInstruction ?? '';
    assert.ok(prompt.includes('Post plan (advisory'));
    assert.ok(prompt.includes('claimedItemCount'));
    assert.ok(prompt.includes('slideRoles'));
    assert.ok(prompt.includes('intro, list, outro, ad, other'));
    assert.ok(prompt.includes('moreItemsLikely'));
  });

  await t.test('Case P (Story 3.6m, AC1/AC2): geminiExtractionResponseSchema declares hasFaceImage/faceImageCount at the root, optional, and the prompt self-reports both in the once-per-post block', async () => {
    const props: any = geminiExtractionResponseSchema.properties;
    assert.ok('hasFaceImage' in props);
    assert.ok('faceImageCount' in props);
    assert.strictEqual(props.hasFaceImage.type, 'BOOLEAN');
    assert.strictEqual(props.faceImageCount.type, 'NUMBER');
    assert.deepStrictEqual(geminiExtractionResponseSchema.required, ['isEvent', 'events', 'groupingReason']);
    assert.ok(!geminiExtractionResponseSchema.required.includes('hasFaceImage'));
    assert.ok(!geminiExtractionResponseSchema.required.includes('faceImageCount'));

    // Must NOT be nested per-event (that is where minScheduleCount/expectedScheduleNames live).
    const eventItemSchema: any = props.events.items;
    assert.ok(!('hasFaceImage' in eventItemSchema.properties));
    assert.ok(!('faceImageCount' in eventItemSchema.properties));

    const message: ProcessingJobMessage = {
      postId: 'post-face-signal',
      accountId: 'account-face-signal',
      content: 'Face signal prompt check',
      postUrl: 'https://test.com/post-face-signal',
      publishedAt: '2026-08-10T12:00:00Z'
    };
    const result = await buildGeminiExtractionRequest(message);
    const prompt = result.request.systemInstruction ?? '';

    assert.ok(prompt.includes('hasFaceImage'));
    assert.ok(prompt.includes('faceImageCount'));
    // Belongs in the "once for the whole post" block, not the per-event numbered list.
    const onceBlockIndex = prompt.indexOf('Also report, once for the whole post');
    const hasFaceImageIndex = prompt.indexOf('hasFaceImage', onceBlockIndex);
    assert.ok(onceBlockIndex !== -1 && hasFaceImageIndex > onceBlockIndex);
  });

  // Story 3.20 -- options.blurFacesBeforeAi tests (AC1/AC3/AC4/AC5/AC8).

  await t.test('Case Q: isOwnerOptedIn true -> detectAndBlurFacesSeam never called, byte-for-byte identical to no-options call (AC4)', async () => {
    let detectCalled = false;
    setDetectAndBlurFacesSeam(async () => {
      detectCalled = true;
      return { buffer: Buffer.from('should-never-be-used'), faceCount: 9 };
    });

    const message: ProcessingJobMessage = {
      postId: 'post-blur-optedin',
      accountId: 'account-blur-optedin',
      content: 'Opted-in owner caption',
      imageUrl: 'https://test.com/poster.png',
      postUrl: 'https://test.com/post-blur-optedin',
      publishedAt: '2026-08-10T12:00:00Z'
    };
    globalThis.fetch = async () =>
      ({
        ok: true,
        headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? 'image/png' : null) },
        arrayBuffer: async () => Buffer.from('fake-image-bytes')
      }) as any;

    const withoutOptions = await buildGeminiExtractionRequest(message);
    const withOptedInOption = await buildGeminiExtractionRequest(message, { blurFacesBeforeAi: { isOwnerOptedIn: true } });

    assert.strictEqual(detectCalled, false);
    assert.deepStrictEqual(withOptedInOption.request.contents, withoutOptions.request.contents);
    assert.deepStrictEqual(withOptedInOption.imageBytes, withoutOptions.imageBytes);
    assert.strictEqual(withOptedInOption.blurredCoverImageBytes, undefined);
    assert.strictEqual(withOptedInOption.coverFaceCount, undefined);
  });

  await t.test('Case R: isOwnerOptedIn false -> cover is blurred, blurred bytes used in the request, original bytes still in imageBytes (AC1/AC5)', async () => {
    setDetectAndBlurFacesSeam(async (buffer: Buffer) => {
      assert.deepStrictEqual(buffer, Buffer.from('fake-image-bytes'));
      return { buffer: Buffer.from('blurred-cover-bytes'), faceCount: 2 };
    });

    const message: ProcessingJobMessage = {
      postId: 'post-blur-cover',
      accountId: 'account-blur-cover',
      content: 'Cover blur caption',
      imageUrl: 'https://test.com/poster.png',
      postUrl: 'https://test.com/post-blur-cover',
      publishedAt: '2026-08-10T12:00:00Z'
    };
    globalThis.fetch = async () =>
      ({
        ok: true,
        headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? 'image/png' : null) },
        arrayBuffer: async () => Buffer.from('fake-image-bytes')
      }) as any;

    const result = await buildGeminiExtractionRequest(message, { blurFacesBeforeAi: { isOwnerOptedIn: false } });

    assert.strictEqual(result.request.contents[1].inlineData.data, Buffer.from('blurred-cover-bytes').toString('base64'));
    // AC4: imageBytes always carries the ORIGINAL, unblurred bytes, even when blur ran.
    assert.deepStrictEqual(result.imageBytes, Buffer.from('fake-image-bytes'));
    assert.deepStrictEqual(result.blurredCoverImageBytes, Buffer.from('blurred-cover-bytes'));
    assert.strictEqual(result.coverFaceCount, 2);
  });

  await t.test('Case S: cover blur throws -> fails closed to text-only, never the original bytes (AC3)', async () => {
    setDetectAndBlurFacesSeam(async () => {
      throw new Error('blur failed');
    });

    const message: ProcessingJobMessage = {
      postId: 'post-blur-cover-fail',
      accountId: 'account-blur-cover-fail',
      content: 'Cover blur failure caption',
      imageUrl: 'https://test.com/poster.png',
      postUrl: 'https://test.com/post-blur-cover-fail',
      publishedAt: '2026-08-10T12:00:00Z'
    };
    globalThis.fetch = async () =>
      ({
        ok: true,
        headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? 'image/png' : null) },
        arrayBuffer: async () => Buffer.from('fake-image-bytes')
      }) as any;

    const result = await buildGeminiExtractionRequest(message, { blurFacesBeforeAi: { isOwnerOptedIn: false } });

    assert.strictEqual(result.request.contents, message.content);
    assert.strictEqual(result.blurredCoverImageBytes, undefined);
    assert.strictEqual(result.coverFaceCount, undefined);
  });

  await t.test('Case T: remaining time below the floor before the cover -> fails closed to text-only without calling the seam (AC3)', async () => {
    let detectCalled = false;
    setDetectAndBlurFacesSeam(async () => {
      detectCalled = true;
      return { buffer: Buffer.from('should-never-be-used'), faceCount: 1 };
    });

    const message: ProcessingJobMessage = {
      postId: 'post-blur-budget',
      accountId: 'account-blur-budget',
      content: 'Low time budget caption',
      imageUrl: 'https://test.com/poster.png',
      postUrl: 'https://test.com/post-blur-budget',
      publishedAt: '2026-08-10T12:00:00Z'
    };
    globalThis.fetch = async () =>
      ({
        ok: true,
        headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? 'image/png' : null) },
        arrayBuffer: async () => Buffer.from('fake-image-bytes')
      }) as any;

    const result = await buildGeminiExtractionRequest(message, {
      blurFacesBeforeAi: { isOwnerOptedIn: false, getRemainingTimeInMillis: () => 1000 } // below the 60000ms default floor
    });

    assert.strictEqual(detectCalled, false);
    assert.strictEqual(result.request.contents, message.content);
  });

  await t.test('Case U: per-slide blur applied up to the carousel cap, sequentially (AC1/AC8)', async () => {
    installOrderedFetchMock();
    const msg = multiImageMessage([slide1Url, slide2Url]);
    let inFlight = 0;
    let maxInFlight = 0;
    const blurredDataByOriginal = new Map<string, string>();
    setDetectAndBlurFacesSeam(async (buffer: Buffer) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      inFlight--;
      const blurredTag = `blurred-${buffer.toString()}`;
      blurredDataByOriginal.set(buffer.toString(), blurredTag);
      return { buffer: Buffer.from(blurredTag), faceCount: 1 };
    });

    const result = await buildGeminiExtractionRequest(msg, { blurFacesBeforeAi: { isOwnerOptedIn: false } });

    // text + cover + slide1 + slide2, all blurred -- AC8: detection never runs on two images at
    // once (sequential, not parallel).
    assert.strictEqual(result.request.contents.length, 4);
    assert.strictEqual(maxInFlight, 1, 'expected detectAndBlurFacesSeam to never overlap across images');
    assert.strictEqual(result.request.contents[1].inlineData.data, Buffer.from('blurred-carousel-bytes-0').toString('base64'));
    assert.strictEqual(result.request.contents[2].inlineData.data, Buffer.from('blurred-carousel-bytes-1').toString('base64'));
    assert.strictEqual(result.request.contents[3].inlineData.data, Buffer.from('blurred-carousel-bytes-2').toString('base64'));
    assert.deepStrictEqual(result.imageBytes, Buffer.from('carousel-bytes-0'));
    assert.deepStrictEqual(result.blurredCoverImageBytes, Buffer.from('blurred-carousel-bytes-0'));
  });

  await t.test('Case U2: six-image post is blurred strictly sequentially; the carousel cap bounds blur calls (AC1/AC6/AC8)', async () => {
    const originalMax = process.env.MAX_CAROUSEL_IMAGES;
    try {
      process.env.MAX_CAROUSEL_IMAGES = '5';
      installOrderedFetchMock();
      const fiveSlides = [1, 2, 3, 4, 5, 6, 7].map((i) => `https://test.com/u2-slide-${i}.jpg`);
      let inFlight = 0;
      let maxInFlight = 0;
      let blurCalls = 0;
      setDetectAndBlurFacesSeam(async (buffer: Buffer) => {
        blurCalls++;
        inFlight++;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 1));
        inFlight--;
        return { buffer: Buffer.from(`blurred-${buffer.toString()}`), faceCount: 1 };
      });

      const result = await buildGeminiExtractionRequest(multiImageMessage(fiveSlides), {
        blurFacesBeforeAi: { isOwnerOptedIn: false }
      });

      // cover + 5 capped slides = 6 images (+ text part); slides 6-7 never fetched or blurred.
      assert.strictEqual(result.request.contents.length, 7);
      assert.strictEqual(blurCalls, 6);
      assert.strictEqual(maxInFlight, 1, 'detection must never overlap across the six images');
      assert.strictEqual(result.totalFaceDetectionCount, 6);
    } finally {
      if (originalMax === undefined) delete process.env.MAX_CAROUSEL_IMAGES;
      else process.env.MAX_CAROUSEL_IMAGES = originalMax;
    }
  });

  await t.test('Case V: a slide blur failure drops only that slide, cover and other slides survive (AC3)', async () => {
    installOrderedFetchMock();
    const msg = multiImageMessage([slide1Url, slide2Url]);
    // cover=index0 bytes "carousel-bytes-0", slide1=index1 "carousel-bytes-1", slide2=index2 "carousel-bytes-2"
    setDetectAndBlurFacesSeam(async (buffer: Buffer) => {
      if (buffer.toString() === 'carousel-bytes-1') {
        throw new Error('slide blur failed');
      }
      return { buffer: Buffer.from(`blurred-${buffer.toString()}`), faceCount: 0 };
    });

    const result = await buildGeminiExtractionRequest(msg, { blurFacesBeforeAi: { isOwnerOptedIn: false } });

    // text + cover + slide2 (slide1 dropped); NOT text-only
    assert.strictEqual(result.request.contents.length, 3);
    assert.strictEqual(result.request.contents[1].inlineData.data, Buffer.from('blurred-carousel-bytes-0').toString('base64'));
    assert.strictEqual(result.request.contents[2].inlineData.data, Buffer.from('blurred-carousel-bytes-2').toString('base64'));
  });

  await t.test('Case W: remaining time below the floor before a slide -> that slide is dropped without calling the seam for it (AC3)', async () => {
    installOrderedFetchMock();
    const msg = multiImageMessage([slide1Url, slide2Url]);
    const seamCallArgs: string[] = [];
    setDetectAndBlurFacesSeam(async (buffer: Buffer) => {
      seamCallArgs.push(buffer.toString());
      return { buffer: Buffer.from(`blurred-${buffer.toString()}`), faceCount: 0 };
    });

    // Budget allows the cover (call 1) but drops below the floor for every image after it.
    let remaining = 70000;
    const result = await buildGeminiExtractionRequest(msg, {
      blurFacesBeforeAi: {
        isOwnerOptedIn: false,
        getRemainingTimeInMillis: () => {
          const current = remaining;
          remaining -= 65000;
          return current;
        }
      }
    });

    // Cover blurred; both slides dropped due to the time floor, never reaching the seam for them.
    assert.strictEqual(result.request.contents.length, 2);
    assert.deepStrictEqual(seamCallArgs, ['carousel-bytes-0']);
    assert.strictEqual(result.request.contents[1].inlineData.data, Buffer.from('blurred-carousel-bytes-0').toString('base64'));
  });

  // ---- Story 3.21 (AC1/AC3): aiImageInput/totalFaceDetectionCount derivation -------------

  await t.test('Case X: no imageUrl at all -> aiImageInput is no_image_sent, totalFaceDetectionCount undefined', async () => {
    const message: ProcessingJobMessage = {
      postId: 'post-aii-no-image',
      accountId: 'account-aii-no-image',
      content: 'No image here',
      postUrl: 'https://test.com/post-aii-no-image',
      publishedAt: '2026-08-10T12:00:00Z'
    };

    const result = await buildGeminiExtractionRequest(message);

    assert.strictEqual(result.aiImageInput, 'no_image_sent');
    assert.strictEqual(result.totalFaceDetectionCount, undefined);
  });

  await t.test('Case Y: cover fetch fails -> aiImageInput is no_image_sent (not text_only_fail_closed)', async () => {
    const message: ProcessingJobMessage = {
      postId: 'post-aii-fetch-fail',
      accountId: 'account-aii-fetch-fail',
      content: 'Cover fetch fails',
      imageUrl: 'https://test.com/broken.png',
      postUrl: 'https://test.com/post-aii-fetch-fail',
      publishedAt: '2026-08-10T12:00:00Z'
    };
    globalThis.fetch = async () => ({ ok: false, status: 404 }) as any;

    const result = await buildGeminiExtractionRequest(message, { blurFacesBeforeAi: { isOwnerOptedIn: false } });

    assert.strictEqual(result.aiImageInput, 'no_image_sent');
    assert.strictEqual(result.totalFaceDetectionCount, undefined);
  });

  await t.test('Case Z: options.blurFacesBeforeAi absent (mode off) -> aiImageInput is original_mode_off', async () => {
    const message: ProcessingJobMessage = {
      postId: 'post-aii-mode-off',
      accountId: 'account-aii-mode-off',
      content: 'Mode off',
      imageUrl: 'https://test.com/poster.png',
      postUrl: 'https://test.com/post-aii-mode-off',
      publishedAt: '2026-08-10T12:00:00Z'
    };
    globalThis.fetch = async () =>
      ({
        ok: true,
        headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? 'image/png' : null) },
        arrayBuffer: async () => Buffer.from('fake-image-bytes')
      }) as any;

    const result = await buildGeminiExtractionRequest(message);

    assert.strictEqual(result.aiImageInput, 'original_mode_off');
    assert.strictEqual(result.totalFaceDetectionCount, undefined);
  });

  await t.test('Case AA: isOwnerOptedIn true -> aiImageInput is original_owner_opted_in', async () => {
    const message: ProcessingJobMessage = {
      postId: 'post-aii-opted-in',
      accountId: 'account-aii-opted-in',
      content: 'Owner opted in',
      imageUrl: 'https://test.com/poster.png',
      postUrl: 'https://test.com/post-aii-opted-in',
      publishedAt: '2026-08-10T12:00:00Z'
    };
    globalThis.fetch = async () =>
      ({
        ok: true,
        headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? 'image/png' : null) },
        arrayBuffer: async () => Buffer.from('fake-image-bytes')
      }) as any;

    const result = await buildGeminiExtractionRequest(message, { blurFacesBeforeAi: { isOwnerOptedIn: true } });

    assert.strictEqual(result.aiImageInput, 'original_owner_opted_in');
    assert.strictEqual(result.totalFaceDetectionCount, undefined);
  });

  await t.test('Case AB: cover blur throws -> aiImageInput is text_only_fail_closed, totalFaceDetectionCount undefined', async () => {
    setDetectAndBlurFacesSeam(async () => {
      throw new Error('blur failed');
    });
    const message: ProcessingJobMessage = {
      postId: 'post-aii-fail-closed',
      accountId: 'account-aii-fail-closed',
      content: 'Cover blur fails',
      imageUrl: 'https://test.com/poster.png',
      postUrl: 'https://test.com/post-aii-fail-closed',
      publishedAt: '2026-08-10T12:00:00Z'
    };
    globalThis.fetch = async () =>
      ({
        ok: true,
        headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? 'image/png' : null) },
        arrayBuffer: async () => Buffer.from('fake-image-bytes')
      }) as any;

    const result = await buildGeminiExtractionRequest(message, { blurFacesBeforeAi: { isOwnerOptedIn: false } });

    assert.strictEqual(result.aiImageInput, 'text_only_fail_closed');
    assert.strictEqual(result.totalFaceDetectionCount, undefined);
  });

  await t.test('Case AC: cover blurred successfully with zero faces -> aiImageInput blurred, totalFaceDetectionCount 0 (never undefined)', async () => {
    setDetectAndBlurFacesSeam(async () => ({ buffer: Buffer.from('blurred-cover-bytes'), faceCount: 0 }));
    const message: ProcessingJobMessage = {
      postId: 'post-aii-blurred-zero',
      accountId: 'account-aii-blurred-zero',
      content: 'Cover blurred, zero faces',
      imageUrl: 'https://test.com/poster.png',
      postUrl: 'https://test.com/post-aii-blurred-zero',
      publishedAt: '2026-08-10T12:00:00Z'
    };
    globalThis.fetch = async () =>
      ({
        ok: true,
        headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? 'image/png' : null) },
        arrayBuffer: async () => Buffer.from('fake-image-bytes')
      }) as any;

    const result = await buildGeminiExtractionRequest(message, { blurFacesBeforeAi: { isOwnerOptedIn: false } });

    assert.strictEqual(result.aiImageInput, 'blurred');
    assert.strictEqual(result.totalFaceDetectionCount, 0);
    assert.strictEqual(result.coverFaceCount, 0);
  });

  await t.test('Case AD: cover + slides blurred -> totalFaceDetectionCount sums across all surviving images, excluding a dropped slide', async () => {
    installOrderedFetchMock({ failIndex: 2 }); // cover=0 ok, slide1(idx1) ok, slide2(idx2) fails
    const msg = multiImageMessage([slide1Url, slide2Url]);
    const faceCountByOriginal = new Map<string, number>([
      ['carousel-bytes-0', 3], // cover
      ['carousel-bytes-1', 2] // slide1 (slide2 never reaches the seam -- its fetch fails)
    ]);
    setDetectAndBlurFacesSeam(async (buffer: Buffer) => {
      const key = buffer.toString();
      return { buffer: Buffer.from(`blurred-${key}`), faceCount: faceCountByOriginal.get(key) ?? 0 };
    });

    const result = await buildGeminiExtractionRequest(msg, { blurFacesBeforeAi: { isOwnerOptedIn: false } });

    assert.strictEqual(result.aiImageInput, 'blurred');
    // cover (3) + slide1 (2) = 5; slide2 dropped at fetch, contributes nothing.
    assert.strictEqual(result.totalFaceDetectionCount, 5);
    assert.strictEqual(result.coverFaceCount, 3);
  });

  // ── BUG-099: moderator re-extract reads every slide ─────────────────────────────────────────
  await t.test('BUG-099 A: imagesAvailable counts cover + every listed slide before the cap, imagesSent counts what was inlined', async () => {
    const originalMax = process.env.MAX_CAROUSEL_IMAGES;
    process.env.MAX_CAROUSEL_IMAGES = '2';
    try {
      installOrderedFetchMock();
      const result = await buildGeminiExtractionRequest(multiImageMessage([slide1Url, slide2Url, slide3Url, slide4Url]));
      assert.strictEqual(result.imagesAvailable, 5);
      assert.strictEqual(result.imagesSent, 3); // cover + 2 capped slides
    } finally {
      if (originalMax === undefined) delete process.env.MAX_CAROUSEL_IMAGES;
      else process.env.MAX_CAROUSEL_IMAGES = originalMax;
    }
  });

  await t.test('BUG-099 B: options.maxCarouselImages overrides the ingestion cap for one request', async () => {
    const originalMax = process.env.MAX_CAROUSEL_IMAGES;
    process.env.MAX_CAROUSEL_IMAGES = '2';
    try {
      installOrderedFetchMock();
      const result = await buildGeminiExtractionRequest(multiImageMessage([slide1Url, slide2Url, slide3Url, slide4Url]), { maxCarouselImages: 10 });
      assert.strictEqual(result.imagesSent, 5);
      assert.strictEqual(result.imagesAvailable, 5);
    } finally {
      if (originalMax === undefined) delete process.env.MAX_CAROUSEL_IMAGES;
      else process.env.MAX_CAROUSEL_IMAGES = originalMax;
    }
  });

  await t.test('BUG-099 C: a dropped slide shows as a shortfall (imagesSent < imagesAvailable)', async () => {
    installOrderedFetchMock({ failIndex: 2 });
    const result = await buildGeminiExtractionRequest(multiImageMessage([slide1Url, slide2Url, slide3Url]));
    assert.strictEqual(result.imagesAvailable, 4);
    assert.strictEqual(result.imagesSent, 3);
  });

  await t.test('BUG-099 D: cover fetch fails, slidesWhenCoverFails off (ingestion) -> still text-only, slides never fetched', async () => {
    const callCount = installOrderedFetchMock({ failIndex: 0 });
    const msg = multiImageMessage([slide1Url, slide2Url]);
    const result = await buildGeminiExtractionRequest(msg);
    assert.strictEqual(result.request.contents, msg.content);
    assert.strictEqual(result.aiImageInput, 'no_image_sent');
    assert.strictEqual(callCount(), 1);
    assert.strictEqual(result.imagesSent, 0);
    assert.strictEqual(result.imagesAvailable, 3);
  });

  await t.test('BUG-099 E: cover fetch fails, slidesWhenCoverFails on -> the slides are sent, no cover bytes reported', async () => {
    installOrderedFetchMock({ failIndex: 0 });
    const msg = multiImageMessage([slide1Url, slide2Url]);
    const result = await buildGeminiExtractionRequest(msg, { slidesWhenCoverFails: true });
    assert.ok(Array.isArray(result.request.contents));
    assert.strictEqual(result.request.contents.length, 3); // text + 2 slides
    assert.strictEqual(result.request.contents[0].text, msg.content);
    assert.strictEqual(result.request.contents[1].inlineData.data, Buffer.from('carousel-bytes-1').toString('base64'));
    assert.strictEqual(result.imageBytes, undefined);
    assert.strictEqual(result.aiImageInput, 'original_mode_off');
    assert.strictEqual(result.imagesSent, 2);
    assert.strictEqual(result.imagesAvailable, 3);
  });

  await t.test('BUG-099 F: cover fetch fails and every slide fails too -> text-only, as before', async () => {
    globalThis.fetch = async () => ({ ok: false, status: 403 }) as any;
    const msg = multiImageMessage([slide1Url, slide2Url]);
    const result = await buildGeminiExtractionRequest(msg, { slidesWhenCoverFails: true });
    assert.strictEqual(result.request.contents, msg.content);
    assert.strictEqual(result.aiImageInput, 'no_image_sent');
    assert.strictEqual(result.imagesSent, 0);
  });

  await t.test('BUG-099 G: cover fetch fails with blur on -> slides are blurred, label blurred, face counts sum the slides', async () => {
    installOrderedFetchMock({ failIndex: 0 });
    setDetectAndBlurFacesSeam(async (buffer: Buffer) => ({ buffer: Buffer.from(`blurred-${buffer.toString()}`), faceCount: 2 }));
    const msg = multiImageMessage([slide1Url, slide2Url]);
    const result = await buildGeminiExtractionRequest(msg, { blurFacesBeforeAi: { isOwnerOptedIn: false }, slidesWhenCoverFails: true });
    assert.strictEqual(result.request.contents.length, 3);
    assert.strictEqual(result.request.contents[1].inlineData.data, Buffer.from('blurred-carousel-bytes-1').toString('base64'));
    assert.strictEqual(result.aiImageInput, 'blurred');
    assert.strictEqual(result.totalFaceDetectionCount, 4);
  });

  await t.test('BUG-099 H: cover fetch fails, blur on, every slide blur fails -> text-only and fail-closed, never an unblurred slide', async () => {
    installOrderedFetchMock({ failIndex: 0 });
    setDetectAndBlurFacesSeam(async () => {
      throw new Error('blur failed');
    });
    const msg = multiImageMessage([slide1Url, slide2Url]);
    const result = await buildGeminiExtractionRequest(msg, { blurFacesBeforeAi: { isOwnerOptedIn: false }, slidesWhenCoverFails: true });
    assert.strictEqual(result.request.contents, msg.content);
    assert.strictEqual(result.aiImageInput, 'text_only_fail_closed');
    assert.strictEqual(result.imagesSent, 0);
  });

  await t.test('BUG-099 I: cover BLUR failure stays text-only even with slidesWhenCoverFails (fail-closed is not a fetch failure)', async () => {
    installOrderedFetchMock();
    setDetectAndBlurFacesSeam(async () => {
      throw new Error('blur failed');
    });
    const msg = multiImageMessage([slide1Url, slide2Url]);
    const result = await buildGeminiExtractionRequest(msg, { blurFacesBeforeAi: { isOwnerOptedIn: false }, slidesWhenCoverFails: true });
    assert.strictEqual(result.request.contents, msg.content);
    assert.strictEqual(result.aiImageInput, 'text_only_fail_closed');
  });

  await t.test('BUG-099 J: a post with slides but no cover sends the slides when slidesWhenCoverFails is on, and stays text-only when it is off', async () => {
    const noCover = (): ProcessingJobMessage => ({ ...multiImageMessage([slide1Url, slide2Url]), imageUrl: undefined });
    installOrderedFetchMock();
    const on = await buildGeminiExtractionRequest(noCover(), { slidesWhenCoverFails: true });
    assert.ok(Array.isArray(on.request.contents));
    assert.strictEqual(on.request.contents.length, 3);
    assert.strictEqual(on.imagesSent, 2);
    assert.strictEqual(on.imagesAvailable, 2);

    const callCount = installOrderedFetchMock();
    const msg = noCover();
    const off = await buildGeminiExtractionRequest(msg);
    assert.strictEqual(off.request.contents, msg.content);
    assert.strictEqual(callCount(), 0);
  });

  await t.test('BUG-099 K: a thrown slide FETCH (not a blur) with blur on is not labelled fail-closed', async () => {
    globalThis.fetch = async () => {
      throw new Error('network down');
    };
    const msg = multiImageMessage([slide1Url]);
    const result = await buildGeminiExtractionRequest(msg, { blurFacesBeforeAi: { isOwnerOptedIn: false }, slidesWhenCoverFails: true });
    assert.strictEqual(result.request.contents, msg.content);
    assert.strictEqual(result.aiImageInput, 'no_image_sent');
  });

  // ── BUG-101: the stored slide list's slide 0 can repeat the cover (same file name, different
  // signed query, left over from the pre-fix Apify adapter) -- de-duplicate by file name at read
  // time so the 354 already-stored Apify posts are covered without a backfill. ──────────────────
  await t.test('BUG-101 A: a stored slide 0 repeating the cover by file name is de-duplicated before fetching, and never counted twice in imagesAvailable', async () => {
    const coverFileName = coverUrl.split('?')[0].split('/').pop();
    const repeatOfCover = `https://scontent-muc2-1.cdninstagram.com/v/t51.82787-15/${coverFileName}?oe=different&sig=zzz`;
    const callCount = installOrderedFetchMock();
    const msg = multiImageMessage([repeatOfCover, slide1Url, slide2Url]);
    const result = await buildGeminiExtractionRequest(msg);

    // text + cover + slide1 + slide2 (the repeated-cover entry is dropped, never fetched)
    assert.strictEqual(result.request.contents.length, 4);
    assert.strictEqual(result.request.contents[1].inlineData.data, Buffer.from('carousel-bytes-0').toString('base64'));
    assert.strictEqual(result.request.contents[2].inlineData.data, Buffer.from('carousel-bytes-1').toString('base64'));
    assert.strictEqual(result.request.contents[3].inlineData.data, Buffer.from('carousel-bytes-2').toString('base64'));
    // 3 fetches total: cover, slide1, slide2 -- the repeat is never fetched.
    assert.strictEqual(callCount(), 3);
    // imagesAvailable counts the de-duplicated list (cover + 2 real slides), not 4.
    assert.strictEqual(result.imagesAvailable, 3);
    assert.strictEqual(result.imagesSent, 3);
  });

  await t.test('BUG-101 B: a repeat later in the slide list (not just index 0) is also de-duplicated', async () => {
    const coverFileName = coverUrl.split('?')[0].split('/').pop();
    const repeatOfCover = `https://scontent-muc2-1.cdninstagram.com/v/t51.82787-15/${coverFileName}?oe=different2&sig=yyy`;
    installOrderedFetchMock();
    const result = await buildGeminiExtractionRequest(multiImageMessage([slide1Url, repeatOfCover, slide2Url]));

    assert.strictEqual(result.imagesAvailable, 3);
    assert.strictEqual(result.request.contents.length, 4); // text + cover + slide1 + slide2
  });

  await t.test('BUG-101 C: two genuinely different slides that merely share a host are NOT merged (regression guard)', async () => {
    installOrderedFetchMock();
    // slide1Url/slide2Url already share a host and differ only in file name -- confirm imagesAvailable
    // counts both rather than collapsing them.
    const result = await buildGeminiExtractionRequest(multiImageMessage([slide1Url, slide2Url]));
    assert.strictEqual(result.imagesAvailable, 3); // cover + 2 distinct slides
    assert.strictEqual(result.request.contents.length, 4);
  });
});

// Story 10.6a -- the per-image outcomes the builder returns beside the counts (no URL leaves the function).
test('buildGeminiExtractionRequest imageOutcomes (Story 10.6a)', async (t) => {
  const originalFetch = globalThis.fetch;
  const originalDetectAndBlurFacesSeam = detectAndBlurFacesSeam;
  t.afterEach(() => {
    globalThis.fetch = originalFetch;
    setDetectAndBlurFacesSeam(originalDetectAndBlurFacesSeam);
  });

  const hex = (ms: number) => Math.floor(ms / 1000).toString(16);
  const FUTURE = hex(Date.now() + 30 * 86_400_000);
  const PAST = hex(Date.now() - 30 * 86_400_000);
  const img = (name: string, oe: string = FUTURE) => `https://cdn.example.com/v/${name}.jpg?oe=${oe}`;

  const messageOf = (cover: string | undefined, slides: string[]): ProcessingJobMessage => ({
    postId: 'post-outcomes',
    accountId: 'account-outcomes',
    content: 'caption',
    imageUrl: cover,
    postUrl: 'https://www.instagram.com/p/OUTCOMES/',
    publishedAt: '2026-08-29T10:24:17Z',
    additionalImageUrls: slides,
  });

  /** A fetch fake answering by file name: 'ok' (an image), 'status' (a 403), 'html' (not an image) or 'throw'. */
  const installFetch = (behaviour: Record<string, 'ok' | 'status' | 'html' | 'throw'>) => {
    globalThis.fetch = async (input: string | URL | Request) => {
      const name = String(input).split('/').pop()!.split('.')[0];
      const how = behaviour[name] ?? 'ok';
      if (how === 'throw') throw new Error('network down');
      if (how === 'status') return { ok: false, status: 403 } as any;
      return {
        ok: true,
        headers: { get: (h: string) => (h.toLowerCase() === 'content-type' ? (how === 'html' ? 'text/html' : 'image/jpeg') : null) },
        arrayBuffer: async () => Buffer.from(`bytes-${name}`),
      } as any;
    };
  };
  const readCount = (o: { cover: string | null; slides: string[] }) => (o.cover === 'READ' ? 1 : 0) + o.slides.filter((s) => s === 'READ').length;

  await t.test('every image read: the cover and every slide are READ and the number of READ equals imagesSent', async () => {
    installFetch({});
    const result = await buildGeminiExtractionRequest(messageOf(img('c'), [img('s1'), img('s2')]), { maxCarouselImages: 10 });
    assert.deepStrictEqual(result.imageOutcomes, { cover: 'READ', slides: ['READ', 'READ'], overCapSlides: 0 });
    assert.strictEqual(readCount(result.imageOutcomes), result.imagesSent);
  });

  await t.test('a slide that answers non-OK is expired when its own link has expired, otherwise unavailable', async () => {
    installFetch({ s1: 'status', s2: 'status' });
    const result = await buildGeminiExtractionRequest(messageOf(img('c'), [img('s1', PAST), img('s2', FUTURE)]), { maxCarouselImages: 10 });
    assert.deepStrictEqual(result.imageOutcomes.slides, ['NOT_READ_EXPIRED', 'NOT_READ_UNAVAILABLE']);
    assert.strictEqual(result.imageOutcomes.cover, 'READ');
    assert.strictEqual(readCount(result.imageOutcomes), result.imagesSent);
  });

  await t.test('a slide that is not an image, and a slide whose fetch throws, are unavailable', async () => {
    installFetch({ s1: 'html', s2: 'throw' });
    const result = await buildGeminiExtractionRequest(messageOf(img('c'), [img('s1'), img('s2')]), { maxCarouselImages: 10 });
    assert.deepStrictEqual(result.imageOutcomes.slides, ['NOT_READ_UNAVAILABLE', 'NOT_READ_UNAVAILABLE']);
  });

  await t.test('slides beyond the cap are counted as over-cap and never fetched', async () => {
    let calls = 0;
    installFetch({});
    const inner = globalThis.fetch;
    globalThis.fetch = (async (...args: Parameters<typeof fetch>) => {
      calls += 1;
      return inner(...args);
    }) as typeof fetch;
    const result = await buildGeminiExtractionRequest(messageOf(img('c'), [img('s1'), img('s2'), img('s3'), img('s4')]), { maxCarouselImages: 2 });
    assert.deepStrictEqual(result.imageOutcomes, { cover: 'READ', slides: ['READ', 'READ'], overCapSlides: 2 });
    assert.strictEqual(calls, 3);
    // The entry count (cover + tried + over cap) is imagesAvailable.
    assert.strictEqual(1 + result.imageOutcomes.slides.length + result.imageOutcomes.overCapSlides, result.imagesAvailable);
  });

  await t.test('cover fetch failed, slidesWhenCoverFails on: the cover is classified, the slides are read', async () => {
    installFetch({ c: 'status' });
    const result = await buildGeminiExtractionRequest(messageOf(img('c', PAST), [img('s1'), img('s2')]), { maxCarouselImages: 10, slidesWhenCoverFails: true });
    assert.deepStrictEqual(result.imageOutcomes, { cover: 'NOT_READ_EXPIRED', slides: ['READ', 'READ'], overCapSlides: 0 });
    assert.strictEqual(readCount(result.imageOutcomes), result.imagesSent);
  });

  await t.test('a cover with no oe parameter reads as expired only when the stored expiry (posts.image_url_expires_at) has passed, like the refresh rule', async () => {
    installFetch({ c: 'status' });
    const bare = 'https://cdn.example.com/v/c.jpg';
    const past = await buildGeminiExtractionRequest(messageOf(bare, []), { maxCarouselImages: 10, slidesWhenCoverFails: true, coverExpiresAt: new Date(Date.now() - 60_000) });
    assert.strictEqual(past.imageOutcomes.cover, 'NOT_READ_EXPIRED');
    const future = await buildGeminiExtractionRequest(messageOf(bare, []), { maxCarouselImages: 10, slidesWhenCoverFails: true, coverExpiresAt: new Date(Date.now() + 60_000) });
    assert.strictEqual(future.imageOutcomes.cover, 'NOT_READ_UNAVAILABLE');
    const none = await buildGeminiExtractionRequest(messageOf(bare, []), { maxCarouselImages: 10, slidesWhenCoverFails: true });
    assert.strictEqual(none.imageOutcomes.cover, 'NOT_READ_UNAVAILABLE');
  });

  await t.test('a link expiring in 3 minutes whose fetch failed is unavailable (its own expiry has not passed: no safety margin in the banner)', async () => {
    installFetch({ c: 'status', s1: 'status' });
    const soon = hex(Date.now() + 3 * 60_000);
    const result = await buildGeminiExtractionRequest(messageOf(img('c', soon), [img('s1', soon)]), { maxCarouselImages: 10, slidesWhenCoverFails: true });
    assert.deepStrictEqual(result.imageOutcomes, { cover: 'NOT_READ_UNAVAILABLE', slides: ['NOT_READ_UNAVAILABLE'], overCapSlides: 0 });
  });

  await t.test('cover fetch failed, slidesWhenCoverFails off: the slides are never tried and read as unavailable', async () => {
    installFetch({ c: 'status' });
    const result = await buildGeminiExtractionRequest(messageOf(img('c'), [img('s1')]));
    assert.deepStrictEqual(result.imageOutcomes, { cover: 'NOT_READ_UNAVAILABLE', slides: ['NOT_READ_UNAVAILABLE'], overCapSlides: 0 });
    assert.strictEqual(result.imagesSent, 0);
  });

  await t.test('a cover whose blur failed closed is unavailable and the request is text-only, slides included', async () => {
    installFetch({});
    setDetectAndBlurFacesSeam(async () => {
      throw new Error('blur failed');
    });
    const result = await buildGeminiExtractionRequest(messageOf(img('c'), [img('s1')]), {
      blurFacesBeforeAi: { isOwnerOptedIn: false },
      maxCarouselImages: 10,
      slidesWhenCoverFails: true,
    });
    assert.deepStrictEqual(result.imageOutcomes, { cover: 'NOT_READ_UNAVAILABLE', slides: ['NOT_READ_UNAVAILABLE'], overCapSlides: 0 });
    assert.strictEqual(result.imagesSent, 0);
  });

  await t.test('a slide whose blur had no time left is unavailable, the others stay read', async () => {
    installFetch({});
    setDetectAndBlurFacesSeam(async (buffer: Buffer) => ({ buffer, faceCount: 0 }));
    let remaining = 1_000_000;
    const result = await buildGeminiExtractionRequest(messageOf(img('c'), [img('s1'), img('s2')]), {
      blurFacesBeforeAi: { isOwnerOptedIn: false, getRemainingTimeInMillis: () => (remaining -= 0) },
      maxCarouselImages: 10,
    });
    assert.deepStrictEqual(result.imageOutcomes.slides, ['READ', 'READ']);
    remaining = 0;
    const short = await buildGeminiExtractionRequest(messageOf(img('c'), [img('s1')]), {
      blurFacesBeforeAi: { isOwnerOptedIn: false, getRemainingTimeInMillis: () => remaining },
      maxCarouselImages: 10,
    });
    assert.strictEqual(short.imageOutcomes.cover, 'NOT_READ_UNAVAILABLE');
  });

  await t.test('a post that lists slides and no cover has no cover outcome', async () => {
    installFetch({});
    const result = await buildGeminiExtractionRequest(messageOf(undefined, [img('s1'), img('s2')]), { maxCarouselImages: 10, slidesWhenCoverFails: true });
    assert.deepStrictEqual(result.imageOutcomes, { cover: null, slides: ['READ', 'READ'], overCapSlides: 0 });
    assert.strictEqual(readCount(result.imageOutcomes), result.imagesSent);
  });

  await t.test('a repeated cover or slide (same file name) is de-duplicated out of the outcomes too', async () => {
    installFetch({});
    const result = await buildGeminiExtractionRequest(messageOf(img('c'), [img('c', 'ffffffff'), img('s1'), img('s1', 'eeeeeeee')]), { maxCarouselImages: 10 });
    assert.strictEqual(result.imagesAvailable, 2);
    assert.deepStrictEqual(result.imageOutcomes, { cover: 'READ', slides: ['READ'], overCapSlides: 0 });
  });

  await t.test('a post with no images has no outcomes', async () => {
    const result = await buildGeminiExtractionRequest(messageOf(undefined, []));
    assert.deepStrictEqual(result.imageOutcomes, { cover: null, slides: [], overCapSlides: 0 });
  });
});
