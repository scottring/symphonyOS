#!/bin/bash
# The 5pm school digest, run by Claude on Scott's laptop (spec
# docs/superpowers/specs/2026-12-02-school-digest-on-mac-design.md).
# Scheduled by launchd (com.scotts-world.school-digest); launchd runs a missed
# time on wake, so a laptop asleep at 5pm runs it when it opens.
#
# Settings live in $SCHOOL_DIGEST_HOME/school-digest.env (see
# school-digest.env.example). The skill it runs is ~/.claude/skills/school-digest.
# A failure is never silent: Mac notification + iMessage to Scott.
set -u

HOME_DIR="${SCHOOL_DIGEST_HOME:-$HOME/.scotts-world-bin}"
LOG="${SCHOOL_DIGEST_LOG:-/tmp/school-digest.log}"
STAMP="$HOME_DIR/.school-digest-last-ok"
export PATH="${SCHOOL_DIGEST_PATH:+$SCHOOL_DIGEST_PATH:}$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"

log() { echo "$(date '+%F %T') $*" >> "$LOG"; }

alert() {
  local why="$1"
  log "FAILED: $why"
  local tail_lines
  tail_lines="$(tail -n 5 "$LOG" 2>/dev/null)"
  osascript -e "display notification \"$why\" with title \"School digest failed\" sound name \"Basso\"" 2>/dev/null
  # iMessage to self, as the morning briefing does (one-time Messages automation approval).
  osascript - "School digest failed: $why

$tail_lines" <<'ASEOF' 2>> "$LOG"
on run argv
  with timeout of 30 seconds
    tell application "Messages"
      set svc to 1st account whose service type = iMessage
      send (item 1 of argv) to participant "smkaufman@gmail.com" of svc
    end tell
  end timeout
end run
ASEOF
}

if [ "$(cat "$STAMP" 2>/dev/null)" = "$(date +%F)" ]; then
  log "already ran today, skipping"
  exit 0
fi

ENV_FILE="$HOME_DIR/school-digest.env"
if [ ! -f "$ENV_FILE" ]; then alert "settings file missing: $ENV_FILE"; exit 1; fi
# shellcheck disable=SC1090
source "$ENV_FILE"
for v in DRY_RUN DIGEST_TO GMAIL_PREFIX SYMPHONY_PREFIX FAMILY_CALENDAR_ID; do
  if [ -z "${!v:-}" ]; then alert "setting $v is empty in $ENV_FILE"; exit 1; fi
done

log "running (dry run: $DRY_RUN, to: $DIGEST_TO)"
OUT="$(cd /tmp && claude -p "/school-digest DRY_RUN=$DRY_RUN TO=$DIGEST_TO GMAIL=$GMAIL_PREFIX SYMPHONY=$SYMPHONY_PREFIX CAL=$FAMILY_CALENDAR_ID" \
  --allowedTools "$SYMPHONY_PREFIX,${GMAIL_PREFIX}__send_message,mcp__claude_ai_Google_Calendar" 2>&1)"
status=$?
echo "$OUT" >> "$LOG"
RESULT="$(echo "$OUT" | grep -E '^DIGEST_RESULT: ' | tail -n 1)"

case "$RESULT" in
  "DIGEST_RESULT: sent "*|"DIGEST_RESULT: nothing new")
    if [ $status -eq 0 ]; then
      date +%F > "$STAMP"
      log "done: ${RESULT#DIGEST_RESULT: }"
      exit 0
    fi
    alert "claude exited $status after: ${RESULT#DIGEST_RESULT: }"; exit 1 ;;
  "DIGEST_RESULT: failed "*)
    alert "${RESULT#DIGEST_RESULT: failed }"; exit 1 ;;
  *)
    alert "no result from Claude (exit $status)"; exit 1 ;;
esac
