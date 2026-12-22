# ADR-0080: Star Clusters on the Catalog Page, and the Colours of BSI's Practices

- **Status:** Approved
- **Date:** 2026-12-22
- **Deciders:** Product owner (ticket "Beautification 4", answers Q1–Q6, colours of the practices), engineering (marked)
- **Amends:** ADR-0010 (four colours), ADR-0039 (one more namespace file in the index), ADR-0047 §5 (Groups tab), ADR-0075 §1/§4 (entry
  points, first view, colours of clusters)
- **Decision IDs:** ADR-0080 (references ADR-0055, ADR-0070, ADR-0074)

## Context

The groups of a catalog were identical boxes. "0 controls, 12 subgroups" stood where 35 controls were, as only direct ones counted.
The starchart could show catalogs and profiles, but nothing led there.

## Decision

1. **A star cluster per group and subgroup (PO):** one star per control, enhancements included, hollow if withdrawn. All clusters of a
   catalog have one scale, so their areas can be compared. The text says how many controls there are at every depth. *(engineering)* A
   still SVG with one path per kind of star, in the sunflower pattern of the starchart (`src/shared/starCluster.ts`).
2. **Practices have the colour of their type (PO):** methodology blue, technical green, organizational orange, risk red, on the catalog
   page and *(engineering)* in the starchart, where the same group must not look different. The type is `Schwerpunkt` in BSI's
   `practices.csv`; subgroups have the colour of their practice; the catalog page also says it in words. Other groups stay bronze, in
   the starchart one of its four tints.
   - **Shades:** BSI-Standard 300-1 (v1.0), figure 2: the inner ring in the light theme (#304c6f, #255e25, #cc6619), light shades of the
     outer ring in the dark one (#98b8f3, #65cc65, #f58d33). That figure has **no red**: it shows risk management as a blue part of
     methodology. The reds (#b42318, #ff6b6b) are TALOS's.
   - *(engineering)* The list is written into the library index when it is generated, by uuid: it works offline and nothing
     changes colour while loading. In the light starchart the stars themselves have the colour, in the dark one their glow. A practice BSI adds later has no colour until the index is generated again.
3. **"Show in the starchart" on catalog and profile pages (PO),** not where no control is found. Opened for documents without a mapping,
   the chart shows all controls with their `related` and `required` lines.
4. **The way back (PO)** leads to the page one came from, kept in the history entry, else to the mappings.

## Consequences

**Positive:** size and kind of a group are seen at once, and mean the same on both pages. **Negative:** blue and red are also
the colours of `related` and `required` lines in the starchart; a line and a glow differ in shape only.

## Tests
TEST-CATSTAR-01 (practices), TEST-CATSTAR-02 (stars, speed), TEST-CATSTAR-03 (page), TEST-CATSTAR-04 (E2E), TEST-STAR-03 (colour of a
cluster), TEST-STAR-05 (first view, way back).
