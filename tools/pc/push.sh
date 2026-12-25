#!/bin/sh
# Puts the bundle on the branch `compute` (or the one named), where a browser elsewhere can fetch it, and prints its address.
set -e; node tools/pc/build.mjs /tmp/pc >/dev/null 2>&1; export GIT_INDEX_FILE=/tmp/pcidx; rm -f $GIT_INDEX_FILE
for f in /tmp/pc/*; do git update-index --add --cacheinfo 100644,$(git hash-object -w $f),$(basename $f); done
C=$(git commit-tree $(git write-tree) -m "Program for the path search, runs in a browser"); unset GIT_INDEX_FILE; git push -q -f origin $C:refs/heads/${1:-compute} 2>/dev/null; echo https://raw.githubusercontent.com/austinb-hub/MMA/$C/
