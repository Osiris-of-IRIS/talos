# ADR-0100: People — Telling Them Their Responsibilities, and Their Answers as Proposals

- **Status:** Approved
  — amended by ADR-0109 (a second way: Excel)
- **Date:** 2026-12-25
- **Deciders:** Product owner (R5; answers to Q5 and Q6), engineering (marked)
- **Amends:** ADR-0004 (a row for people), ADR-0081 §6 (environment file), ADR-0092 §6 (a kind of proposal, a second source)
- **Decision IDs:** ADR-0100 (references ADR-0002, ADR-0040, ADR-0092, ADR-0099)

## Context

A role is enough for a document, but somebody has to know. TALOS has no server: it cannot send a mail or receive an answer.

## Decision

1. **One list of people for the workspace (PO)**, with name, e-mail address and roles; it is part of the environment file. A document holds only the people it
   names, and loses one with their last task. Programs cannot read the list. *(engineering)* A row `people` of the `settings` store, not part of the settings
   file. What a role has, and nobody in particular was named for, belongs to everybody with the role.
2. **A mail and a file (PO).** The link opens the user's mail program with a short text (at most 1900 characters); a link cannot attach a file, so the
   user saves and attaches it. The file has what that person is responsible for, with the text of the control, status and description.
3. **They answer in TALOS, without an account (PO):** `#/responsibilities/answer` reads the file and stores nothing. Yes, no, or somebody else; with
   "yes" also status and description. The answer is a file again.
4. **An answer only proposes (PO).** It goes where the proposals of programs are, and each change is accepted by itself. "Yes" names the person at the role, "no"
   leaves it to the others with the role, or opens it again, "somebody else" names that person and adds them to the list. The history of the document says so. *(engineering)* Who the person is and
   what they may answer for is decided by the workspace, not by the file. A person may describe a requirement that has no description; it stands at the
   component "this system".

## Threats

| Threat | Answer |
|---|---|
| A crafted file | Checked against a strict schema, at most 5 MiB and 5000 entries; unknown fields are refused; shown as plain text |
| Somebody answers for another person | Possible: a file has no signature. The proposal says whose answer it claims to be, and the user knows who sent the mail. It can only be about what that person is responsible for |
| Mail and file are read by others | The page says what the file contains; send weaknesses only by a way you trust. The mail names titles only |
| Personal data stays behind | Removing somebody from the list leaves the documents that name them, and says so |

## Consequences

**Positive:** no server, no account, and nothing changes without the user. **Negative:** files go back and forth by hand.

## Tests
TEST-PEOPLE-01 (file, link, answers, crafted files), TEST-PEOPLE-02 (pages), TEST-ENV-01 (environment file), TEST-RESP-E2E-01.
