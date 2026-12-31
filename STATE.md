# STATE
- Version: v1.4.0 on `claude/mjc-t53-v140-design-sprites` (not merged); main = v1.3.0 @ 9ac5d40 (PR #184; tags v1.2.1 @ 92ee5c1 and v1.3.0 @ 9ac5d40 still to be pushed; existing tags: v1.0.0 @ 41c98f4, v1.1.0 @ 1c57ea2, v1.1.1 @ eadab3c, v1.2.0 @ 3522e1e)
- Active: Cloud Sync enabled (E2E AES-256-GCM + Art. 9 DSGVO consent + per-request CSP nonce + Backup-Verlauf); disabled: `sick-pay`, `voice`, `ai`
- Done: v1.2.0 (PR #182): `backup_snapshots` (max. 10, E2E, immutable) + Backup-Verlauf UI, quick JSON import, Datenschutz v1.2; SQL check: `scripts/db-tests/v12_snapshots_run.sh`
- Done v1.2.1 (T-49/T-50): in-app confirm dialogs (no `window.confirm` left in `src/`), Android Web Share Target for `.json` backups (`public/share-target-sw.js` -> `SharedBackupImport`)
- Done v1.3.0 (T-51/T-52; replaces T-38): large text mode `Settings.largeText` -> `.large-text` on `<html>` (`theme.ts`, `styles.css`), checked at 360 px; 3 synthetic gitleaks findings fingerprinted in `.gitleaksignore`
- Done (T-53, v1.4.0 branch): `Settings.designStyle` fintech/journal/bento -> `<html data-design-style>` (`theme.ts`, tokens in `src/design-styles.css`, pre-paint copy in `public/theme-boot.js`: keep in sync with `applyAppearance`, test `design-style.test.ts`); offline SVG sprite `public/sprites/minijob-sprites.svg` + `SpriteIcon` (IDs in `sprite-ids.ts`)
- Next: review + release v1.4.0, push tags v1.2.1 and v1.3.0, check styles + large text on a real Android device
