#!/bin/sh
# Rebuild creature models: tools/creatures/build.sh dragon|magnus [SIZE=512 for a quick look]
set -e
cd "$(dirname "$0")/../.."
who=$1; shift
export CREATURE_TMP="${CREATURE_TMP:-${TMPDIR:-/tmp}/el3d-creatures}"
mkdir -p "$CREATURE_TMP"
blender -b -P "tools/creatures/$who.py" -- OUT="$CREATURE_TMP" "$@" 2>&1 | grep -v 'WARNING\|^Blender'
mise exec -- node tools/creatures/pack.mjs "$who"
