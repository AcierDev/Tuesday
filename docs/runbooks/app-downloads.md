# App downloads

Last verified: December 29, 2026 (Windows 2.4.2; Mac 3.48).

`/download` is public and offers the desktop apps. `lib/app-downloads.ts` decides which version people get, and installed Windows apps ask the same address for updates.

## Windows app

`windows/ui/` holds the app's own screens, built to match the Mac app (`Reply Queue/Mac` in the Everwood Inbox project) one for one. A change to a Mac screen needs the same change here. Only Shipping and Etsy settings is the website's own page, shown inside the app. Changes in `windows/` need a new version.

Nothing private is in the installer. An admin's inbox opens only with the code from their own Mac (Mail setup, Show code, Copy code). It reads the same scrambled copy as the phone. Tasks, Custom orders, Today and Mail setup come the same way, from Mac version 3.43 or newer. Their shapes are in `windows/ui/desk-types.ts`, which is a copy of the Mac project's `Phone/mac/desk-types.ts`, so keep the two the same. The Mac does the sending, the GPT work and the mail checks.

An employee login sees the dashboard, plus any of Today, Inbox, Tasks and Custom orders an admin turned on for it (`docs/accounts.md`, Mac sections). In the Mac app an employee sees the dashboard only. Uninstalling keeps the sign-in, so a reinstall opens with the same login. The app's icon is `windows/assets/icon.ico`, made from the Mac project's `Icon/Inbox.iconset` without its clear border.

The ready-made print labels and design pictures are packed into the app. A new one needs a new version.

Installed apps look for a new version every half hour, download it and install it by themselves at a quiet moment: nobody at the computer for five minutes, nothing being saved or printed, and no open form or typed words. After two hours an open form no longer holds it up. It also installs when the app closes or someone presses **Update ready**. A version that didn't take is tried again a day later. The numbers are in `windows/config.cjs`.

1. Raise `version` in `windows/package.json` and `WINDOWS_VERSION` in `lib/app-downloads.ts` together. A test compares them.
2. Push the branch. The **Windows app** workflow builds the installer, installs it on a clean Windows machine, opens it, updates the published version to it, and updates it to a pretend newer one.
3. Push the tag `windows-v<version>`. The workflow publishes the files as a GitHub release.
4. Merge to `main` only after the release exists, or the download button leads nowhere.

To go back, change `WINDOWS_VERSION` back and deploy. Apps that already updated keep the newer version.

## Signing

Without a certificate, Windows may warn that it doesn't recognize the app. When there is one, add it to the workflow and set `signed: true`, which removes the note on the page.

## Mac app

Built in the Everwood Inbox project's `Reply Queue` folder with `EVERWOOD_PUBLIC=1 ./Mac/release.sh`, which makes `Everwood <version>.zip`: the dashboard only, with its own bundle ID and data folder. The build stops if it finds the owner's addresses, chats or names on hold.

1. It needs the owner's Developer ID Application certificate and the `everwood-inbox` notary profile, both in the owner's Keychain. Adding `EVERWOOD_RELEASE_TEST=1` tries it without them. Never publish a test build.
2. Check what is about to be public: the ZIP opens as `com.everwood.studio.dashboard`, `spctl -a -vv` says Notarized Developer ID, and the program holds no email addresses, home folders or keys.
3. The script also writes `latest.json` (version, file, sha256, size). Name the ZIP `Everwood-<version>.zip` and use that name in `latest.json` too, because GitHub changes spaces in file names. Publish both as the GitHub release `mac-v<version>`.
4. Set `MAC_VERSION` in `lib/app-downloads.ts` to match, then deploy. The release has to exist first.
5. Signed out, check that `/download/mac/latest.json` and the ZIP open and that the ZIP's sha256 matches.

From 3.48 on, installed copies look at `/download/mac/latest.json` every half hour and install a newer version by themselves at a quiet moment, by the same rules as Windows. They accept only a matching sha256, the same bundle ID and the owner's notarized signature, and put the old version back if the new one doesn't open. Copies up to 3.39 have no updater and need one download by hand. The owner's own Mac runs a private build that is never published.
