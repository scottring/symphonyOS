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
printf '%b\n' "$STUB_OUTPUT"
exit "${STUB_EXIT:-0}"
STUB
  cat > "$T/bin/osascript" <<'STUB'
#!/bin/bash
echo alert >> "$T/alerts"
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

echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ]
