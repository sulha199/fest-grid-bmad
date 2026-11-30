import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { holdInputOpen, type HeldInput, type ObservedMessage } from "./held-input.js";

const GRACE = 1_000;
const SILENCE = 60_000;

const result: ObservedMessage = { type: "result", subtype: "success", is_error: false };
const assistant: ObservedMessage = { type: "assistant", parent_tool_use_id: null };
const started = (id: string, extra: Partial<ObservedMessage> = {}): ObservedMessage => ({
  type: "system",
  subtype: "task_started",
  task_id: id,
  ...extra,
});
const done = (id: string): ObservedMessage => ({ type: "system", subtype: "task_notification", task_id: id });

const flush = () => new Promise((resolve) => setImmediate(resolve));

/** Reads the prompt, then reports whether the stream has ended. */
async function open(options: Parameters<typeof holdInputOpen>[1] = {}) {
  const input: HeldInput = holdInputOpen("/bmad-code-review 1", { graceMs: GRACE, silenceMs: SILENCE, ...options });
  const iterator = input.stream[Symbol.asyncIterator]();
  const first = await iterator.next();
  let ended = false;
  void iterator.next().then((next) => (ended = next.done === true));
  const isEnded = async () => {
    await flush();
    return ended;
  };
  const feed = (...messages: ObservedMessage[]) => messages.forEach((m) => input.observe(m));
  return { input, first, isEnded, feed };
}

describe("holdInputOpen", () => {
  beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
  afterEach(() => mock.timers.reset());

  it("sends the prompt and ends shortly after a turn with no background task", async () => {
    const { first, isEnded, feed } = await open();
    assert.deepEqual(first.value?.message, { role: "user", content: "/bmad-code-review 1" });
    feed(assistant, result);
    mock.timers.tick(GRACE - 1);
    assert.equal(await isEnded(), false);
    mock.timers.tick(1);
    assert.equal(await isEnded(), true);
  });

  it("stays open while subagents run after the first result", async () => {
    const { isEnded, feed } = await open();
    feed(assistant, started("a"), started("b"), result);
    mock.timers.tick(GRACE * 5);
    assert.equal(await isEnded(), false);
    feed(done("a"), { type: "assistant", parent_tool_use_id: "toolu_1" }, done("b"));
    // The notice starts another turn: the input must outlast it.
    feed({ type: "system", subtype: "init" }, assistant);
    mock.timers.tick(GRACE * 5);
    assert.equal(await isEnded(), false);
    feed(result);
    mock.timers.tick(GRACE);
    assert.equal(await isEnded(), true);
  });

  it("ends when the last task finishes and no further turn follows", async () => {
    const { isEnded, feed } = await open();
    feed(started("a"), result, done("a"));
    mock.timers.tick(GRACE);
    assert.equal(await isEnded(), true);
  });

  it("does not count foreground or ambient tasks", async () => {
    const { isEnded, feed } = await open();
    feed(started("fg", { is_backgrounded: false }), started("amb", { ambient: true }), result);
    mock.timers.tick(GRACE);
    assert.equal(await isEnded(), true);
  });

  it("takes the SDK's live task list as the truth", async () => {
    const { isEnded, feed } = await open();
    feed(started("a"), { type: "system", subtype: "background_tasks_changed", tasks: [] }, result);
    mock.timers.tick(GRACE);
    assert.equal(await isEnded(), true);
  });

  it("never ends while a mailbox answer is awaited", async () => {
    const { input, isEnded, feed } = await open();
    feed(started("a"), result);
    let answer!: (value: string) => void;
    const waiting = input.whileWaiting(() => new Promise<string>((resolve) => (answer = resolve)));
    feed({ type: "system", subtype: "status" });
    mock.timers.tick(SILENCE * 10);
    assert.equal(await isEnded(), false);
    answer("yes");
    assert.equal(await waiting, "yes");
    assert.equal(await isEnded(), false);
  });

  it("gives up on a task that never ends, and says so", async () => {
    let left = 0;
    const { isEnded, feed } = await open({ onSilenceClose: (pending) => (left = pending) });
    feed(started("server"), result);
    mock.timers.tick(SILENCE - 1);
    assert.equal(await isEnded(), false);
    mock.timers.tick(1);
    assert.equal(await isEnded(), true);
    assert.equal(left, 1);
  });

  it("ends at once on an error result", async () => {
    const { isEnded, feed } = await open();
    feed(started("a"), { type: "result", subtype: "error_during_execution", is_error: true });
    assert.equal(await isEnded(), true);
  });
});
