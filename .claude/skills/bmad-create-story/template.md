# Story {{epic_num}}.{{story_num}}: {{story_title}}

## Story Details

- Epic: {{epic_num}}
- Story ID: {{epic_num}}.{{story_num}}
- Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a {{role}},
I want {{action}},
so that {{benefit}}.

## Acceptance Criteria

1. [Add acceptance criteria from epics/PRD]

## Tasks / Subtasks

- [ ] Task 1 (AC: #)
  - [ ] Subtask 1.1
- [ ] Task 2 (AC: #)
  - [ ] Subtask 2.1

## Dev Notes

- Relevant architecture patterns and constraints
- Source tree components to touch
- Testing standards summary

### Architecture & UX Gate Findings

- No gap found.

### Data Type Compatibility & Migration Requirements

- Compatibility finding: [No mismatch found | Describe missing/incompatible data types]
- Impacted fields/contracts: [DB columns, API payloads, TypeScript models/interfaces]
- Required DB migration changes: [DDL/data migration/backfill details, or "No changes required"]
- Required TypeScript type changes: [Type/interface/schema updates, or "No changes required"]
- Backward compatibility and rollout notes: [versioning, fallbacks, sequencing]
- Verification checks: [tests/queries/type checks proving end-to-end data type alignment]

### Project Structure Notes

- Alignment with unified project structure (paths, modules, naming)
- Detected conflicts or variances (with rationale)

### References

- Cite all technical details with source paths and sections, e.g. [Source: docs/<file>.md#Section]

## Global Rules References

- [ ] project-context.md
- [ ] story-content-structure.md
- [ ] architecture spine
- [ ] infrastructure docs

## Implementation Plan (Rule-Compliant)

- File Change Plan: [exact files or modules expected to be touched]
- Rule Mapping: [story decisions mapped to referenced global rules]
- Verification Plan: [tests and runtime checks to prove compliance]

## Pre-Coding Approval Gate

- [ ] Scope confirmation
- [ ] Architecture and boundary confirmation
- [ ] Testing plan confirmation
- [ ] Explicit human approval state (Default: pending approval)
- [ ] Gate 1/2/3 prerequisites confirmed done or gap accepted

## Testing Requirements

- [ ] Integration tests
- [ ] E2E tests

## Deliverables Checklist

- [ ] [Deliverable 1]
- [ ] [Deliverable 2]

## Out of Scope

- [Deferred scope or explicitly excluded features]

## Definition of Done

- [ ] AC satisfaction
- [ ] Required tests passing
- [ ] Lint and type checks passing for touched packages
- [ ] Accessibility (only when the story touches the navbar, the event list or the event detail, or adds a control or popup): each new or changed control has a case in the three suites under `packages/ui/src/a11y/` (axe, keyboard, screen reader; `pnpm run test:a11y`), uses `IconButton` / `ToggleIconButton` where it is an icon-only control, and meets `_bmad-output/project-rules/frontend-ui.md` "Accessibility" rules 1 to 8

## Completion Status

- [ ] Not started

## Dev Agent Record

### Agent Model Used

{{agent_model_name_version}}

### Debug Log References

### Completion Notes List

### File List