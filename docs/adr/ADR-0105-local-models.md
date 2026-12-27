# ADR-0105: Language Models on This Computer

- **Status:** Approved — amended by ADR-0116 (the conversation is in the panel; models also through the companion)
- **Date:** 2026-12-25
- **Deciders:** Product owner ("as easy as possible to use a local LLM"; no audit where users copy commands: one audit, one request), engineering (marked; to be confirmed in the
  review of the product owner)
- **Amends:** ADR-0092 (§3 Ollama, §11 CSP), ADR-0104 (the page of the audit)
- **Decision IDs:** ADR-0105

## Context

A local model keeps weaknesses of an organization on the computer. TALOS knew only Ollama, said "does not answer" for everything that went wrong, and called every audit one by a cloud provider.

## Decision

1. **Four servers, one button** *(engineering)*: Ollama, LM Studio, llama.cpp and vLLM at their usual addresses (ports 11434, 1234, 9931, 8000). TALOS asks all at once and offers their models in one list. The
   last three share the interface of OpenAI. Another port needs a change of the CSP, so it is not offered.
2. **What is missing is said with the step that helps** *(engineering)*: a server that runs but forbids the page is told from one that is not there, by a second request that does not want to read the answer.
3. **Ollama gets a context of 16,384 tokens** *(engineering)*. With less than 24 GB of video memory it gives 4,096 and drops the rest without a word; the operations alone need about that.
4. **The audit with a local model is the same one (PO):** Claude Code or Codex works through the plan (ADR-0104), started by `ollama launch claude` or `ollama launch codex`, or `codex --oss` for LM Studio. The page says what the
   model needs (tools, 64,000 tokens) and warns of cloud providers only without a local model.
5. **No audit control by control in TALOS (PO).** A page cannot run commands. The user would copy hundreds of them.

## Consequences

**Positive:** no key, no account, nothing leaves the computer. **Negative:** three more local addresses in the CSP; a question goes only to the server the user chose. Other programs also use port 8000: TALOS asks
it for its models when the user searches, nothing else. Small models use operations less reliably.
**Not tried:** any real model. Commands and ports are from the documentation of the projects (2026-12-25).

## Alternatives

- **The companion starts an AI client for each control:** nobody would see its permission prompts, which protect the systems (ADR-0104). Not pursued.
- **An address of one's own in the settings:** the CSP would have to allow every address.

## Tests
TEST-LOCAL-01 (servers, both interfaces, CSP), TEST-LOCAL-02 (page), TEST-AUTO-03 (Ollama), TEST-AUTO-E2E-01 (with a real server that forbids the page).
Mutation check (2026-12-25): 8 mutations; three survived and got tests.
