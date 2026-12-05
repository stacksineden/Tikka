#!/bin/bash
# Database tests (TECH_PLAN §18). Each file in supabase/tests runs inside a transaction that's
# rolled back.
#   pnpm test:db --test     the test copy (tikka-test): TEST_DB_URL in .env.test.local. Use this.
#                           Load new migrations there first: supabase db push --db-url "$TEST_DB_URL"
#   pnpm test:db --local    with Docker, after `supabase start`
#   pnpm test:db            the linked project (the live database): only when told to
# Test 017 needs Realtime awake on that project (its daily storage for broadcasts); on a test copy
# nobody has connected to, it fails without anything being wrong.
set -e
cd "$(dirname "$0")/.."
target="${1:---linked}"
fail=0

if [ "$target" = "--test" ]; then
  if [ ! -f .env.test.local ]; then
    echo "No .env.test.local with TEST_DB_URL: see docs/LAUNCH.md"; exit 1
  fi
  set -a; . ./.env.test.local; set +a
  for f in supabase/tests/*.sql; do
    printf "%s … " "$(basename "$f")"
    if out=$(psql "$TEST_DB_URL" -X -q -v ON_ERROR_STOP=1 -f "$f" 2>&1); then
      echo "passed"
    else
      echo "FAILED"
      echo "$out" | grep -E "ERROR|DETAIL" | head -3
      fail=1
    fi
  done
  exit $fail
fi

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
