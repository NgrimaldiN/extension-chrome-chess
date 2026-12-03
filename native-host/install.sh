#!/bin/sh
# Registers the Cold Turkey bridge with Chrome and creates the Cold Turkey
# "Chess" block it starts. macOS only.
#
#   native-host/install.sh                 for the unpacked extension in this repo
#   native-host/install.sh <extension-id>  for another install (e.g. the store build)
set -eu

HOST_NAME="com.notiltchess.coldturkey"
HOST_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_DIR="$(dirname "$HOST_DIR")"
HOST_PATH="$HOST_DIR/no_tilt_chess_host.py"
COLD_TURKEY="/Applications/Cold Turkey Blocker.app/Contents/MacOS/Cold Turkey Blocker"
MANIFEST_DIR="$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts"

# Chrome derives an unpacked extension's id from its folder path.
EXTENSION_ID="${1:-$(/usr/bin/python3 -c '
import hashlib, sys
digest = hashlib.sha256(sys.argv[1].encode()).hexdigest()[:32]
print("".join(chr(ord("a") + int(c, 16)) for c in digest))
' "$REPO_DIR")}"

chmod +x "$HOST_PATH"
mkdir -p "$MANIFEST_DIR"
cat > "$MANIFEST_DIR/$HOST_NAME.json" <<EOF
{
  "name": "$HOST_NAME",
  "description": "No Tilt Chess bridge to Cold Turkey Blocker",
  "path": "$HOST_PATH",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://$EXTENSION_ID/"]
}
EOF
echo "Registered $HOST_NAME for chrome-extension://$EXTENSION_ID/"

if "$COLD_TURKEY" -list-blocks 2>/dev/null | grep -qx "Chess"; then
  echo "Cold Turkey block \"Chess\" already exists"
else
  "$COLD_TURKEY" -add-block "Chess"
  "$COLD_TURKEY" -add "Chess" -web "chess.com"
  echo "Created Cold Turkey block \"Chess\" (chess.com)"
fi
