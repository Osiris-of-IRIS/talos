# TALOS Security

Decision IDs: ADR-0002, ADR-0009, ADR-0005. Security review: todo T-502.

## Threat model (static client-side app)
No backend or server-stored data: the classic server attack surface is absent. Residual risks
are **content-injection** (malicious OSCAL), **supply-chain** (npm deps), and **external
hand-offs** (library fetch, external viewer).

## Controls
- **XSS / content injection:** all OSCAL markup rendered via the single sanitizing renderer —
  HTML-escape → safe subset → link-URL allowlist (`http`/`https`/app-relative only; reject
  `javascript:`/`data:`/`file:`/`vbscript:`); no raw HTML, no images `[ADR-0009]`.
- **Safe file parsing:** uploaded JSON is parsed defensively and schema-validated (Ajv) before
  use; malformed/oversized files are rejected with a clear error `[ADR-0003, ADR-0004]`.
- **External links & hand-off:** new tabs use `rel="noopener noreferrer"`; the external viewer
  receives only public URLs; no user data is sent off-device `[ADR-0008]`.
- **Notifications (ADR-0090):** opt-in; they name no weakness, as others may see the screen.
- **Programs on this computer (ADR-0092):** read only what the user shares and can only propose; threats in
  `docs/automation_threat_model.md`. Five addresses in `connect-src` are on this computer: the companion and four servers of local models (ADR-0105).
- **AI providers (ADR-0116):** three more addresses. Nothing goes there before the user confirmed the provider in a dialog; the same holds for programs through the companion. The key is in memory only. What a model writes is shown as plain text.
- **Approvals (ADR-0103):** a record, no proof: there is no sign-in, so the page says so and asks for a link to the signed decision. Programs cannot approve. The same holds for the method, the protection need and the risk register (ADR-0114), whose risks name weaknesses and are part of the exported POA&M.
- **People and their answers (ADR-0100):** the list stays in the browser and in the environment file. An answer file is checked against a strict schema and
  only proposes; it is not signed. Threats in ADR-0100.
- **Business processes (ADR-0110):** they say what would hurt the organization most. They stay in the browser and in the environment file; programs cannot read them.
- **Excel files (ADR-0109):** read by a small parser of our own with limits on size, unpacking and rows; no document type, no formulas; a file only proposes. Threats in ADR-0109.
- **Network egress:** nothing leaves the computer except to a provider the user confirmed, or through a program they let in (ADR-0116). Otherwise only TALOS's own `version.json` and the read-only BSI fetches over HTTPS `[ADR-0005, ADR-0061, ADR-0070]`; no telemetry, no
  third-party analytics.
- **Loss of data (ADR-0094):** TALOS asks the browser to keep the workspace when space runs out; the backup stays necessary.
- **Data privacy:** all user artifacts stay in the browser (IndexedDB); users are advised to
  export backups; no cloud sync `[ADR-0004]`.
- **Supply chain:** icons are copied as path data, checked in `[ADR-0082]`; pinned lockfile; `npm audit` in CI; minimal dependencies (prefer the
  dependency-free markup renderer); review before adding libraries.
- **Subresource integrity / CSP:** ship a restrictive `<meta http-equiv="Content-Security-Policy">`
  (self + the BSI raw origin for fetch); no inline event handlers. `script-src 'self'` without
  `'unsafe-eval'` is kept deliberately: OSCAL schema validators are generated at **build time**
  (Ajv standalone code from the vendored NIST schemas, ADR-0040) because Ajv's runtime compiler
  needs `new Function`. Never add `'unsafe-eval'` to make a validator work. BSI's rule schema arrives at
  runtime and is therefore interpreted as data by `@cfworker/json-schema` (ADR-0061).
- **Settings files (ADR-0041):** uploaded settings JSON is size-limited (64 KiB) before parsing,
  validated field by field (types, enums, OSCAL uuid, length ≤ 500) and applied all-or-nothing;
  unknown keys are dropped, never stored. The downloaded file contains the user's creator name,
  email and party uuid (personal data the user chose to export; the settings page says so);
  nothing leaves the device otherwise. Logs and metrics record problem codes and paths, never
  setting values.
- **Environment zip (ADR-0081):** only `.json` entries are unpacked, at most 500 MB in total; every document takes the normal import
  path. It contains all documents of the workspace, but no user settings.
- **Untrusted OSCAL input:** uploads and BSI library files are parsed defensively and validated
  against the vendored 1.2.3 schemas; non-compliant content stays editable but cannot feed later
  workflow steps (compliance gate, ADR-0040).

## Non-goals
No authentication/authorization (single-user, on-device); no server secrets. RBAC/multi-user
access control is out of scope.

## Verification
XSS/edge-case unit tests `[ADR-0009]`; dependency audit in CI; manual security pass (T-502)
before first release.
