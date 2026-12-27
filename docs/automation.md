# Connecting Programs to TALOS

Decision IDs: ADR-0092, ADR-0116. For people who want to connect an AI client or an assessment tool. Threats: `docs/automation_threat_model.md`.

Programs **read what you share and propose changes**. You accept or reject them in the settings of TALOS, tab "Automation".

## Results as a file
Works in every browser. Settings → "Automation" → "Assessment tools" → choose the file:

```json
{
  "plan": "S001",
  "tool": "OpenSCAP 1.4",
  "results": [
    { "control": "ARCH.2.1", "state": "not-satisfied", "evidence": "Port 445 is open", "date": "2027-01-05" }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `plan` | Uuid of the assessment plan, or id of the asset whose SSP it assesses |
| `tool` | Name and version of the tool; becomes part of the title of the results |
| `control` | Label or id of the control |
| `state` | `satisfied`, `not-satisfied` or `not-checked` |
| `evidence` | What was found, as text; for `not-checked` the reason |
| `objective` | Optional: id of the objective in the plan. Then report all objectives of the control |
| `date` | Optional, `YYYY-MM-DD`; today if missing. A day in the future or one that does not exist is refused |

At most 500 results and 5 MB for each file. All results of one file become one new assessment. A control may come several times, for
example once per rule: it is satisfied only if all of them are and none is missing, and all evidence is kept. So keep the rules of a control in one file.

## The companion
A web page cannot be called, so a small program on your computer passes calls on to the open tab. It needs Node.js 20.19 or newer and
runs on Windows 11 (no WSL needed), macOS, Debian and Ubuntu.

1. In TALOS under Settings → "Automation" → "Connect", download `talos-companion.mjs`.
2. Start it, and leave the window open:
```bash
node talos-companion.mjs serve
```
3. The first time, run the command it shows for Claude Code or Codex. They then find TALOS in every folder. Leave the file where it is.
4. Enter the code it shows in TALOS; the key `c` copies it, `1` and `2` copy the commands. TALOS asks whether programs such as Claude Code may read your documents, or whether you only want to use models on this computer.
   Chrome and Edge ask once whether TALOS may reach programs on your computer.
5. Under "Sharing", choose what programs may read. At first it is nothing.

The same page shows whether the companion is installed, connected and up to date. To update, replace the old file and start it again.

**Claude Code finds TALOS in one folder only?** Version 1.0.0 showed a command without `--scope user`. Run the new command, and in the old
folder:
```bash
claude mcp remove --scope local talos
```

## Audit a system with an AI
Claude Code or Codex works through an assessment plan: it checks each control on your system and proposes the results (ADR-0104).

1. Connect the companion and share the SSP of the system.
2. Write what is allowed into the plan, tab "Terms", for example "only outside business hours". The AI reads these rules.
3. Open the plan → "Audit automatically". In Claude Code enter the command shown there, `/mcp__talos__audit <plan>`; for Codex copy the instruction.
4. Read each command before you allow it. The AI is told to only read, but TALOS cannot enforce it.
5. Check the proposals. "Could not be checked" comes with a reason; these controls stay "not assessed" and are for you.

The program has to reach the system: start it there, or where you can reach it from. A user with rights to read only is safest.

## Checking proposals
Settings → "Automation" → "Proposals"; the number in the top bar leads there. Each proposal shows the change, the reason and the source, "What
is required" the text of the control, and "Preview" what a new plan or POA&M will contain. Nothing is in a document before you accept it.

**Browsers:** Chrome, Edge and Firefox. Safari does not allow the connection; use files there. A company can forbid it for all its
computers.

**WSL:** whoever has Claude Code or Codex inside WSL starts the companion there too. Not tested.

**Keep the permission prompts** of Claude Code and Codex on. Texts in documents come from many authors, and one could try to give the AI
instructions. In TALOS it can only propose; on your computer these prompts are what protects you.

## Tools over HTTP
Port and key are in `companion.json` in the folder `.talos` of your home folder. The key changes with each start.

```bash
KEY=$(node -p "require(require('os').homedir() + '/.talos/companion.json').key")
curl http://127.0.0.1:4747/operations/propose_results -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' -H 'X-TALOS-Client: my scanner 1.0' -d @results.json
```

`GET /operations` lists all operations with their JSON schema (source: `tools/companion/operations.json`):

| Operation | |
| --- | --- |
| `search` | Documents and assets by words |
| `get_ssp_controls` | Controls of an SSP: what is required, status, description |
| `get_assessment_results` | Results: state, evidence, date and methods of each control |
| `get_poam` | Actions of a POA&M: state, due date, responsible role; no people, no risks of the register |
| `get_assessment_plan` | A plan to work through: rules, scope, objectives, methods, claims of the SSP; `open` for what is left |
| `propose_implementation` | Status or description of controls |
| `propose_results` | Results for a plan, in the format above; `method` says how: `EXAMINE`, `INTERVIEW` or `TEST`; `assessment` continues an earlier call |
| `propose_plan` | An assessment plan for an SSP |
| `propose_poam` | Actions for the controls that failed: a new POA&M, or changes of the one the system has |

Operations that read give 20 entries at once; `more` says that there are others, `offset` gets them.

An answer is `{ "result": … }` or `{ "error": "…" }`: 401 wrong key, 422 TALOS refused it and says why, 429 too many wrong keys,
503 no TALOS connected, 504 no answer.

## Ask a model about your documents
Connect a model, open a document or a list, and choose "Ask" in the panel on the right. The model reads only what you share, and can only propose changes (ADR-0116).

### Models on this computer
Nothing leaves your computer. Ollama also offers models that run in its cloud: TALOS asks before you use one (ADR-0105).

**With the companion** (recommended): start one of the programs below, connect the companion, and its models are there. Nothing has to be set.

**Without it:** Settings → "Automation" → "Connect" → "Find models". The program has to allow the page:

| Program | Port | What it needs without the companion |
| --- | --- | --- |
| Ollama | 11434 | `OLLAMA_ORIGINS`, see below |
| LM Studio | 1234 | "Enable CORS" in the settings of its server, or `lms server start --cors` |
| llama.cpp | 9931 | nothing; older versions: `llama-server --port 9931` |
| vLLM | 8000 | nothing |

vLLM always needs `--enable-auto-tool-choice` and a `--tool-call-parser` for the model. Another port works through the companion only, for example:

```bash
node talos-companion.mjs serve --llamacpp 8080
```

Allow Ollama the address of TALOS, not `*`, which would open it to every website:

```bash
OLLAMA_ORIGINS=https://osiris-of-iris.github.io ollama serve
```

The model has to be able to use tools. Safari does not allow the connection to programs on your computer. Small models mix things up: with 1.7 billion parameters one of three answers in our trial was wrong. Take a larger one, and check what it says.

### Models of a provider
Anthropic, OpenRouter or OpenAI, with a key of yours. TALOS asks once before it sends anything, and forgets the key when you reload the page. The provider charges you; TALOS shows how many tokens were used.

**Audit a system:** the model needs a program that can run commands. Ollama sets it up; add TALOS to it once, as the companion says:

```bash
ollama launch claude
```

```bash
ollama launch codex
```

Then go on as in "Audit a system with an AI". Use a context of at least 64,000 tokens (`OLLAMA_CONTEXT_LENGTH=64000`), and read each piece of evidence: small models check less reliably.
With LM Studio: `codex --oss --local-provider lmstudio`.
