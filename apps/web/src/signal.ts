/**
 * Tap feedback for the validator and the card: a short tone plus a vibration, so a conductor
 * knows the result without reading the screen (noisy station, bright sun). Uses the Web Audio
 * API and navigator.vibrate only; nothing is downloaded. Both are skipped when unsupported,
 * and the tone is skipped when the user turned sound off on this device.
 */
export type SignalKind = "ok" | "bad" | "queued";

const SOUND_KEY = "kwanpass.sound";

export function soundOn(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundOn(on: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, on ? "on" : "off");
  } catch {
    // Private mode: the setting lasts for this page only.
  }
}

/** Notes per result: a rising two-note chime for paid, a low double buzz for rejected. */
const tones: Record<SignalKind, Array<[freq: number, start: number, length: number, wave: OscillatorType]>> = {
  ok: [
    [880, 0, 0.09, "sine"],
    [1320, 0.09, 0.16, "sine"],
  ],
  queued: [[660, 0, 0.14, "triangle"]],
  bad: [
    [196, 0, 0.14, "square"],
    [196, 0.2, 0.18, "square"],
  ],
};

const vibrations: Record<SignalKind, number[]> = {
  ok: [40],
  queued: [30, 60, 30],
  bad: [90, 70, 140],
};

let context: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  context ??= new Ctor();
  if (context.state === "suspended") void context.resume().catch(() => undefined);
  return context;
}

export function signal(kind: SignalKind): void {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
    try {
      navigator.vibrate(vibrations[kind]);
    } catch {
      // Some browsers throw without a user gesture; the screen still shows the result.
    }
  }
  if (!soundOn()) return;
  const ctx = audio();
  if (!ctx) return;
  const now = ctx.currentTime;
  for (const [freq, start, length, wave] of tones[kind]) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now + start);
    gain.gain.exponentialRampToValueAtTime(kind === "bad" ? 0.12 : 0.22, now + start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + start + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now + start);
    osc.stop(now + start + length + 0.02);
  }
}

/** Call from a click handler so the browser lets the page play the result tone later. */
export function primeAudio(): void {
  if (soundOn()) audio();
}
