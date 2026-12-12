// Zero-asset Web Audio synthesizer for footsteps, shard chimes, flare whoosh,
// brazier ignite, rune gate chime, exit chord, and low-oil warning pulse.

export function createAudio() {
  let ctx = null;
  let muted = false;
  let stepToggle = 0;

  function ensureContext() {
    if (muted) return null;
    if (!ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        ctx = new AudioCtx();
      }
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function unlock() {
    ensureContext();
  }

  function toggleMute() {
    muted = !muted;
    return muted;
  }

  function tone(freq, duration, type = 'sine', gainVal = 0.08, delay = 0, slideTo = null) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainVal, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function noiseBurst(duration, cutoff, gainVal = 0.08) {
    const c = ensureContext();
    if (!c) return;
    const sampleCount = Math.floor(c.sampleRate * duration);
    const buffer = c.createBuffer(1, sampleCount, c.sampleRate);
    const data = buffer.getChannelData(0);
    // Deterministic pseudo-noise table so no Math.random is needed
    let x = 0x1234567;
    for (let i = 0; i < sampleCount; i++) {
      x = (x * 1664525 + 1013904223) >>> 0;
      data[i] = (x / 2147483648) - 1;
    }
    const src = c.createBufferSource();
    src.buffer = buffer;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(cutoff, c.currentTime);
    filter.frequency.exponentialRampToValueAtTime(cutoff * 0.35, c.currentTime + duration);
    const gain = c.createGain();
    gain.gain.setValueAtTime(gainVal, c.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(c.destination);
    src.start();
  }

  function play(event) {
    if (muted) return;
    switch (event) {
      case 'step': {
        stepToggle = 1 - stepToggle;
        tone(stepToggle ? 145 : 162, 0.055, 'triangle', 0.04, 0, 90);
        break;
      }
      case 'shard': {
        // Rising 3-note chime
        tone(523.25, 0.16, 'triangle', 0.08, 0.0);
        tone(659.25, 0.18, 'triangle', 0.08, 0.075);
        tone(783.99, 0.28, 'sine', 0.095, 0.15);
        break;
      }
      case 'flare': {
        noiseBurst(0.32, 950, 0.1);
        tone(340, 0.3, 'sine', 0.06, 0, 720);
        break;
      }
      case 'brazier': {
        noiseBurst(0.22, 650, 0.075);
        tone(293.66, 0.22, 'triangle', 0.07, 0.02);
        tone(440.0, 0.28, 'sine', 0.07, 0.09);
        break;
      }
      case 'gate': {
        tone(392.0, 0.18, 'sine', 0.075, 0.0);
        tone(587.33, 0.3, 'triangle', 0.08, 0.08);
        break;
      }
      case 'exit': {
        tone(392.0, 0.45, 'triangle', 0.075, 0.0);
        tone(493.88, 0.45, 'triangle', 0.07, 0.06);
        tone(587.33, 0.55, 'sine', 0.08, 0.12);
        tone(783.99, 0.7, 'sine', 0.09, 0.18);
        break;
      }
      case 'lowOil': {
        tone(196.0, 0.16, 'sine', 0.055, 0, 150);
        break;
      }
      default:
        break;
    }
  }

  return {
    unlock,
    toggleMute,
    isMuted: () => muted,
    play,
  };
}
