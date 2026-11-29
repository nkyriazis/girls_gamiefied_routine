#!/usr/bin/env bash
# The pictures of a book's pages, measured: where the PDF places each one (its box in pixels of page-N.png), its
# caption, and the labels printed on it (a map's names, read by PaddleOCR) with where each sits, for a `spot` region.
# The writer copies the boxes instead of guessing them from the page image (tools/lessons/figures/figures.py).
#   tools/lessons/figures.sh <pdf under materials/pdf> <first page> <last page> <out dir>
# Writes <out>/figures.json and figures.md. CPU only: the GPU is the voice's.
set -euo pipefail
cd "$(dirname "$0")/../.."
[ $# -eq 4 ] || { sed -n 2,5p "$0"; exit 2; }
pdf="materials/pdf/$1"
[ -f "$pdf" ] || { echo "No $pdf (tools/edu-materials/mirror.sh fetches the books)" >&2; exit 1; }
docker build -q -t lesson-figures tools/lessons/figures >/dev/null
mkdir -p "$4"
docker run --rm -u "$(id -u):$(id -g)" -e OMP_NUM_THREADS=4 -v "$PWD":/w -w /w lesson-figures \
  python -W ignore /figures.py "$pdf" "$2" "$3" "$4" 2>&1 | grep -v -i 'warn\|^$\|Creating model\|Fetching'
