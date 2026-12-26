let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  endFreq: number,
  duration: number,
  volume: number,
  type: OscillatorType,
  startDelay = 0
): void {
  const now = ctx.currentTime + startDelay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(volume, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playMoveSound(muted: boolean): void {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, 210, 95, 0.09, 0.14, 'triangle');
  playTone(ctx, 420, 180, 0.04, 0.05, 'sine');
}

export function playCaptureSound(muted: boolean): void {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;
  playTone(ctx, 180, 68, 0.14, 0.2, 'triangle');
  playTone(ctx, 320, 120, 0.07, 0.11, 'sine', 0.01);
}

export function playBounceSound(muted: boolean, isCapture: boolean): void {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;
  // Crisp glass/brass ricochet tap when striking the board edge
  playTone(ctx, 740, 1040, 0.11, 0.09, 'sine', 0.06);
  playTone(ctx, 1110, 980, 0.09, 0.06, 'triangle', 0.08);
  // Landing thud or capture impact
  if (isCapture) {
    playTone(ctx, 195, 65, 0.16, 0.2, 'triangle', 0.22);
    playTone(ctx, 520, 260, 0.12, 0.09, 'sine', 0.22);
  } else {
    playTone(ctx, 240, 110, 0.1, 0.14, 'triangle', 0.22);
  }
}

export function playVictorySound(muted: boolean, wasBounce: boolean): void {
  if (muted) return;
  const ctx = getCtx();
  if (!ctx) return;
  const delay = wasBounce ? 0.28 : 0.04;
  // Warm major chord fanfare
  playTone(ctx, 261.63, 261.63, 0.55, 0.1, 'triangle', delay);
  playTone(ctx, 329.63, 329.63, 0.55, 0.09, 'triangle', delay + 0.08);
  playTone(ctx, 392.0, 392.0, 0.65, 0.1, 'triangle', delay + 0.16);
  playTone(ctx, 523.25, 523.25, 0.78, 0.1, 'sine', delay + 0.24);
}
