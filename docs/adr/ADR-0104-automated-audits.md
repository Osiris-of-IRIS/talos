# ADR-0104: Automated Audits — an AI Client Works through an Assessment Plan

- **Status:** Approved — amended by ADR-0105 (with a local model)
- **Date:** 2026-12-25
- **Deciders:** Product owner (idea I4 and its scope: read the plan, evidence per objective, "could not be checked", interviews left to people, read-only; "implement I4"),
  engineering (marked; to be confirmed in the review of the product owner)
- **Amends:** ADR-0092 (an operation, a prompt, companion 1.2.0), ADR-0058 (§2: an attempt without an outcome, observations per objective)
- **Decision IDs:** ADR-0104 (references ADR-0040, ADR-0057, ADR-0068)

## Context

Programs could propose a plan and results, but not read a plan: an AI had to guess what to determine, how, where and by which rules. And it had only two answers,
so what it could not find out became a guess or was missing without a word.

## Decision

1. **`get_assessment_plan` reads a plan (PO):** rules (the terms of the plan), what is in scope, and per control the objectives, methods with their instructions, what is required, what the
   SSP claims, and the last result. *(engineering)* `open: true` gives only what has neither a result nor an open proposal, 20 at a time: a client reports and asks again until nothing is left.
2. **One instruction, written once** *(engineering)*: `tools/companion/prompts.json`. The companion offers it as the MCP prompt `audit`, in Claude Code `/mcp__talos__audit <plan>`; the page of a plan
   shows it to copy, for Codex and others. It says: only read, only what is in scope, what the SSP says is a claim and no evidence, no secrets in the evidence. TALOS starts no program.
3. **Evidence per objective (PO).** *(engineering)* A report can name an objective; then all of the control have to be reported, a missing one counts as not checked. The control keeps one finding,
   as everything that counts findings expects it; each objective has an observation beside it.
4. **"Could not be checked", with a reason (PO).** *(engineering)* OSCAL knows no such state of a finding. It is an observation without a finding: the control stays "not assessed" in every
   figure, and the results show the reason. One objective not checked is enough, unless another one failed.
5. **Several calls are one assessment** *(engineering)*: an answer gives `assessment`, later calls pass it on. Only the program that began it can, for the same plan. A new report on a
   control replaces an open one.
6. **Interviews are left to people (PO).** *(engineering)* A control with only this method is marked `forPeople`. TALOS does not refuse a result for it; the proposal shows planned and used methods side by side.
7. **What the user decides stays as it was** (ADR-0092 §6): results are proposals, one by one or all of a call.
8. **Ollama** *(engineering)* sees documents only. It is told to propose no results but "not checked" and what the user says they have seen.

**Added 2026-12-26 (v0.62.1, bugs):** each result names the tool that found it, also when several calls with different tools are one assessment. The page of the audit says when
the connected companion is too old for it.

## Consequences

**Positive:** an audit that names its gaps, in every client the companion serves. **Negative:** "only read" is an instruction, not a barrier: the permission prompts of the client are what protects
the systems, and the page says so. An AI can still report what it did not see; evidence and methods stand beside each proposal for that.
**Not tried:** a whole audit by a real Claude Code or Codex.

## Alternatives

- **TALOS runs the checks itself:** a page cannot, and the companion would become a program that runs commands. Excluded.
- **A finding per objective:** closer to OSCAL, but dashboard, POA&M and results count one finding per control.

## Tests
TEST-AUDIT-01 (outcome, reasons, objectives), TEST-AUDIT-02 (reading, reporting, sharing), TEST-AUDIT-03 (pages), TEST-AUTO-01 (prompt), TEST-AUDIT-E2E-01.
Mutation check (2026-12-25): 16 mutations; four survived and got tests.
