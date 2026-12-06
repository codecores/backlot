# Security

Backlot stores Roblox Open Cloud API keys and uploads to live experiences, so we take reports seriously.

## Reporting a vulnerability

Please **do not open a public issue**. Report privately through GitHub:
[Security > Report a vulnerability](https://github.com/codecores/backlot/security/advisories/new).

Include what you found, how to reproduce it and which version you used. You will get a reply within a few days.

## What is in scope

- Anything that could expose an API key (to the interface, to disk in plain text, to the network other than `*.roblox.com`).
- Anything that makes the publishing pipeline upload a place that differs from what the verifier approved.
- Code execution or file access through content the app displays (game names, place names, sales records, update metadata).

## How keys are handled

- Keys are encrypted with the operating system's credential protection (Windows DPAPI, macOS Keychain) and stored in the
  app's data folder. They are decrypted only in the main process.
- The interface runs sandboxed with context isolation; it can call a fixed list of functions and never receives a key value.
- No key is bundled with the app, and Backlot has no backend: requests go to Roblox and, for update checks, to GitHub.

## Supported versions

Only the latest release receives fixes.
