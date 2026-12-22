#!/bin/sh
# The build machine has 2 cores and no GPU: only one headless browser at a time.
# usage: tools/browser-lock.sh node tools/whatever.mjs
exec flock -w 900 /tmp/headkicked-browser.lock "$@"
