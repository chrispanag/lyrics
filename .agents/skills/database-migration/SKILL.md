---
name: database-migration
description: Prepare and verify a Songfolio PostgreSQL migration or backfill in a disposable checkout.
---

1. Inspect backend/migrations and the store queries that depend on the affected
   fields. Choose the next unused migration number and follow adjacent up and
   down files. Document irreversible data transformations.
2. Account for trigger-maintained columns, existing rows and text normalization.
   Preserve slug stability. Add a store integration test for the changed invariant.
3. Use a fresh checkout with make worktree-init. Verify the assigned database
   before writes. Exercise a fresh migration and separately upgrade a disposable
   database containing representative rows at the prior version.
4. Verify backfilled values and indexes. Exercise rollback only on disposable
   data when supported. Run make check-backend. Report which paths were verified.
