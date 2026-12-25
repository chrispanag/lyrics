---
name: add-api-endpoint
description: Add or change a Songfolio endpoint across the Go router, data store, web client and tests.
---

1. Read docs/api.md and the closest route group in backend/internal/api/server.go.
   Identify the role and ownership checks before choosing the middleware.
2. Keep SQL in internal/store and reuse the handler and error helpers in
   internal/httpx. Handle both UUID and slug for song addresses.
3. Exercise success, missing data and denied access through the API test harness.
   Update the API guide and extend contracts/openapi.json for covered operations.
4. Update web/src/lib/types.ts, the relevant web/src/api hook and MSW handlers.
   Check absent values and empty responses against the actual JSON.
5. Run make test-contracts for contract changes and make check for both stacks.
   Report any database skips explicitly.
