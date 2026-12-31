# STATE
- Version: v1.2.1 on `claude/mjc-t49-v121-ux-polish` (not merged); main = v1.2.0 @ 3522e1e (tags: v1.0.0 @ 41c98f4, v1.1.0 @ 1c57ea2, v1.1.1 @ eadab3c, v1.2.0 @ 3522e1e)
- Active: Cloud Sync enabled (E2E AES-256-GCM + Art. 9 DSGVO consent + per-request CSP nonce + Backup-Verlauf); disabled: `sick-pay`, `voice`, `ai`
- Done: v1.2.0 (PR #182): `backup_snapshots` (max. 10, E2E, immutable) + Backup-Verlauf UI, quick JSON import, Datenschutz v1.2; SQL check: `scripts/db-tests/v12_snapshots_run.sh`
- Done (T-49, v1.2.1 branch): in-app confirm dialogs (no `window.confirm` left in `src/`), Android Web Share Target for `.json` backups (`public/share-target-sw.js` -> `SharedBackupImport`)
- Next: review + release v1.2.1, check sharing on a real Android device; T-38 large text (`claude/mjc-t38-large-text`)
