# ADR-0109: The Implementation as an Excel File, and Back

- **Status:** Approved
- **Date:** 2026-12-26
- **Deciders:** Product owner (plan of I2, Q1–Q7 "as recommended"), engineering (marked)
- **Amends:** ADR-0092 §6 (what can be accepted at once), ADR-0100 (a second way to ask people)
- **Decision IDs:** ADR-0109 (references ADR-0002, ADR-0044, ADR-0055, ADR-0072, ADR-0078, ADR-0097, ADR-0098)

## Context

Admins and departments know how a control is implemented, but do not use TALOS. ADR-0100 reaches people who are in the list and have a task, and they answer in TALOS. Most would rather
fill in a spreadsheet.

## Decision

1. **A small module of our own (PO)**, `src/data/xlsxWrite.ts` and `xlsxRead.ts`, on `fflate`, which TALOS has already. `write-excel-file` and `read-excel-file` can neither lock cells nor offer a list of words by themselves and
   now install about 50 packages, many for servers; `xlsx` and `exceljs` on npm are not maintained.
2. **One sheet, a row per component of a control (PO)**, or at "this system" where nothing is described. Status, description and reason can be changed; system, control, what is required and component are
   locked, without a password. *(engineering)* Hidden columns hold the ids and a fingerprint of each field; a hidden sheet holds the words for the status, so a file can be read in either language. What is described statement by
   statement, or is too long for Excel, can only be read. A second sheet explains.
3. **From an SSP what its filter shows; from the list all that applies, of several SSPs (PO).** Before saving, TALOS says that the file is not encrypted and names weaknesses.
4. **Compared field by field** *(engineering)*: what the file says, what it was saved with, and what TALOS has. Only what the person changed is taken. Has TALOS another text in the same field by now, it is a conflict; both
   texts are shown.
5. **An emptied cell changes nothing (PO)**, and TALOS says in how many rows. *(engineering)* Rows may be sorted or missing. Rows that are new, unknown, there twice, locked, with a formula, an unknown status or a reason without status are
   named and left out; the others are taken. A file with no system of this workspace is refused as a whole. If more than 1000 proposals would be open, nothing is.
6. **Changes are proposals; those of a file without a conflict can be accepted at once (PO)**, as a person wrote them. What a program proposes is still accepted one by one. *(engineering)* They are one new version of the SSP, not one each.
7. **Who filled it in, the user says (PO)**; else the file name. It is in the history of the document and proves nothing.
8. **Files are not trusted** *(engineering)*:

| Threat | Answer |
|---|---|
| A file that fills the memory | At most 10 MB, 100 MB unpacked, 50,000 rows, 200 columns; only sheets and texts are unpacked, and never more than the size the zip names |
| XML that blows up or loads something | A document type is refused; the browser's parser loads nothing |
| Formulas, macros, links | A formula is marked and refused; the others are not read. TALOS writes text only, also for "=1+1" |
| Changed ids or fingerprints | Only places of this workspace are found; the proposal shows what TALOS has and what it would have |

Parameters and people are not in the file (PO); people have ADR-0100.

## Consequences

**Positive:** everybody who has Excel or LibreOffice can answer, and nothing changes without the user. **Negative:** the files go back and forth by hand, and TALOS has to keep up with what spreadsheet
programs write. Checked with LibreOffice and openpyxl; not yet with Excel.

## Tests
TEST-XLSX-01 (files, crafted ones, one saved by LibreOffice), TEST-EXCEL-01 (rows, changes, conflicts, one version), TEST-EXCEL-02 (pages), TEST-EXCEL-E2E-01.
Mutation check (2026-12-26): 17 mutations; two survived and got tests.
