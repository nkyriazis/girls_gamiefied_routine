#!/usr/bin/env python3
"""Do the migrations a release adds to store.ts's MIGRATIONS only add? (classify.sh)
Reads the added part of the list on stdin; prints nothing when every entry is SQL that only creates tables,
indexes or columns, else each entry that isn't (code, a rename, a rewrite, a trigger, a unique index...).
The store runs MIGRATIONS[user_version..] and ignores a newer user_version, so an older image still runs on a
database that was only added to; anything else may need routine.db restored on rollback."""
import re, sys

text = sys.stdin.read()
text = re.sub(r'//[^\n]*', '', text)                       # comments outside SQL (inside SQL: -- below)
sql = re.findall(r'`([^`]*)`', text, re.S)                  # the SQL entries: template literals
code = re.sub(r'`[^`]*`', '', text)                         # what is left must be the list's own commas
code = re.sub(r'^\s*const MIGRATIONS\b.*\[\s*$', '', code, flags=re.M)  # its head, when its type changed
code = re.sub(r'^\s*\];?\s*$', '', code, flags=re.M)
ADD = re.compile(r'^(CREATE TABLE( IF NOT EXISTS)? |CREATE INDEX( IF NOT EXISTS)? |ALTER TABLE \w+ ADD( COLUMN)? )', re.I)
bad = [f'code: {c.strip()}' for c in code.split(',') if c.strip()]
for entry in sql:
    entry = re.sub(r'--[^\n]*', '', entry)
    for stmt in entry.split(';'):
        stmt = ' '.join(stmt.split())
        if stmt and not ADD.match(stmt):
            bad.append(stmt[:100])
print('\n'.join(bad))
