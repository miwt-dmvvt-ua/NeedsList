#!/usr/bin/env bash
# Local RLS regression test on a throw-away Postgres (>=14). Usage:
#   PGHOST=/tmp PGPORT=5544 PGUSER=postgres tests/rls-test.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB=nl_rls_test
psql -v ON_ERROR_STOP=1 -q -d postgres -c "drop database if exists $DB" -c "create database $DB" >/dev/null
export PGDATABASE=$DB
psql -v ON_ERROR_STOP=1 -q -f tests/rls-mock-supabase.sql >/dev/null
for pass in 1 2; do   # twice => proves idempotency
  for f in sql/needslist_full.sql; do
    psql -v ON_ERROR_STOP=1 -q -f "$f" >/dev/null 2> >(grep -v '^NOTICE\|^psql:.*NOTICE' >&2) || { echo "FAILED: $f (pass $pass)"; exit 1; }
  done
done
echo "migrations 000-008 applied twice OK"
true  # 009 is executed and asserted inside tests/rls-test.sql
psql -v ON_ERROR_STOP=1 -f tests/rls-test.sql
