# ADR-0075: Starchart — Catalogs, Profiles and Mappings as a Night Sky

- **Status:** Approved — amended by ADR-0080
- **Date:** 2026-12-22
- **Deciders:** Product owner (ticket "starchart", answers Q3–Q6: theme, colours, first view, where a line ends; content on
  hover; controls without relationships optional; PNG export), engineering (marked)
- **Amends:** ADR-0071 §1 and ADR-0073 §4 (another place that uses mappings)
- **Decision IDs:** ADR-0075 (references ADR-0010, ADR-0020, ADR-0067, ADR-0071, ADR-0073, ADR-0074)

## Context

Tables show one relationship at a time. Nobody sees from them how a whole standard relates to Grundschutz++. The data is
large: Grundschutz++ has 1,014 controls, BSI's two mappings 1,550 relationships. The source documents of both mappings
(ISO 27001, IT-Grundschutz 2023) are not published where the mappings point.

## Decision

### 1. Where (PO)
`/starchart`, opened from the selected mappings of the list and from a mapping's Mappings tab. A picker with a search
chooses catalogs, profiles and mappings. The selection is in the address. At first it shows the documents the mappings
name; if one is missing, the catalog that has most of its controls.

### 2. What
A document is a galaxy, a control a star, a top-level group a star cluster (optional). Lines are the `related` and
`required` links within a document and the mapped controls between documents.
- **A line ends** in the document the mapping names, else in the first one shown that has the control (PO). Which control is
  meant follows ADR-0073 §1.
- **Controls without any relationship** are hidden at first and can be switched on (PO); the caption says how many of how
  many are shown. A document of the workspace without any relationship keeps its controls, or it would vanish *(engineering)*.
- **A document that is not in the workspace** is a dashed galaxy of the controls the mapping names *(engineering)*. If another
  document has its controls (Grundschutz++ for the Kernel), those without a counterpart are not repeated.
- **What cannot be drawn is counted** *(engineering)*: a mapped statement, a control that is gone from its
  document or found by its label only.
- A profile's controls are in the groups of their catalog *(engineering)*.

### 3. Layout *(engineering)*
Computed, not simulated: the same data gives the same picture, at once. Stars follow the golden angle; groups are packed
discs, without groups a galaxy has spiral arms. The document with the most relationships is in the middle.

### 4. Drawing
- **Canvas 2D, no library** *(engineering)*. SVG gets slow with thousands of elements; WebGL would add a dependency this size
  does not need.
- **It follows the theme** (PO): a night sky, or a bronze star atlas on marble.
- **Colours** (PO): related blue, required red, equal/equivalent green, subset bronze, superset purple, overlap amber and
  dashed. The colours are CSS tokens in `starchart.css`.
- **First view** (PO): mapping lines and clusters on, related, required and controls without relationships off.
- The chart is drawn only when the camera or content changes; a highlighted star is painted over the last picture. A device
  that needs over 14 ms per picture moves the last one while the camera moves and draws a sharp one when it rests.

### 5. Reading it
Pointing at a star shows the control's text (PO) and lights **all** its relationships, also of kinds that are switched off,
with light running from source to target. A click keeps it open; its relationships are then links. Search, keyboard and a
spoken name lead to every star without a pointer. `prefers-reduced-motion` turns movement off. Full screen for presentations.

### 6. PNG export (PO)
The current view, cut to the chart, 3,840 px wide, without the page around it. **Transparent** in the colours of the theme
(for light slides use the light one), or on **black** in the night colours, whatever the theme. An open star stays
highlighted.

## Consequences

**Positive:** one picture shows where a standard is covered and by what; it is readable in both themes and without new
dependencies.
**Negative:** the canvas itself is not accessible; text in panel and search stands in for it. Colours of the canvas are
read from CSS when the theme changes. With many large documents, names overlap until one zooms in.

## Tests
TEST-STAR-01 (data), TEST-STAR-02 (layout, speed), TEST-STAR-03 (drawing), TEST-STAR-04 (movement, input), TEST-STAR-05
(page), TEST-STAR-06 (E2E), TEST-SMOKE-E2E-01.
