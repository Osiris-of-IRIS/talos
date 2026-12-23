# ADR-0082: One Icon Set, One Form Field, and a Sidebar That Makes Room

- **Status:** Approved
- **Date:** 2026-12-23
- **Deciders:** Product owner (ticket "Beautification 6" and "Sidebar on phones", icon style chosen from examples in the app,
  answers Q1–Q6), engineering (marked)
- **Amends:** ADR-0011 (symbols), ADR-0029 (closed sidebar, narrow window), ADR-0081 (icons of the features)
- **Decision IDs:** ADR-0082 (references ADR-0010, ADR-0012, ADR-0020, ADR-0074, ADR-0078)

## Context

The interface used 61 symbols, coloured emoji and plain characters that look different on every system; some had two meanings.
Labels touched their fields, and each row began elsewhere. The browser's file fields spoke the browser's language.

## Decision

### 1. Icons (PO: thin bronze lines, "style A")
- One set of line icons replaces the emoji: `<Icon name>`. Features are bronze; elsewhere an icon has the colour of its text,
  so deleting is red and a warning amber. Every feature has an icon of its own, assistants too.
- **Status signs and arrows stay text** (✓ ½ ⇄ ○ ⊘ ✗, ← →, ▾): they are plain characters beside their word (ADR-0078). ⚠ stays
  in `<option>`, which cannot hold a picture.
- *(engineering)* The drawings are Lucide's (ISC license, shipped as `licenses/lucide.txt`). `tools/gen-icons.mjs` writes the 52
  we use as one path each, about 8 KB, without a dependency. A test fails on an emoji in what users see.
- *(engineering)* An icon is silent for screen readers. A button that is only an icon is an `<IconButton>`, which needs a name.

### 2. Form fields (PO: all forms; the order of the fields stays)
`<Field>`: label above, hint below and connected to the control. Short fields stand side by side where there is room, on a
phone below each other. *(engineering)* The text editor is a `composite` field: a `<label>` around it pressed its first button,
so a click on "Remarks" made the text bold.

### 3. File fields *(engineering)*
`<FileField>`: a button in the language of the app, the name of the file, drop, remove. A dropped file of another kind is refused.

### 4. Sidebar (PO)
Closed, it is a rail of icons that still leads everywhere; the names are tooltips. In a window of at most 720 px it is a menu:
logo and button stand in the top bar, the page has the full width, and the open menu lies over it. It closes with Escape, a
click beside it, and on the way to a page. An open sidebar closes when the window becomes narrow (before, the width did not
matter, ADR-0029).

## Consequences

**Positive:** the same picture on every system; forms and lists are easier to scan; 72 px more for the page on a phone.
**Negative:** a new icon needs a run of the generator. Forms are taller than before.

## Tests
TEST-ICON-01 (icons, source guard), TEST-FIELD-01 (fields), TEST-SIDEBAR-01, TEST-POLISH-E2E-01 (drawing, alignment, keyboard,
rail, phone).
