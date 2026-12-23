// Ηχώ's sounds and timing, apart from React: each pad has a voice, a note of a pentatonic scale (any melody sounds nice).

/** C D E G A C, low to high; a level with fewer pads uses the first ones */
const FREQS = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25];
export const PAD_LOOKS = [
  { animal: 'frog', color: '#7ee08a' },
  { animal: 'cat', color: '#ffb347' },
  { animal: 'chick', color: '#ffe066' },
  { animal: 'dog', color: '#ff8f8f' },
  { animal: 'owl', color: '#6ec6ff' },
  { animal: 'bear', color: '#c58cff' },
];

/** The pause between two notes, a little shorter as the melody grows */
export const stepMs = (length: number): number => Math.max(340, 640 - length * 14);

let ctx: AudioContext | null = null;
function context(): AudioContext | null {
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Plays pad `pad`'s note, a soft bell: a sine with a quiet octave over it. `volume` 0..1. */
export function playNote(pad: number, volume: number, ms = 450): void {
  const c = context();
  if (!c) return;
  const f = FREQS[pad % FREQS.length];
  const t = c.currentTime;
  const end = t + ms / 1000 + 0.25;
  const master = c.createGain();
  master.gain.setValueAtTime(0.0001, t);
  master.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.35 * volume), t + 0.015);
  master.gain.exponentialRampToValueAtTime(0.0001, end);
  master.connect(c.destination);
  for (const [mult, level, type] of [[1, 1, 'sine'], [2, 0.25, 'triangle']] as const) {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.value = f * mult;
    g.gain.value = level;
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(end + 0.05);
  }
}

/** Where pad i of n sits on the branch: x and y in percent of the board's branch area */
export function padSpot(i: number, n: number): { x: number; y: number } {
  const t = (i + 0.5) / n;
  return { x: t * 100, y: branchY(t) };
}
/** The branch's curve (a quadratic): high in the middle, low at both ends */
export function branchY(t: number): number {
  const ends = 66, ctrl = 6;
  return (1 - t) * (1 - t) * ends + 2 * t * (1 - t) * ctrl + t * t * ends;
}

/** Where pad i of n sits on a tall screen: a vine zigzagging down */
export function vineSpot(i: number, n: number): { x: number; y: number } {
  return { x: i % 2 === 0 ? 30 : 70, y: ((i + 0.5) / n) * 100 };
}
