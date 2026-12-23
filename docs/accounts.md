# Accounts and access

Last verified: December 22, 2026, on a local copy with made-up people. Not live yet.

- `lib/accounts/access-map.ts` decides who opens what. Anything not listed there is admin-only, and `tests/accounts.test.ts` fails when a new page or API has no decision.
- The old site password keeps working, with everything except `/accounts`, until an admin turns it off there.

## Going live

1. Merge to `main` and wait for the host to rebuild (`GET /api/version` shows the commit).
2. On the machine that has `.env.local`, run `npm run create-admin` in a terminal. The password is typed at a hidden prompt.
3. Sign in at `/access`, then open **Settings → People and access** to add employees.
4. Give every person and shop screen an account, then turn off **Old site password**.

## Undo

Revert the merge. The old site password works again; saved accounts are ignored.
