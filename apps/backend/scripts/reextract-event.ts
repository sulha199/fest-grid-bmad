// Moderator re-extract of the post(s) behind one or more events, where CLAUDE reads the images itself and writes the
// payload (no Gemini call, no change to the frozen extraction prompts). Driven by the LOCAL skill `reextract-event-local` (runs only on the owner's machine).
//
//   resolve  read-only: event slug(s) -> the post each belongs to, its linked events, its stored state.
//   stored   read-only: the caption and slide links already held (the post, then the Apify / Bright Data datasets), to a local
//            --out file. Run it BEFORE any scrape: a scrape is only for slides this cannot give.
//   preview  read-only: validates a payload file with the repo's own extraction schema, builds the AD-40 preview
//            (buildReextractionPreview) and the name-and-date pairing Apply will run. Writes ONLY a local --out file.
//   apply    check by default (writes ONLY a rollback copy under private/). With --go: inserts ONE manual_extraction_jobs
//            row holding the preview (the shape the UI preview stores), runs applyPostReextraction (one transaction,
//            never deletes or notifies, reuses events by name+date), then optionally flips month-only items.
//
// DATABASE_URL: resolve/preview use the READ-ONLY role (backup_ro); apply --go needs the WRITER url, set for this process
// only, after the owner's per-session go-ahead. Never print it. Usage (from apps/backend, plain `npx tsx`):
//   npx tsx scripts/reextract-event.ts resolve --slugs a,b,c
//   npx tsx scripts/reextract-event.ts stored  --shortcode X --out stored.json
//   npx tsx scripts/reextract-event.ts preview --shortcode X --payload payload.json --out preview.json [--images-available N] [--images-sent N]
//   npx tsx scripts/reextract-event.ts apply   --preview preview.json --shortcode X --moderator-id <uuid> [--meta meta.json] [--go]
// meta.json (optional): [{ "name": "<eventName>", "precision": "month" | "day" }] for month-only items; they are set to
// date_precision = 'month' by one guarded UPDATE (Story 11.33; drop --meta once Story 11.34 writes it from extraction).
import * as fs from "node:fs";
import * as path from "node:path";
import { eq, inArray, sql } from "drizzle-orm";
import {
  eventPosts,
  events,
  manualExtractionJobs,
  posts,
  schedules,
} from "@festgrid/database";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
function need(name: string): string {
  const v = arg(name);
  if (!v) throw new Error(`missing --${name}`);
  return v;
}
function banner(go?: boolean) {
  const url = new URL(process.env.DATABASE_URL ?? "postgres://missing");
  console.log(
    `database host: ${url.hostname}:${url.port} user: ${url.username.split(".")[0]}${go === undefined ? "" : ` mode: ${go ? "GO (writes)" : "check (no writes)"}`}`,
  );
}
async function close(db: any) {
  await db.$client?.end?.({ timeout: 5 }).catch(() => undefined);
}

async function resolve() {
  const slugs = need("slugs")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  banner();
  const { db } = await import("../src/db/client.js");
  const byPost = new Map<string, any>();
  const missing: string[] = [];
  for (const slug of slugs) {
    const [ev] = await db
      .select({
        id: events.id,
        slug: events.slug,
        name: events.eventName,
        deleted: events.deletedAt,
        merged: events.mergedIntoEventId,
      })
      .from(events)
      .where(eq(events.slug, slug))
      .limit(1);
    if (!ev) {
      missing.push(slug);
      continue;
    }
    const links = await db
      .select({ postId: eventPosts.postId })
      .from(eventPosts)
      .where(eq(eventPosts.eventId, ev.id));
    if (links.length === 0) {
      console.log(
        `slug ${slug}: event has no linked post (manual event?), cannot re-extract`,
      );
      continue;
    }
    for (const l of links) {
      const entry = byPost.get(l.postId) ?? {
        slugs: [] as string[],
        names: [] as string[],
      };
      entry.slugs.push(slug);
      entry.names.push(
        `${ev.name}${ev.deleted ? " [DELETED]" : ""}${ev.merged ? " [MERGED]" : ""}`,
      );
      byPost.set(l.postId, entry);
    }
  }
  const out: any[] = [];
  let index = 0;
  for (const [postId, entry] of byPost) {
    const [p] = await db
      .select()
      .from(posts)
      .where(eq(posts.id, postId))
      .limit(1);
    const linked = await db
      .select({
        id: events.id,
        slug: events.slug,
        name: events.eventName,
        deleted: events.deletedAt,
      })
      .from(eventPosts)
      .innerJoin(events, eq(events.id, eventPosts.eventId))
      .where(eq(eventPosts.postId, postId));
    index += 1;
    const row = {
      index,
      shortcode: p.platformPostId,
      url: p.postUrl,
      grouping: p.groupingReason,
      title: p.title,
      captionChars: ((p.content as string | null) ?? "").length,
      cursorInFlight: p.extractionCursor !== null,
      linkedEvents: linked.length,
      requestedSlugs: entry.slugs,
      requestedNames: entry.names,
    };
    out.push(row);
    console.log(
      `#${row.index} ${row.url}  shortcode=${row.shortcode} grouping=${row.grouping} title=${JSON.stringify(row.title)} caption=${row.captionChars} chars linked events=${row.linkedEvents}${row.cursorInFlight ? " CHAIN IN FLIGHT" : ""}`,
    );
    console.log(
      `   asked for: ${entry.slugs.map((s: string, i: number) => `${s} (${entry.names[i]})`).join("; ")}`,
    );
  }
  if (missing.length) console.log(`slugs not found: ${missing.join(", ")}`);
  if (out.length < slugs.length - missing.length)
    console.log(
      "note: several slugs share one post; the post is re-extracted once (Apply works per post).",
    );
  console.log(`JSON ${JSON.stringify(out)}`);
  await close(db);
}

