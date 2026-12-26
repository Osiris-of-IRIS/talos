# ADR-0056: Information Types of Bootstrapped SSPs — Own, by Location, Default; ISMS Gets All

- **Status:** Approved
  — amended by ADR-0108 (one SSP for all information; same uuid everywhere)
- **Date:** 2026-12-20
- **Deciders:** Product owner (2026-12-20, preparation of ticket #11, Q2), engineering (mechanics, marked)
- **Decided by:** product owner (§1 rules, §3 example data), engineering (everything marked)
- **Amends:** ADR-0026 §2 (the asset list's `information-types` cell is a comma-separated list)
- **Decision IDs:** ADR-0056 (references ADR-0026, ADR-0031, ADR-0040, ADR-0042, ADR-0053)

## Context

OSCAL requires at least one information type per SSP (`system-information/information-types`), and
only a compliant SSP may be used as the input of a later step (ADR-0040 §6) — from ticket #11 on, of
an assessment plan. The BSI-style ISMS-wide SSP had no information type at all, and 19 of the 97
assets of the shipped Community Institute Auckland example (all rooms, buildings and service providers) had none, so
their SSPs could never be assessed.

## Decision

### 1. Where an SSP's information types come from (PO)
For every asset, in this order (`src/features/bootstrap/informationTypes.ts`, pure):
1. its own `information-types` cell, read as a **comma-separated list** (one OSCAL information type
   per entry; title and description are the name, as before);
2. else every information type of the assets **at the same physical location** — a room holds the
   information of the systems in it (BSI's *Maximumprinzip*, as in the Community Institute Auckland description).
   *(engineering)* Locations compare case-insensitively, ignoring commas and repeated spaces; only
   assets with their own types count, so the rule never chains;
3. else the **default** the user enters in the Bootstrap Assistant (comma-separated, per run, not a
   setting);
4. else none: one warning names every such asset that got an SSP; its SSP stays non-compliant until
   a human adds one.

The **ISMS-wide SSP** (BSI-style) gets the union of the information types of every asset in scope
(the whole ISMS holds all of them). *(engineering)* Unions are sorted (German collation), so re-runs
produce the same order. All three methodologies apply the rules; Single System looks at the whole
asset list for rule 2. A re-run (ADR-0053) rewrites `system-characteristics` as before, so it also
refreshes the information types.

### 2. Not inferred (PO)
Nothing is guessed from names or descriptions in the app: a service provider has no location and
no link to the assets it serves, so it needs its own types or the default.

### 3. Example data (PO)
The 19 example entries are filled by hand, using only the information types the example's systems
already have: server and technical rooms get what the systems located there hold; offices what their
staff work with (office documents, e-mail, print jobs and their department's data); the archive what
is archived; the production hall production data and control; buildings everything used at their
site; service providers what their job touches (website hosting → web content, Telfcom → telephony,
fax and voice, VPN Ware → network traffic, MDM → device management and identities, Indust →
production data and control); the cleaning company, which enters both buildings, what they hold.
`src/data/examples/community-institute-asset-workspace.json` and the golden `tests/data/golden/community-institute/assets.csv`
change together (TEST-ASSET-05 compares them field by field).

## Consequences

**Positive:** every SSP bootstrapped from the example is assessable; a room's SSP shows what is at
stake in it; uploads get the same rules.
**Negative:** a value that contained a comma would now split into two types (none of the example's
does). Buildings and the cleaning company list many types — correct under the Maximumprinzip, but long.

## Tests
TEST-BOOTSTRAP-12 (rules, generators, example: no SSP without information types, assistant default),
TEST-ASSET-05 (every example asset has types from the shared vocabulary).
