<p align="center">
  <img src="docs/banner.png" alt="Backlot — the control room for Roblox game studios" width="100%">
</p>

<p align="center">
  <a href="https://github.com/codecores/backlot/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/codecores/backlot?color=d9ff3d&labelColor=0b0b0c"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-d9ff3d?labelColor=0b0b0c"></a>
  <a href="https://github.com/codecores/backlot/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/codecores/backlot/ci.yml?branch=main&label=tests&labelColor=0b0b0c"></a>
  <img alt="Windows and macOS" src="https://img.shields.io/badge/platform-Windows%20%C2%B7%20macOS-f2efe6?labelColor=0b0b0c">
  <img alt="English and Turkish" src="https://img.shields.io/badge/languages-EN%20%C2%B7%20TR-f2efe6?labelColor=0b0b0c">
</p>

**Backlot is a desktop app for studios that ship Roblox games.** It publishes your code to live places without opening
Studio, shows what your games are doing right now, and keeps products, revenue and player data one click away. One app
for every game you run.

It talks to Roblox directly through Open Cloud with your own API keys. There is no server, no account and no telemetry:
everything stays on your computer.

> [!IMPORTANT]
> **Backlot is not code-signed.** It is a free, open-source project and does not have paid Apple or Microsoft signing
> certificates, so your operating system warns you the first time you install it:
> - **macOS** blocks the first launch ("Apple could not verify…"). Run `xattr -cr /Applications/Backlot.app` once in
>   Terminal, or allow it under System Settings > Privacy & Security > *Open Anyway*.
> - **Windows** SmartScreen shows "unknown publisher". Choose *More info* > *Run anyway*.
>
> The app is exactly the code in this repository, built by the public [release workflow](.github/workflows/release.yml).
> Details under [Install](#install).

![Overview](docs/screenshots/overview.png)

## Contents

- [What you get](#what-you-get)
- [Install](#install)
- [Quick start](#quick-start)
- [API key permissions](#api-key-permissions)
- [Publishing without Studio](#publishing-without-studio)
- [Revenue and live sales](#revenue-and-live-sales)
- [Updates](#updates)
- [Privacy and security](#privacy-and-security)
- [Development](#development)
- [Contributing](#contributing)
- [License](#license)

## What you get

| | |
|---|---|
| **Publish without Studio** | Push your Rojo project to any number of places in one go. Only the instances Rojo manages are replaced; an independent verifier proves the rest of the place is untouched before anything is uploaded. Saved draft or published. |
| **Live player counts** | Every game, refreshed every 15 seconds. Candlestick history at 1, 5, 15 and 30 minutes, with zoom and pan. |
| **Metrics** | DAU, visits, peak CCU, D1 and D7 retention, play time, revenue, paying players, client FPS and crashes. Breakdowns by device, OS, country, language and place. |
| **Revenue** | Daily revenue from Roblox analytics with no setup, shown in dollars and Robux. Optional live feed that shows each sale the moment it happens. |
| **Products** | Game passes and developer products in one table. Edit names, descriptions and prices. |
| **Player data** | Look up a player and read their DataStore record. The DataStore name and key format are set per game. |
| **Servers** | Open servers per place, average FPS and ping, and a restart-all button for after a release. |
| **Places** | Every place of a game with its ID, and an "Open in Studio" button. |
| **Event calendar** | Edit a schedule that lives in your game's config file, with a diff before anything is written. |
| **Notifications** | A distinct sound for a sale and for a new 24-hour player peak, even when the window is in the background. |
| **English and Turkish** | Follows your system language; switch any time in Settings. |

![Places](docs/screenshots/places.png)

## Install

Download from the [latest release](https://github.com/codecores/backlot/releases/latest).

### Windows (10 or later)

Run `Backlot-Setup-x.y.z.exe`.

> [!WARNING]
> **Unsigned installer.** SmartScreen shows *"Windows protected your PC"* the first time. Choose **More info** >
> **Run anyway**.

### macOS (11 or later)

**Easiest: one command.** Paste this into Terminal. It downloads the latest release, installs it into Applications and
opens it, with no security warning:

```sh
curl -fsSL https://raw.githubusercontent.com/codecores/backlot/main/scripts/install-mac.sh | bash
```

**Or by hand:** open `Backlot-x.y.z-mac-arm64.dmg` (Apple silicon) or `-mac-x64.dmg` (Intel) and drag Backlot to Applications.

> [!WARNING]
> **Not notarized by Apple.** macOS blocks the first launch with *"Apple could not verify Backlot is free of malware"*.
> Press **Done** (do not move it to the Trash), then do **one** of these, once:
>
> **A. Terminal (quickest)**
> ```sh
> xattr -cr /Applications/Backlot.app
> ```
> **B. System Settings** > Privacy & Security > scroll to the bottom > **Open Anyway**.
>
> The same steps are shown in the installer window. The command can be copied from `First launch.txt` inside the disk
> image, or from this page through the *Copy the command* shortcut next to it. You only do this once: later versions
> install themselves from inside the app. On macOS 14 and earlier, right-click the app > *Open* also works.

Why unsigned: signing needs paid certificates issued to a legal entity (Apple Developer Program, Windows code-signing).
You can verify what you run instead: every release is built from a tagged commit by the public workflow in this
repository, or you can [build it yourself](#development).

Publishing additionally needs the tools listed under [Publishing without Studio](#publishing-without-studio).

## Quick start

1. **Add a game.** Paste the game's link, a place ID or the universe ID. Backlot finds the game and all of its places.
   Live player counts work immediately, with no key.

   ![Add game](docs/screenshots/add-game.png)

2. **Add an API key.** Create one in [Creator Hub > Open Cloud > API keys](https://create.roblox.com/dashboard/credentials),
   paste it on the *Keys* page. Backlot asks Roblox what the key is allowed to do and unlocks the matching features.
   You can add several keys; the right one is picked per action by its permissions.

3. **Optional: point to your project folder** (Settings > Games > Edit) to publish from Backlot.

Working in a team? Export your game list once (Settings > Games > Export) and teammates import the file instead of
adding every game by hand. API keys and project folders are never part of that file.

## API key permissions

Give a key only what you need. Add the experience to each permission.

| Feature | Permission |
|---|---|
| Metrics, revenue, candles | `universe.analytics` · read |
| Game info for private games | `universe` · read |
| Products | `game-pass` and `developer-product` · read (write to edit) |
| Player data | `universe-datastores.objects` · read, `universe-datastores.control` · list |
| Live sales | `memory-store.sorted-map` · read |
| Publishing | `universe-places` · write, `legacy-asset` · manage |
| Restart servers | `universe` · write |

A typical split is one read-only key for everyone on the team and one publishing key for the people who ship.

## Publishing without Studio

Rojo syncs code into a place that is open in Studio. Backlot does the same job against the place file in the cloud,
for as many places as you select:

```mermaid
flowchart LR
    A[Download place<br>from the cloud] --> C[Merge:<br>replace only Rojo-managed instances]
    B[rojo build<br>your project] --> C
    C --> D{Verify:<br>everything else identical?}
    D -- yes --> E[Upload<br>saved draft or published]
    D -- no --> F[Stop.<br>Nothing is uploaded]
```

- **The map never leaves the cloud file.** Terrain, models, lighting and everything Rojo does not manage are carried
  over byte-for-meaning from the downloaded place.
- **Verification is independent of the merge.** `engine/rbxl-inspect.mjs` parses the original and the merged file on its
  own and compares every instance and property outside the Rojo-managed tree. Re-serialising a place produces a few
  known harmless encoding differences; the verifier recognises exactly those and blocks the upload on anything else.
- **Three modes.** *Preview changes* uploads nothing and reports what would change. *Saved draft* uploads a version you
  can open in Studio. *Publish* makes it live.
- **A backup of every downloaded place** is kept locally (last five per place).
- **Git aware.** The commit you publish is recorded, and Backlot warns when your checkout is behind its remote.

### Setup

- Your game is a [Rojo](https://rojo.space) project in a git repository.
- [Rokit](https://github.com/rojo-rbx/rokit) is installed, with `rojo` and `lune` in the project's `rokit.toml`
  (or in a parent folder).
- In Backlot: Settings > Games > Edit > choose the project folder, and the Rojo project file for each place.
- If the folder or its parent has a `check.ps1` / `check.sh`, it runs before publishing. Otherwise that step is skipped.

> [!WARNING]
> Backlot uploads to live experiences. For a new project, run *Preview changes*, then upload a *saved draft* and open
> it in Studio before you publish for the first time. Use at your own risk.

## Revenue and live sales

With an analytics key, the Revenue page shows net revenue per day and its split by source (game pass / developer
product), device and country. These are Roblox's own numbers. They arrive about two days late and are never per product.

To see every sale as it happens, add the small server module in [`extras/SalesFeed.luau`](extras/SalesFeed.luau) to
your game. It writes one MemoryStore entry per completed purchase, which Backlot reads every 15 seconds. Setup takes
two call sites: see **[docs/live-sales.md](docs/live-sales.md)**.

Sales from before the module was published can be filled in once: in Creator Hub open **Finances > Transactions**, press
the download button at the top right of the list, and import the file on the Revenue page.

## Updates

Backlot checks GitHub Releases on start and every six hours.

- **Windows:** the new version downloads in the background and installs when you restart.
- **macOS:** the same. Backlot downloads the new disk image itself and swaps the app in place when you restart, so the
  security prompt does not come back. (If the app is running straight from the disk image or from a folder it cannot
  write to, it opens the download page instead: move it to Applications.)

Settings > Updates shows the state and lets you check manually.

## Privacy and security

- **Keys never leave your machine.** They are encrypted with the operating system's credential protection (Windows DPAPI, macOS Keychain)
  and are only used in the main process to call `*.roblox.com`. The interface never sees a key value.
- **No keys are bundled.** Everyone adds their own.
- **No backend, no analytics, no accounts.** The only network traffic is to Roblox and, for updates, to GitHub.
- **Local data** (game list, settings, sales records, place backups) lives in `%APPDATA%/Backlot` on Windows and `~/Library/Application Support/Backlot` on macOS.

Found a security problem? Please open a private advisory on GitHub rather than a public issue.

## Development

```sh
git clone https://github.com/codecores/backlot
cd backlot
npm install
npm run build        # build the interface (Vite)
npm run app          # start Electron
npm test             # end to end: add a game, open its pages, remove it (temporary data folder)
npm run dist         # Windows installer in release/
npm run dist:mac     # macOS disk images (run on a Mac)
```

| Folder | What lives there |
|---|---|
| `core/` | Roblox calls, publishing pipeline, storage. Plain Node, no Electron. |
| `electron/` | Main process, IPC, key store, updater, splash. |
| `src/` | React interface. `src/lang/` holds translations. |
| `engine/` | Place merge (Lune) and the place verifier. |
| `extras/` | Code you add to your own game. |
| `scripts/` | Tests and checks driven through the real app with Playwright. |

Useful checks:

```sh
node scripts/i18n-check.mjs      # every text has a translation, no conflicting keys
node scripts/lang-check.mjs en   # walk every page in a language and list leftover untranslated text
```

### Translations

Text is written in English in the code and wrapped in `t("…")`. A language is a folder of plain objects mapping the
English text to its translation (`src/lang/tr/*.js`, `core/lang/tr-*.mjs`). To add a language, copy those files,
translate the values and register the language code in `src/i18n.js` and `core/i18n.mjs`.

### Releasing

Bump `version` in `package.json`, commit, then push a tag (`git tag v0.3.0 && git push origin v0.3.0`). The *Release*
workflow builds the Windows installer and the macOS disk images and attaches them to the GitHub release. Installed
Windows apps pick the new version up from `latest.yml`.

When run from source, data lives in `data/` next to `package.json`. A team can share its game list by placing a
`studio.json` there (see `studio.example.json`); it is imported once on first run.

## Contributing

Issues and pull requests are welcome. For anything larger than a fix, open an issue first so we can agree on the
approach. Please run `npm test` and `node scripts/i18n-check.mjs` before sending a pull request.

Backlot is not affiliated with or endorsed by Roblox Corporation. Roblox is a trademark of Roblox Corporation.

## License

[MIT](LICENSE)
