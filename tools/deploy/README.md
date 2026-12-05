# tools/deploy: a release to piserve, rehearsed first

`deploy-rpi.sh` on the Pi keeps the site up and backs up the data before it starts the new images. These scripts
add what it can't do from the Pi: build the images when CI hasn't, keep a copy of the live data off the Pi, play
the release on that copy before the Pi sees it, and check the Pi afterwards. They run on the development machine
(Docker, `gh` signed in, `ssh piserve`). The `deploy` skill (`.claude/skills/deploy`) runs them in order and
reads what they say.

| Step | Script | What it does |
| --- | --- | --- |
| 1 | `classify.sh <pi commit> <release>` | What the release changes that matters to the live data (database migrations, and whether they only add, read statement by statement by `migrations.py`; data.json's format; the lesson format; the deploy machinery) and what a rollback from it takes. Git only. |
| 2 | `images.sh <release>` | Starts the image build (`docker-build.yml`) unless a successful one exists for the release, and waits. The release must be `origin/master`'s head: that is all `deploy-rpi.sh` can deploy. |
| 3 | `backup-live.sh <label>` | Copies the database (VACUUM INTO in the running backend, the copy `integrity_check`ed), data.json, exercises.json, lessons/ and uploads/ to `~/ggr-backups/<label>-<stamp>/` (owner-only) with SHA256SUMS. Nothing on the Pi changes; its temp copy is removed whatever happens. Prints the folder last. |
| 4 | `rehearse.sh <backup> <pi commit> <release>` | Starts the Pi's image and then the release's (amd64 `sha-` tags) on a copy of that backup, and compares: stars, the state snapshot's record counts, the screens' STATE over `/ws` (kids, lessons, every lesson loaded), config errors and warnings, the log, files kept beside (`data.json.pre-v*`). Exits 1 on anything to look at, keeping its copy to look into; removes it when all is well. |
| 5 | `latest.sh <release>` | Right before the deploy: master's head and both `:latest` images (by digest) are still the rehearsed release. |
| 6 | `ssh piserve 'cd ~/work/girls_gamiefied_routine && ./deploy-rpi.sh' < /dev/null` | The deploy. Without a terminal the secrets step only warns (piserve has no secrets block). |
| 7 | `verify.sh <release> <backup>` | The checkout, the backend's `BUILD_ID`, nginx's `build.json` and a STATE's `build` are all the release; stars against the backup; config; the backend log. |

Settings (`common.sh`, each overridable from the environment): `PI`, `PI_DIR`, `PI_PORT` (8282, the Pi's
`FRONTEND_PORT`), `BACKEND` (the container), `BACKUPS` (`~/ggr-backups`).

Things learnt on the way:
- **When `deploy-rpi.sh` itself changes**, the Pi runs its old copy for that deploy: its `git merge` replaces the
  file under the running bash. Whatever the new copy adds (the lessons in its backup, #153) starts next time; the
  off-Pi backup covers the gap. `classify.sh` says so.
- **A database migration that only adds** (a table, an index, a column) needs no restore on rollback: the store
  runs `MIGRATIONS[user_version..]` and ignores a newer `user_version`, so the older image runs on it. A rename,
  drop, rewrite or function migration does need `routine.db` back from the deploy's backup.
- **Stars at verify** can differ from the backup when the kids were busy in between; that is a look, not a
  rollback.
- `/api/admin/validation-status` answers `{ config, warnings, state }` (server.ts); the scripts fail if that shape
  changes rather than read a missing key as «no error».
- Rehearsals use the amd64 variant of the same multi-arch tag; arm64 itself is only exercised on the Pi.