async function findStored(db: any, post: any) {
  const { findStoredVendorPost } = await import("../src/lib/extraction/stored-vendor-post.js");
  return findStoredVendorPost({
    executor: db,
    shortcode: post.platformPostId,
    accountId: post.accountId,
    linkedRunId: post.scraperActorRunId,
  });
}

async function stored() {
  const shortcode = need("shortcode");
  const outFile = need("out");
  banner();
  const { db } = await import("../src/db/client.js");
  const { isImageUrlExpired } = await import("@festgrid/domain/posts");
  const [post] = await db.select().from(posts).where(eq(posts.platformPostId, shortcode)).limit(1);
  if (!post) throw new Error(`post ${shortcode} not found`);
  const found = await findStored(db, post);
  const now = new Date();
  const describe = (source: string, links: Array<string | null | undefined>) => {
    const urls = links.filter((u): u is string => Boolean(u));
    return { source, slides: urls.length, expired: urls.filter((u) => isImageUrlExpired(u, now)).length, urls };
  };
  const sets = [
    describe("post", [post.imageUrl, ...(post.additionalImageUrls ?? [])]),
    ...found.items.map((i) => describe(i.source, [i.imageUrl, ...i.additionalImageUrls])),
  ];
  const caption = (post.content as string | null) ?? found.caption;
  const captionSource = post.content != null ? "post" : found.captionSource;
  console.log(`caption: ${captionSource ?? "none"} (${caption?.length ?? 0} chars); unreadable vendor datasets: ${found.unreadableDatasets}`);
  for (const s of sets) console.log(`slides from ${s.source}: ${s.slides}, expired: ${s.expired}`);
  fs.writeFileSync(outFile, JSON.stringify({ shortcode, caption, captionSource, sets }, null, 1));
  console.log(`saved ${outFile}`);
  await close(db);
}

