#!/bin/sh
# Starts Sales Helper. The first run needs internet (packages + speech models); after that it works offline.
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Install it from https://nodejs.org (version 18 or newer), then run this again."
  exit 1
fi
[ -d node_modules ] || npm install || exit 1
ls models/*.tar.gz >/dev/null 2>&1 || npm run setup || exit 1
exec npm start
