#!/bin/sh
# Play HEADKICKED with a friend from this computer:  ./play-linux.sh   (or double-click it and choose "Run in Terminal")
cd "$(dirname "$0")" || exit 1
[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1
if ! command -v node >/dev/null 2>&1; then
  echo
  echo "  This needs Node.js 22 or 24, which is not on this computer yet."
  echo "  Get it from https://nodejs.org/en/download (the version in your package manager may be too old), then start this again."
  echo
  printf '  Press Return to close. '; read -r _
  exit 1
fi
node tools/host.mjs "$@"
echo
printf '  Press Return to close. '; read -r _
