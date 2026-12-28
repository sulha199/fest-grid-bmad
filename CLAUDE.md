# BMad Method - Cline Rules

## 1. Directory Structure Awareness
- **`_bmad/`**: Core BMad directory containing agents, workflows, tasks, and system configurations. Read definitions from here when invoked.
- **`_bmad-output/`**: The strictly designated location for all generated planning, architecture, epics, stories, and sprint artifacts.
- **`_bmad-output/project-context.md`**: Core of the project rules and the index to the area files (tech stack, conventions). The area files in `_bmad-output/project-rules/` (backend-database, security, frontend-ui, testing) hold the rest of the rules: MUST also read the ones the index lists for the paths in scope (a story that spans areas reads all of them). MUST read, check, and adhere to this file whenever generating code, technical documents, or performing updates.
- **`_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md`**: Active Product Requirement Document (PRD). MUST check and adhere to the sections relevant to the task whenever modifying, updating, or implementing application code. It is about 200 KB: grep for the feature or FR number and read only those sections, not the whole file.

## 2. Handling `bmad-*` Skill Commands
When the user enters a `bmad-*` command (e.g., `bmad-agent-architect`, `bmad-architecture`, `bmad-prd`, `bmad-help`):
1. **Locate the Definition**: Look inside `_bmad/` for the matching agent prompt or workflow template.
2. **Adopt the Persona**: Act as the designated agent role (e.g., Architect, Product Manager, Lead Dev) and follow its tone and constraints.
3. **Execute Step-by-Step**: Follow the exact workflow sequence outlined in the corresponding `_bmad/` markdown or YAML file.

## 3. Execution Guardrails
- **Planning Isolation**: Do NOT modify main application source code during planning phases (`bmad-prd`, `bmad-architecture`, `bmad-create-epics-and-stories`). Output must go to `_bmad-output/`.
- **Sprint & Story Tracking**: During implementation (`bmad-dev-story`), only update story files and `_bmad-output/implementation-artifacts/sprint-status.yaml` as directed by the workflow.
- **Mandatory References**: For any updates, code edits, or implementation tasks, the active agent/skill MUST explicitly read and reference:
  1. `_bmad-output/project-context.md` (core and index: tech stack, conventions) plus the area files in `_bmad-output/project-rules/` that its index lists for the paths in scope (design tokens and UI rules are in `frontend-ui.md`)
  2. `_bmad-output/planning-artifacts/prds/festgrid-prd-2026-07-10-2047/prd.md` (for features, constraints, and business logic): the relevant sections only, found by grep. Tooling-only changes (orchestrator, BMad configuration, scripts that no feature depends on) do not need it.
- **Planned Epics 11 and 12**: before touching extraction, schedules, the list query, the event card, registration, outbound links or geocoding, read the block 'Planned changes in flight: Epic 11 and Epic 12 (CC-261124-vjh)' in `_bmad-output/project-context.md`.
- **Fresh Chat Reminder**: If you notice the chat history contains remnants of a previous, unrelated workflow, remind the user to open a fresh chat for better LLM context hygiene.
- **No Unrequested Worktrees**: Never call `EnterWorktree` (or otherwise relocate the session into `.claude/worktrees/*`) unless the user explicitly asked for an isolated worktree in this conversation. This applies to background/remote-control sessions too. A session that relocates itself mid-run breaks VS Code tab attachment and Remote Control's ability to reconnect to it — this has caused unrecoverable "can't reach your computer" sessions before. If isolation seems useful, ask first instead of doing it unilaterally.

## 4. Architecture Diagram Upkeep
- `docs/infrastructure/architecture-diagram.md` holds the architecture diagram and tech-stack table. Update it, and `docs/infrastructure/high-level-overview.md`, in the same change whenever a service, queue, Lambda, scraper, database, hosting provider or major library is added, removed or replaced.

