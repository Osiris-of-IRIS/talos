# ADR-0089: Capabilities Are Edited, and Every OSCAL Alter

- **Status:** Approved
- **Date:** 2026-12-23
- **Deciders:** Product owner (both accepted 2026-12-13), engineering (marked)
- **Amends:** ADR-0047 §6 (alters), §7 (capabilities)
- **Decision IDs:** ADR-0089 (references ADR-0015, ADR-0040, ADR-0047, ADR-0050)

## Decision

### 1. Capabilities
The tab of a component-definition's editor edits name, description, remarks, the components with what each contributes, and the
control-implementations, with the same editor as a component's. *(engineering)*
- Components of imported component-definitions are offered, too. One that is not found is shown by its UUID and kept.
- Removing a component takes it out of the capabilities; OSCAL has no reference to something that is gone.
- Properties and links are kept, not shown.

### 2. Alters
- **Remove** also by kind of item (part, property, link, parameter), optionally only in one namespace, and by namespace alone. All
  criteria of an imported entry are listed.
- **Add** a part, property, link, parameter or a new title: to the control, into a part, or (parts and parameters) next to one.
- *(engineering)* "Add" waits until the entry is valid OSCAL. A web address of a link goes into the back-matter (ADR-0015).
- A control's row shows its new title.

## Consequences

**Positive:** nothing OSCAL offers for tailoring needs another tool.
**Negative:** a parameter is added with id and label only; choices and values come from "Set parameters" or another tool.

## Tests
TEST-CDEF-CAP-01, TEST-TAILOR-01/02, TEST-CDEF-CAP-E2E-01.
