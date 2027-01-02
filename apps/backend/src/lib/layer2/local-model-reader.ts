/**
 * Story 11.15 -- the adapter seam for the local model of the layer 2 re-read (project rule "Adapter Pattern"): one request in, text and cost
 * out. The one real implementation spawns the owner's installed Claude CLI (`claude -p`) in an EMPTY temporary working directory, so no
 * project or user instruction leaks into the reading; images travel as base64 blocks on stdin, never on disk. The system text (prompt and
 * schema, no caption) is written to a file in that folder and passed with `--system-prompt-file`: since Story 11.27 it no longer fits a
 * Windows command line. Every test uses the fake.
 * Node-only: no Lambda imports this folder (ratchet test). Never logs a caption, a prompt or the CLI's stderr.
 *
 * UNVERIFIED against the real CLI (Task 1's one made-up-data call was not run, see the story's Dev Agent Record): the stream-json input
 * and result shapes below follow the CLI's documented print mode, and the owner's first `--canary` read is the proof.
 */
import { spawn as nodeSpawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

export interface LocalModelImage {
  mimeType: string;
  /** Already face-blurred bytes, base64. */
  dataBase64: string;
}

export interface LocalModelRequest {
  systemInstruction: string;
  /** The user text (caption wrapper, or the post-extraction request body). */
  text: string;
  images: LocalModelImage[];
  /** The JSON schema the answer must follow (plain JSON Schema). Given to the model in the system text. */
  responseSchema?: unknown;
  /** Overrides the reader's own spending cap for this one call (what is left of the post's or the run's budget). */
  maxBudgetUsd?: number;
}

export interface LocalModelResponse {
  text: string;
  costUsd: number;
}

export interface LocalModelReader {
  read(request: LocalModelRequest): Promise<LocalModelResponse>;
}

/** The closed list of failure kinds; it is the only thing a log line may say about a failed call (never text from the CLI). */
export const LOCAL_MODEL_ERROR_KINDS = ['timeout', 'spawn', 'exit', 'malformed', 'cli-error', 'budget', 'too-long'] as const;
export type LocalModelErrorKind = (typeof LOCAL_MODEL_ERROR_KINDS)[number];

export class LocalModelError extends Error {
  /** What the failed call may have cost: what the CLI reported, or the call's whole budget when it died without a report (timeout, exit, malformed). The caller adds it to its ledger. */
  constructor(readonly kind: LocalModelErrorKind, readonly costUsd = 0) {
    super(`local model call failed: ${kind}`);
    this.name = 'LocalModelError';
  }
}

/** A Gemini `responseSchema` as plain JSON Schema: `nullable: true` becomes a `null` member of `type`; Gemini-only keys are dropped. */
export function toPlainJsonSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toPlainJsonSchema);
  if (typeof schema !== 'object' || schema === null) return schema;
  const source = schema as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    if (key === 'nullable' || key === 'propertyOrdering') continue;
    out[key] = toPlainJsonSchema(value);
  }
  if (source.nullable === true && typeof out.type === 'string') out.type = [String(out.type).toLowerCase(), 'null'];
  else if (typeof out.type === 'string') out.type = out.type.toLowerCase();
  return out;
}

export function buildSystemText(request: LocalModelRequest): string {
  if (request.responseSchema === undefined) return request.systemInstruction;
  return `${request.systemInstruction}\n\nReturn ONLY one JSON value that conforms to this JSON Schema, with no markdown fence and no other text:\n${JSON.stringify(toPlainJsonSchema(request.responseSchema))}`;
}

/** The model's text without a markdown fence around it. */
export function stripJsonFence(text: string): string {
  const match = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/i.exec(text);
  return (match ? match[1] : text).trim();
}

/**
 * The names the CLI child needs; nothing else of the parent environment (database URLs, writer variable, vendor tokens) reaches it.
 * Windows needs `PATHEXT`, `ComSpec`, `WINDIR` and the home drive and path to start a shim or find its user folder; `CLAUDE_CODE_*` are the CLI's
 * own settings; the proxy and certificate names carry no secret of this repository. `ANTHROPIC_API_KEY` changes the billing, so it passes only when the owner sets `LAYER2_PASS_ANTHROPIC_API_KEY=true`
 * (an owner who signs in to the CLI does not need it).
 */
