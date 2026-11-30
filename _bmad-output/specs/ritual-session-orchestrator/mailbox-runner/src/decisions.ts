/**
 * `--decisions <file>`: hands a child the decisions the owner has already made, so it does not
 * ask again. A child starts with none of the orchestrator's conversation.
 */

import { existsSync } from "node:fs";
import path from "node:path";

export function withDecisions(prompt: string, file: string | undefined, cwd: string): string {
  if (!file) return prompt;
  const resolved = path.resolve(cwd, file);
  // Fail before the child starts: a silently missing file would just bring the questions back.
  if (!existsSync(resolved)) throw new Error(`--decisions: no file at ${resolved}`);
  return (
    `${prompt}\n\n` +
    `Decisions the owner has already made are recorded in ${resolved}. Read it before you start. ` +
    `Where it answers a question you would otherwise ask, apply that answer and do not ask. ` +
    `It covers only what it states: an approval or a gate counts only if the file names it for this story, ` +
    `or says it holds for every story in the batch. Ask about anything it does not cover. Do not edit that file.`
  );
}
