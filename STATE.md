# STATE
- Version: v1.3.0 on `claude/mjc-t51-v130-large-text` (not merged); main = v1.2.1 @ 92ee5c1 (PR #183; tag v1.2.1 still to be pushed; tags: v1.0.0 @ 41c98f4, v1.1.0 @ 1c57ea2, v1.1.1 @ eadab3c, v1.2.0 @ 3522e1e)
- Active: Cloud Sync enabled (E2E AES-256-GCM + Art. 9 DSGVO consent + per-request CSP nonce + Backup-Verlauf); disabled: `sick-pay`, `voice`, `ai`
- Done: v1.2.0 (PR #182): `backup_snapshots` (max. 10, E2E, immutable) + Backup-Verlauf UI, quick JSON import, Datenschutz v1.2; SQL check: `scripts/db-tests/v12_snapshots_run.sh`
- Done v1.2.1 (T-49/T-50): in-app confirm dialogs (no `window.confirm` left in `src/`), Android Web Share Target for `.json` backups (`public/share-target-sw.js` -> `SharedBackupImport`)
- Done (T-51, v1.3.0 branch; replaces T-38): large text mode `Settings.largeText` -> `.large-text` on `<html>` (`theme.ts`, `styles.css`), checked at 360 px; 3 synthetic gitleaks findings fingerprinted in `.gitleaksignore`
- Next: review + release v1.3.0, push tag v1.2.1, check sharing + large text on a real Android device
