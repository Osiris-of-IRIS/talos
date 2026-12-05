# User-settings golden fixtures (ADR-0041)

Settings files as TALOS downloads/uploads them (`src/models/userSettings.ts`). Used by
`tests/models/userSettings.test.ts` (TEST-USET-01) and the harness `golden-data` check
(`kind: talos-settings`).

| File | Purpose |
|---|---|
| `user-settings-v1-valid.json` | current version, every setting non-default |
| `user-settings-v1-unknown-keys.json` | current version with unknown keys (ignored, reported as warnings) |
| `user-settings-v0-legacy.json` | older version (v0 = the pre-ADR-0041 flat record) → migrated to v1 |
| `user-settings-invalid.json` + `.expected.json` | one error per field; the expected codes/paths |
| `user-settings-newer-version.json` + `.expected.json` | written by a newer TALOS → refused |
| `user-settings-malformed.txt` | not JSON (truncated) → `not-json` |

Personal data in these files is fictitious.