const CHILD_ENV_ALLOW_LIST = [
  'PATH', 'Path', 'PATHEXT', 'HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA', 'SYSTEMROOT', 'SystemRoot', 'SystemDrive',
  'WINDIR', 'windir', 'ComSpec', 'TEMP', 'TMP', 'TMPDIR', 'LANG', 'CLAUDE_CONFIG_DIR',
  // A proxied or corporate-certificate setup needs these or every call fails the same way; Windows needs the program folders to find the CLI's own tools.
  'HTTPS_PROXY', 'https_proxy', 'NO_PROXY', 'no_proxy', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', 'ProgramFiles', 'ProgramFiles(x86)',
];
const CHILD_ENV_ALLOW_PREFIXES = ['CLAUDE_CODE_'];

export function buildChildEnv(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const name of CHILD_ENV_ALLOW_LIST) if (source[name] !== undefined) out[name] = source[name];
  for (const name of Object.keys(source)) if (CHILD_ENV_ALLOW_PREFIXES.some((prefix) => name.startsWith(prefix)) && source[name] !== undefined) out[name] = source[name];
  if (source.LAYER2_PASS_ANTHROPIC_API_KEY === 'true' && source.ANTHROPIC_API_KEY !== undefined) out.ANTHROPIC_API_KEY = source.ANTHROPIC_API_KEY;
  return out;
}

/** Windows refuses a command line over 32,767 characters; the margin covers the terminating character and the executable's own quoting. */
export const MAX_COMMAND_LINE_CHARS = 32_000;

/** The length one argument takes on a Windows command line as Node writes it: quoted when it holds a space or a quote, each quote escaped, backslashes before a quote doubled. */
export function windowsArgLength(arg: string): number {
  if (arg === '') return 2;
  if (!/[\s"]/.test(arg)) return arg.length;
  let length = 2;
  let backslashes = 0;
  for (const char of arg) {
    if (char === '\\') {
      backslashes += 1;
      length += 1;
    } else if (char === '"') {
      length += backslashes + 2;
      backslashes = 0;
    } else {
      backslashes = 0;
      length += 1;
    }
  }
  return length + backslashes;
}

export function commandLineLength(bin: string, args: readonly string[]): number {
  return args.reduce((sum, arg) => sum + 1 + windowsArgLength(arg), windowsArgLength(bin));
}

export const SYSTEM_PROMPT_FILE = 'system-prompt.txt';

/** The CLI arguments of one call. The system text is not among them: it is in `systemPromptFile`. Exported so a test can measure them. */
export function buildCliArgs(model: string, budgetUsd: number, systemPromptFile: string): string[] {
  return [
    '-p',
    '--model', model,
    '--input-format', 'stream-json',
    '--output-format', 'stream-json',
    '--verbose',
    '--system-prompt-file', systemPromptFile,
    '--tools', '',
    '--setting-sources', '',
    '--disable-slash-commands',
    '--strict-mcp-config',
    '--no-session-persistence',
    '--max-budget-usd', String(budgetUsd),
  ];
}

export type SpawnFn = (command: string, args: readonly string[], options: SpawnOptions) => ChildProcess;

export interface ClaudeCliReaderOptions {
  model: string;
  /** The spending cap handed to the CLI for one call. */
  maxBudgetUsd: number;
  timeoutMs?: number;
  /** The CLI path; default `LAYER2_CLAUDE_BIN`, then `claude`. */
  bin?: string;
  spawn?: SpawnFn;
  env?: NodeJS.ProcessEnv;
  /** Test seam: removes the temporary working folder (default `fs.rmSync` with retries). */
  removeDir?: (dir: string) => void;
}

export const DEFAULT_CLI_TIMEOUT_MS = 180_000;

export class ClaudeCliReader implements LocalModelReader {
  private readonly bin: string;
  private readonly spawnFn: SpawnFn;
  private readonly env: NodeJS.ProcessEnv;

  constructor(private readonly options: ClaudeCliReaderOptions) {
    this.env = options.env ?? process.env;
    this.bin = options.bin ?? this.env.LAYER2_CLAUDE_BIN ?? 'claude';
    this.spawnFn = options.spawn ?? nodeSpawn;
    // A test must never start the real CLI: the default binary with the real spawn under the test runner is a bug in the test.
    if (!options.spawn && this.bin === 'claude' && process.env.NODE_TEST_CONTEXT !== undefined) {
      throw new Error('ClaudeCliReader: the real Claude CLI must not be started from a test');
    }
  }

  async read(request: LocalModelRequest): Promise<LocalModelResponse> {
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'layer2-cli-'));
    try {
      return await this.run(request, cwd);
    } finally {
      // On Windows the killed child may still hold the folder for a moment: retry, and never let a failed removal replace the real error.
      try {
        (this.options.removeDir ?? ((dir: string) => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })))(cwd);
      } catch {
        /* an empty temp folder left behind is harmless */
      }
    }
  }

  private run(request: LocalModelRequest, cwd: string): Promise<LocalModelResponse> {
    const budgetUsd = request.maxBudgetUsd ?? this.options.maxBudgetUsd;
    const systemPromptFile = path.join(cwd, SYSTEM_PROMPT_FILE);
    try {
      fs.writeFileSync(systemPromptFile, buildSystemText(request), 'utf8');
    } catch {
      // Nothing was started, so nothing was spent.
      return Promise.reject(new LocalModelError('spawn'));
    }
    const args = buildCliArgs(this.options.model, budgetUsd, systemPromptFile);
    if (process.platform === 'win32' && commandLineLength(this.bin, args) > MAX_COMMAND_LINE_CHARS) return Promise.reject(new LocalModelError('too-long'));
    const content: unknown[] = [{ type: 'text', text: request.text }];
    for (const image of request.images) {
      content.push({ type: 'image', source: { type: 'base64', media_type: image.mimeType, data: image.dataBase64 } });
    }
    const input = `${JSON.stringify({ type: 'user', message: { role: 'user', content } })}\n`;

    return new Promise<LocalModelResponse>((resolve, reject) => {
      let child: ChildProcess;
      try {
        child = this.spawnFn(this.bin, args, { cwd, env: buildChildEnv(this.env), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
      } catch {
        reject(new LocalModelError('spawn'));
        return;
      }
      let stdout = '';
      let settled = false;
      const finish = (action: () => void): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        action();
      };
      const timer = setTimeout(() => {
        child.kill();
        // The CLI may have spent up to its own cap before it was killed: the whole call budget goes on the caller's ledger.
        finish(() => reject(new LocalModelError('timeout', budgetUsd)));
      }, this.options.timeoutMs ?? DEFAULT_CLI_TIMEOUT_MS);
      child.stdout?.on('data', (chunk: Buffer | string) => {
        stdout += chunk.toString();
      });
      child.stderr?.on('data', () => {
        /* never echoed, never kept */
      });
      // A child that never got a process id was never started: nothing was spent. One that did start may have.
      child.on('error', () => finish(() => reject(new LocalModelError('spawn', child.pid === undefined ? 0 : budgetUsd))));
      child.on('close', (code) => finish(() => {
        const parsed = parseCliResult(stdout);
        if (parsed === null) reject(new LocalModelError(code === 0 ? 'malformed' : 'exit', budgetUsd));
        else if (parsed.budget) reject(new LocalModelError('budget', Math.max(parsed.costUsd, budgetUsd)));
        else if (parsed.isError) reject(new LocalModelError('cli-error', parsed.costUsd));
        else resolve({ text: parsed.text, costUsd: parsed.costUsd });
      }));
      child.stdin?.on('error', () => undefined);
      child.stdin?.end(input);
    });
  }
}

