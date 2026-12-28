# App downloads

Last verified: December 28, 2026 (Windows 1.0.0 released; Mac app built and checked by Apple).

`/download` is public and offers the desktop apps. `lib/app-downloads.ts` decides which version people get, and installed Windows apps ask the same address for updates.

## Windows app

`windows/` is the dashboard in its own window with its own saved sign-in, printing and updates. It has no customer inbox or mail setup, and nothing private is in the installer. Page changes reach it with a normal site deploy. Only changes in `windows/` need a new version.

1. Raise `version` in `windows/package.json` and `WINDOWS_VERSION` in `lib/app-downloads.ts` together. A test compares them.
2. Push the branch. The **Windows app** workflow builds the installer, installs it on a clean Windows machine and opens the sign-in page.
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