async function preview() {
  const shortcode = need("shortcode");
  const payloadFile = need("payload");
  const outFile = need("out");
  banner();
  const { db } = await import("../src/db/client.js");
  const { compileValidator } = await import("../src/validation/validate.js");
  const { extractedEventSchema } =
    await import("../src/validation/extracted-event.schema.js");
  const { buildReextractionPreview } =
    await import("../src/lib/ai-processor/build-reextraction-preview.js");
  const { pairPostEventsToItems } = await import("@festgrid/domain/events");

  const payload = JSON.parse(fs.readFileSync(payloadFile, "utf8"));
  const validate = compileValidator<any>(extractedEventSchema as any);
  if (!validate(payload)) {
    console.log(
      "PAYLOAD INVALID:",
      JSON.stringify(validate.errors?.slice(0, 8), null, 1),
    );
    process.exit(2);
  }
  console.log(
    `payload valid: ${payload.events.length} events, grouping ${payload.groupingReason}`,
  );

  const [post] = await db
    .select()
    .from(posts)
    .where(eq(posts.platformPostId, shortcode))
    .limit(1);
  if (!post) throw new Error(`post ${shortcode} not found`);
  // A caption the post does not store is read from the stored datasets, like every other re-extract.
  const caption = (post.content as string | null) ?? (await findStored(db, post)).caption ?? "";
  const message = {
    postId: post.id,
    accountId: post.accountId,
    content: caption,
    imageUrl: post.imageUrl ?? undefined,
    postUrl: post.postUrl,
    publishedAt: post.publishedAt.toISOString(),
    ownerDisplayName: post.ownerDisplayName ?? undefined,
    ownerUsername: post.ownerUsername ?? undefined,
  } as any;

  const started = Date.now();
  const result = await buildReextractionPreview({
    executor: db as any,
    payload: {
      events: payload.events,
      groupingReason: payload.groupingReason,
      postTitle: payload.postTitle,
    },
    message,
    postStored: true,
    rescraped: false,
    maxEvents: Math.max(payload.events.length, 10),
    imagesAvailable: Number(arg("images-available") ?? 0),
    imagesSent: Number(arg("images-sent") ?? 0),
  });
  console.log(
    `preview built in ${((Date.now() - started) / 1000).toFixed(0)} s: ${result.events.length} events`,
  );

  const links = await db
    .select({
      id: events.id,
      eventName: events.eventName,
      deleted: events.deletedAt,
      merged: events.mergedIntoEventId,
    })
    .from(eventPosts)
    .innerJoin(events, eq(events.id, eventPosts.eventId))
    .where(eq(eventPosts.postId, post.id));
  const existing: Array<{
    id: string;
    eventName: string;
    startDates: string[];
    deleted: boolean;
  }> = [];
  for (const l of links) {
    const rows = await db
      .select({ d: schedules.eventStartDate })
      .from(schedules)
      .where(eq(schedules.eventId, l.id));
    existing.push({
      id: l.id,
      eventName: l.eventName,
      startDates: rows.map((r: any) => r.d).filter(Boolean),
      deleted: Boolean(l.deleted || l.merged),
    });
  }
  const items = (payload.events as any[]).map((e, index) => ({
    index,
    eventName: String(e.eventName),
    startDates: (e.schedules as any[])
      .map((s) => s.eventStartDate)
      .filter(Boolean) as string[],
  }));
  const pairing = pairPostEventsToItems(existing, items);
  const reuse = pairing.items.filter((i: any) => i.kind === "reuse").length;
  const fresh = pairing.items.filter((i: any) => i.kind === "new").length;
  console.log(
    `pairing: reuse=${reuse} new=${fresh} orphans=${pairing.orphanEventIds.length} (stored events of this post: ${existing.length})`,
  );
  const tiers: Record<string, number> = {};
  for (const e of result.events as any[])
    tiers[e.dedup.tier] = (tiers[e.dedup.tier] ?? 0) + 1;
  console.log("dedup tiers of the previewed items:", JSON.stringify(tiers));
  console.log(
    "stubs:",
    (result.events as any[]).filter((e) => e.isStub).length,
  );

  fs.writeFileSync(
    outFile,
    JSON.stringify({ preview: result, pairing, existing }, null, 1),
  );
  console.log(`saved ${outFile}`);
  await close(db);
}

