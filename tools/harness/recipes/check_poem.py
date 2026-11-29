#!/usr/bin/env python3
"""The toy's check: exactly 5 non-empty lines, each at most 60 characters, the 5th repeating the 1st."""
import sys
try:
    lines = open(sys.argv[1]).read().strip('\n').split('\n')
except OSError as e:
    sys.exit('no poem: %s' % e)
bad = []
if len(lines) != 5:
    bad.append('want 5 lines, got %d' % len(lines))
bad += ['line %d is empty' % (i + 1) for i, l in enumerate(lines) if not l.strip()]
bad += ['line %d is %d characters (max 60)' % (i + 1, len(l)) for i, l in enumerate(lines) if len(l) > 60]
if len(lines) == 5 and lines[0].strip() != lines[4].strip():
    bad.append('line 5 must repeat line 1 exactly')
if bad:
    sys.exit('\n'.join(bad))
print('poem ok')
