# Architecture

## Token-saving rules (always apply)

- Edit only files the task directly needs; no extra refactoring, don't rewrite unchanged modules.
- Write concise, clean TypeScript: no filler, duplication or obvious comments; reuse existing helpers and styles.
- Quality is not negotiable: strict types, tests, and a 350-line file limit.
- Final chat reply: at most 3–5 lines (what was done, build/test status).

## Cloud sync (v1.1)

- Cloud sync is opt-in only: explicit Art. 9 Abs. 2 lit. a DSGVO consent before first upload, with a withdrawal path that deletes the cloud copy and keeps local data.
- Payloads are client-side E2E-encrypted (Web Crypto API, key wrapping with password and recovery key); sync metadata stays readable so row-level security and CAS concurrency keep working.
- `cloud-cas.ts` is hash-pinned by the Preview runner; do not change it without updating the runner pin.
- Sick-pay estimate and voice input stay disabled until separately released.
