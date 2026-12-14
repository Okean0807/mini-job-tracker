# Project rules (token-minimal)

## Language
- Reply in Russian. No greetings, fluff, task recap or summary.
- Ambiguous spec: ask max 3 short questions.

## Navigation (strict)
- No broad `find`, `ls -R`, or repo-wide `grep`.
- Step 1: read only `REPO_MAP.md` and `STATE.md` (single project state file, repo root).
- Step 2: open only 1-3 target files.
- File >200 lines: read by range (offset/limit).
- Never read lockfiles, build dirs, test reports.

## Execution
- Plan Mode: 3-5 plan bullets, file list, 1 risk line; then wait for approval.
- Minimal surgical edits; no reformatting of foreign code.
- Edited file grows >200 lines: propose extracting logic into a separate module.

## Standards
- Strict TypeScript, no `any`.
- Strict GDPR: no third-party trackers, analytics, or external CDNs.
- No new dependencies without approval.
- No obvious comments.

## Verify & close
- After adding/renaming files or exports: `bun run ai:map`.
- Narrow check first (`bunx tsc --noEmit`); `bun run build` only if needed.
- On "Фиксируй": output 3-5 lines to update `STATE.md` (version, done, next).
