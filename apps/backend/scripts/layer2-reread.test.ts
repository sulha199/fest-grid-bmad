import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { eq, inArray, like } from 'drizzle-orm';
import { eventPosts, events, posts, schedules, socialMediaAccountProfiles } from '@festgrid/database';
import { db } from '../src/db/client.js';
import { assertLocalDatabase } from '../src/lib/test-support/assert-local-database.js';
import { selectLayer2Sources } from '../src/lib/layer2/select-layer2-posts.js';
import { FakeLocalModelReader, LocalModelError, type LocalModelRequest } from '../src/lib/layer2/local-model-reader.js';
import { POST_CALL_S_SYSTEM } from '../src/lib/ai-processor/post-extraction-prompts.js';
import { readAnswers, readSkipMarker, type Layer2Answer } from '../src/lib/layer2/layer2-answer.js';
import { EXIT_FAILED, EXIT_OK, EXIT_REFUSED, isWeaker, runLayer2Reread, type Layer2RereadIO } from './layer2-reread.js';

/** Story 11.15 -- the reader script on the LOCAL database with made-up fixtures and a fake reader. Nothing is spawned, fetched or scraped. */
assertLocalDatabase();

const PREFIX = 'rr-script ';
const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const NOW = new Date('2033-03-10T00:00:00.000Z');
const USERNAME = 'rr-script-account';
const CAPTION = 'Fictional caption for the script test';
const SCRAPED_CAPTION = 'Fictional scraped caption that must never be stored';

