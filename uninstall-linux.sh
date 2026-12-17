#!/bin/bash
# Stops the Ghostline server and removes its systemd user service. The folder and its data are left in place.
UNIT=ghostline.service
UNITDIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
systemctl --user disable --now "$UNIT" 2>/dev/null && echo "Stopped." || echo "It was not running."
rm -f "$UNITDIR/$UNIT" && systemctl --user daemon-reload && echo "Service removed."
