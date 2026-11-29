"""The pictures of a book's pages, measured rather than guessed (tools/lessons/figures.sh).
  python figures.py <pdf> <first page> <last page> <out dir>
Writes <out>/figures.json and figures.md: every picture the PDF places on each page, with its box in pixels of
page-N.png (150 dpi, the whole media box, as pdftoppm draws it), its caption, and the labels printed on it (a map's
names) with where each sits in % of the picture, ready for a `spot` region. Pictures that touch are one group (a
collage), with their parts. A drawn block (a table, a diagram, a framed source) has no image: it is listed with its
box and the text inside it, which the PDF holds as text.
Measured on 9 lessons: the boxes the agents settled on after their checks match these at IoU >= 0.9 (18 of 23); the
labels are read on maps only (photos rarely have any), with rotated passes where the plain pass found text."""
import json
import math
import os
import sys
from concurrent.futures import ProcessPoolExecutor

import fitz
import numpy as np

DPI = 150
SC = DPI / 72
MIN = 60      # px: smaller is an icon or a rule
GAP = 12      # px: pictures closer than this are one group
ANGLES = (60, -60, 90, -90)


def px(page, r):
    """A PDF rect to page-N.png pixels: page-N.png is the media box, the PDF's coordinates start at the crop box."""
    ox, oy = page.cropbox.x0 - page.mediabox.x0, page.cropbox.y0 - page.mediabox.y0
    return [(r.x0 + ox) * SC, (r.y0 + oy) * SC, r.width * SC, r.height * SC]


def near(a, b, gap=GAP):
    return not (a[0] > b[0] + b[2] + gap or b[0] > a[0] + a[2] + gap or a[1] > b[1] + b[3] + gap or b[1] > a[1] + a[3] + gap)


def union(bs):
    x0, y0 = min(b[0] for b in bs), min(b[1] for b in bs)
    return [x0, y0, max(b[0] + b[2] for b in bs) - x0, max(b[1] + b[3] for b in bs) - y0]


def groups(boxes, gap=GAP):
    out = []
    for b in boxes:
        hit = [g for g in out if any(near(b, p, gap) for p in g)]
        for g in hit:
            out.remove(g)
        out.append([b] + [p for g in hit for p in g])
    return out


def words_in(page, box, pad=2):
    x, y, w, h = box
    out = []
    for wd in page.get_text('words'):
        b = px(page, fitz.Rect(wd[:4]))
        if b[0] >= x - pad and b[1] >= y - pad and b[0] + b[2] <= x + w + pad and b[1] + b[3] <= y + h + pad:
            out.append(wd[4])
    return ' '.join(out)


def caption(page, box):
    """The text block right under the picture (or right over it), overlapping it sideways."""
    x, y, w, h = box
    best = None
    for b in page.get_text('blocks'):
        r = px(page, fitz.Rect(b[:4]))
        if r[0] > x + w or r[0] + r[2] < x:
            continue
        d = r[1] - (y + h) if r[1] >= y + h - 4 else (y - (r[1] + r[3]) if r[1] + r[3] <= y + 4 else None)
        if d is not None and d < 45 and (best is None or d < best[0]):
            best = (d, ' '.join(b[4].split()))
    return best[1] if best else ''


_ocr = None


def labels(args):
    """The text printed on a picture: PaddleOCR at 0°, and turned when that found any (slanted names on a map)."""
    global _ocr
    png, box = args
    from PIL import Image
    if _ocr is None:
        from paddleocr import PaddleOCR
        _ocr = PaddleOCR(lang='el', use_doc_orientation_classify=False, use_doc_unwarping=False,
                         use_textline_orientation=True, enable_mkldnn=False)
    im = Image.open(png).convert('RGB').crop((box[0], box[1], box[0] + box[2], box[1] + box[3]))
    W, H = im.size
    found = []
    for ang in (0,) + ANGLES:
        if ang and not found:
            break  # nothing printed on it: a photo
        rot = im.rotate(ang, expand=True, fillcolor=(255, 255, 255))
        RW, RH = rot.size
        r = _ocr.predict(np.array(rot)[:, :, ::-1])[0]
        a = math.radians(ang)
        for txt, sc, b in zip(r['rec_texts'], r['rec_scores'], r['rec_boxes']):
            txt = txt.strip()
            if sc < 0.6 or len(txt.replace(' ', '')) < 3 or not any(c.isalpha() for c in txt):
                continue
            # The text's corners back on the unturned picture (PIL turns counter-clockwise)
            pts = []
            for X, Y in ((b[0], b[1]), (b[2], b[1]), (b[0], b[3]), (b[2], b[3])):
                cx, cy = X - RW / 2, Y - RH / 2
                pts.append((cx * math.cos(a) - cy * math.sin(a) + W / 2, cx * math.sin(a) + cy * math.cos(a) + H / 2))
            x0, y0 = max(0, min(p[0] for p in pts)), max(0, min(p[1] for p in pts))
            x1, y1 = min(W, max(p[0] for p in pts)), min(H, max(p[1] for p in pts))
            at = [round(float(v), 1) for v in (x0 / W * 100, y0 / H * 100, (x1 - x0) / W * 100, (y1 - y0) / H * 100)]
            cx, cy = at[0] + at[2] / 2, at[1] + at[3] / 2
            # The same name read again at another angle: keep the surer reading
            same = next((f for f in found if abs(f['at'][0] + f['at'][2] / 2 - cx) < 4 and abs(f['at'][1] + f['at'][3] / 2 - cy) < 4), None)
            if same and same['score'] >= sc:
                continue
            if same:
                found.remove(same)
            found.append({'text': txt, 'score': round(float(sc), 2), 'angle': ang, 'at': at})
    return sorted(found, key=lambda f: (f['at'][1], f['at'][0]))


