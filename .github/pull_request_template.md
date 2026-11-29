Closes #

<!-- One issue per PR, kept small. The owner reviews from this page: each section should be readable in a minute. Delete these comments. -->

## Before

<!-- What goes wrong today, shown, not told: a screenshot or short video of the screen, the failing test or request, the log line, the code at file:line. -->

## Problem

<!-- Why it happens, in two or three sentences. -->

## Fix

<!-- What changed and why this way. Name the key files; quote a few lines of code only if they are the point. -->

## After

<!-- The same evidence as Before, now right: the same screen at the same size, the test passing, the request answered. Videos with sound for anything that plays sound. -->

## Blast radius

<!-- What else this touches beyond the plan: other screens, owl tours and voice clips, schemas and migrations, the economy (stars). Any manual step piserve's live data needs, written for the owner to run (never run on the Pi). Follow-up issues opened. -->

## Checks

<!-- The Checks workflow (.github/workflows/ci.yml) runs the first two on this PR; tick them as it reports. The last one is yours. -->

- [ ] backend `npm test`
- [ ] frontend `npm run lint` (check-help, check-voice, check-sound, check-gender, check-glossary) and `npm run build`
- [ ] The decision is recorded where the next agent looks (CLAUDE.md or the tool's README)
