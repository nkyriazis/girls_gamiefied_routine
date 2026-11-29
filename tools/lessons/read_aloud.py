"""The owl reads a lesson aloud: every line of lines.json (tools/lessons/lines.mjs: the pieces' titles, sentences and
hard words, the questions, the prompts) in the owl's voice (tools/help-voice/voice), each take listened back by Whisper
as the help bubbles are (tools/help-voice/README.md), the best passing take kept as package/audio/<id>.mp3, and
lesson.json's `audio` filled (text -> clip). A line already recorded in this voice is kept.
Usage (in the help-voice image, from tools/help-voice): python ../lessons/read_aloud.py <package dir> <lines.json> [<worker>]
It is one of any number of workers on the GPU at once (tools/lessons/voice.sh adds them as memory frees): each claims
the next clip no one has (<lesson>/.claims/<clip id>/, an atomic mkdir), records it, and adds it to its own part
(<lesson>/voice-part-<worker>.json, saved after every clip, so a worker that dies loses only the clip it was on).
tools/lessons/speech/merge.py puts the parts together into lesson.json, speech.json and voice-report.json. Exits 3
when the first CANARY clips it records all fail: the voice or the GPU is wrong, not a word."""
import hashlib
import json
import os
import re
import subprocess
import sys

sys.path.insert(0, os.getcwd())  # tools/help-voice: the owl's voice and the listening

import librosa
import numpy as np
import soundfile as sf

from voice import embed, judge, say

sys.path.insert(0, os.path.join(os.getcwd(), '..', 'lessons', 'speech'))
from audit import distance  # noqa: E402
from listen import judge_words, load_rules, phon, spoken as speak_as  # noqa: E402

pkg, lines_file = sys.argv[1], sys.argv[2]
me = sys.argv[3] if len(sys.argv) > 3 else '0'
claims = os.path.join(pkg, '..', '.claims')
os.makedirs(claims, exist_ok=True)
part = os.path.join(pkg, '..', f'voice-part-{me}.json')
VOICE = json.load(open('voice/voice.json'))
REF, REF_TEXT = 'voice/owl.wav', open('voice/owl.txt').read().strip()
voice_id = hashlib.sha1(open(REF, 'rb').read() + json.dumps(VOICE, sort_keys=True).encode()).hexdigest()[:8]
# The bubbles' bar, with room for a long sentence read at a calm pace
PASS = {'cer': 0.04, 'greek': 0.9, 'same_voice': 0.78, 'rate': (8, 19)}
MAX_TAKES = 5
SHORT = 2.0  # seconds: under it the voice likeness is too noisy to judge (a name, «Οι Βούλγαροι»), so it isn't
CANARY = 3
LUFS = -16.0


registry = load_rules()


def spoken(text):
    """What the owl says for what the screen shows: the speech rules (tools/lessons/speech/rules.json)."""
    return speak_as(text, registry)[0]


def misses(r, text):
    """What a take fails, by name: [] passes. The words are compared by sound (listen.phon), as the word-by-word listen
    does, so «7ου» for «έβδομου» or «Ισλάβη» for «Οι Σλάβοι» is no miss: a retake can't change how Whisper spells."""
    a, b = phon(text), phon(r['heard'])
    r['pcer'] = round(distance(a, b) / max(1, len(a)), 4)
    out = []
    if r['pcer'] > PASS['cer']: out.append('words')
    if r['greek'] < PASS['greek']: out.append('greek')
    if r['secs'] >= SHORT and r['same_voice'] < PASS['same_voice']: out.append('voice')
    if not PASS['rate'][0] <= r['rate'] <= PASS['rate'][1]: out.append('rate')
    if r['peak'] >= 0.999: out.append('peak')
    return out


def tidy(wav, sr):
    _, (a, b) = librosa.effects.trim(wav, top_db=38, frame_length=1024, hop_length=256)
    return np.concatenate([np.zeros(int(0.10 * sr)), wav[a:b], np.zeros(int(0.30 * sr))])


def loudness(path):
    out = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-af', 'ebur128', '-f', 'null', '-'],
                         capture_output=True, text=True).stderr
    return float(re.findall(r'I:\s+(-?[\d.]+) LUFS', out)[-1])


def encode(wav_path, mp3_path):
    gain = LUFS - loudness(wav_path)
    for _ in range(4):
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav_path, '-af', f'volume={gain:.2f}dB,alimiter=limit=0.84:level=false',
                        '-ar', '44100', '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '64k', mp3_path], check=True)
        got = loudness(mp3_path)
        if abs(got - LUFS) <= 0.3:
            break
        gain += LUFS - got


