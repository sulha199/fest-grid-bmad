/**
 * Per-ritual adjustments the runner makes to a child. `name` is the --skill, or else the label,
 * so that a resume dispatched with a label only gets the same treatment.
 */

const isCodeReview = (name: string): boolean => name.includes("bmad-code-review");

/** Set by run-pipeline.ts and inherited by every process of the run. */
export const PIPELINE_ENV = "RITUAL_PIPELINE";

const isCodingSkill = (name: string): boolean => name.includes("bmad-dev-story") || name.includes("bmad-quick-dev");

/** Lint and build after every task is a whole-monorepo turn each time, and the pipeline runs both again (owner, 2026-12-31). */
const PIPELINE_CHECKS_NOTE =
  "This is a pipeline run: the pipeline runs the tests after you, and lint and build after the last story. " +
  "This replaces the skill's per-task checks: after each task run only the tests of the packages that task touched " +
  "(run-check.ts --kind test --filter <package>), and run the full tests, lint and build once, after your last task, " +
  "before you mark the work for review. All three must pass then.";

/**
 * A headless child that asks in plain text simply ends, with exit 0, and code-review's first step
 * asks for confirmation that way. Added to a fresh dispatch only: a resume already has it.
 */
export function withChildNotes(prompt: string, name: string, isResume: boolean, env: Record<string, string | undefined> = process.env): string {
  if (isResume) return prompt;
  if (env[PIPELINE_ENV] && isCodingSkill(name)) return `${prompt}\n\n${PIPELINE_CHECKS_NOTE}`;
  if (!isCodeReview(name)) return prompt;
  return (
    `${prompt}\n\n` +
    `This is an orchestrated run. Where this prompt names the story, commit range or diff to review, ` +
    `the target and the step 1 checkpoint are confirmed: state the summary and continue without waiting. ` +
    `Ask anything else with AskUserQuestion, never as plain text, because a plain-text question ends the run.`
  );
}
