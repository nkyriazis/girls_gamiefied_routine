"""The parts of a lesson's voice, recorded by several jobs on the GPU at once (read_aloud.py k/n), put together:
lesson.json's `audio`, speech.json (what Whisper heard of every clip) and voice-report.json. Standard library only.
  python3 tools/lessons/speech/merge.py <package dir> [--warm]
--warm: the clips were recorded ahead, while the text may still change (tools/lessons/voice.sh --warm). speech.json
keeps every clip heard so far, so the final voice reuses them; lesson.json is left alone (a build owns it then)."""
import glob
import json
import os
import shutil
import sys

pkg = sys.argv[1]
warm = '--warm' in sys.argv
lesson_dir = os.path.join(pkg, '..')
parts = sorted(glob.glob(os.path.join(lesson_dir, 'voice-part-*.json')))
if not parts:
    sys.exit(f'No voice parts in {lesson_dir}: read_aloud.py wrote none')
voice, audio, clips, report = None, {}, {}, []
for p in parts:
    d = json.load(open(p))
    if voice and d['voice'] != voice:
        sys.exit(f'{p}: another voice than the other parts')
    voice = d['voice']
    audio.update(d['audio']); clips.update(d['clips']); report += d['report']

speech_path = os.path.join(lesson_dir, 'speech.json')
if warm and os.path.exists(speech_path):
    old = json.load(open(speech_path))
    if old.get('voice') == voice:
        clips = {**old['clips'], **clips}
json.dump({'voice': voice, 'clips': clips}, open(speech_path, 'w'), ensure_ascii=False, indent=1)
if not warm:
    lesson_path = os.path.join(pkg, 'lesson.json')
    lesson = json.load(open(lesson_path))
    lines = json.load(open(os.path.join(lesson_dir, 'lines.json')))
    missing = [t for t in lines if t not in audio]
    if missing:
        sys.exit(f'{len(missing)} lines have no clip (a part is missing?): «{missing[0][:60]}»')
    lesson['audio'] = {t: audio[t] for t in lines}
    json.dump(lesson, open(lesson_path, 'w'), ensure_ascii=False, indent=2)
json.dump(report, open(os.path.join(lesson_dir, 'voice-report.json'), 'w'), ensure_ascii=False, indent=1)
for p in parts:
    os.remove(p)
shutil.rmtree(os.path.join(lesson_dir, '.claims'), ignore_errors=True)
if os.path.exists(os.path.join(lesson_dir, '.voice-total')):
    os.remove(os.path.join(lesson_dir, '.voice-total'))
bad = [r for r in report if not r['ok']]
takes = sum(r['takes'] for r in report)
print(f'{len(audio)} clips ({len(report)} new, {takes} takes); {len(bad)} below the bar')
for r in bad:
    print(f'  CHECK: «{r["say"]}» heard «{r["heard"]}» (cer {r["cer"]}; {",".join(r.get("miss", []))})')
