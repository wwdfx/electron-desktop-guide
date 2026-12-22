# Packaging, signing and notarisation on macOS

Running `npm start` is development. Shipping to other people means producing a
`.app` bundle, putting it in a `.dmg` or `.zip`, and getting macOS to trust it.

## Build with electron-builder

The `build` block in `package.json` configures electron-builder:

```bash
npm run dist:mac            # dmg + zip, arm64 and x64
npm run dist:mac:arm64      # Apple Silicon only
npm run dist:mac:universal  # one universal binary
```

Output goes to `release/`:

```
release/
  mac-arm64/Electron macOS Guide.app
  mac/Electron macOS Guide.app
  Electron macOS Guide-1.0.0-arm64.dmg
  Electron macOS Guide-1.0.0-arm64-mac.zip
  ...
```

Key options used here:

- `appId` — reverse-DNS bundle identifier (`dev.wwdfx.electronmacosguide`).
  It identifies the app to macOS, the Keychain, permissions and updates.
  Pick one you own and never change it after release.
- `productName` — name shown in the Dock, menu bar and Finder.
- `files` — what gets packed into `app.asar` (here `src/**/*` and
  `package.json`). Exclude tests, docs and `.env` files.
- `mac.category` — App Store category (`public.app-category.developer-tools`).
- `mac.target` — `dmg` for drag-to-Applications distribution, `zip` for
  auto-update feeds and some direct downloads.
- `hardenedRuntime`, `entitlements`, `entitlementsInherit` — needed once you
  sign with a Developer ID (see below).
- `extendInfo` — extra keys merged into `Info.plist`, such as permission
  usage strings.

### Architectures

Apple Silicon Macs run `arm64`; older Intel Macs run `x64`. Rosetta 2 lets
Apple Silicon run Intel apps, so an `x64` build works everywhere but is
slower on new machines. Options:

- build both separately and let users pick (smallest downloads),
- build a `universal` binary (one download, roughly double the size).

Electron's own binaries are prebuilt per architecture; electron-builder
downloads them during the build, so the first build needs network access.

### Icons

Put a 1024×1024 `icon.icns` in `build/` (or `icon.png`; electron-builder can
convert). macOS expects the rounded-square artwork with transparent margins
and its own shadow; do not pre-round the corners.

## Code signing

Unsigned builds run on the Mac that built them. On another Mac, Gatekeeper
sees an app with no Developer ID and blocks it with "cannot be opened because
the developer cannot be verified". Users can bypass with right-click → Open
(or `xattr -dr com.apple.quarantine /Applications/YourApp.app`), but that is
not something to ask of customers.

To sign properly you need an **Apple Developer Program** membership and a
**Developer ID Application** certificate:

1. Create the certificate in the Apple Developer portal (or Xcode → Settings
   → Accounts → Manage Certificates) and install it in your login Keychain.
2. Sign with electron-builder by setting `CSC_LINK` (path/base64 of the
   `.p12`) and `CSC_KEY_PASSWORD`, or let it pick the identity from the
   Keychain:
   ```bash
   CSC_NAME="Developer ID Application: Your Name (TEAMID)" npm run dist:mac
   ```
3. Verify what got signed:
   ```bash
   codesign --verify --deep --strict --verbose=2 "release/mac-arm64/Electron macOS Guide.app"
   codesign -dv --verbose=4 "release/mac-arm64/Electron macOS Guide.app"
   spctl -a -vvv -t install "release/mac-arm64/Electron macOS Guide.app"
   ```

electron-builder signs the app and every helper it bundles (Electron
Framework, Helper (GPU/Renderer/Plugin), `app.asar`). Do not sign helpers
manually before electron-builder runs.

### Hardened runtime and entitlements

Notarisation requires the **hardened runtime**. Electron's V8 JIT needs
exceptions, declared in `build/entitlements.mac.plist`:

```xml
<key>com.apple.security.cs.allow-jit</key><true/>
<key>com.apple.security.cs.allow-unsigned-executable-memory</key><true/>
<key>com.apple.security.cs.allow-dyld-environment-variables</key><true/>
```

electron-builder applies these via `hardenedRuntime: true` and
`entitlements` / `entitlementsInherit`. Add only what your app actually needs;
every extra entitlement weakens the runtime.

## Notarisation

Signing proves who built the app; **notarisation** is Apple scanning it for
malware and issuing a ticket so Gatekeeper lets it run without a warning.
Notarisation needs an Apple ID with app-specific password (or an App Store
Connect API key) and the `notarytool` that ships with Xcode command line
tools.

electron-builder can do it automatically when credentials are in the
environment:

```bash
export APPLE_ID="you@example.com"
export APPLE_APP_SPECIFIC_PASSWORD="xxxx-xxxx-xxxx-xxxx"
export APPLE_TEAM_ID="TEAMID"
npm run dist:mac
```

Or notarise manually after building:

```bash
ditto -c -k --keepParent "release/mac-arm64/Electron macOS Guide.app" app.zip
xcrun notarytool submit app.zip --apple-id "$APPLE_ID" \
  --password "$APPLE_APP_SPECIFIC_PASSWORD" --team-id "$APPLE_TEAM_ID" --wait
xcrun stapler staple "release/mac-arm64/Electron macOS Guide.app"
```

`stapler staple` attaches the ticket to the app so it validates offline. For
a `.dmg`, staple the app inside before creating the dmg, or staple the dmg as
well.

Common notarisation failures:

- missing hardened runtime (`--options runtime`),
- a helper binary not signed or missing entitlements,
- `Info.plist` missing a permission usage string,
- an unsigned `.node` native module inside `app.asar.unpacked`,
- using an "Apple Development" certificate instead of "Developer ID
  Application".

`xcrun notarytool log <submission-id> --apple-id … --password … --team-id …`
prints the exact reason for a rejection.

## Gatekeeper and quarantine

When a browser downloads your `.dmg`/`.zip`, macOS adds the
`com.apple.quarantine` extended attribute. On first launch Gatekeeper checks
signature + notarisation ticket:

- signed, notarised, stapled → opens normally;
- signed but not notarised → "Apple could not verify…" warning;
- unsigned → "cannot be opened because the developer cannot be verified".

Apps built and run locally are not quarantined, which is why an unsigned
build works on the developer's own Mac.

## Distribution

- **Direct download** — host the notarised `.dmg` (or `.zip`). Simple and
  common for indie/desktop tools.
- **Mac App Store** — different certificate (Apple Distribution / Mac
  Installer), sandbox required, App Store Connect upload, review. Electron
  works there but several APIs (auto-update outside the store, some
  filesystem access) behave differently.
- **Homebrew Cask** — a cask formula pointing at your dmg is a nice extra for
  developer tools.

## Auto-update

- `autoUpdater` (built in) uses Squirrel.Mac and requires a **signed** app.
  It updates from a zip over HTTPS.
- `electron-updater` works with electron-builder's `publish` config and
  supports dmg/zip feeds and differential downloads. Add it as a dependency,
  call `autoUpdater.checkForUpdatesAndNotify()` after `ready`, and publish
  `latest-mac.yml` alongside the artifacts.
- Updates must be signed with the same identity as the installed app; a
  mismatch makes the update fail silently.

For a first release, ship manually and add auto-update once signing is
stable.
