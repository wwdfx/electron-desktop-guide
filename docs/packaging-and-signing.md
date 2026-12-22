# Packaging, signing and notarisation (macOS and Windows)

Running `npm start` is development. Shipping to other people means producing a
platform package and getting macOS Gatekeeper / Windows SmartScreen to trust
it. The source and the `build` config in `package.json` are shared; only the
output formats and signing steps differ.

## Build with electron-builder

The `build` block in `package.json` configures electron-builder:

```bash
# macOS (run on a Mac)
npm run dist:mac            # dmg + zip, arm64 and x64
npm run dist:mac:arm64      # Apple Silicon only
npm run dist:mac:universal  # one universal binary

# Windows (run on Windows)
npm run dist:win            # NSIS installer (.exe), x64
```

Output goes to `release/`:

```
release/
  mac-arm64/Electron Desktop Guide.app
  mac/Electron Desktop Guide.app
  Electron Desktop Guide-1.0.0-arm64.dmg
  Electron Desktop Guide-1.0.0-arm64-mac.zip
  Electron Desktop Guide Setup 1.0.0.exe      # Windows NSIS installer
  win-unpacked/Electron Desktop Guide.exe     # unpacked Windows app
```

Key options used here:

- `appId` — reverse-DNS identifier (`dev.wwdfx.electrondesktopguide`).
  On macOS it is the bundle identifier; on Windows it becomes the
  AppUserModelID. It identifies the app to the OS, the Keychain, permissions
  and updates. Pick one you own and never change it after release.
- `productName` — name shown in the Dock, menu bar and Finder.
- `win.target` — `nsis` builds a standard Windows installer; `portable`
  builds a single self-contained `.exe`; `msi`/`appx` exist for enterprise or
  Store distribution. `nsis.oneClick: false` gives a normal wizard where the
  user can choose the install folder.
- `files` — what gets packed into `app.asar` (here `src/**/*` and
  `package.json`). Exclude tests, docs and `.env` files.
- `mac.category` — App Store category (`public.app-category.developer-tools`).
- `mac.target` — `dmg` for drag-to-Applications distribution, `zip` for
  auto-update feeds and some direct downloads.
- `hardenedRuntime`, `entitlements`, `entitlementsInherit` — needed once you
  sign with a Developer ID (see below).
- `extendInfo` — extra keys merged into `Info.plist`, such as permission
  usage strings.

## Architectures

- **macOS:** Apple Silicon Macs run `arm64`; older Intel Macs run `x64`.
  Rosetta 2 lets Apple Silicon run Intel apps, so an `x64` build works
  everywhere but is slower on new machines. Build both separately or build a
  `universal` binary (one download, roughly double the size).
- **Windows:** almost all machines are `x64` (Windows on ARM can run x64 via
  emulation; native `arm64` builds exist but are rarely needed for a first
  release). `npm run dist:win` produces an x64 installer.

Electron's own binaries are prebuilt per architecture; electron-builder
downloads them during the build, so the first build needs network access.
Cross-building a Windows installer from macOS requires Wine and is fragile —
build each platform on its own OS (CI runners are the usual answer).

### Icons

- **macOS:** put a 1024×1024 `icon.icns` in `build/` (or `icon.png`;
  electron-builder converts). Expects rounded-square artwork with transparent
  margins and its own shadow; do not pre-round the corners.
- **Windows:** put a multi-size `icon.ico` (16, 24, 32, 48, 64, 128, 256 px)
  in `build/`. electron-builder can also convert from a 256+ px `icon.png`.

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
   codesign --verify --deep --strict --verbose=2 "release/mac-arm64/Electron Desktop Guide.app"
   codesign -dv --verbose=4 "release/mac-arm64/Electron Desktop Guide.app"
   spctl -a -vvv -t install "release/mac-arm64/Electron Desktop Guide.app"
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
ditto -c -k --keepParent "release/mac-arm64/Electron Desktop Guide.app" app.zip
xcrun notarytool submit app.zip --apple-id "$APPLE_ID" \
  --password "$APPLE_APP_SPECIFIC_PASSWORD" --team-id "$APPLE_TEAM_ID" --wait
xcrun stapler staple "release/mac-arm64/Electron Desktop Guide.app"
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

## Windows packaging and signing

