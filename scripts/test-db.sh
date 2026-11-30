#!/bin/bash
# Database tests (TECH_PLAN §18). Each file in supabase/tests runs inside a transaction that's
# rolled back. Until Docker is set up they run on the linked project (--linked); with Docker,
# run `supabase start` and pass --local instead.
set -e
cd "$(dirname "$0")/.."
target="${1:---linked}"
fail=0
# Realtime sleeps when nobody is connected; wake it so test 017's broadcast has somewhere to go.
if [ "$target" = "--linked" ] && [ -f .env.local ]; then
  node --env-file=.env.local scripts/wake-realtime.mjs || true
fi
for f in supabase/tests/*.sql; do
  printf "%s … " "$(basename "$f")"
  if out=$(supabase db query "$target" -f "$f" 2>&1) && ! grep -qiE '"error"|ERROR|assert|failed' <<<"$out"; then
    echo "passed"
  else
    echo "FAILED"
    echo "$out" | tail -15
    fail=1
  fi
done
exit $fail
