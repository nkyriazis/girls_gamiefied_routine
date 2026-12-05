---
name: deploy
description: Deploy a new version to piserve (the family's live Pi) safely - build the images on CI if they aren't, back up the live data off the Pi, rehearse the release on a copy of it, run deploy-rpi.sh, verify, and say what a rollback would take. Use whenever the owner wants to deploy, release, update or ship to piserve or "the Pi", asks to "build on CI and update", or says "same drill" after a deploy, even if they don't say "deploy" (e.g. "new version is in master, put it on the Pi").
---

# Deploy to piserve

piserve holds the family's live data: stars, history, config. Losing or corrupting it is the owner's biggest worry,
and a release that renames tables or moves `data.json` to a new format can't be undone by swapping images alone.
So no release reaches the Pi before it has run, here, on a copy of the Pi's own data, and the owner always learns
what a rollback from it would take. The mechanics are scripts in `tools/deploy/` (its README); your part is to run
them in order, read what they say, and stop when something needs the owner.

Run everything from the repo root, on the development machine. Never `git checkout`/`reset` on the Pi, and never
copy dev data there (CLAUDE.md, «Deployment target»).

## 1. Where things stand

```bash
git fetch -q origin
. tools/deploy/common.sh && pi_build && git rev-parse origin/master
ssh piserve 'cd ~/work/girls_gamiefied_routine && git status --short' < /dev/null
```

Shell variables don't survive between your Bash calls, so write the two commits out in every later command: the
Pi's (**PI** below) and the release (**REL**). The release is always `origin/master`'s head: `deploy-rpi.sh`
fast-forwards to it and pulls `:latest`, so it can deploy nothing else. If the owner wants another commit, say
so and stop. If the Pi already runs REL, say so and stop. If the Pi's checkout shows local edits, `deploy-rpi.sh`
will refuse to fast-forward: show them to the owner rather than clearing them.

## 2. Read the release

`tools/deploy/classify.sh PI REL`, then read the diffs it names, because a script can only notice
that something moved, not what it means. In particular:
- **Database migrations**: which tables they create, rename or rewrite. Whether they only add decides whether a
  rollback needs `routine.db` back.
- **data.json format** and **lesson format**: a new one means the older image refuses the migrated files, so a
  rollback also needs `data.json.pre-v<N>-*` or `lessons/` from the deploy's backup.
- **`deploy-rpi.sh`**: if it changed, this deploy runs its old copy (see the README).
- **Anything else** a parent or kid would notice at once, or that needs a step by hand (the #147 release needed one
  reload of every kiosk). Release PRs record these in their **Blast radius**; `gh pr view <n>` for each merged PR
  in the range.

Start the next step while you read; it takes minutes.

## 3. Images

`tools/deploy/images.sh REL`, in the background. If it fails, stop and
show the owner the failing job; nothing was pushed, and the Pi keeps running what it runs.

## 4. Backup off the Pi

`tools/deploy/backup-live.sh pre-<newest PR number>`; note the folder it prints last. Take it even though
`deploy-rpi.sh` takes its own: that one stays on the Pi's SD card, and it can miss what a newer `deploy-rpi.sh`
would back up.

## 5. Rehearse

When the images exist: `tools/deploy/rehearse.sh <backup folder> PI REL`.

`rehearsal: OK` means: the same stars and record counts, the screens' STATE built over the real data with the
same kids and lessons, every lesson loading, no config error, the same number of warnings, a clean log. A snapshot
that differs is expected when the release renames collections, and can happen when the clock moved a record
between the two runs (an alarm expiring); the script still requires the same counts. **On `LOOK BEFORE DEPLOYING`, stop and show the owner** what it printed. The point of rehearsing is
that a surprise costs nothing here; deploying past one gives that away.

## 6. Deploy

First `tools/deploy/latest.sh REL`: master's head and both `:latest` images must still be what was rehearsed (a
build started since would move them). If not, go back to step 3.

```bash
ssh piserve 'cd ~/work/girls_gamiefied_routine && ./deploy-rpi.sh' < /dev/null 2>&1 \
  | grep -vE 'Extracting|Downloading|Waiting|Verifying|Pull complete|Already exists|Pulling fs'
```

The owner asking to deploy is the go-ahead; a clean rehearsal doesn't need a second one. Keep the rollback block
it prints and the `backups/<stamp>` it names.

## 7. Verify

`tools/deploy/verify.sh REL <backup folder>`. If it says `LOOK NOW`, tell the owner at once, with the
rollback for this release from step 2 (images only, or images plus what to restore). Don't roll back unasked:
the owner decides, as stars earned since the deploy would go with a database restore.

## 8. Report and remember

Tell the owner, briefly:
- what is live now (commit and PRs) and that the data came through (stars, config);
- where the backups are (off-Pi folder, the deploy's `backups/<stamp>` on the Pi);
- what a rollback takes for this release, in one line;
- any step by hand (a reload, a setting).

Then update the `piserve-deployment-status` memory: what runs now, the rollback for it, the backups.
Delete nothing in `~/ggr-backups`; the owner prunes it.
