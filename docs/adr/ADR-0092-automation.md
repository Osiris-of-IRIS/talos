# ADR-0092: Automation — AI Clients and Assessment Tools through a Local Companion

- **Status:** Approved — amended 2026-12-24 (§17, §18)
  — amended by ADR-0109 (§6: changes from a file a person filled in can be accepted at once)
  — amended by ADR-0106 (opens "Connect" first)
  — amended by ADR-0100 (answers of people as proposals) and ADR-0101 (`propose_poam` changes the POA&M a system has); companion 1.1.0: `propose_results` takes a `method` (ADR-0058 §2a);
  companion 1.2.0: `get_assessment_plan`, results that could not be checked, and the prompt `audit` (ADR-0104);
  more local servers than Ollama, three more addresses in the CSP (ADR-0105);
  chat beside the documents, API keys in memory, a confirmation before programs read, two more operations, companion 1.3.0; companion 1.4.0 with colours and keys to copy, a control without a description can get one (ADR-0116 §8, §9)
- **Date:** 2026-12-23
- **Deciders:** Product owner (Claude Code and Codex through a local companion, Ollama directly, no API keys stored; proposals only;
  sharing; "accept all" for tool results only; files as a second way; never delete; the systems), engineering (marked)
- **Amends:** ADR-0002 (a program beside the static app), ADR-0004 (a row for sharing and proposals), ADR-0011 (icon), ADR-0041 (a tab of
  the settings), ADR-0048 (a job for the companion), ADR-0072 (history of a document)
- **Decision IDs:** ADR-0092 (references ADR-0009, ADR-0040, ADR-0055, ADR-0057, ADR-0058, ADR-0059)

## Context

Users want AI clients and scanners to find, check and update what is in TALOS. TALOS is a web page: nobody can call it, and its data is
in the browser.

## Decision

1. **A companion passes calls on.** One file for Node without dependencies, offered by the app with its checksum. The tab connects to it
   and waits for work. Claude Code and Codex start it as an MCP server; tools call it by HTTP. It stores no documents.
2. **Both sides prove that they know the code, and nobody sends it** *(engineering)*: HMAC over a random number of each side and the port.
   Another program on the port, or one that passes on the proof of the real companion, gets nothing.
3. **Ollama without it:** the page asks Ollama and runs the operations itself.
4. **Sharing (PO):** programs read nothing at first. The user chooses SSPs, which come with asset, profile, plans, results and POA&Ms,
   or everything. An error does not say that there is more *(engineering)*. The page warns that Claude Code and Codex send what they
   read to their providers.
5. **One list of operations** (`tools/companion/operations.json`) for all. TALOS checks every argument against it. Six: `search`,
   `get_ssp_controls`, `propose_implementation`, `propose_results`, `propose_plan`, `propose_poam`. None deletes (PO).
6. **Programs propose, people decide (PO).** Before, after, reason and source are shown, as plain text. When the document has changed
   since, the proposal is outdated. **Changes of an SSP are accepted one by one; only results of a tool all at once (PO).**
7. **Results of a tool become an assessment of their own** *(engineering)*. What was assessed before stays.
8. **The document remembers** *(engineering)*: each accepted proposal is an entry in OSCAL's `metadata.revisions`, with who proposed it
   and why. The page of a document shows it.
9. **Files (PO):** `propose_results` as a file, for Safari and computers where the connection is not allowed.
10. **Stored in a row of its own** *(engineering)*, not in the settings: a settings file from elsewhere must not share documents.
    Proposals survive a reload; the last 200 decided ones are kept. The code is stored nowhere.
11. **CSP** *(engineering)*: two fixed addresses, `http://127.0.0.1:4747` and `http://localhost:11434`.
12. **Systems (PO):** Debian, Ubuntu, Windows 11, macOS. On Windows without WSL *(engineering)*: browser, Claude Code and Codex run there
    natively, and one network and one home folder are simpler than two. CI tests the companion on Debian 12 and 13, Ubuntu 22.04 and
    latest, Windows 11, Windows Server and macOS (Intel; Apple only when the companion has changed, ADR-0048), but not before a deploy.
13. **A tab of the settings (PO)**, with tabs of its own. The top bar leads there while a program is connected or a proposal waits.
14. **One file for all systems, steps for each (PO):** the page recognizes the system from what the browser says and shows its steps first;
    the others can be chosen. A phone is told that it needs a computer.
15. **The state of the companion is shown (PO):** installed, connected, up to date. A page cannot see which programs are installed, so
    "installed" means that it was connected in this browser before; that is remembered with its version. Then only the steps to start it
    are shown.
16. **The companion has a version of its own** *(engineering)*, in `tools/companion/release.json` with its checksum: it says it after the
    handshake, and TALOS compares it with the one it offers. With the version of TALOS every release would call it outdated. A test fails
    when the program changes and its version does not.
17. **What one needs to decide stands beside the proposal (PO, 2026-12-24):** what the control requires, as the profile of the SSP tailors it,
    and a preview of a new plan or POA&M. *(engineering)* Both load when they are opened. The preview is the document that accepting would
    store (`drafts.ts` for both). Each answer to a program names the place, as users ask the AI where its drafts are. Proposals are not
    edited (PO): accept and edit the document, or reject.
18. **Claude Code knows TALOS in every folder (PO, 2026-12-24):** the companion shows `claude mcp add --scope user`. Without a scope the entry
    counts only for the folder where it was run, mostly "Downloads". Companion 1.0.1 also says how to remove the old entry. What the AI
    may read on the computer is decided there, not here.

## Consequences

**Positive:** AI and scanners do the reading and typing; no key, no server, nothing changes unseen.
**Negative:** a program to start, and Node to install. Not in Safari. Name of a client is what it says itself.
**Tried by the PO (2026-12-24):** Claude. **Not tried:** Codex, a real Ollama, Firefox, WSL; on Windows and macOS the companion without a browser.

## Alternatives

- **API keys in TALOS, straight to the providers:** simplest to use, but keys in the browser. Excluded by the product owner; allowed in memory since ADR-0116.
- **Browser extension:** no permission for the local network, but one per browser, and a store to go through.

## Tests
TEST-AUTO-01 (companion: who may talk to it, calls, MCP, the file), TEST-AUTO-02 (operations, sharing, proposals), TEST-AUTO-03 (Ollama),
TEST-AUTO-04 (the tab answers only the real companion), TEST-AUTO-05 (page), TEST-AUTO-06 (system), TEST-AUTO-E2E-01.
