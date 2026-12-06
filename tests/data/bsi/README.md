# BSI upstream snapshots (golden data)

Verbatim copies of files from the BSI Stand-der-Technik-Bibliothek
(https://github.com/BSI-Bund/Stand-der-Technik-Bibliothek), licensed **CC-BY-SA-4.0**
(© Bundesamt für Sicherheit in der Informationstechnik).

| File | Upstream path | Commit |
|------|---------------|--------|
| `target_object_categories.csv` | `documentation/namespaces/target_object_categories.csv` | `c3f37859fdf302394de39e89252eb3e72a45953c` (2026-10-30) |
| `grundschutz-plusplus-excerpt.json` | excerpt of `control_layer/Grundschutz++/Grundschutz++-resolved_catalog.json` | `c3f37859fdf302394de39e89252eb3e72a45953c` |

Used offline by TEST-TOC-05 to check that the golden recplast asset mappings
(`tests/data/golden/recplast/mappings.csv`) only reference target-object categories that exist
upstream, and that each mapping is semantically plausible under the current BSI definitions
(ADR-0039).

`grundschutz-plusplus-excerpt.json` holds 16 controls copied verbatim (nested sub-controls removed,
group id/title kept, metadata title marked as excerpt) from the Grundschutz++ user catalog: two per
category Interne Netzsegmente, Netze, Externe Netzanschlüsse, Mitarbeitende, Nutzende, IT-Systeme,
Mobile Endgeräte, plus two untagged ISMS controls. TEST-BOOTSTRAP-04 runs BSI-style generation
over the shipped example asset workspace with it, offline (ADR-0042).

TALOS itself always fetches the live files from `main` (PO decision Q1); refresh these
snapshots together with `src/data/library-index.json` (`node tools/gen-library-index.mjs`).
