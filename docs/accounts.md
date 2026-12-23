# Accounts and access

Last verified: December 22, 2026. Tested with made-up people; live since the same day.

- `lib/accounts/access-map.ts` decides who opens what. Anything not listed there is admin-only, and `tests/accounts.test.ts` fails when a new page or API has no decision.
- The old site password keeps working, with everything except `/accounts`, until an admin turns it off there.

## Going live

1. Merge to `main` and wait for the host to rebuild (`GET /api/version` shows the commit).
2. On the machine that has `.env.local`, run `npm run create-admin` in a terminal. The password is typed at a hidden prompt.
3. Sign in at `/access`, then open **Settings → People and access** to add employees.
4. Give every person and shop screen an account, then turn off **Old site password**.

## Undo

Revert the merge. The old site password works again; saved accounts are ignored.

## Install as an app

`app/manifest.ts` lets browsers install Tuesday on Mac and Windows. In Chrome or Edge, use the install button in the address bar. In Safari, use **File → Add to Dock**. Installed copies load the live site, so a deploy reaches them the next time they open.