async function apply() {
  const previewFile = need("preview");
  const shortcode = need("shortcode");
  const moderatorId = need("moderator-id");
  const metaFile = arg("meta");
  const go = process.argv.includes("--go");
  banner(go);
  const { db } = await import("../src/db/client.js");
  const { applyPostReextraction } =
    await import("../src/lib/extraction/apply-post-reextraction.js");

  const { preview } = JSON.parse(fs.readFileSync(previewFile, "utf8"));
  const expectedItems = preview.events.length as number;
  const meta = metaFile
    ? (JSON.parse(fs.readFileSync(metaFile, "utf8")) as Array<{
        name: string;
        precision: string;
      }>)
    : [];
  if (meta.length && meta.length !== expectedItems)
    throw new Error(
      `meta (${meta.length}) and preview (${expectedItems}) disagree`,
    );
  const monthNames = meta
    .filter((m) => m.precision === "month")
    .map((m) => m.name);
  console.log(
    `preview: ${expectedItems} events, month items to flag: ${monthNames.length}`,
  );

  const [post] = await db
    .select()
    .from(posts)
    .where(eq(posts.platformPostId, shortcode))
    .limit(1);
  if (!post) throw new Error(`post ${shortcode} not found`);
  if (post.extractionCursor !== null)
    throw new Error("post has an extraction chain in flight");
  const before = await db
    .select({
      id: events.id,
      slug: events.slug,
      ordinal: eventPosts.extractionOrdinal,
    })
    .from(eventPosts)
    .innerJoin(events, eq(events.id, eventPosts.eventId))
    .where(eq(eventPosts.postId, post.id));
  console.log(
    `post ${shortcode}: grouping=${post.groupingReason} title=${JSON.stringify(post.title)} linked events=${before.length}`,
  );

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const rollbackFile = path.resolve(
    process.cwd(),
    "../../private",
    `reextract-${shortcode}-rollback-${stamp}.json`,
  );
  fs.mkdirSync(path.dirname(rollbackFile), { recursive: true });
  const rollback: any = {
    createdAt: new Date().toISOString(),
    postId: post.id,
    postBefore: { groupingReason: post.groupingReason, title: post.title },
    eventsBefore: before,
    note: "To undo: soft-delete the events in createdEventIds (events.deleted_at = now()), restore posts.grouping_reason and posts.title from postBefore.",
  };
  fs.writeFileSync(rollbackFile, JSON.stringify(rollback, null, 1));
  console.log(`rollback copy written: ${rollbackFile}`);
  if (!go) {
    console.log(
      "check only: nothing written to the database. Re-run with --go to apply.",
    );
    await close(db);
    process.exit(0);
  }

  const message = {
    postId: post.id,
    accountId: post.accountId,
    content: "",
    imageUrl: post.imageUrl ?? undefined,
    postUrl: post.postUrl,
    publishedAt: post.publishedAt.toISOString(),
    ownerDisplayName: post.ownerDisplayName ?? undefined,
    ownerUsername: post.ownerUsername ?? undefined,
  };
  const [job] = await db
    .insert(manualExtractionJobs)
    .values({
      requestedByUserId: moderatorId,
      sourceUrl: post.postUrl,
      requestPayload: {
        message,
        existingPostAccountId: post.accountId,
        mode: "REEXTRACT_PREVIEW",
        postStored: true,
        rescraped: false,
      } as any,
      status: "SUCCEEDED",
      resultData: preview,
      completedAt: new Date(),
    })
    .returning({ id: manualExtractionJobs.id });
  console.log(`preview job row written: ${job.id}`);
  rollback.previewJobId = job.id;
  fs.writeFileSync(rollbackFile, JSON.stringify(rollback, null, 1));

  const started = Date.now();
  const res = await applyPostReextraction(moderatorId, job.id);
  if ("errorCode" in res) {
    console.log(`APPLY FAILED: ${res.errorCode} ${res.errorMessage}`);
    process.exit(3);
  }
  console.log(
    `applied in ${((Date.now() - started) / 1000).toFixed(0)} s: ${JSON.stringify(res.summary).slice(0, 600)}`,
  );
  rollback.applySummary = res.summary;
  const afterLinks = await db
    .select({ id: events.id, slug: events.slug, name: events.eventName })
    .from(eventPosts)
    .innerJoin(events, eq(events.id, eventPosts.eventId))
    .where(eq(eventPosts.postId, post.id));
  const beforeIds = new Set(before.map((b: any) => b.id));
  rollback.createdEventIds = afterLinks
    .filter((a: any) => !beforeIds.has(a.id))
    .map((a: any) => a.id);
  fs.writeFileSync(rollbackFile, JSON.stringify(rollback, null, 1));
  console.log(
    `events now linked to the post: ${afterLinks.length} (new: ${rollback.createdEventIds.length})`,
  );

  if (monthNames.length) {
    const flipped = await db.transaction(async (tx: any) => {
      const ids = afterLinks
        .filter((a: any) => monthNames.includes(a.name))
        .map((a: any) => a.id);
      const rows = await tx.execute(sql`
        UPDATE schedules s SET date_precision = 'month'
        WHERE s.event_id IN (${sql.join(
          ids.map((i: string) => sql`${i}::uuid`),
          sql`, `,
        )})
          AND s.date_precision = 'day'
          AND s.event_start_time IS NULL AND s.event_end_time IS NULL
          AND s.event_start_date = date_trunc('month', s.event_start_date)::date
          AND s.event_end_date = (date_trunc('month', s.event_start_date) + interval '1 month' - interval '1 day')::date
        RETURNING s.id`);
      const n = (rows as unknown as any[]).length;
      if (n !== monthNames.length)
        throw new Error(
          `month flip touched ${n} rows, expected ${monthNames.length}; rolled back`,
        );
      return n;
    });
    console.log(
      `month flip: ${flipped} schedule rows set to date_precision = 'month'`,
    );
    rollback.monthRowsFlipped = flipped;
    fs.writeFileSync(rollbackFile, JSON.stringify(rollback, null, 1));
  }
  void inArray;
  await close(db);
  process.exit(0);
}

const commands: Record<string, () => Promise<void>> = {
  resolve,
  stored,
  preview,
  apply,
};
const cmd = process.argv[2];
if (!cmd || !commands[cmd]) {
  console.error(
    "usage: reextract-event.ts resolve|stored|preview|apply (see the header)",
  );
  process.exit(1);
}
commands[cmd]().catch((e) => {
  console.error("failed:", e instanceof Error ? (e.stack ?? e.message) : e);
  process.exit(1);
});
