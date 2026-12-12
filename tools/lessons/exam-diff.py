#!/usr/bin/env python3
"""What an exam fix changed, for the reader's recheck (recipes/make.json: exam_write and exam_fix run it in their
check, after a build that passes; the exam_review's recheck_brief reads the diff). The bank (`exam` in the lesson's
source) is flattened to one line per string, named by fact or set id («facts[f3].wrong[2]: …»), so the diff says which
strings of which fact changed and nothing else.

  exam-diff.py snap <lesson.src.json> <snapshot.json>      the bank as the reader is about to read it
  exam-diff.py diff <lesson.src.json> <snapshot.json>      the change since the snapshot, as a unified diff (stdout)
"""
import difflib
import json
import sys


def lines(bank, path='exam'):
    """Every string (or number) of the bank, one line each, by path; list items that have an id are named by it."""
    if isinstance(bank, dict):
        return [l for k, v in bank.items() if k != 'id' for l in lines(v, '%s.%s' % (path, k))]
    if isinstance(bank, list):
        return [l for i, v in enumerate(bank)
                for l in lines(v, '%s[%s]' % (path, v['id'] if isinstance(v, dict) and 'id' in v else i))]
    return ['%s: %s' % (path, json.dumps(bank, ensure_ascii=False) if not isinstance(bank, str) else bank)]


def main(argv):
    if len(argv) != 3 or argv[0] not in ('snap', 'diff'):
        print(__doc__)
        return 2
    what, src, snap = argv
    bank = json.load(open(src)).get('exam') or {}
    if what == 'snap':
        json.dump(bank, open(snap, 'w'), ensure_ascii=False, indent=1)
        return 0
    try:
        before = json.load(open(snap))
    except (OSError, ValueError):
        before = {}
    out = list(difflib.unified_diff(lines(before), lines(bank), 'exam as last read', 'exam now', n=0, lineterm=''))
    print('\n'.join(out) if out else '(nothing in the bank changed)')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
