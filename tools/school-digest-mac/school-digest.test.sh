#!/bin/bash
# Tests for school-digest.sh against a stub `claude` and `osascript`.
# Run: bash tools/school-digest-mac/school-digest.test.sh
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
pass=0; fail=0
check() { if [ "$2" = "$3" ]; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL: $1 (expected '$3', got '$2')"; fi; }

setup() {
  T="$(mktemp -d)"
  mkdir -p "$T/bin" "$T/home"
  cat > "$T/home/school-digest.env" <<ENV
DRY_RUN=1
DIGEST_TO=scott@example.com
GMAIL_PREFIX=mcp__claude_ai_Gmail_x
SYMPHONY_PREFIX=mcp__claude_ai_Symphony
FAMILY_CALENDAR_ID=cal@group.calendar.google.com
ENV
  # Stub claude: prints $STUB_OUTPUT, exits $STUB_EXIT, records it ran.
  cat > "$T/bin/claude" <<'STUB'
#!/bin/bash
echo ran >> "$T/claude-calls"
printf '%s\n' "$@" > "$T/claude-args"
[ -n "${STUB_SLEEP:-}" ] && sleep "$STUB_SLEEP"
printf '%b\n' "$STUB_OUTPUT"
exit "${STUB_EXIT:-0}"
STUB
  cat > "$T/bin/osascript" <<'STUB'
#!/bin/bash
echo alert >> "$T/alerts"
printf '%s\n' "$@" >> "$T/osascript-args"
STUB
  chmod +x "$T/bin/claude" "$T/bin/osascript"
  export T SCHOOL_DIGEST_HOME="$T/home" SCHOOL_DIGEST_LOG="$T/log" SCHOOL_DIGEST_PATH="$T/bin"
}
run() { STUB_OUTPUT="$1" STUB_EXIT="${2:-0}" bash "$HERE/school-digest.sh"; }
count() { [ -f "$1" ] && wc -l < "$1" | tr -d ' ' || echo 0; }

# (a) a sent digest writes the stamp and alerts nobody
setup; run "working...\nDIGEST_RESULT: sent 4 messages"
check "a: exit" "$?" "0"; check "a: stamp" "$(cat "$T/home/.school-digest-last-ok" 2>/dev/null)" "$(date +%F)"; check "a: no alert" "$(count "$T/alerts")" "0"

# (b) a failed run alerts and writes no stamp
setup; run "DIGEST_RESULT: failed gmail refused"
check "b: alert (notification + iMessage)" "$(count "$T/alerts")" "2"; check "b: no stamp" "$([ -f "$T/home/.school-digest-last-ok" ] && echo yes || echo no)" "no"

# (c) no result line (or a crash) alerts
setup; run "something went sideways" 1
check "c: alert (notification + iMessage)" "$(count "$T/alerts")" "2"

# (d) a second run on the same day does not call claude
setup; run "DIGEST_RESULT: nothing new"; run "DIGEST_RESULT: sent 1 messages"
check "d: claude ran once" "$(count "$T/claude-calls")" "1"; check "d: no alert" "$(count "$T/alerts")" "0"

# (e) nothing new also counts as done
setup; run "DIGEST_RESULT: nothing new"
check "e: stamp" "$(cat "$T/home/.school-digest-last-ok" 2>/dev/null)" "$(date +%F)"

# (f) the run is locked to exact tools, never whole servers, and asks nothing
setup; run "DIGEST_RESULT: nothing new"
args="$(cat "$T/claude-args")"
check "f: dontAsk" "$(grep -c '^dontAsk$' <<< "$args")" "1"
check "f: no bare Symphony server" "$(grep -cE '(^|,)mcp__claude_ai_Symphony(,|$)' <<< "$args")" "0"
check "f: no bare Calendar server" "$(grep -cE '(^|,)mcp__claude_ai_Google_Calendar(,|$)' <<< "$args")" "0"
check "f: send allowed" "$(grep -c 'mcp__claude_ai_Gmail_x__send_message' <<< "$args")" "1"
check "f: calendar create allowed" "$(grep -c 'mcp__claude_ai_Google_Calendar__create_event' <<< "$args")" "1"
check "f: work Gmail denied" "$(grep -cE '(^|,)mcp__claude_ai_Gmail(,|$)' <<< "$args")" "1"
check "f: web denied" "$(grep -c 'WebFetch' <<< "$args")" "1"

# (g) a hung run is stopped and alerts
setup; SCHOOL_DIGEST_TIMEOUT=2 STUB_SLEEP=10 run "DIGEST_RESULT: sent 1 messages digest 11111111-1111-4111-8111-111111111111"
check "g: alert on timeout" "$(count "$T/alerts")" "2"
check "g: no stamp" "$([ -f "$T/home/.school-digest-last-ok" ] && echo yes || echo no)" "no"

# (h) a reason with quotes reaches AppleScript as data, not code
setup; run 'DIGEST_RESULT: failed bad " & (do shell script "x") & "'
check "h: reason passed as an argument" "$(grep -cxF 'bad " & (do shell script "x") & "' "$T/osascript-args")" "1"
check "h: never inside -e code" "$(grep -c '^-e$' "$T/osascript-args")" "0"

# (i) a real (not dry) run must name the saved digest
setup; sed -i '' 's/^DRY_RUN=1/DRY_RUN=0/' "$T/home/school-digest.env"; run "DIGEST_RESULT: sent 3 messages"
check "i: alert without digest id" "$(count "$T/alerts")" "2"
setup; sed -i '' 's/^DRY_RUN=1/DRY_RUN=0/' "$T/home/school-digest.env"; run "DIGEST_RESULT: sent 3 messages digest 11111111-1111-4111-8111-111111111111"
check "i: ok with digest id" "$(count "$T/alerts")" "0"

echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ]
