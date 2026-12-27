# Threat Model: Programs that Read and Change TALOS

- **Status:** In force with v0.45.0 (ADR-0092, 2026-12-23); chat added with v0.72.0 (ADR-0116)
- **Scope:** AI clients (Claude Code, Codex), models on this computer and assessment tools. Method: STRIDE per boundary.

## What is worth protecting
SSPs, results and POA&Ms say where an organization is weak. Two things matter: **who reads them**, and **that nobody makes a system look
safer than it is**.

## The parts

```
Claude Code / Codex ─(stdio, MCP)─► companion mcp ─┐
Assessment tool ───────(HTTP + key)────────────────┼─► companion serve ◄─(HTTP + code)─ TALOS tab ─► proposals ─► user ─► documents
                                                   │      127.0.0.1                        │
                                                   ├── key file, only for the user         ├─(HTTP)─► local models, ports 11434, 1234, 9931, 8000
                                                   └─(HTTP)─► local models                 └─(HTTPS + key)─► Anthropic, OpenRouter, OpenAI
```

Boundaries: **A** web pages ↔ companion, **B** other programs on the computer ↔ companion, **C** AI client ↔ its provider,
**D** texts in documents ↔ AI, **E** proposal ↔ document, **F** TALOS ↔ local models, **H** TALOS ↔ providers.

## Threats

| # | Threat | What stops it | State |
| --- | --- | --- | --- |
| A1 | Any website calls the companion and reads SSPs | Exact `Origin` for the side of the tab, none allowed for the side of the tools; both need a secret; no CORS for others | Tested |
| A2 | DNS rebinding: a website's name leads to 127.0.0.1 | `Host` has to be this address | Tested |
| A3 | A form, which the browser does not ask about first | Only `application/json` | Tested |
| A4 | A script injected into TALOS uses the connection | CSP `script-src 'self'`, sanitized texts (ADR-0009). Code is kept in memory only, and only until connected | In place |
| B1 | Someone in the network calls it | Listens on 127.0.0.1 only | In place |
| B2 | Another user of this computer | Only the user can read the key file: mode `0600`, on Windows an access list without inherited rights. Root, system and administrators can read every file. Ten wrong keys lock it for a minute | Tested on each system |
| B3 | **Another program takes the port first and plays companion**: the tab would answer it | Handshake: it has to prove that it knows the code, for this port. The tab sends nothing before | Tested, also passing on the proof of the real one |
| B4 | A harmful program of the same user | Not preventable: it can read the browser's data as well | Accepted |
| C1 | **SSPs and weaknesses go to Anthropic or OpenAI** when Claude Code or Codex reads them | The user decides: a warning where one connects, nothing shared at first, and a choice by SSP. Programs are refused until the user let them in (ADR-0116 §4). Refusals do not say that there is more | Tested |
| D1 | A text in an imported document tells the AI what to do (prompt injection) | The AI can only propose; the companion says that texts are data. No operation deletes, sends or exports | Reduced |
| D2 | The same text makes Claude Code or Codex do harm **outside TALOS**, as they can run commands | Their own permission prompts; advice in the guide: do not switch these off | Accepted, documented |
| D3 | An audit harms the system it checks, or leaves its scope | The instruction says: only read, only what is in scope, by the rules of the plan. The permission prompts of the client; the page says to keep them on | Reduced |
| D4 | Passwords or keys get into the evidence | The instruction forbids it; the user sees the evidence before it is stored | Reduced |
| E1 | An AI or tool claims "implemented" though it is not | Nothing is written without the user; before and after, reason and source are shown | Tested |
| E1a | An AI reports "satisfied" for what it could not see | "Not checked" with a reason is an answer; a missing objective counts as not checked; planned and used methods stand beside the evidence | Tested; a false report stays possible |
| E2 | The user accepts 200 proposals without looking | "Accept all" only for results of a tool; changes of an SSP one by one | Tested; clicking without reading stays possible |
| E3 | A proposal overwrites what was changed meanwhile | It is compared with the document when accepted; if different it is outdated | Tested |
| E4 | Markup or a link in a proposal | Shown as plain text; stored texts go through the sanitizing renderer | Seen in the browser |
| E5 | Nobody knows later who changed what | Entry in the document's history: who proposed it (as it calls itself), why, when | Tested |
| E6 | Flooding | 1 MB per call, limits per list, 1,000 open proposals | Partly tested |
| E7 | A settings file from elsewhere shares documents | Sharing is not part of the settings file | In place |
| F1 | Another program answers as a local model | It sees what is asked about, but only if the user chooses it. A search asks for the list of models and nothing else. Same as B4 | Accepted |
| F2 | `OLLAMA_ORIGINS=*` opens Ollama to every website | The guide and the message name the one address of TALOS | In place |
| F3 | The companion is used to reach other addresses | The tab names one of four servers, never an address; only the connected tab; no key or origin is passed on | Tested |
| H1 | **Weaknesses go to a provider unnoticed**, for example after sharing for a local model | One confirmation for each provider before anything is sent, with what is shared; the panel always says where a question goes | Tested |
| H2 | The key is stolen | In memory only; not in stores, logs, messages, exports. A script in TALOS could read it (A4) | Tested |
| H3 | A model of Ollama that looks local runs in its cloud | Recognized by `remote_host` or "cloud" in its name; needs the confirmation | Tested |
| H4 | A text in a document makes the model send data away | It has no operation for that, and links it writes are not clickable. What it reads goes to its own provider only | In place |
| G1 | A released page may talk to local programs and to providers, which it could not before | `connect-src` gets eight fixed addresses, not all ports or hosts | In place |
| G2 | A manipulated companion is installed | One readable file without dependencies, from the address of TALOS, with its checksum on the page | Reduced: who controls the site controls both |

## What browsers allow (measured or from MDN's data, 2026-12)

| Browser | https page → program on this computer |
| --- | --- |
| Chrome, Edge ≥ 142 | Asks the user once. **Measured** with Chromium 159: without permission refused, with permission everything works |
| Firefox | http to 127.0.0.1 allowed since 55; asks since 153. Not measured |
| Safari | **Not possible**: refuses http from an https page, also to this computer |

A company can switch the permission off for all its computers. Then only files are left.

## Not covered
Several users, a companion on another computer, push to a server: TALOS has no accounts (security.md, Non-goals).
