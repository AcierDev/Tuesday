# App downloads

Last verified: December 28, 2026 (Windows 2.0.0 released; Mac app built and checked by Apple).

`/download` is public and offers the desktop apps. `lib/app-downloads.ts` decides which version people get, and installed Windows apps ask the same address for updates.

## Windows app

`windows/ui/` holds the app's own screens: Today, Inbox, Orders and Settings. They began as a copy of the phone app's screens (`Reply Queue/Phone/src` in the Everwood Inbox project), so carry fixes over both ways. The other pages are the dashboard's, shown inside the app. Those change with a normal site deploy. Changes in `windows/` need a new version.

Nothing private is in the installer. The inbox opens only for an admin with the code from the owner's Mac (Mail setup, Show code, Copy code). It reads the same scrambled copy as the phone, and the Mac does the sending. Tasks and Custom orders exist only on the Mac.

Installed apps look for a new version every hour and download it. It installs when the app closes, when someone presses **Update ready**, or after two hours with nobody at the computer. The numbers are in `windows/config.cjs`.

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
2. Copy the ZIP to `Everwood-<version>.zip` and publish it as the GitHub release `mac-v<version>`.
3. Set `MAC_VERSION` in `lib/app-downloads.ts` to match, then deploy. The release has to exist first.

The Mac app doesn't update itself. People download a new version from the page.
