#!/bin/bash
# Installs the Ghostline server as a macOS launch agent: it starts when you log in, restarts if it stops,
# and keeps the deck's data current with no one watching.
#   ./install-mac.sh                    serve on this Mac only (http://localhost:8077)
#   HOST=0.0.0.0 ./install-mac.sh       also accept connections from your network / a router port-forward
#   PORT=9000 ./install-mac.sh          use another port
# Run it again any time to apply new settings. ./uninstall-mac.sh removes it.
set -euo pipefail
cd "$(dirname "$0")"; DIR="$(pwd -P)"
LABEL=com.ghostline.overwatch
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
PORT="${PORT:-8077}"; HOST="${HOST:-127.0.0.1}"
REFRESH_MINUTES="${REFRESH_MINUTES:-60}"; CRASH_HOURS="${CRASH_HOURS:-6}"

# macOS privacy protection stops background services from reading Desktop, Documents, Downloads and iCloud Drive.
case "$DIR" in
  "$HOME/Desktop"*|"$HOME/Documents"*|"$HOME/Downloads"*|"$HOME/Library/Mobile Documents"*)
    echo "This folder is inside Desktop, Documents, Downloads or iCloud Drive:"
    echo "  $DIR"
    echo "macOS will not let a login service read files there. Move it first, for example:"
    echo "  mv \"$DIR\" ~/ghostline-server && cd ~/ghostline-server && ./install-mac.sh"
    exit 1;;
esac

NODE="$(command -v node || true)"
[ -n "$NODE" ] || { echo "Node.js is not installed. Install it first:  brew install node   (or https://nodejs.org/)"; exit 1; }
MAJOR="$("$NODE" -p 'process.versions.node.split(".")[0]')"
[ "$MAJOR" -ge 18 ] || { echo "Node $MAJOR is too old; version 18 or newer is needed (brew upgrade node)."; exit 1; }
command -v curl  >/dev/null || { echo "curl is missing."; exit 1; }
command -v unzip >/dev/null || { echo "unzip is missing."; exit 1; }

mkdir -p "$DIR/logs" "$DIR/data" "$HOME/Library/LaunchAgents"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$NODE</string><string>$DIR/server.js</string></array>
  <key>WorkingDirectory</key><string>$DIR</string>
  <key>EnvironmentVariables</key><dict>
    <key>PORT</key><string>$PORT</string>
    <key>HOST</key><string>$HOST</string>
    <key>REFRESH_MINUTES</key><string>$REFRESH_MINUTES</string>
    <key>CRASH_HOURS</key><string>$CRASH_HOURS</string>
    <key>PATH</key><string>/usr/bin:/bin:/usr/sbin:/sbin:$(dirname "$NODE")</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>StandardOutPath</key><string>$DIR/logs/ghostline.log</string>
  <key>StandardErrorPath</key><string>$DIR/logs/ghostline.log</string>
</dict></plist>
EOF

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
sleep 1
# Anything else still holding the port (for example a copy started by hand with `node server.js`) would make the
# service fail with "address already in use" every 30 seconds. Say so rather than guess what to stop.
if command -v lsof >/dev/null && lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port $PORT is already in use by:"
  lsof -nP -iTCP:"$PORT" -sTCP:LISTEN
  echo
  echo "Stop that process (if it is an old Ghostline started by hand:  kill \$(lsof -tiTCP:$PORT -sTCP:LISTEN) ),"
  echo "or install on another port:  PORT=9000 ./install-mac.sh"
  rm -f "$PLIST"; exit 1
fi
launchctl bootstrap "gui/$(id -u)" "$PLIST"
launchctl kickstart -k "gui/$(id -u)/$LABEL"
sleep 3
echo "Installed. Deck:   http://localhost:$PORT/"
echo "Health:            http://localhost:$PORT/healthz   (the first data refresh starts about 15 seconds after launch and takes 1-3 minutes)"
echo "Log:               $DIR/logs/ghostline.log"
[ "$HOST" = "0.0.0.0" ] && echo "Listening on all interfaces: other machines can reach it on port $PORT."
exit 0
