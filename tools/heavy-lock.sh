#!/bin/sh
# Whole-fight batches and full test runs use every core and a lot of memory: one at a time on this machine.
# usage: tools/heavy-lock.sh npm test
exec flock -w 3600 /tmp/headkicked-heavy.lock "$@"
