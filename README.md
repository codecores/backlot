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
- [Game settings](#game-settings)
- [Publishing without Studio](#publishing-without-studio)
- [Revenue and live sales](#revenue-and-live-sales)
- [Player data](#player-data)
- [Event calendar](#event-calendar)
- [App settings](#app-settings)
- [Updates](#updates)
- [Troubleshooting](#troubleshooting)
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

![Metrics](docs/screenshots/censored-metrics.png)
<p align="center"><sub>A real studio's metrics page. The numbers are theirs, so they stay censored. Yours will not be.</sub></p>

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
   paste it on the *API keys* page. Backlot asks Roblox what the key is allowed to do and unlocks the matching features.
   You can add several keys; the right one is picked per action by its permissions.

3. **Optional: link your code** to publish from Backlot. Settings > Project folders > *Find projects in a folder*, then
   pick the folder where your game code lives. See [Game settings](#game-settings).

The first-run wizard walks through the same three steps; in its key step each required permission turns green as soon
as one of your keys has it, so you can see what is still missing.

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

The *API keys* page lists every key with its permissions and shows which features are unlocked and which permission a
locked feature is waiting for. Keys can be added and removed there at any time.

## Game settings

Everything Backlot knows about a game is in Settings > Games > *Edit*. Only the first two rows are needed to get going;
the rest switch on one feature each.

| Setting | What it is for | Default |
|---|---|---|
| **Name, places** | Which places belong to the game. *Refresh from Roblox* picks up places you created later. | read from Roblox |
| **Rojo project file** (per place) | The `*.project.json` that is built for that place when publishing. | `default.project.json` |
| **Project folder** | Where the game's code is on this computer. Needed for publishing and the event calendar only. | none |
| **Player data DataStore name** | The DataStore the *Player data* tab reads. | `PlayerData` |
| **Player key format** | The key of one player's record; `{userId}` is replaced with the user ID. | `player_{userId}` |
| **Live sales list** | The MemoryStore list name used by the live sales module (its `MAP_NAME`). Leave empty if you do not use it. | none |
| **Event schedule file** | The config file that holds the event schedule, relative to the project folder. Leave empty to hide the *Events* tab. | none |

**Linking project folders.** Two ways, use whichever fits:

- *Find projects in a folder* (Settings > Project folders): pick one game's repository **or** a folder that holds several
  games. Backlot looks at that folder and one level below, and links each game to the Rojo project that names one of its
  places in `servePlaceIds` or whose folder or project name matches the game's name.
- *Choose folder* on a single game in the list, when the names do not match.

The folder is stored per computer and is not part of an exported game list.

**Sharing the list.** Settings > Games > *Export* saves the games and their settings to a file; teammates *Import* it.
Games that are already in their list are skipped.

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
- In Backlot the game is linked to its project folder ([Game settings](#game-settings)) and each place has its Rojo
  project file.
- If the folder or its parent has a `check.ps1` / `check.sh`, it runs before publishing. Otherwise that step is skipped.

> [!WARNING]
> Backlot uploads to live experiences. For a new project, run *Preview changes*, then upload a *saved draft* and open
> it in Studio before you publish for the first time. Use at your own risk.

## Revenue and live sales

The Revenue page combines up to three sources. You can start with the first one alone.

| Source | Setup | What it gives | Delay |
|---|---|---|---|
| **Roblox analytics** | An API key with `universe.analytics` · read | Net revenue per day; split by source (game pass / developer product), device and country; paying players | about 2 days |
| **Live sales feed** | A small module in your game ([docs/live-sales.md](docs/live-sales.md)) and a key with `memory-store.sorted-map` · read | Every sale as it happens: product, price, place, buyer; per-product totals; sales by hour; a notification with sound | 15 seconds |
| **Sales export** | A CSV you download from Creator Hub | The same per-sale detail for the past | whenever you import |

How they are combined: each day of each game is counted from **one** source, never added together. When Roblox analytics
has the day, its number is used (it is Roblox's final total); the most recent days come from the live feed and imported
exports. A sale that is in both the export and the live feed is counted once.

![Revenue](docs/screenshots/censored-revenue.png)
<p align="center"><sub>Live sales, totals, daily earnings and the splits by source, device and country. Nice try.</sub></p>

### Turning on live sales

1. Add [`extras/SalesFeed.luau`](extras/SalesFeed.luau) to your game and call it from your purchase code (two call
   sites: [docs/live-sales.md](docs/live-sales.md)).
2. Publish the game.
3. In Backlot: Settings > Games > *Edit* > **Live sales list** = the module's `MAP_NAME` (`BacklotSales` unless you changed it).
4. Add an API key with `memory-store.sorted-map` · read.
5. Fill in the history once: in Creator Hub open **Finances > Transactions**, press the download button at the top right
   of the list, then *Import sales export* on the Revenue page.

If no game has a live sales list set, the Live sales card says so and links to these steps.

### How the numbers are calculated

- **Your earnings** are 70% of the price, rounded the way Roblox pays them: rounded to the nearest Robux for game
  passes, rounded up for developer products, from the list price.
- **Dollars** are earnings × the DevEx rate in Settings (default 0.0038 $/R$). Robux is always shown next to it.
- **Rewarded ads** are counted ("ads watched today") but carry no revenue: Roblox does not report ad earnings per view
  or through any API key.
- **Days are UTC**, like Roblox's own reports.

Sales records contain buyer user IDs. They are stored only on your computer.

## Player data

The *Player data* tab finds a player by username or user ID and shows their saved record as a tree. It is read-only.

It reads one entry from a standard DataStore: the store named in **Player data DataStore name** and the key built from
**Player key format** ([Game settings](#game-settings)). It works with any save library that writes one entry per
player, for example `player_12345` in `PlayerData`. Ordered DataStores and saves split across several keys are not
supported. Needs `universe-datastores.objects` · read; listing the stores needs `universe-datastores.control` · list.

## Event calendar

Optional, and opinionated: the *Events* tab edits a schedule that lives in your game's Luau config, for timed events
whose multipliers every server works out from the clock. It appears when **Event schedule file** is set and the file
contains a block in this shape:

```lua
Config.ADMIN_ABUSE = {
	countdownDays = 7,
	schedule = {
		-- 2027-01-15 18:00 → 19:00 UTC
		{ id = "Winter2027", startsAt = 1800036000, endsAt = 1800039600, luck = 2, coins = 1.5 },
	},
}
```

`id`, `startsAt` and `endsAt` (Unix seconds, UTC) are required; every other number is a multiplier your game
defines. Backlot shows the difference before writing, keeps your comments and line endings, and only changes the file:
committing and publishing stay with you (the *Release* tab). If your game schedules events differently, leave the field
empty.

## App settings

| Setting | What it does |
|---|---|
| **Language** | System, English or Türkçe. |
| **Design style, theme** | "Street" or "Classic" look; light, dark or system theme. |
| **DevEx rate** | Converts earnings to dollars everywhere in the app. |
| **Live player sampling** | How often the player count is written to the local log while the app is open (the live number on screen refreshes every 15 seconds regardless). |
| **Run code checks before publishing** | Default for the check step on the Release tab. |
| **Notifications** | For a new sale and for a new 24-hour player peak: system notification and sound, each on or off, with a preview button. A peak needs at least 10 players and repeats at most every 5 minutes while the count keeps climbing. |
| **Updates** | Installed version, update state, manual check. |
| **Games** | Add, edit, import, export. |
| **Project folders** | Link games to their code. |
| **App data** | Opens the data folder; *Show setup again* reopens the first-run wizard. |

Notifications and live numbers only work while Backlot is running; it has no background service.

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

Found a security problem? Please open a private advisory on GitHub rather than a public issue ([SECURITY.md](SECURITY.md)).

## Troubleshooting

| What you see | Why, and what to do |
|---|---|
| **"No authorized API key…"** on a page | None of your keys has the permission named in the message, or the game was not added to that permission in Creator Hub. The *API keys* page shows what each key can do. |
| **Live sales card says "not connected"** | No game has a *Live sales list* name. Set it in Settings > Games > Edit ([steps](#turning-on-live-sales)). A game added by hand starts without it, even if the module already runs in the game. |
| **Live sales connected but empty** | The feed starts with the first sale after the module was published; servers that were already running report nothing until they restart. Test purchases in Studio never appear (Studio has its own MemoryStore). |
| **Revenue ends two days ago** | Roblox analytics publishes daily revenue about two days late. The live feed or an import fills the gap. |
| **"Roblox rate limit reached"** | Too many requests in a short time, usually right after opening several pages. Wait a minute and refresh. |
| **Upload fails with "409 Server is busy"** | Roblox refuses rapid uploads to the same place. Send it again a few minutes later. |
| **Release tab says "Project folder required"** | The game is not linked to its code on this computer ([Game settings](#game-settings)). |
| **rojo or lune "not found"** | Run `rokit install` in the folder that has `rokit.toml`, then reopen the Release tab. |
| **A place shows 0 servers but players are in it** | The public server list does not include reserved (private) servers. The place breakdown on the Summary and Servers tabs comes from analytics instead. |
| **macOS says the app could not be verified** | Expected for an unsigned app: see [Install](#install). |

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
node scripts/i18n-check.mjs         # every text has a translation, no conflicting keys
node scripts/lang-check.mjs en      # walk every page in a language and list leftover untranslated text
node scripts/onboarding-test.mjs    # first-run wizard with an empty game list
node scripts/folders-test.mjs       # project folder matching
node scripts/transfer-test.mjs      # game list export / import
node scripts/sales-import-test.mjs  # sales export import
```

### Translations

Text is written in English in the code and wrapped in `t("…")`. A language is a folder of plain objects mapping the
English text to its translation (`src/lang/tr/*.js`, `core/lang/tr-*.mjs`). To add a language, copy those files,
translate the values and register the language code in `src/i18n.js` and `core/i18n.mjs`.

When run from source, data lives in `data/` next to `package.json`. A `studio.json` placed next to `package.json`
(see `studio.example.json`) is imported once on first run, which is handy for a team's own builds.

### Releasing

Bump `version` in `package.json`, commit, then push a tag (`git tag v0.3.0 && git push origin v0.3.0`). The *Release*
workflow builds the Windows installer and the macOS disk images and attaches them to the GitHub release. Installed apps
on both platforms pick the new version up from there.

## Contributing

Issues and pull requests are welcome. For anything larger than a fix, open an issue first so we can agree on the
approach. Please run `npm test` and `node scripts/i18n-check.mjs` before sending a pull request.

Backlot is not affiliated with or endorsed by Roblox Corporation. Roblox is a trademark of Roblox Corporation.

## License

[MIT](LICENSE)
