# ADR-0092: Automation — AI Clients and Assessment Tools through a Local Companion

- **Status:** Proposed (prototype; the product owner decides before it is built)
- **Date:** 2026-12-23
- **Deciders:** Product owner (Claude Code and Codex through a local companion, Ollama directly, no API keys stored; proposals only;
  one format for tools), engineering (the rest)
- **Would amend:** ADR-0002 (a program beside the static app), ADR-0041 (settings), security.md (egress, CSP)
- **Decision IDs:** ADR-0092 (references ADR-0009, ADR-0055, ADR-0058, ADR-0072)

## Context

Users want AI clients and scanners to find, check and update what is in TALOS. TALOS is a web page: nobody can call it, and its data is
in the browser.

## Proposal

1. **A companion passes calls on.** One file for Node without dependencies. The tab connects to it and waits for work. Claude Code and
   Codex start it as an MCP server; tools call it by HTTP. It stores no documents.
2. **Ollama without it:** the page asks Ollama and runs the operations itself.
3. **One list of operations** (`tools/companion/operations.json`) for all: `search`, `get_ssp_controls`, `propose_implementation`,
   `propose_results`. TALOS checks every argument against it.
4. **Programs propose, people decide.** A proposal shows before, after, reason and source. When the document has changed since, the
   proposal is outdated.
5. **Results of a tool become an assessment of their own.** What was assessed before stays.
6. **The format for tools** is the input of `propose_results`: plan, tool, and per control `control`, `state`, `evidence`, `date`.
7. **Threats:** `docs/automation_threat_model.md`. Its open rows B3, C1, E2, E5 and G2 have to be closed for a release.

8. **Systems (PO):** Debian, Ubuntu, Windows 11, macOS. On Windows without WSL *(engineering)*: browser, Claude Code and Codex run there
   natively, and one network and one home folder are simpler than two. Who has Claude Code or Codex inside WSL starts the companion there
   too. It needs Node 20.19 or newer. CI tests it on Debian 12 and 13, Ubuntu 22.04 and latest, Windows 11, Windows Server and macOS
   (Apple and Intel), but not before a deploy.

## The prototype

Only in development builds, at `#/automation`; the release build has neither the page nor the wider CSP.

```bash
npm run dev
node tools/companion/talos-companion.mjs serve --origin http://localhost:5173
claude mcp add talos -- node "$PWD/tools/companion/talos-companion.mjs" mcp
codex mcp add talos -- node "$PWD/tools/companion/talos-companion.mjs" mcp
```

A tool, with port and key from `~/.talos/companion.json`:

```bash
curl http://127.0.0.1:4747/operations/propose_results -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' \
  -d '{"plan":"S001","tool":"openscap 1.4","results":[{"control":"ARCH.2.1","state":"satisfied","evidence":"Port 445 is closed"}]}'
```

**Tried:** Claude Code connects (its own health check); calls as an MCP server up to an accepted proposal, from an https page that
Chromium treats as public. **Not tried:** a conversation with a real model, Codex, a real Ollama (a stand-in was used), Firefox, WSL. On Windows and macOS the
companion is tested, not together with a browser there.

## Alternatives

- **API keys in TALOS, straight to the providers:** simplest to use, but keys in the browser. Excluded by the product owner.
- **Files only** (export, let the tool work, import): works everywhere, also in Safari, but no conversation. Suggested as a second way for
  tool results.
- **Browser extension:** no permission for the local network, but one per browser, and a store to go through.

## Tests
TEST-AUTO-01 (companion: who may talk to it, calls, MCP), TEST-AUTO-02 (operations and proposals), TEST-AUTO-03 (Ollama).
