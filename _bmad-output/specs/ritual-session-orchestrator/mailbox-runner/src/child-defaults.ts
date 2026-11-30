/**
 * Per-ritual adjustments the runner makes to a child. `name` is the --skill, or else the label,
 * so that a resume dispatched with a label only gets the same treatment.
 */

const isCodeReview = (name: string): boolean => name.includes("bmad-code-review");

/**
 * A headless child that asks in plain text simply ends, with exit 0, and code-review's first step
 * asks for confirmation that way. Added to a fresh dispatch only: a resume already has it.
 */
export function withChildNotes(prompt: string, name: string, isResume: boolean): string {
  if (isResume || !isCodeReview(name)) return prompt;
  return (
    `${prompt}\n\n` +
    `This is an orchestrated run. Where this prompt names the story, commit range or diff to review, ` +
    `the target and the step 1 checkpoint are confirmed: state the summary and continue without waiting. ` +
    `Ask anything else with AskUserQuestion, never as plain text, because a plain-text question ends the run.`
  );
}
