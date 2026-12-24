# ADR-0069: Scope and Review Status of a Document

- **Status:** Approved
  — amended by ADR-0086 (scope fields in one group)
  — amended by ADR-0088 (security level, target objects, reference catalog)
- **Date:** 2026-12-22
- **Deciders:** Product owner (ticket #10d; answers of 2026-12-22), engineering (marked)
- **Decision IDs:** ADR-0069 (references ADR-0044, ADR-0045, ADR-0061, ADR-0065)

## Context

BSI describes in metadata properties whom a profile or component-definition is for
(`scope_target_audience`), which norm it implements (`scope_implements_norm`), which product it covers
(`scope_product`) and how far its review is (`review-status`). TALOS kept them but showed them only as raw
properties. BSI's own files use several older names and namespaces.

## Decision

1. **Scope fields are edited** in the metadata of profiles and component-definitions. The target group is free
   text with BSI's five recommended terms as suggestions.
2. **The review status is only shown, never changed** (PO). BSI alone grants `approved`.
3. Read pages of every document type show those a document has.
4. *(engineering)* **Read every BSI spelling, write today's.** The outdated names BSI lists count too; as
   `norm` and `product` are common words, they count only without a namespace, in a BSI one or in OSCAL's.
   Editing a field writes one property with today's name in BSI's namespace, in the old one's place and with its
   remarks. A field left unchanged is not touched.

The namespace of `language` and `keywords` stays as decided in ADR-0045.

## Consequences

**Positive:** documents written in TALOS can be found by target group and norm like BSI's own.
**Negative:** several norm properties become one when the field is edited. The names exist twice (app and the
plain Node index generator); a test keeps them equal.

## Tests
TEST-SCOPE-01 (rules), TEST-SCOPE-02 (editor, read page), TEST-TAX-03 (E2E).