def main():
    pdf, first, last, out = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
    doc = fitz.open(pdf)
    os.makedirs(out, exist_ok=True)
    pages, jobs = {}, []
    for n in range(first, last + 1):
        page = doc[n - 1]
        page.set_cropbox(page.mediabox)  # drawn as pdftoppm draws page-N.png: the whole media box
        page = doc[n - 1]
        PW, PH = page.mediabox.width * SC, page.mediabox.height * SC
        imgs = [px(page, r) for img in page.get_images(full=True) for r in page.get_image_rects(img[0])]
        imgs = [b for b in imgs if b[2] >= MIN and b[3] >= MIN and b[2] * b[3] < 0.8 * PW * PH]
        pics = []
        for g in groups(imgs):
            box = [round(v) for v in union(g)]
            pic = {'kind': 'group' if len(g) > 1 else 'image', 'box': box}
            if len(g) > 1:
                pic['parts'] = [[round(v) for v in b] for b in sorted(g, key=lambda b: (round(b[1] / 40), b[0]))]
            pics.append(pic)
        # Drawn blocks: tables and diagrams are vector lines, not images
        lines = [px(page, d['rect']) for d in page.get_drawings() if d['rect'].width * SC < 0.95 * PW]
        for g in groups([b for b in lines if b[2] > 2 or b[3] > 2], gap=4):
            box = union(g)
            if box[2] < 200 or box[3] < 80 or len(g) < 4 or any(near(box, p['box'], 0) for p in pics):
                continue
            pics.append({'kind': 'drawn', 'box': [round(v) for v in box], 'text': words_in(page, box)[:300]})
        pics.sort(key=lambda p: (p['box'][1], p['box'][0]))
        png = os.path.join(out, f'.figures-page-{n}.png')
        page.get_pixmap(dpi=DPI).save(png)
        for k, p in enumerate(pics, 1):
            p['id'] = f'p{n}-{k}'
            p['caption'] = caption(page, p['box'])
            if p['kind'] != 'drawn':
                jobs.append((p, (png, p['box'])))
        pages[n] = pics
    with ProcessPoolExecutor(max_workers=max(1, min(len(jobs), 6))) as ex:
        for (p, _), got in zip(jobs, ex.map(labels, [a for _, a in jobs])):
            p['labels'] = got
    for n in pages:
        os.remove(os.path.join(out, f'.figures-page-{n}.png'))
    json.dump({'dpi': DPI, 'pages': pages}, open(os.path.join(out, 'figures.json'), 'w'), ensure_ascii=False, indent=1)
    md = ['# The pictures of these pages, measured (tools/lessons/figures.sh)', '',
          'A box is [x, y, w, h] in pixels of page-N.png: copy it as it is. A label\'s `at` is [x, y, w, h] in % of the '
          'picture: a `spot` region starts from it.', '']
    for n, pics in pages.items():
        md.append(f'## page {n}')
        for p in pics:
            md.append(f"- {p['id']} {p['kind']} box {p['box']}" + (f" parts {p['parts']}" if 'parts' in p else '')
                      + (f" caption «{p['caption']}»" if p['caption'] else ''))
            if p.get('text'):
                md.append(f"  text: {p['text']}")
            for l in p.get('labels', []):
                md.append(f"  - «{l['text']}» at {l['at']}" + (f" (turned {l['angle']}°)" if l['angle'] else ''))
        md.append('')
    open(os.path.join(out, 'figures.md'), 'w').write('\n'.join(md))
    print('\n'.join(md))


if __name__ == '__main__':
    main()
