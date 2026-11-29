#!/bin/bash
# dev.sh <helper> [args]: runs a dev/ helper against the dev stack's database, to set a scene.
#   dev.sh problem u1 g3-world-012   a kid's problem for today is this one, fresh
#   dev.sh exercise u2 g2-lang-alpha-1  a kid's exercise of that category today is this one, fresh
#   dev.sh plain                     today's plain exercises fresh again, both kids
#   dev.sh clear-runs                no flow or routine on screen
#   dev.sh stars u1 100 u2 20        set balances, clear their pending gifts and rewards
#   dev.sh game u1,u2 math-mc-1,lang-tf-1  a group game running with these questions, one round, alone
#   dev.sh history 120 | undo        purchases and gifts decided 31-120 days ago (ids cafe0000-…), or remove them
#   dev.sh deed u1 chore-dishes [available|claimed|attempted]  a deed (chore or achievement) in that state, attempted by default (ids c4073000-…); deed undo
# Dev stack only: never against piserve.
set -e
repo=$(cd "$(dirname "$0")/../.." && pwd)
dc() { docker compose -f "$repo/docker-compose.yml" -f "$repo/docker-compose.dev.yml" "$@"; }
[ -n "$1" ] || { sed -n "2,11p" "$0" | sed "s/^# //"; exit 1; }
h=$1; shift
dc cp "$repo/tools/evidence/dev/$h.js" "backend:/tmp/$h.js" >/dev/null 2>&1
dc exec -T backend node "/tmp/$h.js" "$@"
