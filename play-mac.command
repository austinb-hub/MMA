#!/bin/bash
# Double-click this to play HEADKICKED with a friend from this Mac.
cd "$(dirname "$0")" || exit 1
# A window opened by double-click does not know what a shell profile adds.
export PATH="$PATH:/usr/local/bin:/opt/homebrew/bin:$HOME/.volta/bin:$HOME/.local/share/fnm/aliases/default/bin"
[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1
printf '\033]0;HEADKICKED\007'
if ! command -v node >/dev/null 2>&1; then
  echo
  echo "  This needs Node.js, a free program that runs the game. It is not on this Mac yet."
  echo
  echo "    1. The download page opens now. Get the version marked LTS and install it."
  echo "    2. Close this window and double-click play-mac.command again."
  echo
  echo "  Page: https://nodejs.org/en/download"
  echo
  read -r -p "  Press Return. " _
  open "https://nodejs.org/en/download"
  exit 1
fi
node tools/host.mjs "$@"
echo
read -r -p "  Press Return to close. " _
