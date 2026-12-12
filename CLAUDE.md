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
