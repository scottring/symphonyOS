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
  # Text goes in as argv, never inside AppleScript source: the reason can
  # carry words from a school message.
  osascript - "$why" <<'ASEOF' 2>/dev/null
on run argv
  display notification (item 1 of argv) with title "School digest failed" sound name "Basso"
end run
ASEOF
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

# Exactly these tools, and nothing is asked: an unattended run that hits
# anything else is refused, not approved (the default mode here is "auto").
# Never whole servers: Calendar alone could invite guests or delete any
# calendar's events; the other Gmail connector is the Stacks work account.
S="$SYMPHONY_PREFIX"
ALLOWED="${S}__symphony_school_messages,${S}__symphony_add_homework,${S}__symphony_post_notice"
ALLOWED+=",${S}__symphony_list_school_events,${S}__symphony_record_school_event,${S}__symphony_finish_school_digest"
ALLOWED+=",${GMAIL_PREFIX}__send_message"
C=mcp__claude_ai_Google_Calendar
ALLOWED+=",${C}__list_events,${C}__get_event,${C}__create_event,${C}__update_event,${C}__delete_event"
DENIED="Bash,Read,Write,Edit,WebFetch,WebSearch,mcp__claude_ai_Gmail"
TIMEOUT="${SCHOOL_DIGEST_TIMEOUT:-1200}"

log "running (dry run: $DRY_RUN, to: $DIGEST_TO)"
# perl's alarm is the watchdog: a hang (a connector waiting on sign-in, the
# network) ends in an alert instead of blocking tomorrow's run.
OUT="$(cd /tmp && perl -e 'alarm shift; exec @ARGV' "$TIMEOUT" \
  claude -p "/school-digest DRY_RUN=$DRY_RUN TO=$DIGEST_TO GMAIL=$GMAIL_PREFIX SYMPHONY=$SYMPHONY_PREFIX CAL=$FAMILY_CALENDAR_ID" \
  --permission-mode dontAsk --allowedTools "$ALLOWED" --disallowedTools "$DENIED" 2>&1)"
status=$?
echo "$OUT" >> "$LOG"
RESULT="$(echo "$OUT" | grep -E '^DIGEST_RESULT: ' | tail -n 1)"

case "$RESULT" in
  "DIGEST_RESULT: sent "*|"DIGEST_RESULT: nothing new")
    if [ $status -eq 142 ] || [ $status -eq 14 ]; then
      alert "timed out after ${TIMEOUT}s"; exit 1
    fi
    # A real run proves the digest was saved (and the messages marked) by
    # naming it: the model's word alone is not enough.
    if [ "$DRY_RUN" != "1" ] && [[ "$RESULT" == "DIGEST_RESULT: sent "* ]] \
       && ! [[ "$RESULT" =~ digest\ [0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$ ]]; then
      alert "email sent but the digest was not saved: ${RESULT#DIGEST_RESULT: }"; exit 1
    fi
    if [ $status -eq 0 ]; then
      date +%F > "$STAMP"
      log "done: ${RESULT#DIGEST_RESULT: }"
      exit 0
    fi
    alert "claude exited $status after: ${RESULT#DIGEST_RESULT: }"; exit 1 ;;
  "DIGEST_RESULT: failed "*)
    alert "${RESULT#DIGEST_RESULT: failed }"; exit 1 ;;
  *)
    if [ $status -eq 142 ] || [ $status -eq 14 ]; then alert "timed out after ${TIMEOUT}s"; exit 1; fi
    alert "no result from Claude (exit $status)"; exit 1 ;;
esac
