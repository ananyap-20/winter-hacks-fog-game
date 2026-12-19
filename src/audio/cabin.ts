// Small sounds from inside the car, made in code so we don't need files yet.
let ctx: AudioContext | null = null;

export function audioContext() {
  return context();
}

function context() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null; // no audio available: the game works without it
  }
}

// A short dry click: a switch, or one beat of the indicator relay.
export function click(volume = 0.12, pitch = 1800) {
  const c = context();
  if (!c) return;
  const now = c.currentTime;
  const osc = c.createOscillator();
  osc.type = "square";
  osc.frequency.setValueAtTime(pitch, now);
  osc.frequency.exponentialRampToValueAtTime(pitch * 0.5, now + 0.02);
  const gain = c.createGain();
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
  osc.connect(gain).connect(c.destination);
  osc.start(now);
  osc.stop(now + 0.04);
}

// A car horn, two tones together, from outside. For a driver who has seen you too late.
export function horn(volume = 0.12, seconds = 0.55) {
  const c = context();
  if (!c) return;
  const now = c.currentTime;
  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.03);
  gain.gain.setValueAtTime(volume, now + seconds - 0.08);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
  const filter = c.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 1600;
  gain.connect(filter).connect(c.destination);
  for (const hz of [415, 523]) {
    const osc = c.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = hz;
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + seconds + 0.05);
  }
}

// A suspension thump: a wheel dropping into a pothole. A low knock with a short rattle of noise.
export function thump(volume = 0.25) {
  const c = context();
  if (!c) return;
  const now = c.currentTime;
  const osc = c.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(95, now);
  osc.frequency.exponentialRampToValueAtTime(42, now + 0.12);
  const gain = c.createGain();
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
  osc.connect(gain).connect(c.destination);
  osc.start(now);
  osc.stop(now + 0.2);
  // The rattle: a burst of low noise
  const len = Math.floor(c.sampleRate * 0.09);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const noise = c.createBufferSource();
  noise.buffer = buf;
  const lp = c.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 500;
  const ng = c.createGain();
  ng.gain.value = volume * 0.5;
  noise.connect(lp).connect(ng).connect(c.destination);
  noise.start(now);
}

let tickNoise: AudioBuffer | null = null;

// One beat of the hazard (or indicator) relay behind the dashboard: a dry mechanical tick as it pulls
// in (on), a slightly lower, softer tock as it drops out.
export function relay(on: boolean, volume = 0.09, into?: BaseAudioContext, at?: number) {
  const c = into ?? context();
  if (!c) return;
  const now = at ?? c.currentTime;
  if (!tickNoise) {
    const len = Math.round(c.sampleRate * 0.02);
    tickNoise = c.createBuffer(1, len, c.sampleRate);
    const d = tickNoise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (c.sampleRate * 0.0012));
  }
  const src = c.createBufferSource();
  src.buffer = tickNoise;
  const band = c.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = on ? 3400 : 2500;
  band.Q.value = 2.5;
  const g = c.createGain();
  g.gain.value = on ? volume : volume * 0.7;
  src.connect(band).connect(g).connect(c.destination);
  src.start(now);
  // The little knock of the armature, felt as much as heard
  const body = c.createOscillator();
  body.frequency.setValueAtTime(on ? 950 : 750, now);
  body.frequency.exponentialRampToValueAtTime(400, now + 0.012);
  const bg = c.createGain();
  bg.gain.setValueAtTime(volume * 0.35, now);
  bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.015);
  body.connect(bg).connect(c.destination);
  body.start(now);
  body.stop(now + 0.02);
}

// A crash, heard from inside: a deep, heavy thud and a muffled crunch, a little debris rattling, and
// then a faint ringing in the ears as everything goes black. No screeching, nothing sharp.
export function crashSound(volume: number, into?: BaseAudioContext, at?: number) {
  const c = into ?? context();
  if (!c) return;
  const now = at ?? c.currentTime;
  const out = c.createGain();
  out.gain.value = volume;
  out.connect(c.destination);

  const thud = c.createOscillator();
  thud.frequency.setValueAtTime(70, now);
  thud.frequency.exponentialRampToValueAtTime(26, now + 0.5);
  const tg = c.createGain();
  tg.gain.setValueAtTime(0.0001, now);
  tg.gain.exponentialRampToValueAtTime(1, now + 0.006);
  tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.75);
  thud.connect(tg).connect(out);
  thud.start(now);
  thud.stop(now + 0.8);

  const burst = (at: number, seconds: number, decay: number, hz: number, gain: number) => {
    const len = Math.round(c.sampleRate * seconds);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (c.sampleRate * decay));
    const src = c.createBufferSource();
    src.buffer = buf;
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = hz;
    const g = c.createGain();
    g.gain.value = gain;
    src.connect(lp).connect(g).connect(out);
    src.start(now + at);
  };
  burst(0, 0.6, 0.09, 700, 0.9); // the crunch, through the body of the car
  for (let i = 0; i < 4; i++) burst(0.08 + Math.random() * 0.3, 0.08, 0.015, 1400, 0.18); // bits settling

  const ring = c.createOscillator();
  ring.frequency.value = 2900;
  const rg = c.createGain();
  rg.gain.setValueAtTime(0.0001, now);
  rg.gain.exponentialRampToValueAtTime(0.03, now + 0.4);
  rg.gain.exponentialRampToValueAtTime(0.0001, now + 3.5);
  ring.connect(rg).connect(out);
  ring.start(now);
  ring.stop(now + 3.6);
}
