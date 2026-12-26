# ADR-0099: Responsibilities — One Field, Assigned by Practice or Family

- **Status:** Approved
  — amended by ADR-0107 (suggested roles)
  — amended by ADR-0111 (second step of the assistant)
- **Date:** 2026-12-25
- **Deciders:** Product owner (package R of the framework review, 2026-12-24; answers to Q1–Q4 and Q7, "all as recommended"), engineering (marked)
- **Amends:** ADR-0026 §2 (column `responsible`), ADR-0053 §3 (what counts as typed by hand), ADR-0058 (`origins`), ADR-0059 §3 (owner), ADR-0063 (example), ADR-0068 §3 (tasks)
- **Decision IDs:** ADR-0099 (references ADR-0040, ADR-0044, ADR-0051, ADR-0087, ADR-0098, ADR-0100)

## Context

BSI, NIST and ISO all ask who is responsible. TALOS had three ways to say it (metadata, tasks, POA&M) and none for systems, requirements and
components. BSI and NIST ask for it in parameters of controls, one by one.

## Decision

### 1. One field "Responsible" (PO)
A role is required, a person is optional. OSCAL's role ids come first, then the user's roles, then a new one; `risk-owner` is added. The
officer is `information-system-security-officer`. *(engineering)* All places where OSCAL names somebody are listed in
`src/data/responsiblePlaces.ts`. Where OSCAL requires a party and nobody is named, the party is the unit that has the role (an organization with
the role's title); it is not shown as a person. `poam-item-owner` stays for items that name only a person. Who assessed is a
`responsible-party` of the results (`assessor`) and the `origins` of what they recorded; an origin of somebody else stays.

### 2. Assigned in the bootstrap (PO)
An optional step with one row per practice or family. Values go into the profiles as parameters and into the SSPs as `responsible-roles`, from one plan,
so they agree. **Profiles name roles only.** For a picked baseline (NIST) the values go into a profile of their own on top of it; its key is
`responsibilities:<uuid>`. The status "implemented" is only suggested. *(engineering)* An assignment that fits no profile, because no asset has the
category, is named in a warning.

### 3. Which parameters name people
**BSI** has no property for it. *(engineering)* A parameter names people when its label says "Person" or "Rolle" (also "Personal"). It makes them
responsible when BSI's action word is "zuweisen" or "autorisieren". In Grundschutz++ of 2026-12-18 these are 42 parameters:

| Kind | Number | In TALOS |
|---|---|---|
| Tasks of a practice, `XXX.1.1.2` | 14 | the row of the practice |
| GC.9.1.1, GC.9.1.1.1 | 2 | the row GC: responsible for the ISMS, and the officer, who is asked for separately. GC.9.1.1 lists all assigned roles |
| Within a practice, such as GEB.7.1 | 22 | follow the practice until they get their own role or are left open (PO) |
| Only named: PERS.5.3, GEB.9.6, DET.3.8, DET.6.1.2 | 4 | value only, no responsible role (PO) |

UMS.5.1 follows GC, as the practices of the methodology name nobody for their tasks. **NIST:** official, recipients and level of each `XX-1` except PM-1.
The recipients are one parameter in the statement and two in the objectives; all three are set. Other parameters of NIST that name people are
left out for now (PO).

### 4. A re-run keeps what somebody changed *(engineering)*
What a run writes carries the TALOS props `bootstrap-value` and `bootstrap-roles`. It is the run's own as long as value and prop agree. A changed value or role
stays, as does a role somebody took out. A role of the run alone no longer keeps a control that left the baseline. The assistant starts from the
profiles of earlier runs, else from the roles in the SSPs; what the user takes out there is removed in both. An asset owner somebody changed stays
as well; one that leaves the asset list goes.

### 5. Responsible for an asset (PO)
The column `responsible` holds a name, a role or an e-mail address, and becomes `asset-owner` of the inventory item. ASST.2.1.1 asks who is responsible for
data: when an asset of the category has somebody, the profile leaves the parameter open and each SSP has its own value. *(engineering)* A name TALOS does
not know is a person; it gets the same uuid in every document (RFC 9562, version 5).

### 6. Overview (PO)
"Responsibilities" shows practices, roles and gaps. *(engineering)* A control that asks for nobody is no gap: whoever does the tasks of its practice
does it. A component's role is not the lead of a practice.

## Consequences

**Positive:** one assignment fills up to 38 parameters of BSI. **Negative:** the rule of §3 reads German labels; when BSI changes its words, the count in
TEST-RESP-02 has to be checked. Assets of a category share one value, except for §5. An SSP that followed a picked baseline follows the profile on top of
it after a run with responsibilities; the question before a re-run says so.

Removing a role or party in the metadata removes it everywhere in the document.

## Tests
TEST-RESP-01 (roles, lists), TEST-RESP-02 (all 42 parameters, NIST), TEST-RESP-03 (runs and re-runs), TEST-RESP-04 (field, results, POA&M), TEST-RESP-05 (step),
TEST-RESP-06 (overview), TEST-EXDOC-01 (example), TEST-RESP-E2E-01. Mutation check (2026-12-25): 13 mutations of ADR-0099 and ADR-0100; two survived
and got a test.
