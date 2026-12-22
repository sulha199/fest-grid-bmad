/*
 * The replay release gate (Story 11.2, AD-61): runs a candidate extraction prompt or schema against the production one as released,
 * interleaved, on a fresh set of real posts with images, and counts events, schedules, output-cap hits and composer precision.
 * Docs: docs/infrastructure/extraction-accuracy-eval.md, section "The replay release gate".
 *
 *   pnpm --filter backend exec tsx scripts/run-extraction-replay-gate.ts freeze --set <folder outside the repo>
 *   pnpm --filter backend exec tsx scripts/run-extraction-replay-gate.ts plan   --set <folder>
 *   EXTRACTION_EVAL_GEMINI_API_KEY=... pnpm --filter backend exec tsx scripts/run-extraction-replay-gate.ts run --set <folder> --max-requests N
 *   pnpm --filter backend exec tsx scripts/run-extraction-replay-gate.ts score --set <folder>
 *   pnpm --filter backend exec tsx scripts/run-extraction-replay-gate.ts release --set <folder> [--record --history <file>]
 *   pnpm --filter backend exec tsx scripts/run-extraction-replay-gate.ts memory-compare --without <recording> --with <recording>
 *
 * This is the ONLY file that imports the production gateway client (AD-32: the library modules of the gate receive it as an argument, and
 * ratchet Check C scans apps/backend/src). Nothing runs live without the owner's key in their shell and an explicit --max-requests.
 * Exit codes: 0 PASS (or a rehearsal: "this is not a gate"), 2 FAIL, 3 OWNER DECISION, 4 INCOMPLETE, 5 STOP AND ASK, 1 the tool could not run.
 * No database, no AWS, no writer credential: `prepareEvalEnv` sets placeholders only.
 */
import { executeGateCommand, GateRefusal, parseGateArgs } from '../src/lib/ai-gateway/extraction-replay-gate-commands.js';
import { prepareEvalEnv } from '../src/lib/ai-gateway/extraction-eval-run.js';

async function main(): Promise<number> {
  let args;
  try {
    args = parseGateArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof GateRefusal ? err.message : String(err));
    return 1;
  }
  prepareEvalEnv();
  // The production gateway client, imported here and nowhere else in the gate.
  const { callGeminiGenerateContent } = await import('../src/lib/ai-gateway/gemini-client.js');
  const apiKey = process.env.EXTRACTION_EVAL_GEMINI_API_KEY || process.env.SYSTEM_GEMINI_API_KEY;
  const { exitCode } = await executeGateCommand(args, {
    callGemini: callGeminiGenerateContent,
    ...(apiKey ? { apiKey } : {}),
    log: (line) => console.log(line),
    now: () => new Date(),
  });
  return exitCode;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
);
