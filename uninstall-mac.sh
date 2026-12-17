#!/bin/bash
# Stops the Ghostline server and removes its launch agent. The folder and its data are left in place.
LABEL=com.ghostline.overwatch
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null && echo "Stopped." || echo "It was not running."
rm -f "$HOME/Library/LaunchAgents/$LABEL.plist" && echo "Launch agent removed."
