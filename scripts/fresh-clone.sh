#!/usr/bin/env bash
# Runs the three commands of the README in a fresh clone of the current commit, with an empty database
# and an environment of only PATH, HOME and DATABASE_URL, and then `pnpm db:migrate`, which has nothing
# left to do. Needs git, psql, curl and a free port 3000.
set -euo pipefail

readonly ORIGIN=http://localhost:3000
readonly LIMIT_SECONDS=120

root=$(cd "$(dirname "$0")/.." && pwd)
work=''
database=''
server=''

fail() {
  echo "fresh clone: $1" >&2
  exit 1
}

stop_server() {
  [[ -n $server ]] || return 0
  # The whole group: pnpm, and node below it.
  kill -TERM -- "-$server" 2>/dev/null || true
  wait "$server" 2>/dev/null || true
  # Node may end a moment after pnpm and still hold the port.
  for _ in {1..50}; do port_is_taken || break; sleep 0.2; done
  server=''
}

# Leaves nothing behind, and shows the end of the output when something went wrong.
clean_up() {
  local status=$?
  trap - EXIT
  stop_server
  if ((status != 0)) && [[ -f $work/output ]]; then tail -n 30 "$work/output" >&2; fi
  if [[ -n $database ]]; then
    psql "$DATABASE_URL" --quiet --command "DROP DATABASE IF EXISTS $database WITH (FORCE)" || true
  fi
  if [[ -n $work ]]; then rm -rf "$work"; fi
  exit "$status"
}
trap clean_up EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

port_is_taken() { (exec 3<>/dev/tcp/localhost/3000) 2>/dev/null; }

# Runs a command in the clone as someone would who has only set DATABASE_URL.
in_clone() {
  env -i -C "$work/clone" PATH="$PATH" HOME="$HOME" DATABASE_URL="$clone_url" "$@"
}

run_step() {
  in_clone "$@" >>"$work/output" 2>&1 || fail "'$*' failed"
}

# How often the server of the clone has said that it listens.
count_starts() { grep --count 'Listening on port 3000' "$work/output" || true; }

start_server() {
  # Somebody may have taken it since the first look, and the requests below must not reach them.
  if port_is_taken; then fail 'port 3000 is taken'; fi
  local starts
  starts=$(count_starts)
  set -m # gives the server a process group of its own
  in_clone pnpm start >>"$work/output" 2>&1 &
  server=$!
  set +m
  until curl --silent --fail --output /dev/null "$ORIGIN/api/health"; do
    kill -0 "$server" 2>/dev/null || fail "'pnpm start' ended"
    ((SECONDS < 2 * LIMIT_SECONDS)) || fail 'the server does not answer'
    sleep 0.2
  done
  (($(count_starts) > starts)) || fail 'another server answers on port 3000'
}

api() { curl --silent --show-error --fail --cookie "$work/cookies" --cookie-jar "$work/cookies" "$@"; }

sign_in() {
  api --output /dev/null --header 'Content-Type: application/json' \
    --data '{"email":"adam.frost@otc.example","password":"adam-demo"}' "$ORIGIN/api/session"
}

expect_count() {
  local count
  count=$(api "$ORIGIN/api/$1" | node -p 'JSON.parse(fs.readFileSync(0, "utf8")).length')
  [[ $count == "$2" ]] || fail "there are $count $1, not $2"
}

# Every row of every table, those of Prisma included.
read_rows() {
  psql "$clone_url" --no-psqlrc --quiet --tuples-only --no-align --set ON_ERROR_STOP=1 <<'SQL'
SELECT format('SELECT %L, t::text FROM %I.%I AS t ORDER BY 2', table_name, table_schema, table_name)
FROM information_schema.tables
WHERE table_schema IN ('public', 'prisma') AND table_type = 'BASE TABLE'
ORDER BY table_schema, table_name \gexec
SQL
}

[[ -n ${DATABASE_URL:-} ]] || fail 'DATABASE_URL is missing'
[[ -z $(git -C "$root" status --porcelain) ]] || fail 'there are uncommitted changes; commit them first'
if port_is_taken; then fail 'port 3000 is taken; stop what listens there'; fi

commit=$(git -C "$root" rev-parse HEAD)
echo "fresh clone: testing commit $commit"
work=$(mktemp -d)
name="otc_clone_$$_$(date +%s)"
clone_url=$(node -p 'const url = new URL(process.argv[1]); url.pathname = process.argv[2]; url.href' \
  "$DATABASE_URL" "$name")
psql "$DATABASE_URL" --quiet --command "CREATE DATABASE $name"
database=$name
git clone --quiet "$root" "$work/clone"
git -C "$work/clone" checkout --quiet --detach "$commit"

SECONDS=0
run_step pnpm install
run_step pnpm db:reset
start_server
seconds=$SECONDS
curl --silent --fail "$ORIGIN/" | grep --quiet '<div id="root"' || fail 'the page is not served'
sign_in
expect_count clients 12
expect_count desks 5
((seconds < LIMIT_SECONDS)) || fail "took $seconds s, the limit is $LIMIT_SECONDS s"
echo "fresh clone: ok, $seconds s to the first answer"

api --output /dev/null --header 'X-As-Of: nonsense' "$ORIGIN/api/session" ||
  fail 'X-As-Of is not ignored without TEST_CLOCK'
echo 'test clock off: ok'

api --output /dev/null --header 'Content-Type: text/csv' --data-binary \
  $'id,name,jurisdiction,consentExpiresOn,teamId\nclient-99,Marlow Trading,DE,2028-12-31,team-north\n' \
  "$ORIGIN/api/clients/import"
stop_server
SECONDS=0
start_server
expect_count clients 13
echo 'restart keeps data: ok'

rows=$(read_rows)
[[ $rows == *'Marlow Trading'* ]] || fail 'the imported client is not among the rows'
migrated=$(in_clone pnpm db:migrate 2>&1) || fail "'pnpm db:migrate' failed: $migrated"
[[ $migrated == *'Already up to date'* ]] || fail "'pnpm db:migrate' did not say that nothing is left: $migrated"
[[ $(read_rows) == "$rows" ]] || fail "'pnpm db:migrate' changed rows"
echo 'migrating again: ok'

run_step pnpm db:reset
sign_in
expect_count clients 12
echo 'second reset: ok'
