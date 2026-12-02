#!/bin/bash
# Installs the laptop school digest: skill, script, launchd job.
# Run from the repo: bash tools/school-digest-mac/install.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
BIN="$HOME/.scotts-world-bin"
AGENT="$HOME/Library/LaunchAgents/com.scotts-world.school-digest.plist"

mkdir -p "$BIN" "$HOME/.claude/skills/school-digest"
cp "$HERE/SKILL.md" "$HOME/.claude/skills/school-digest/SKILL.md"
cp "$HERE/school-digest.sh" "$BIN/school-digest.sh"
chmod +x "$BIN/school-digest.sh"
if [ ! -f "$BIN/school-digest.env" ]; then
  cp "$HERE/school-digest.env.example" "$BIN/school-digest.env"
  echo "Created $BIN/school-digest.env from the example — check it."
fi
MINUTE="$(grep -E '^RUN_MINUTE=' "$BIN/school-digest.env" | cut -d= -f2)"
sed -e "s|__HOME__|$HOME|" -e "s|__MINUTE__|${MINUTE:-0}|" "$HERE/com.scotts-world.school-digest.plist" > "$AGENT"
plutil -lint "$AGENT"
launchctl bootout "gui/$(id -u)" "$AGENT" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$AGENT"
launchctl print "gui/$(id -u)/com.scotts-world.school-digest" | grep -E "state|path =" | head -3
echo "Installed. Runs daily at 17:$(printf %02d "${MINUTE:-0}"). Log: /tmp/school-digest.log"
