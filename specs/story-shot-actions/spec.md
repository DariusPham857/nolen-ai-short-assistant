# Contextual Story shot actions

Status: APPROVED FOR IMPLEMENTATION — user accepted the proposed list-based actions.
Source: [PRD](../../docs/PRD/PRD_AI_Short_Film_Assistant_v1.0.md), [UI-002](../ui-redesign-v2/spec.md), [workflow](../../.agents/rules/plan-breakdown-handoff.md).

## Goal
[DECIDED] Operate on a shot beside its Scene/Shot list row without scrolling to the editor footer. FR-11, DEC-P01/P03 remain authoritative.

## Scope
REQUIRED R1: row action disclosure for existing up/down/duplicate/remove/move-to-scene operations; explicit Scene/Shot editor heading; local draft and acted-shot identity preservation; keyboard dismissal/focus. REQUIRED R2: responsive VI/EN menu. DEFER: drag/drop and a separate free workflow. No backend, billing, schema or lifecycle-policy changes.

## Invariants
Existing onEdit creates a dirty local story; saving still creates an immutable revision. Review/generation/export gates remain server-owned. Menu navigation never saves, approves, dispatches or changes budget. Existing legacy duplication asks for a camera angle. Prevent up/down boundary moves and removing the last scene shot as before.

## Acceptance criteria
- SA-01: actions exist beside every shot, target that row even when another shot is selected, preserve unsaved prompt and immutable approved history after save.
- SA-02: keyboard disclosure/Escape and reorder keep the acted shot selected; remove selects a remaining shot. No footer action row remains.
- SA-03: boundary, historical/disabled, legacy duplication and move-to-scene behavior remain available at the row with explicit editor Scene/Shot context.
- SA-04: mobile menu stays in the viewport; VI/EN labels and existing Story recovery tests pass.

## Open Questions / Blocked Contracts
None. Existing architecture and financial contracts are unchanged.
