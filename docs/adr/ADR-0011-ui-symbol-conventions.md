# ADR-0011: Symbols — the Icons and Signs TALOS Uses

- **Status:** Approved
  — amended by ADR-0091 (kinds of assets)
  — amended by ADR-0092 (automation)
  — amended by ADR-0093 (help)
- **Date:** 2026-07-02, rewritten 2026-12-23 as the one ADR about symbols (PO)
- **Deciders:** Product owner (icon style "A", one ADR for all symbols), engineering (marked)
- **Decision IDs:** ADR-0011 (references ADR-0010, ADR-0012, ADR-0052, ADR-0074)

## Context

A compliance interface is dense; symbols make it learnable if each has one meaning. TALOS began with 61 emoji and characters,
which look different on every system. This ADR names every symbol we picked. Other ADRs that show an emoji describe the time before.

## Decision

### 1. Icons
Thin line icons, drawn with `<Icon name>`. The name says what it means in TALOS, not what it shows.

| Icon | Lucide | Stands for |
|---|---|---|
| `dashboard` | `gauge` | Management dashboard |
| `architecture` | `landmark` | Architecture |
| `automation` | `bot` | Automation |
| `library` | `library` | BSI library |
| `catalog` | `book-marked` | Catalog |
| `profile` | `sliders-horizontal` | Profile |
| `mapping` | `git-compare-arrows` | Mapping |
| `starchart` | `sparkles` | Star chart |
| `componentDefinition` | `puzzle` | Component-definition |
| `process` | `workflow` | Business processes |
| `assets` | `server` | Assets |
| `ssp` | `shield-check` | SSP |
| `group` | `folder-tree` | SSP groups |
| `plan` | `clipboard-list` | Assessment plan |
| `results` | `clipboard-check` | Assessment results |
| `poam` | `hammer` | POA&M |
| `risk` | `scale` | Risk register |
| `settings` | `settings` | Settings |
| `room` | `door-open` | Asset: place |
| `application` | `app-window` | Asset: application |
| `network` | `network` | Asset: network |
| `people` | `users` | Asset: people |
| `service` | `handshake` | Asset: service provider |
| `information` | `database` | Asset: data |
| `profileAssistant` | `list-checks` | Assistant: profile |
| `componentDefinitionAssistant` | `package-plus` | Assistant: component-definition |
| `bootstrap` | `layers` | Assistant: SSP bootstrap |
| `planAssistant` | `calendar-check` | Assistant: assessment plan |
| `add` | `plus` | Add, create |
| `edit` | `pencil` | Edit |
| `save` | `save` | Save |
| `delete` | `trash-2` | Delete for good |
| `close` | `x` | Close, or take out of a list |
| `confirm` | `check` | Confirm, done |
| `download` | `download` | Download |
| `upload` | `upload` | Upload |
| `search` | `search` | Search |
| `preview` | `eye` | Look at it without changing it |
| `link` | `link` | Link, reference |
| `reset` | `rotate-ccw` | Back to the default |
| `expand` | `maximize-2` | Show the whole text |
| `fullscreen` | `maximize` | Use the whole screen |
| `menu` | `menu` | Open the navigation |
| `collapse` | `panel-left-close` | Close the navigation |
| `panel` | `panel-right` | Open or close the panel on the right (ADR-0113) |
| `more` | `ellipsis` | More actions |
| `warning` | `triangle-alert` | Warning |
| `blocked` | `ban` | Not possible |
| `overdue` | `alarm-clock` | Overdue |
| `update` | `circle-arrow-up` | A newer version exists |
| `tip` | `lightbulb` | Tip |
| `help` | `circle-question-mark` | Frequently asked questions |
| `empty` | `folder-open` | Nothing here yet |
| `remarks` | `file-text` | Remarks |
| `file` | `file` | File |
| `attachment` | `paperclip` | Attached resource |
| `tag` | `tag` | Keyword, label |
| `language` | `globe` | Language |
| `role` | `user-cog` | Role |
| `person` | `user` | Person |
| `organization` | `building-2` | Organization |
| `email` | `mail` | Email |
| `light` | `sun` | Light theme |
| `dark` | `moon` | Dark theme |

### 2. Text signs
Plain characters that stand beside their word, never alone. They stay text *(PO)*.

| Sign | Stands for |
|---|---|
| ✓ ½ ⇄ ○ – ? | implementation status: implemented, partial, alternative, planned, not applicable, unspecified |
| ✓ ✗ | satisfied, not satisfied |
| ⊘ | withdrawn, or no longer a requirement |
| ← → ↔ ➜ | way back, way on, relationship, result |
| ▾ ▸ ▴ | open, closed, sorted |
| ⚠ | not compliant, only inside `<option>`, which cannot hold a picture |

### 3. Rules
- One symbol, one meaning; one meaning, one symbol. **No emoji.**
- **Colour:** the icon of a feature is bronze; any other has the colour of its text, so deleting is red and a warning amber (ADR-0010).
- **Words:** an icon is silent for screen readers. A button that is only an icon is an `<IconButton>`, whose name is spoken and
  shown as a tooltip.

### 4. Adding an icon
**Source of every icon is [Lucide](https://lucide.dev/icons)** (package `lucide-static`, ISC license, shipped as
`public/licenses/lucide.txt`). Do not draw one or take it from another set.
1. Is there one with this meaning above? Use it.
2. Pick one from Lucide; add it to `ICONS` in `tools/gen-icons.mjs` and to the table above.
3. `npm pack lucide-static`, unpack it, `node tools/gen-icons.mjs <folder>/package`.

*(engineering)* The script writes only the icons we use into `src/shared/icon/paths.ts`, one path each (52 are about 8 KB), so
there is no dependency (ADR-0074).

## Consequences

**Positive:** the same picture on every system; one place to look before picking a symbol.
**Negative:** a new icon needs a run of the script and a line here; the test reminds us.

## Tests
TEST-ICON-01: this table, the script and the drawings name the same icons, none is used twice, no emoji in what users see.
