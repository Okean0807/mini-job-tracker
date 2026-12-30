# STATE
- Version: v1.2.0 on `claude/mjc-t48-v12-backup-history` (not merged); main = v1.1.1 (tags: v1.0.0 @ 41c98f4, v1.1.0 @ 1c57ea2)
- Active: Cloud Sync v1.1 enabled (E2E AES-256-GCM + Art. 9 DSGVO consent + per-request CSP nonce); disabled: `sick-pay`, `voice`, `ai`
- Done: v1.1.0 merged (PR #180); v1.1.1 UI version label in `Einstellungen`, localized locked/crypto sync toasts (5 langs), refreshed `REPO_MAP.md`
- Done (T-48, v1.2 branch): `backup_snapshots` (max. 10, E2E, immutable) + Backup-Verlauf UI, quick JSON import, Datenschutz v1.2; SQL check: `scripts/db-tests/v12_snapshots_run.sh`
- Next: verify migration `20261224000000` on Supabase Preview, then PR to main (merge auto-applies it to Production; deploy `delete-account` only after it); T-38 large text (`claude/mjc-t38-large-text`)
