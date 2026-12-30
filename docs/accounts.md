# Accounts and access

Last verified: December 22, 2026. Tested with made-up people; live since the same day.

- `lib/accounts/access-map.ts` decides who opens what. Anything not listed there is admin-only, and `tests/accounts.test.ts` fails when a new page or API has no decision.
- The old site password keeps working, with everything except `/accounts`, until an admin turns it off there.

## Passwords and wrong tries

- Employees may use a shorter password than admins (`minPasswordLength` in `lib/accounts/config.ts`). Someone with a short one needs a longer password before they can be made an admin.
- Wrong tries are limited per address, overall and per account (`SIGN_IN_LIMITS`, same file). The account limit has a short window and a daily one.
- Blocking an account only stops new sign-ins. Anyone already signed in stays in, and a browser that has signed in to that account before is counted separately, so a stranger can't shut it out.
- To let someone in sooner, set a new password for them. That starts a fresh count.

## Going live

1. Merge to `main` and wait for the host to rebuild (`GET /api/version` shows the commit).
2. On the machine that has `.env.local`, run `npm run create-admin` in a terminal. The password is typed at a hidden prompt.
3. Sign in at `/access`, then open **Settings → People and access** to add employees.
4. Give every person and shop screen an account, then turn off **Old site password**.

## Undo

Revert the merge. The old site password works again; saved accounts are ignored.

## Install as an app

`app/manifest.ts` lets browsers install Tuesday on Mac and Windows. In Chrome or Edge, use the install button in the address bar. In Safari, use **File → Add to Dock**. Installed copies load the live site, so a deploy reaches them the next time they open.

This is the website in a browser window. The downloadable apps are separate: see `docs/runbooks/app-downloads.md`.

## Buy label button

Anyone with **Buy label button** turned on can ask for an order's label from its Shipping Labels window. The request waits in `label-requests-<mode>`. The admin's Mac takes it and passes it to the owner's Shipping chat, which buys the label. This server never buys it.

- One open request per order. An order that already has a label can't be requested.
- A request is sent once. If the Mac stops midway it stays "Sending", and an admin clears it after checking the chat.
- Closed requests stay in the collection as the record of who asked.

## Request boxes button

In the Mac and Windows apps, anyone with **Request boxes button** turned on can ask for a box size and count. The request waits in `box-requests-<mode>`, and the admin's Mac passes it once to the owner's Box Making chat. That chat waits for the owner's OK. This server never orders anything. A request can be taken back until a Mac picks it up. When the chat is done or has a question, the admin's Mac reports it back (`action: "report"`, then the picture to `/api/box-requests/<id>/picture`, kept in `box-pictures-<mode>`). Whoever asked gets an alert when the plan is ready. Admins hear about every request, and only they hear about a question.

## Phone app

The owner's Mac keeps a sealed copy of its conversations in `phone-link-items-<mode>` for the owner's phone, and picks up what the phone asks for from `phone-link-commands-<mode>`. Both are encrypted with a key that only the Mac and the paired phone have, so this server stores them without being able to read them.

- Each admin sees only their own Mac's copy. Employees never see it; see below for what they get.
- A Mac takes each request once. One that stops midway stays "taken" and is never handed out again, so a reply can't go out twice.
- A new customer message only sets a time here (`newsAt`). iPhone alerts say "New customer message" with no name or text. They need `APNS_KEY`, `APNS_KEY_ID` and `APNS_TEAM_ID`; without them phones check by themselves.
- `DELETE /api/phone-link` removes the copy. The Mac app does this when a phone is disconnected.

## Mac sections for employees

**Today**, **Inbox**, **Tasks** and **Custom orders** in People and access open the Mac's sections in the Windows app. All are off for new employees. **Send replies** is separate, needs Inbox, and is left off by **Show everything**.

- Each employee gets a copy of their own, sealed with their own key and holding only their sections. They never hold the admin's key.
- The Mac makes the copy (`POST /api/phone-link/mac?for=<account id>`). In the Mac app's People and access, **Connect their computer** shows the code, which is pasted once on the employee's computer.
- Turning a section off deletes it from the website at once (`lib/phone-link/staff.ts`) and from their computer the next time it checks. It can't undo what someone already read.
- Pausing or removing the person, changing their role, or turning off their last section deletes the whole copy.
- The Mac refuses requests for sections that are off, and always refuses payroll, sharing, mail setup, deleting tasks and Apple Reminders for employees.
- With Inbox on, an employee can read and change the private notes on conversations.