function parseCliResult(stdout: string): { text: string; costUsd: number; isError: boolean; budget: boolean } | null {
  let result: Record<string, unknown> | null = null;
  for (const line of stdout.split('\n')) {
    if (line.trim() === '') continue;
    try {
      const event: unknown = JSON.parse(line);
      if (typeof event === 'object' && event !== null && (event as Record<string, unknown>).type === 'result') result = event as Record<string, unknown>;
    } catch {
      /* a non-JSON line is ignored */
    }
  }
  if (!result) return null;
  const budget = typeof result.subtype === 'string' && result.subtype.includes('budget');
  const text = typeof result.result === 'string' ? result.result : '';
  const costUsd = typeof result.total_cost_usd === 'number' && Number.isFinite(result.total_cost_usd) ? result.total_cost_usd : 0;
  return { text, costUsd, isError: result.is_error === true, budget };
}

/** The reader every test uses: answers come from a function, nothing is spawned. */
export class FakeLocalModelReader implements LocalModelReader {
  readonly requests: LocalModelRequest[] = [];
  constructor(private readonly answer: (request: LocalModelRequest, callIndex: number) => string | Error, private readonly costUsd = 0.01) {}

  async read(request: LocalModelRequest): Promise<LocalModelResponse> {
    this.requests.push(request);
    const value = this.answer(request, this.requests.length - 1);
    if (value instanceof Error) throw value;
    return { text: value, costUsd: this.costUsd };
  }
}
