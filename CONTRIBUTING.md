# Contributing

Thanks for helping. Bug reports, fixes and translations are all welcome.

## Before you start

For anything larger than a fix, open an issue first so we can agree on the approach before you spend time on it.

## Setup

```sh
npm install
npm run build
npm run app
```

Data lives in `data/` when you run from source. Add a game from the interface; an API key is only needed for the
features that use it.

## Checks to run before a pull request

```sh
npm run build
node scripts/i18n-check.mjs        # every text has a translation, no conflicting keys
npm test                           # add a game, open its pages, remove it (real app, temporary data)
node scripts/onboarding-test.mjs   # first-run wizard with an empty game list
node scripts/transfer-test.mjs     # game list export / import
```

CI runs the same on Windows and macOS.

## Conventions

- **User-visible text is written in English and wrapped in `t("…")`**, with the Turkish translation added to the matching
  file in `src/lang/tr/` or `core/lang/`. Use placeholders (`t("{n} places", { n })`), never string concatenation.
- **Keys stay in the main process.** Nothing in `src/` may receive a key value.
- **The publishing pipeline is conservative on purpose.** A change that makes the verifier accept more differences needs
  a clear explanation and a measured example.
- Keep changes focused; unrelated refactors make review slow.

## Translations

To add a language, copy the Turkish files, translate the values and register the language code in `src/i18n.js` and
`core/i18n.mjs`. `node scripts/lang-check.mjs <code>` walks every page and lists text that is still untranslated.

## Security issues

Do not open a public issue: see [SECURITY.md](SECURITY.md).
