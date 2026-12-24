# ADR-0091: The Architecture View — the Organization as a Drawing

- **Status:** Approved
- **Date:** 2026-12-23
- **Deciders:** Product owner (what it is for; relations by import and a small editor; older environment files need not load),
  engineering (marked)
- **Amends:** ADR-0011 (icons), ADR-0026, ADR-0031 (relations of assets), ADR-0042 (example), ADR-0081 (navigation)
- **Decision IDs:** ADR-0091 (references ADR-0020, ADR-0037, ADR-0076)

## Context

TALOS knows rooms, systems, applications, networks, staff and data as assets, but only as a list. How they belong together, and how
secure the whole is, could not be seen. Assets had no relations, only a location as text.

## Decision

### 1. Relations are fields of the asset *(engineering)*
`locatedIn`, `runsOn`, `connectedTo` and `usedBy` hold asset ids, comma-separated like the information types; in CSV `located-in`,
`runs-on`, `connected-to`, `used-by`. No new store, and the files of assets and environments carry them. A connection goes both ways
and is said at one end. A provider can be a place: what he hosts is "located in" him. Unknown ids are reported on import.

### 2. The drawing *(engineering)*
- **Buildings are temples**, rooms stand in them, systems in rooms, virtual systems and applications on what they run on. An
  application on several systems stands on each. What has no place (staff, networks, providers, the cloud) stands above, by kind.
- What an asset is comes from the root of its BSI target-object category. The roots are bundled; no network is needed.
- A list without relations is drawn by the text of the location. Nothing is ever left out, not even two that name each other.
- **Ordinary elements, no canvas:** it can be read aloud, tabbed through and wrapped on a phone. Only the lines of the network are SVG.

### 3. The state (PO: from SSPs and assessments)
Three views: implemented, assessed, open items. The numbers are those of the dashboard ring (ADR-0076). An SSP belongs to an asset by
the `asset-id` of its inventory item. A place sums up what is in it and says how many of its assets have an SSP.

### 4. Exploring
- A chosen asset shows facts, state and relations, each a way to the next asset. It is in the address.
- **What depends on it** lights up: what is in it or runs on it, all the way up, and who uses that. This is the question of the
  protection need: if it fails, what fails with it?
- **"Where is this data?"** lights every asset with an information type.
- The panel edits the relations.

### 5. The example
Its relations follow BSI's description of the organization where it names them (rooms, virtual servers and their hosts, who uses
which application, data base servers). Connections between network components, the devices of each department and the providers'
services are plausible additions.

## Consequences

**Positive:** weak spots are seen where they are, and what they put at risk; no new dependency.
**Negative:** relations have to be maintained. With many buildings the page is long; search and the panel lead through it. Lines
cross names where many systems share a switch, so they can be switched off.

**Not done, suggested:** the drawing as PNG; departments as groups of staff; relations in the inventory items of SSPs.

## Tests
TEST-ARCH-01 (tree, dependents, state, editing, example, speed), TEST-ARCH-02 (page), TEST-ARCH-E2E-01.
