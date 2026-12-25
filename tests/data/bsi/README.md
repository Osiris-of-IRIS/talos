# BSI upstream snapshots (golden data)

Verbatim copies of files from the BSI Stand-der-Technik-Bibliothek
(https://github.com/BSI-Bund/Stand-der-Technik-Bibliothek), licensed **CC-BY-SA-4.0**
(© Bundesamt für Sicherheit in der Informationstechnik).

| File | Upstream path | Commit |
|------|---------------|--------|
| `target_object_categories.csv` | `documentation/namespaces/target_object_categories.csv` | `685defc` (2026-12-08; unchanged since `c3f3785`, 2026-10-30) |
| `grundschutz-plusplus-excerpt.json` | excerpt of `control_layer/Grundschutz++/Grundschutz++-resolved_catalog.json` (catalog version 2026-12-04) | `685defc` (2026-12-08) |
| `kernel-labelled-excerpt.json` | excerpt of the "BSI Stand der Technik Kernel" catalog in the new id form (`_{uuid}` ids, positional `label`, `language` prop), sample handed to the PO by BSI, last-modified 2026-12-10 | — (not yet on `main`) |
| `grundschutz-plusplus-community-institute-excerpt.json` | excerpt of `control_layer/Grundschutz++/Grundschutz++-resolved_catalog.json` (catalog version 2026-12-18) | `main`, fetched 2026-12-21 |
| `grundschutz-plusplus-people-excerpt.json` | excerpt of `control_layer/Grundschutz++/Grundschutz++-resolved_catalog.json` (catalog version 2026-12-18) | `main`, fetched 2026-12-24 |
| `iso27001-mapping-excerpt.json` | excerpt (8 of 96 maps, verbatim, title marked) of `control_layer/Mappings/ISO-27001-zu-GSpp/ISO27001-AnnexA-to-GS++-mapping_collection.json` (version 1.0.1-qa); used by TEST-MAP-01/03 | `main`, fetched 2026-12-22 |
| `passwortrichtlinie-component_definition.json` | `implementation_layer/Passwortrichtlinie/Passwortrichtlinie-component_definition.json` (version 1.0.2, OSCAL 1.1.2) | `main`, fetched 2026-12-21 |

Used offline by TEST-TOC-05 to check that the golden community-institute asset mappings
(`tests/data/golden/community-institute/mappings.csv`) only reference target-object categories that exist
upstream, and that each mapping is semantically plausible under the current BSI definitions
(ADR-0039).

`grundschutz-plusplus-excerpt.json` holds 16 controls copied verbatim (nested sub-controls removed,
group id/title kept, metadata title marked as excerpt) from the Grundschutz++ user catalog: two per
category Interne Netzsegmente, Netze, Externe Netzanschlüsse, Mitarbeitende, Nutzende, IT-Systeme,
Mobile Endgeräte, plus two untagged ISMS controls. TEST-BOOTSTRAP-04 runs BSI-style generation
over the shipped example asset workspace with it, offline (ADR-0042).

`kernel-labelled-excerpt.json` holds 2 controls copied verbatim (one group, metadata props kept, title marked as
excerpt). TEST-CTRL-03/04 use it for the label display (ADR-0016 amendment 2026-12-12).

`grundschutz-plusplus-community-institute-excerpt.json` holds the 105 controls the Community Institute Auckland example documents use
(controls verbatim, sub-controls listed next to their parent, title marked as excerpt);
`tools/gen-community-institute-example.mjs` reads it and the Passwortrichtlinie (ADR-0063).

`grundschutz-plusplus-people-excerpt.json` holds the 42 controls of the same catalog (version 2026-12-18) with a parameter that names people, and four without
one, as a flat list per practice and without their guidance. `peopleParams.test.ts` checks the rule of ADR-0099 §3 against them: count them again when the catalog changes.

TALOS itself always fetches the live files from `main` (PO decision Q1); refresh these
snapshots together with `src/data/library-index.json` (`node tools/gen-library-index.mjs`).
