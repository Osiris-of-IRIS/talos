# ADR-0087: SSP Groups Made by the Bootstrap Assistant

- **Status:** Approved
- **Date:** 2026-12-23
- **Deciders:** Product owner (which groups, nested, what stays out), engineering (marked)
- **Amends:** ADR-0037 (groups no longer come only from users), ADR-0053 §3 (re-run), ADR-0063 (example)
- **Decision IDs:** ADR-0087 (references ADR-0026, ADR-0037, ADR-0044, ADR-0053, ADR-0076, ADR-0081)

## Context

A run makes up to a hundred SSPs. "Apply to…", the assessment assistant and the dashboard ring work with SSP groups, but users had
to make and fill them by hand.

## Decision

### 1. Which groups (PO)

| Methodology | Group | Within it |
|---|---|---|
| BSI-style | the root of the asset's target-object category ("IT-Systeme") | its asset type |
| NIST-style | the baseline profile | its asset type |

Nested, because the ring shows the top groups when there are more than 24 SSPs (ADR-0076). An SSP is a member of both groups, so a
change can be applied to either. The ISMS has no asset and therefore no group; "Single System" changes no groups.

### 2. The same group every time *(engineering)*
A group's uuid is computed from what it stands for (RFC 9562, version 5): category or profile, and asset type. It is found again in
every run, also in another workspace that loads the environment. A group that exists keeps its name and its place in the tree.

### 3. A re-run respects the user *(engineering)*
The SSP remembers which groups the last run chose (TALOS prop `bootstrap-groups` in `metadata`).

| The SSP is in … | A re-run |
|---|---|
| a group the last run chose and this one does not (new asset type) | takes it out |
| a group the user chose, also a generated one | leaves it in |
| none of the planned groups because the user took it out | does not put it back |
| a planned group that was deleted | makes the group again |

### 4. Example (PO)
The example environment brings the groups a BSI-style run would make for its assets. A later run uses the same ones.

### 5. Lists show the tree *(engineering)*
The page and the pickers list each group right after the one it is in, no longer by name across all levels.

## Consequences

**Positive:** groups are there without work, and re-runs are safe.
**Negative:** a hand-made group of the same name is not recognised; there are then two. A renamed asset type does not rename its
group. NIST- and BSI-style runs each make their own groups per asset type.

## Tests
TEST-BOOTSTRAP-13 (plans, re-runs), TEST-SGRP-01 (tree order), TEST-EXDOC-01/02 (example), TEST-BOOTSTRAP-10 (E2E). Mutation check: taking an SSP out of every
group that is not planned fails two tests.