### NSIS installer

`npm run dist:win` runs electron-builder and produces an NSIS installer plus
`win-unpacked/`. The installer:

- installs per-user or per-machine depending on config and user choice,
- creates Start Menu and desktop shortcuts whose AppUserModelID matches
  `appId` (this is what makes Windows notifications work after install),
- registers the app in Add/Remove Programs with an uninstaller.

`nsis.oneClick: false` in `package.json` turns the one-click silent install
into a normal wizard with a directory picker. Other useful options:
`perMachine`, `allowElevation`, `deleteAppDataOnUninstall`,
`artifactName`.

### Code signing (Authenticode)

An unsigned installer triggers **SmartScreen**: "Windows protected your PC".
Users can click More info → Run anyway, but signing avoids the warning and
lets the publisher name appear.

1. Buy a code-signing certificate (an OV certificate builds SmartScreen
   reputation over time; an EV certificate gives immediate reputation on most
   Windows versions). It usually comes as a `.pfx`/`.p12` or on a hardware
   token/cloud HSM.
2. Provide it to electron-builder:
   ```bash
   set CSC_LINK=C:\path\to\cert.pfx
   set CSC_KEY_PASSWORD=...
   npm run dist:win
   ```
   For a hardware token or cloud signing (Azure Trusted Signing, DigiCert
   KeyLocker, etc.), use a custom signing hook or `sign` tool such as
   `@electron/windows-sign`.
3. Verify:
   ```powershell
   Get-AuthenticodeSignature "release\Electron Desktop Guide Setup 1.0.0.exe"
   signtool verify /pa /v "release\Electron Desktop Guide Setup 1.0.0.exe"
   ```

Sign both the installer and the app executable; electron-builder signs the
bundled `.exe` files and the NSIS installer when credentials are configured.
Timestamps matter: use an RFC 3161 timestamp server so signatures stay valid
after the certificate expires.

### SmartScreen and antivirus

- SmartScreen reputation is tied to the signing certificate and download
  volume; a brand-new OV certificate still shows warnings until reputation
  accumulates. EV certificates or submitting the installer to Microsoft can
  shorten this.
- Unsigned Electron apps are sometimes flagged heuristically by antivirus
  engines because they bundle a full Chromium/Node runtime. Signing and
  building with a clean NSIS installer helps; false positives can be
  submitted to Microsoft's Defender portal.
- Do not compress the installer with unusual packers; keep the default NSIS
  settings unless you have a reason.

## Gatekeeper and quarantine (macOS)

When a browser downloads your `.dmg`/`.zip`, macOS adds the
`com.apple.quarantine` extended attribute. On first launch Gatekeeper checks
signature + notarisation ticket:

- signed, notarised, stapled → opens normally;
- signed but notarised → "Apple could not verify…" warning;
- unsigned → "cannot be opened because the developer cannot be verified".

Apps built and run locally are not quarantined, which is why an unsigned
build works on the developer's own Mac.

## Distribution

- **Direct download** — host the signed/notarised `.dmg`/`.zip` for macOS and
  the signed NSIS `.exe` for Windows. Simple and common for indie/desktop
  tools.
- **Mac App Store** — different certificate (Apple Distribution / Mac
  Installer), sandbox required, App Store Connect upload, review. Electron
  works there but several APIs (auto-update outside the store, some
  filesystem access) behave differently.
- **Microsoft Store** — optional `appx`/MSIX packaging or WinGet; not
  required for most desktop apps. Publishing an installer to **WinGet** is a
  nice extra for developer tools.
- **Homebrew Cask** — a cask formula pointing at your dmg is a nice extra for
  developer tools.

## Auto-update

- **macOS:** built-in `autoUpdater` uses Squirrel.Mac and requires a signed
  app; it updates from a zip over HTTPS. `electron-updater` works with
  electron-builder's `publish` config and supports dmg/zip feeds.
- **Windows:** built-in `autoUpdater` uses Squirrel.Windows and expects its
  own installer format; with NSIS, `electron-updater` is the common choice.
  It downloads the next installer in the background and runs it on restart.
- Updates must be signed with the same identity/certificate as the installed
  app on each platform; a mismatch makes the update fail silently.

For a first release, ship manually and add auto-update once signing is
stable.
