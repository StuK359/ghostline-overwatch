#!/bin/bash
# Installs the Ghostline server as a systemd *user* service on Linux: it starts at boot, restarts if it stops,
# and keeps the deck's data current with no one logged in. No root needed except for one `loginctl` call.
#   ./install-linux.sh                  serve on this machine only (http://localhost:8077)
#   HOST=0.0.0.0 ./install-linux.sh     also accept connections from your network
#   PORT=9000 ./install-linux.sh        use another port
# Run it again any time to apply new settings. ./uninstall-linux.sh removes it.
set -euo pipefail
cd "$(dirname "$0")"; DIR="$(pwd -P)"
UNIT=ghostline.service
UNITDIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
PORT="${PORT:-8077}"; HOST="${HOST:-127.0.0.1}"
REFRESH_MINUTES="${REFRESH_MINUTES:-60}"; CRASH_HOURS="${CRASH_HOURS:-6}"

command -v systemctl >/dev/null || { echo "systemd was not found. Run it in the foreground (node server.js) or with Docker instead."; exit 1; }
NODE="$(command -v node || true)"
[ -n "$NODE" ] || { echo "Node.js is not installed. See https://nodejs.org/en/download (version 18 or newer)."; exit 1; }
MAJOR="$("$NODE" -p 'process.versions.node.split(".")[0]')"
[ "$MAJOR" -ge 18 ] || { echo "Node $MAJOR is too old; version 18 or newer is needed."; exit 1; }
command -v curl  >/dev/null || { echo "curl is missing (Debian/Ubuntu: sudo apt install curl)."; exit 1; }
command -v unzip >/dev/null || { echo "unzip is missing (Debian/Ubuntu: sudo apt install unzip)."; exit 1; }

mkdir -p "$DIR/logs" "$DIR/data" "$UNITDIR"
cat > "$UNITDIR/$UNIT" <<EOF
[Unit]
Description=Ghostline: Global Overwatch deck server
After=network-online.target
Wants=network-online.target

[Service]
WorkingDirectory=$DIR
ExecStart=$NODE $DIR/server.js
Environment=PORT=$PORT HOST=$HOST REFRESH_MINUTES=$REFRESH_MINUTES CRASH_HOURS=$CRASH_HOURS
Environment=PATH=/usr/local/bin:/usr/bin:/bin:$(dirname "$NODE")
Restart=always
RestartSec=30
StandardOutput=append:$DIR/logs/ghostline.log
StandardError=append:$DIR/logs/ghostline.log

[Install]
WantedBy=default.target
EOF

systemctl --user daemon-reload
systemctl --user enable "$UNIT" >/dev/null
systemctl --user restart "$UNIT"
# Keep the service running after you log out and start it at boot.
loginctl show-user "$USER" -p Linger 2>/dev/null | grep -q yes || {
  echo "Allowing the service to run while you are logged out (asks for your password once):"
  sudo loginctl enable-linger "$USER" || echo "Could not enable linger; the server will stop when you log out."; }
sleep 3
systemctl --user --no-pager --lines=0 status "$UNIT" | head -3 || true
echo "Installed. Deck:   http://localhost:$PORT/"
echo "Health:            http://localhost:$PORT/healthz   (the first data refresh starts about 15 seconds after launch and takes 1-3 minutes)"
echo "Log:               $DIR/logs/ghostline.log"
[ "$HOST" = "0.0.0.0" ] && echo "Listening on all interfaces: other machines can reach it on port $PORT (open it in your firewall if needed)."
exit 0