test('layer2-reread script (local database)', async (t) => {
  const tempDirs: string[] = [];
  const tempDir = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-script-'));
    tempDirs.push(dir);
    return dir;
  };
  await db.delete(events).where(like(events.eventName, `${PREFIX}%`));
  await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.username, USERNAME));
  const [profile] = await db.insert(socialMediaAccountProfiles).values({ accountId: 'rr-script-1', platform: 'instagram', username: USERNAME, displayName: 'RR', accountType: 'CURATOR_GUIDE' }).returning({ id: socialMediaAccountProfiles.id });
  await db.delete(socialMediaAccountProfiles).where(eq(socialMediaAccountProfiles.username, `${USERNAME}-personal`));
  const [personal] = await db.insert(socialMediaAccountProfiles).values({ accountId: 'rr-script-2', platform: 'instagram', username: `${USERNAME}-personal`, displayName: 'RR2', accountType: 'PERSONAL', accountTypeStatus: 'CONFIRMED' }).returning({ id: socialMediaAccountProfiles.id });
  const postIds: string[] = [];
  const eventIds: string[] = [];
  async function fixture(n: number, content: string | null, start: string, accountId = profile.id): Promise<string> {
    const [post] = await db
      .insert(posts)
      .values({ accountId, platform: 'instagram', postUrl: `https://rr-script.example.invalid/${n}`, publishedAt: new Date('2033-03-01T00:00:00.000Z'), content })
      .returning({ id: posts.id });
    postIds.push(post.id);
    const [event] = await db.insert(events).values({ eventName: `${PREFIX}Event ${n}`, location: 'Test City', postId: post.id, extractionOrdinal: 0 }).returning({ id: events.id });
    eventIds.push(event.id);
    await db.insert(eventPosts).values({ eventId: event.id, postId: post.id, extractionOrdinal: 0 });
    await db.insert(schedules).values({ eventId: event.id, isMainSchedule: true, eventStartDate: start, title: 'Day', stage: 'event', stageSource: 'rule_v2' });
    return post.id;
  }
  const withCaption = await fixture(1, CAPTION, '2033-06-01');
  const bare = await fixture(2, '', '2033-06-02'); // no caption, no image, far future: on the shortlist
  const bareSoon = await fixture(3, null, '2033-03-20'); // ends in 10 days: not on the shortlist
  const gated = await fixture(4, '', '2033-06-03', personal.id); // a personal account's post, on the shortlist
  const fixtureIds = new Set(postIds);
  t.after(async () => {
    await db.delete(events).where(inArray(events.id, eventIds));
    await db.delete(posts).where(inArray(posts.id, postIds));
    await db.delete(socialMediaAccountProfiles).where(inArray(socialMediaAccountProfiles.id, [profile.id, personal.id]));
    for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
  });

  const out: string[] = [];
  const err: string[] = [];
  let scrapes = 0;
  let leases = 0;
  let released = 0;
  let reader: FakeLocalModelReader | null = null;
  const answer = (request: LocalModelRequest): string => {
    if (request.systemInstruction === POST_CALL_S_SYSTEM) return JSON.stringify({ locations: [], options: [], coreEventName: 'Core', activityType: 'NONE' });
    return JSON.stringify({ isEvent: true, events: [{ eventName: 'Anything', types: ['FESTIVAL'], categories: ['OTHER'], confidenceScore: 0.9, schedules: [{ isMainSchedule: true, eventStartDate: '2033-06-01' }] }] });
  };
  const answersDir = tempDir();
  const io = (env: Record<string, string | undefined> = {}, over: Partial<Layer2RereadIO> = {}): Layer2RereadIO => ({
    env: { LAYER2_SOURCE_DATABASE_URL: 'postgres://readonly@source.invalid:5432/prod', DATABASE_URL: process.env.DATABASE_URL, ...env },
    now: () => NOW,
    log: (line) => out.push(line),
    error: (line) => err.push(line),
    async connectSource() {
      return { db: db as never, close: async () => undefined };
    },
    async scrape() {
      scrapes += 1;
      return { content: SCRAPED_CAPTION, imageUrl: null, additionalImageUrls: [] };
    },
    async claimScrape() {
      leases += 1;
      return { release: async () => { released += 1; } };
    },
    makeReader: () => (reader = new FakeLocalModelReader(answer, 0.5)),
    maxEvents: 10,
    maxCarouselImages: 3,
    // Only the fixtures: the local database may hold other active events (no network, no foreign post is read).
    async selectSources(executor, options) {
      const set = await selectLayer2Sources(executor, options);
      return { ...set, posts: new Map([...set.posts].filter(([id]) => fixtureIds.has(id))), events: new Map([...set.events].filter(([, f]) => f.postIds.every((id) => fixtureIds.has(id)))) };
    },
    ...over,
  });
  const reset = () => {
    out.length = 0;
    err.length = 0;
    scrapes = 0;
    leases = 0;
    released = 0;
    reader = null;
  };

  await t.test('refusals happen before any connection', async () => {
    let connected = 0;
    const counting = { async connectSource() { connected++; return { db: db as never, close: async () => undefined }; } };
    const refuse = async (argv: string[], env: Record<string, string | undefined> = {}) => {
      reset();
      const code = await runLayer2Reread(argv, io(env, counting));
      assert.equal(code, EXIT_REFUSED, `${argv.join(' ')} ${JSON.stringify(Object.keys(env))}`);
    };
    await refuse([]);
    await refuse(['--list', '--read']);
    await refuse(['--list', '--bogus']);
    await refuse(['--read', '--model']);
    await refuse(['--list'], { LAYER2_SOURCE_DATABASE_URL: undefined });
    await refuse(['--list'], { DATABASE_URL: 'postgres://u@db.example.invalid:5432/prod' });
    await refuse(['--list'], { LAYER2_SOURCE_DATABASE_URL: process.env.DATABASE_URL });
    await refuse(['--list'], { LAYER2_SOURCE_DATABASE_URL: 'not a url' });
    await refuse(['--read']);
    await refuse(['--read', '--model', 'm']);
    await refuse(['--read', '--model', 'm', '--max-total-usd', '0']);
    await refuse(['--list', '--shortlist-file', path.join(__dirname, 'out.tsv')]);
    await refuse(['--read', '--model', 'm', '--max-total-usd', '5', '--limit', '0.5']);
    await refuse(['--read', '--model', 'm', '--max-total-usd', '5', '--answers-dir', path.join(__dirname, '..', 'src', 'answers-here')]);
    await refuse(['--read', '--model', 'm', '--max-total-usd', '5', '--answers-dir', path.join(REPO_ROOT, '..x', 'answers')]);
    await refuse(['--list', '--shortlist-file', path.join(REPO_ROOT, '..x', 'out.tsv')]);
    assert.equal(connected, 0);
  });

  await t.test('--list prints counts and ids, writes the shortlist file where pointed, and writes nothing to the database', async () => {
    reset();
    const file = path.join(tempDir(), 'shortlist.tsv');
    const rowsBefore = (await db.select({ id: posts.id }).from(posts)).length;
    assert.equal(await runLayer2Reread(['--list', '--shortlist-file', file], io()), EXIT_OK, err.join('\n'));
    const text = out.join('\n');
    assert.match(text, /re-scrape shortlist: 2 posts/);
    assert.ok(text.includes(bare) && text.includes(gated) && !text.includes(bareSoon) && !text.includes(withCaption));
    assert.ok(!text.includes(CAPTION) && !text.includes('example.invalid'), 'no caption or link on the screen');
    assert.match(fs.readFileSync(file, 'utf8'), new RegExp(`${bare}\tcurator\thttps://rr-script.example.invalid/2`));
    assert.equal((await db.select({ id: posts.id }).from(posts)).length, rowsBefore);
  });

  await t.test('--read refuses a pick that is not on the shortlist before scraping or reading anything', async () => {
    reset();
    const picks = path.join(tempDir(), 'picks.txt');
    fs.writeFileSync(picks, `# my picks\n${bareSoon}\n`);
    assert.equal(await runLayer2Reread(['--read', '--model', 'm', '--max-total-usd', '5', '--picks', picks, '--answers-dir', answersDir], io()), EXIT_REFUSED);
    assert.deepEqual([scrapes, reader], [0, null]);
  });

  await t.test('--read reads the caption post, scrapes and reads only the picked post, and stores no caption anywhere', async () => {
    reset();
    const picks = path.join(tempDir(), 'picks.txt');
    fs.writeFileSync(picks, `${bare}\n`);
    const code = await runLayer2Reread(['--read', '--model', 'm', '--max-total-usd', '5', '--picks', picks, '--answers-dir', answersDir], io());
    assert.equal(code, EXIT_OK, err.join('\n'));
    assert.equal(scrapes, 1, 'only the picked post is scraped');
    assert.deepEqual(readAnswers(answersDir).answers.map((a) => a.postId).sort(), [bare, withCaption].sort());
    const files = fs.readdirSync(answersDir).map((f) => fs.readFileSync(path.join(answersDir, f), 'utf8')).join('\n');
    assert.ok(!files.includes(CAPTION) && !files.includes(SCRAPED_CAPTION), 'no caption in an answer file');
    assert.ok(!out.join('\n').includes(SCRAPED_CAPTION) && !out.join('\n').includes('example.invalid'));
    const [stored] = await db.select({ content: posts.content }).from(posts).where(eq(posts.id, bare));
    assert.equal(stored.content, '', 'the scraped caption is not stored');
    assert.match(out.join('\n'), /spent: 2\.0000 USD of 5 USD/);
  });

  await t.test('a post with a valid answer is skipped unless --again; --canary limits; the cap stops the run', async () => {
    reset();
    assert.equal(await runLayer2Reread(['--read', '--model', 'm', '--max-total-usd', '5', '--answers-dir', answersDir], io()), EXIT_OK);
    assert.equal(reader, null, 'nothing left to read: no reader was even needed');
    assert.match(out.join('\n'), /posts attempted: 0/);

    reset();
    const picks = path.join(tempDir(), 'picks.txt');
    fs.writeFileSync(picks, `${bare}\n`);
    assert.equal(await runLayer2Reread(['--read', '--model', 'm', '--max-total-usd', '0.4', '--again', '--picks', picks, '--answers-dir', answersDir], io()), EXIT_OK);
    assert.match(out.join('\n'), /posts attempted: 1,/, 'one read (2 requests x 0.5 USD) exhausts the 0.4 cap');
    assert.match(out.join('\n'), /stopped at the cap/);

    reset();
    assert.equal(await runLayer2Reread(['--read', '--model', 'm', '--max-total-usd', '50', '--again', '--canary', '--answers-dir', answersDir], io()), EXIT_OK);
    assert.match(out.join('\n'), /posts attempted: 1,/, 'the canary reads at most 3 posts; only one qualifies without picks');
  });

  await t.test('picked posts go first, so --canary always reaches the scrape path', async () => {
    reset();
    const picks = path.join(tempDir(), 'picks.txt');
    fs.writeFileSync(picks, `${bare}\n`);
    assert.equal(await runLayer2Reread(['--read', '--model', 'm', '--max-total-usd', '50', '--again', '--canary', '--picks', picks, '--answers-dir', tempDir()], io()), EXIT_OK, err.join('\n'));
    assert.equal(scrapes, 1);
  });

  await t.test('--again keeps the previous answer when the new read has fewer events or facts', () => {
    const event = (facts: number) => ({
      eventName: 'E', startDates: [], coreEventName: null, activityType: null, prizes: [], promos: [],
      inclusions: Array.from({ length: facts }, () => 'i'), isFree: null, eventTiers: [], schedules: [],
    });
    const make = (list: ReturnType<typeof event>[]) => ({ format: 1, postId: 'p', readAt: 'x', read: {}, events: list }) as unknown as Layer2Answer;
    assert.equal(isWeaker(make([]), make([event(1)])), true, 'fewer events');
    assert.equal(isWeaker(make([event(0)]), make([event(2)])), true, 'fewer facts');
    assert.equal(isWeaker(make([event(2)]), make([event(2)])), false, 'equal is not weaker');
    assert.equal(isWeaker(make([event(3)]), make([event(2)])), false);
  });

  await t.test('a scrape that fails is counted failed and nothing is written', async () => {
    reset();
    const dir = tempDir();
    const picks = path.join(tempDir(), 'picks.txt');
    fs.writeFileSync(picks, `${bare}\n`);
    const code = await runLayer2Reread(['--read', '--model', 'm', '--max-total-usd', '5', '--picks', picks, '--answers-dir', dir, '--limit', '5'], io({}, { async scrape() { throw new Error('vendor down'); } }));
    assert.equal(code, EXIT_OK);
    assert.match(out.join('\n'), /failed=1/);
    assert.match(out.join('\n'), /failed \(scrape: Error\)/, 'the failure class is logged');
    assert.deepEqual(readAnswers(dir).answers.map((a) => a.postId), [withCaption]);
  });

  await t.test('a picked post whose scrape fails or returns nothing leaves a marker: a second run does not scrape it again', async () => {
    const picks = path.join(tempDir(), 'picks.txt');
    fs.writeFileSync(picks, `${bare}
`);
    for (const [reason, failing] of [
      ['scrape-error', async () => { scrapes += 1; throw new Error('vendor down'); }],
      ['scrape-empty', async () => { scrapes += 1; return null; }],
    ] as const) {
      reset();
      const dir = tempDir();
      const argv = ['--read', '--model', 'm', '--max-total-usd', '5', '--picks', picks, '--answers-dir', dir, '--limit', '1'];
      assert.equal(await runLayer2Reread(argv, io({}, { scrape: failing })), EXIT_OK, err.join('\n'));
      assert.equal(scrapes, 1);
      assert.equal(readSkipMarker(dir, bare), reason);
      reset();
      assert.equal(await runLayer2Reread(argv, io({}, { scrape: failing })), EXIT_OK, err.join('\n'));
      assert.equal(scrapes, 0, `a resume does not scrape the failed pick again (${reason})`);
      reset();
      await runLayer2Reread([...argv, '--again'], io({}, { scrape: failing }));
      assert.equal(scrapes, 1, '--again tries it anew');
    }
  });

  await t.test('a run in a folder other than the default prints the exact LAYER2_ANSWERS_DIR line; the default folder prints none', async () => {
    reset();
    const dir = tempDir();
    assert.equal(await runLayer2Reread(['--read', '--model', 'm', '--max-total-usd', '5', '--limit', '1', '--answers-dir', dir], io()), EXIT_OK, err.join('\n'));
    assert.ok(out.includes(`LAYER2_ANSWERS_DIR=${dir}`), out.join('\n'));

    reset();
    assert.equal(await runLayer2Reread(['--read', '--model', 'm', '--max-total-usd', '5', '--limit', '1', '--answers-dir', dir], io({ LAYER2_ANSWERS_DIR: dir })), EXIT_OK, err.join('\n'));
    assert.ok(!out.some((line) => line.startsWith('LAYER2_ANSWERS_DIR=')), 'the folder is the default of this environment: no line');
  });

  await t.test('a call that cannot work stops the run after the limit of identical spawn, too-long or exit failures; other failures do not', async () => {
    const picks = path.join(tempDir(), 'picks.txt');
    fs.writeFileSync(picks, `${bare}
`);
    const argv = (dir: string) => ['--read', '--model', 'm', '--max-total-usd', '50', '--picks', picks, '--answers-dir', dir];
    for (const kind of ['spawn', 'too-long', 'exit'] as const) {
      reset();
      const broken = { maxConsecutiveHardFailures: 1, makeReader: () => (reader = new FakeLocalModelReader(() => new LocalModelError(kind))) };
      assert.equal(await runLayer2Reread(argv(tempDir()), io({}, broken)), EXIT_FAILED, out.join('\n'));
      assert.match(out.join('\n'), /posts attempted: 1,/, 'the second post was never tried');
      assert.equal(err.filter((line) => line.startsWith('Stopped: ')).length, 1, 'one clear line');
      assert.ok(err.join('\n').includes(`"${kind}"`));
    }
    reset();
    const slow = { maxConsecutiveHardFailures: 1, makeReader: () => (reader = new FakeLocalModelReader(() => new LocalModelError('timeout'))) };
    assert.equal(await runLayer2Reread(argv(tempDir()), io({}, slow)), EXIT_OK);
    assert.match(out.join('\n'), /posts attempted: 2,/, 'a timeout is not a hard failure');
    reset();
    let calls = 0;
    const mixed = { maxConsecutiveHardFailures: 2, makeReader: () => (reader = new FakeLocalModelReader(() => new LocalModelError(calls++ % 2 === 0 ? 'spawn' : 'exit'))) };
    assert.equal(await runLayer2Reread(argv(tempDir()), io({}, mixed)), EXIT_OK, 'two different kinds in a row do not stop the run');
  });

  await t.test('a pick owned by an account the scrape gate refuses is skipped before any lease or scrape', async () => {
    reset();
    const picks = path.join(tempDir(), 'picks.txt');
    fs.writeFileSync(picks, `${gated}\n`);
    const dir = tempDir();
    assert.equal(await runLayer2Reread(['--read', '--model', 'm', '--max-total-usd', '5', '--picks', picks, '--answers-dir', dir, '--limit', '1'], io()), EXIT_OK, err.join('\n'));
    assert.deepEqual([scrapes, leases], [0, 0]);
    assert.match(out.join('\n'), /skipped \(account-not-scrapable\)/);
    assert.match(out.join('\n'), /skipped=1/);
    assert.deepEqual(readAnswers(dir).answers, []);
  });

  await t.test('a picked post is scraped under the single-flight lease, released after; a busy lease skips the post', async () => {
    reset();
    const picks = path.join(tempDir(), 'picks.txt');
    fs.writeFileSync(picks, `${bare}\n`);
    assert.equal(await runLayer2Reread(['--read', '--model', 'm', '--max-total-usd', '5', '--picks', picks, '--answers-dir', tempDir(), '--limit', '1'], io()), EXIT_OK, err.join('\n'));
    assert.deepEqual([scrapes, leases, released], [1, 1, 1]);

    reset();
    assert.equal(await runLayer2Reread(['--read', '--model', 'm', '--max-total-usd', '5', '--picks', picks, '--answers-dir', tempDir(), '--limit', '1'], io({}, { async claimScrape() { return null; } })), EXIT_OK);
    assert.equal(scrapes, 0);
    assert.match(out.join('\n'), /skipped \(scrape-in-flight\)/);
  });

  await t.test('an answer file that cannot be written is counted unwritable and the run goes on to the summary lines', async () => {
    reset();
    const blocker = path.join(tempDir(), 'a-file');
    fs.writeFileSync(blocker, 'x');
    const code = await runLayer2Reread(['--read', '--model', 'm', '--max-total-usd', '5', '--answers-dir', path.join(blocker, 'sub')], io());
    assert.equal(code, EXIT_OK, err.join('\n'));
    assert.match(out.join('\n'), /unwritable \(/);
    assert.match(out.join('\n'), /unwritable=1/);
    assert.match(out.join('\n'), /spent: /);
  });

  await t.test('a picked post with no caption and no image, and a post that stays invalid, leave a marker; a resume does not read or scrape them again', async () => {
    reset();
    const dir = tempDir();
    const picks = path.join(tempDir(), 'picks.txt');
    fs.writeFileSync(picks, `${bare}\n`);
    const empty = { async scrape() { scrapes += 1; return { content: '', imageUrl: null, additionalImageUrls: [] }; } };
    const argv = ['--read', '--model', 'm', '--max-total-usd', '5', '--picks', picks, '--answers-dir', dir, '--limit', '1'];
    assert.equal(await runLayer2Reread(argv, io({}, empty)), EXIT_OK, err.join('\n'));
    assert.equal(readSkipMarker(dir, bare), 'no-input');
    assert.equal(scrapes, 1);
    reset();
    assert.equal(await runLayer2Reread(argv, io({}, empty)), EXIT_OK);
    assert.equal(scrapes, 0, 'no second scrape of the marked pick');

    reset();
    const garbage = tempDir();
    const code = await runLayer2Reread(['--read', '--model', 'm', '--max-total-usd', '5', '--answers-dir', garbage], io({}, { makeReader: () => (reader = new FakeLocalModelReader(() => 'not json')) }));
    assert.equal(code, EXIT_OK);
    assert.equal(readSkipMarker(garbage, withCaption), 'invalid-answer');
    assert.match(out.join('\n'), /failed \(invalid-answer\)/);
    reset();
    await runLayer2Reread(['--read', '--model', 'm', '--max-total-usd', '5', '--answers-dir', garbage], io());
    assert.equal(reader, null, 'the marked post is not read again');
    reset();
    await runLayer2Reread(['--read', '--model', 'm', '--max-total-usd', '5', '--again', '--answers-dir', garbage], io());
    assert.ok(reader, '--again reads it anew');
  });

  await t.test('--canary with a smaller --limit reads only that many; the cap is hard when every call times out', async () => {
    reset();
    const picks = path.join(tempDir(), 'picks.txt');
    fs.writeFileSync(picks, `${bare}\n`);
    assert.equal(await runLayer2Reread(['--read', '--model', 'm', '--max-total-usd', '50', '--canary', '--limit', '1', '--picks', picks, '--answers-dir', tempDir()], io()), EXIT_OK, err.join('\n'));
    assert.match(out.join('\n'), /posts attempted: 1,/);

    reset();
    const dir = tempDir();
    const hung = { makeReader: ({ maxBudgetUsd }: { maxBudgetUsd: number }) => (reader = new FakeLocalModelReader((request) => new LocalModelError('timeout', request.maxBudgetUsd ?? maxBudgetUsd))) };
    assert.equal(await runLayer2Reread(['--read', '--model', 'm', '--max-total-usd', '0.4', '--picks', picks, '--answers-dir', dir], io({}, hung)), EXIT_OK, err.join('\n'));
    assert.match(out.join('\n'), /posts attempted: 1,/, 'the first post booked the whole 0.4 and the run stopped');
    assert.match(out.join('\n'), /spent: 0\.4000 USD of 0\.4 USD \(stopped at the cap/);
    assert.match(out.join('\n'), /failed \(LocalModelError:timeout\)/, 'the failure kind is logged');
  });

  await t.test('the script imports no connection module at load', () => {
    const source = fs.readFileSync(path.join(__dirname, 'layer2-reread.ts'), 'utf8');
    assert.ok(!/^import .*db\/client/m.test(source));
    assert.ok(!/^import .*post-scraper/m.test(source), 'the scraper chain is imported lazily');
  });
});
