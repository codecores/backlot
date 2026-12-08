#!/bin/bash
# Installs the latest Backlot release into /Applications on macOS.
#   curl -fsSL https://raw.githubusercontent.com/codecores/backlot/main/scripts/install-mac.sh | bash
# Files downloaded with curl are not quarantined, so the app opens without the Gatekeeper warning that the unsigned
# disk image triggers when it is downloaded with a browser.
set -euo pipefail

if [ "$(uname -s)" != "Darwin" ]; then
	echo "This installer is for macOS." >&2
	exit 1
fi
case "$(uname -m)" in
	arm64) arch="arm64" ;;
	x86_64) arch="x64" ;;
	*) echo "Unsupported CPU: $(uname -m)" >&2; exit 1 ;;
esac
# A terminal running under Rosetta reports x86_64 on Apple silicon: install the native build anyway
if [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = "1" ]; then arch="arm64"; fi

echo "Looking up the latest Backlot release..."
# Newest release that already has a macOS download (a release that is still being built has none yet)
url=$(curl -fsSL "https://api.github.com/repos/codecores/backlot/releases?per_page=10" | grep -o "https://[^\"]*-mac-${arch}\.dmg" | head -n 1)
if [ -z "$url" ]; then
	echo "No macOS download found in the latest release." >&2
	exit 1
fi

tmp=$(mktemp -d)
mount="$tmp/mount"
trap 'hdiutil detach "$mount" -quiet 2>/dev/null || true; rm -rf "$tmp"' EXIT

echo "Downloading $(basename "$url")..."
curl -fL --progress-bar "$url" -o "$tmp/Backlot.dmg"
mkdir "$mount"
hdiutil attach "$tmp/Backlot.dmg" -nobrowse -quiet -mountpoint "$mount"

dest="${BACKLOT_INSTALL_DIR:-/Applications}"
echo "Installing to $dest/Backlot.app..."
rm -rf "$dest/Backlot.app"
cp -R "$mount/Backlot.app" "$dest/"
xattr -cr "$dest/Backlot.app" 2>/dev/null || true

echo "Done. Opening Backlot."
if [ -z "${BACKLOT_NO_OPEN:-}" ]; then
	open "$dest/Backlot.app"
fi
