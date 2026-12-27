# ADR-0116: Asking a Model Beside the Documents

- **Status:** Approved — §8 and §9 added 2026-12-27 (v0.73.0, feedback of the product owner)
- **Date:** 2026-12-27
- **Deciders:** Product owner (I1; API keys in memory only; providers and answers Q1–Q6 "as recommended"; local models through the companion too; users confirm once before
  a cloud model is connected, "be it through companion or API"), engineering (marked)
- **Amends:** ADR-0092 (§3, §4, §11; companion 1.3.0; API keys were excluded), ADR-0105 (the conversation leaves the settings; models through the companion), ADR-0113 (a second view of
  the panel)
- **Decision IDs:** ADR-0116 (references ADR-0074, ADR-0095, ADR-0110)

## Context

Whoever wanted to ask an AI about a document had to go to the settings and use a local model there, or leave TALOS for Claude Code or Codex. A model did not know which document was open,
and most local servers refuse web pages until somebody changes a setting.

## Decision

1. **Where:** the panel beside documents and lists has "Overview" and "Ask". One conversation for all pages, in memory: a reload ends it. The settings only connect models. The model learns which
   document is open if it may read it; otherwise one button shares its SSP. When the user goes elsewhere, it learns that the document is no longer open.
2. **One conversation, four interfaces** *(engineering)*: Ollama, OpenAI's older one (LM Studio, llama.cpp, vLLM, OpenRouter), OpenAI's newer one (OpenAI itself: it can be told to store nothing), Anthropic. The
   operations and checks are those of ADR-0092. Answers are shown as they come. Messages go back to a model exactly as they came: the providers check it. A failed or stopped question leaves no trace in
   the conversation and comes back into the field; what was proposed before that is kept and said. No SDK: Anthropic's has 105 KB (gzip), for one of three providers.
3. **Models on this computer, also through the companion (PO).** When it is connected, TALOS finds and asks them through it: servers answer programs, so `OLLAMA_ORIGINS` and "Enable CORS" are not needed. The tab names one of four
   servers, never an address, so the companion is no proxy. Only the connected tab may ask. Without it the page asks itself, as before.
4. **One confirmation before anything goes to a cloud (PO).** For each provider, for a model Ollama runs in its cloud, and for programs through the companion (Claude Code, Codex, tools). The dialog names who gets what, what is shared
   now, and what the provider keeps. Before that nothing is sent, not even the key. *(engineering)* It holds until the page is reloaded, as key and code do. Who connects the companion for local models only can leave the programs out:
   their calls are refused until they are let in.
5. **Two more operations to read (PO):** `get_assessment_results` and `get_poam`. They name roles, no people; risks of the register are left out, as they tell about processes (ADR-0110), and only their number is said. Free text can still name
   somebody. All that read give 20 entries at once unless asked for more: a local model forgets what is beyond its context.
6. **Keys (PO):** in memory, in no store, log, message or export. Three more addresses in the CSP.
7. *(engineering)* OpenRouter may only choose companies that do not collect the texts. OpenAI is asked to store nothing. When a recent Claude model declines, Anthropic passes the question on to the model it recommends: questions about security are
   declined by mistake now and then. Opus 5.6 is chosen first (PO).

8. **A proposal exists or it is said that there is none** (added in v0.73.0). A local model announced a proposal the page did not have. *(engineering)* The operation told programs "let the user check each proposal" even when none had been made. Now it says that
   there is none, and why. It also takes what small models get slightly wrong: a label with the title behind it, a document by its title, another name for the only component. A control nobody described yet can get a description, for the
   system itself (before, only people could do that, ADR-0100 §3). If an answer speaks of a proposal and none came about, the chat says so.
9. **Room for the conversation (PO)** (v0.73.0): only the conversation scrolls. Whether the model may read the document is one short line at the bottom, with more on hover. It leads to what is shared, and beside it is the way to the
   proposals with their number. The companion (1.4.0) shows code and commands in colours, copies them with one key, and says in words what happens; without a terminal it writes JSON as before.

## Consequences

**Positive:** ask where one works; no setting for local models; nobody sends weaknesses to a provider unknowingly.
**Negative:** a script injected into TALOS could now send data to three more hosts; `script-src 'self'` and plain text for what a model writes stand against it. Long questions cost money; TALOS shows tokens, not prices.
**Tried (2026-12-27):** Ollama with Qwen3 1.7B through the companion, in Chromium: finds, reads, answers. A model of this size is not good enough: it answered one question about open actions rightly and
another one wrongly (which operation it had used was not recorded). **Not tried:** a real key of any provider, other local servers, the Mac of the product owner.

## Alternatives

- **Sign-in to OpenRouter instead of a key:** leaves the page, which loses what is not saved and the connection. Later.
- **Chat with a Claude or ChatGPT subscription:** terms not clear; Claude Code and Codex reach TALOS through the companion.
- **An address of one's own through the companion:** then any page with the code could reach any address. The ports can be set when it is started.

## Tests
TEST-CHAT-01 (interfaces), TEST-CHAT-02 (confirmation, key, models), TEST-CHAT-03 (settings), TEST-CHAT-04 (panel), TEST-AUTO-01 (companion), TEST-AUTO-02 (operations), TEST-CHAT-E2E-01. Mutation check (2026-12-27): 8 mutations, all caught.