## 5. Discussing Posts and Events With the Owner
- **Always show the post URL.** The owner cannot recognise a post from an internal label. Whenever a post (or the event extracted from it) is the subject of an answer, a report, a table, a question or an `AskUserQuestion` option, show **an index plus the post's URL** (and the event name or a few words of what the post is). Never name a post only by a sample id, a gold label (`P06`, `V12`), a hash or a uuid prefix. If you only have the id, look the URL up first (read-only prod query).
- **Put it where the owner reads it.** An `AskUserQuestion` dialog may hide the chat text above it, so each question that is about specific posts carries its own table or URL list inside the question text, not a reference to an earlier message.
- **Chat only, never in repo files.** The repo is public: post URLs, captions and real account or event names stay in chat and in the gitignored `private/` folders, never in committed documents (see the project's privacy rules).
- **Same rule for recaps.** A summary or a final report that mentions posts repeats the index and URL, even if an earlier message already showed them.

## 6. Story Status Moves and Pull Requests
- **An upward status move reaches `master` through a pull request.** That is `backlog` to `ready-for-dev` (the story file `bmad-create-story` writes) and `ready-for-dev` to `in-progress` at the **first** dev checkpoint only. A later `in-progress` (a follow-up round after a review) is not a new move. `in-progress` is the highest status that gets a pull request of its own, so unfinished code is never merged for the sake of a label; `review` and `done` travel in the pull request of the code they describe.
- **The first `in-progress` is the claim.** Before any code, the story file and its one `sprint-status.yaml` row go to `master` in a small pull request (nothing else in it), so no other session starts the story. Before the claim, read the row on `origin/master`: if it already shows `in-progress`, `review` or `done`, another session has the story. Stop and ask the owner.
- **The ritual pipeline does this itself with `--push`** (`mailbox-runner/src/status-pr.ts`: branch `claude/<batch>-status-<story>-in-progress`, built from a fresh `origin/master`). It opens the pull request and goes on without waiting. A session that runs `bmad-create-story` or `bmad-dev-story` outside the pipeline opens that pull request itself, from a fresh `origin/master`, before it writes code.
- **A status pull request is merged as soon as its required checks are green, without asking** (owner's rule of 2026-12-28, which widens the slice-run rule of 2026-12-20). It covers only a pull request that moves a row to `ready-for-dev` or `in-progress` and holds the story file and that one row, no code. The pipeline merges it itself in every `--push` run, `--stories` or `--slice` (the repo has auto-merge switched off, so the script waits and merges directly); a session outside the pipeline merges its own. If a check fails, there is a conflict or the wait times out, tell the owner, who merges by hand. `review` and `done` travel in the code pull request, which this rule does not cover.
- **Every pull request pulls master first.** Before opening a pull request, or pushing to a branch that has one, run `git fetch origin master` and merge `origin/master` into the branch (merge, never rebase). The pipeline does this when its run is done. A conflict in `sprint-status.yaml` on `last_updated:` or on neighbouring rows is resolved by the rule "later time, higher status per row" (`sync-master.ts`); any other conflict stops the run and goes to the owner. A pull request built on a fresh `origin/master` (the status pull request) satisfies this already.

## 7. Branch Names and Vercel Previews
- **Vercel deploys only `master` and branches whose name ends in `-preview`** (`apps/web/vercel.json`, `git.deploymentEnabled`). The Hobby plan allows 100 deployments a day. A commit on any other branch has no Vercel status; that is expected, not a failure.
- **A story needs a preview** only when it changes what the web renders and someone has to look at it before merge (UI, visual or prototype-parity work). Backend, infrastructure, tooling, documentation, planning and status-only work does not.
- **A story that needs a preview gets a working branch named `claude/<name>-preview` from the start** (for a pipeline batch: `claude/<batch>-preview`). Every other story keeps the normal name (`claude/<batch>`). Each push to a `-preview` branch costs one deployment, so group commits into one push.
- **On a branch that already has another name,** push the new commit to `<branch>-preview` first and to the working branch after it: `git push origin HEAD:refs/heads/<branch>-preview`, then `git push origin HEAD`. A commit that was already pushed to the working branch deploys nothing when it is pushed again (seen 2026-12-24). Pull master before it (`git fetch origin master`, then merge `origin/master`, never rebase). This section is the owner's permission for that one extra branch; it gets no commits of its own and no pull request, and a pipeline child never pushes it.
- Read the preview URL from the Vercel status of the pushed commit; do not guess it.

## 8. Legal Documents Upkeep (Terms of Service and Privacy Policy)
- **The documents** are `apps/web/content/legal/{terms,privacy}.{en,id}.md`, shown to everyone at `/terms` and `/privacy`. The Indonesian text prevails.
- **They are updated with the work, not later:** in the same pull request as the change that makes them wrong. This applies to every `bmad-quick-dev` run (one-shot included) and to every story that moves to `review` or `done` (`bmad-dev-story`, `bmad-code-review`, a pipeline child). Before you finish such work, check its diff against these triggers:
  - a new kind of personal data, or a new table or column holding data about users or about people named or shown in posts;
  - a vendor, SDK or AI model that receives user data or post content, added, removed or replaced;
  - a new cookie, browser-storage key, or analytics event that identifies a user or carries what a user typed;
  - a change to how long data is kept or how it is deleted, or to account deletion or data export;
  - a new sign-in method, or a new type of email or push notification;
  - a new use of AI on user data or posts, a new data source, a new kind of user-submitted content, or anything paid;
  - a change to what users may do, how content is moderated or removed, or who is responsible for it;
  - a feature going live that the documents call planned or do not mention (for example view history and personalization, AI filters).
- **The legal version (`CURRENT_LEGAL_VERSION`, Story 17.1) is separate from `lastUpdated`.** It lives in `packages/domain/src/consent/legal-version.ts` and is raised only for a **material** change that users must accept again (what data is collected or shared, a new vendor that receives user data, a new purpose, a change to retention or to users' rights, a new paid term); a typo or a clarification raises the documents' `lastUpdated` only. Raising it makes `termsAccepted` false for every user and leaves the personalization choice alone; the screen that then asks for the required Terms box again is Story 17.1a.
- **If a trigger applies:** update both documents in both languages (the same sections in each) and set `lastUpdated` in all four files to the date of the change. Describe only what is built: never a planned feature, never a right or a control the app does not offer.
- **If none applies:** write `Legal docs: no change` in the story's Completion Notes (for quick-dev, in the spec) and leave the files alone.
- This is an exception to §3 "Sprint & Story Tracking": a dev or review workflow also edits these four files when a trigger applies.