lesson_path = os.path.join(pkg, 'lesson.json')
lesson = json.load(open(lesson_path))
lines = json.load(open(lines_file))
os.makedirs(os.path.join(pkg, 'audio'), exist_ok=True)
os.makedirs('out/lesson-takes', exist_ok=True)
ref_embedding = embed(REF)
audio, report = {}, []
# Every clip listened to word by word, for the words a person should hear (tools/lessons/speech/README.md)
speech_path, snips = os.path.join(pkg, '..', 'speech.json'), os.path.join(pkg, '..', 'speech')
speech = json.load(open(speech_path)) if os.path.exists(speech_path) else {}
old = speech.get('clips', {}) if speech.get('voice') == voice_id else {}
clips = {}
tried = failed = 0


def words_of(text, rel, cid):
    # What Whisper heard is kept with the clip, so a change to the rules or the comparison costs no new listen
    prev = old.get(rel)
    heard = prev['words'] if prev and prev.get('words') is not None and prev['spoken'] == spoken(text) else None
    clips[rel] = judge_words(text, os.path.join(pkg, rel), registry, snips, cid, heard)
    for o in clips[rel]['odd']:
        print(f'    hear: «{o["said"]}» heard «{o["heard"]}»', flush=True)


def save():
    json.dump({'voice': voice_id, 'audio': audio, 'clips': clips, 'report': report}, open(part + '.tmp', 'w'), ensure_ascii=False)
    os.replace(part + '.tmp', part)


# One clip per spoken text, whatever lines show it
by_clip = {}
for text in lines:
    by_clip.setdefault(hashlib.sha1(f'{voice_id}:{spoken(text)}'.encode()).hexdigest()[:12], []).append(text)
with open(os.path.join(pkg, '..', '.voice-total'), 'w') as f:
    f.write(str(len(by_clip)))
for n, (cid, texts) in enumerate(by_clip.items(), 1):
    try:
        os.mkdir(os.path.join(claims, cid))
    except FileExistsError:
        continue  # another worker has it
    open(os.path.join(claims, cid, 'by'), 'w').write(me)
    text = texts[0]
    rel = f'audio/{cid}.mp3'
    mp3 = os.path.join(pkg, rel)
    if os.path.exists(mp3):
        audio.update({t: rel for t in texts})
        print(f'[{n}/{len(by_clip)}] kept {text[:60]}', flush=True)
        words_of(text, rel, cid)
        save()
        continue
    takes = []
    for seed in range(1, MAX_TAKES + 1):
        wav, sr = say(spoken(text), seed, style=VOICE.get('style'), ref=REF, ref_text=REF_TEXT if VOICE.get('carry') else None)
        path = f'out/lesson-takes/{cid}-{seed}.wav'
        sf.write(path, tidy(wav, sr), sr)
        r = {'seed': seed, 'path': path, **judge(path, spoken(text), ref_embedding)}
        r['miss'] = misses(r, spoken(text))
        r['pass'] = not r['miss']
        takes.append(r)
        print(f'[{n}/{len(by_clip)}] take {seed}: cer {r["cer"]} by sound {r["pcer"]} voice {r["same_voice"]} rate {r["rate"]} '
              f'{"pass" if r["pass"] else "fail " + ",".join(r["miss"])} {text[:50]}', flush=True)
        if r['pass'] and r['pcer'] == 0:
            break
        # The same miss twice, heard the same way: the next seed will say it the same way too
        if len(takes) >= 2 and not takes[-2]['pass'] and r['miss'] == takes[-2]['miss'] \
                and phon(r['heard']) == phon(takes[-2]['heard']):
            break
        if r['pass'] and len(takes) >= 2:
            break
    good = sorted([t for t in takes if t['pass']], key=lambda t: (t['pcer'], t['cer'], -t['same_voice']))
    best = good[0] if good else min(takes, key=lambda t: (t['pcer'], t['cer']))
    encode(best['path'], mp3 + '.part.mp3')  # a worker killed mid-encode leaves no half clip to keep
    os.replace(mp3 + '.part.mp3', mp3)
    for t in takes:  # the takes are WAVs of a few MB each; the mp3 is what is kept
        os.remove(t['path'])
    audio.update({t: rel for t in texts})
    words_of(text, rel, cid)
    report.append({'say': text, 'clip': rel, 'ok': bool(good), 'cer': best['cer'], 'heard': best['heard'],
                   'miss': best['miss'], 'takes': len(takes)})
    save()
    tried += 1
    failed += not good
    if tried == CANARY and failed == CANARY:
        print(f'CANARY: the first {CANARY} clips all failed ({"; ".join(",".join(r["miss"]) for r in report[-CANARY:])}): '
              'the voice or the GPU is wrong, not a word. Stopped.', flush=True)
        sys.exit(3)

save()
bad = [r for r in report if not r['ok']]
print(f'worker {me}: no clip left to claim; {len(report)} recorded, {len(bad)} below the bar', flush=True)
