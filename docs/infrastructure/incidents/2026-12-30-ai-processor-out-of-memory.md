# Incident: AI-processor Lambda out of memory (2026-11-20 and 2026-11-23), and what is known about the cause

**Date:** 2026-11-20 to 2026-11-23 (the weekly peaks are followed to 2026-12-30)
**Status:** No `Runtime.OutOfMemory` since 2026-11-23. The cause is **not proven**: one local measurement is written down below as an inference. This file is point 1 of the owner's memory gate of Story 12.2 (decode QR codes into registration links); point 2 ("after release") is read from the production logs by the root session, never by a developer session.

## Summary

The AI-processor Lambda (`memorySize` 2048 MB, timeout 300 s, `apps/infrastructure/lib/festgrid-backend-stack.ts`) ran out of memory on two days. Its peak memory was at the limit in the two weeks around those days and has stayed between about 1.1 and 1.4 GB since PR 264 (face-detection input capped at 1024 px) deployed on 2026-11-23. Story 12.2 adds a second WebAssembly module (the QR decoder) to this Lambda, which is why the owner asked for the cause to be written down first and for the peak to be checked after the release.

## Evidence (read from the production logs by the root session, read-only, 2026-12-30)

- `Runtime.OutOfMemory` appears **only on 2026-11-20 and 2026-11-23**.
- The weekly peak of memory used (MB; the limit is 2048 MB):
  - the weeks of **2026-11-15** and **2026-11-22**: **2048** (at the limit, 100%);
  - the weeks from **2026-11-29**, in order: **1258, 1356, 1312, 1246, 1238 and 1128** (55% to 66% of the limit).
- **The 80% line is 1638 MB** (80% of 2048 MB). The post-release check of Story 12.2 compares the peak with it.

## What was changed, and what the local reproduction showed

- **PR 264** (deployed 2026-11-23) caps the image the face detector sees at 1024 px on its longest edge (`FACE_DETECTION_MAX_EDGE` in `apps/backend/src/lib/ai-processor/detect-and-blur-faces.ts`); the boxes are mapped back to the original image and the blur is still applied at the original resolution (AD-28 Rule 3, amended 2026-11-23, `festgrid-architecture-spine.md`).
- **PR 266** added the `face-blur-mem` log lines (`apps/backend/src/lib/ai-processor/face-blur-mem-log.ts`): one structured line per stage with `rssMb`, `maxRssMb` (the process high-water mark, what Lambda reports as Max Memory Used), `heapUsedMb`, `arrayBuffersMb` and the sharp counters. No post text and no URL.
- **The local reproduction** (2026-11-23, synthetic 12 MP images) showed the WebAssembly linear memory of the face detector as a **never-shrinking high-water mark** set by the largest raster it has decoded: about 0.9 GB RSS without the cap against about 0.35 GB with it.

## What is an inference, and what is not

- **Measured:** the dates of the two out-of-memory errors; the weekly peaks; the local plateau of 0.9 GB against 0.35 GB on synthetic images; the deploy date of PR 264.
- **Inference, not a proof:** that the face detector's WebAssembly heap explains the share of the 2048 MB peak seen in the weeks of 2026-11-15 and 2026-11-22. The production peaks before PR 264 had no `face-blur-mem` lines to break them down, the local images were synthetic, and the drop in the weekly peak after 2026-11-23 is also consistent with other changes of those weeks. **The share of the about 1.95 GB peak that this explains is an inference, not a proof.**
- **Not known:** the real photo that set the 2048 MB peak, and how much of the remaining 1.1 to 1.4 GB is the Node runtime, sharp and the Gemini request bodies against the two WebAssembly heaps (the face detector's TensorFlow module and, from Story 12.2, the QR decoder's).

## Why this matters for Story 12.2

The QR decoder is a second WebAssembly module with the same property: its memory grows to the largest raster it has been given and does not shrink while the environment lives. The story therefore decodes only a downscaled greyscale copy (`QR_DECODE_MAX_EDGE`, 1024 px), one image at a time, behind the switch `QR_DECODE_ENABLED` (off in the CDK stack; the owner turns it on after the merge), and never raises the Lambda's memory size to make a number fit. The developer's local paired measurement is recorded in the story file and in `2-backend.md`; it is not the gate.

## What the post-release check reads (gate point 2, the root session)

From the AI-processor Lambda's CloudWatch logs, by `face-blur-mem` stage and field:

| Stage | What it shows |
| --- | --- |
| `post-start`, `post-end` | the memory of the environment at the start and the end of one post |
| `qr-decode-before`, `qr-decode-after` | the memory around one image's decode (`symbols` is the count read, never the text) |

| Field | Use |
| --- | --- |
| `maxRssMb` | the process high-water mark: the number compared with the **1638 MB** (80%) line, per week, with the switch on against the weeks before |
| `arrayBuffersMb` | the WebAssembly heaps and Buffers: a decoder heap that only grows shows here first |

Also read: any `Runtime.OutOfMemory` after the switch is turned on, and the per-post line `[qr-decode] post=<id> images=<n> decoded=<n> urls=<n> payment=<n> other=<n> skipped=<n>` (counts only; a rising `skipped` means the decoder module failed to load or the time ran short). If the weekly `maxRssMb` crosses 1638 MB, or an out-of-memory error returns, the switch is turned off (repository variable `QR_DECODE_ENABLED` set to `false` and a redeploy, or the Lambda's environment in the console for an immediate effect): no code change is needed.

## Still open

- The cause of the 2026-11-20 and 2026-11-23 errors stays an inference until a `face-blur-mem` series exists for a comparable week with the old code; it will not.
- Gate point 2 (the production peak with the switch on) cannot be read before the owner turns the switch on.
