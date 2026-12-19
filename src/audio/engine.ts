import { CONFIG } from "../drive/config";
import { engineSpec } from "../drive/gearbox";
import { audioContext } from "./cabin";

// The engine, the way driving games do it: a set of short looping recordings of the engine held at
// different revs, each in two versions, pulling (on the throttle) and coasting (off it). The two loops
// either side of the current revs play together, sped up or slowed down to match, and fade into each
// other as the revs climb; how hard you press W blends pulling into coasting. On top: the hiss of air
// into the engine when you push it, a faint gearbox whine, the tyres on the road and the wind, and a
// little reverb, for being inside a small metal box.
//
// We have no recordings, so the loops are made here, once, at the start, the way the sound is made in
// a real engine: every firing is a pulse of pressure into the exhaust, which echoes along the pipe and
// is softened by the muffler; on top, the clicking of the valves (and the clatter of a diesel). Each
// cylinder is slightly different, and no two firings are quite the same.

interface Layer {
  rpm: number;
  on: AudioBufferSourceNode;
  off: AudioBufferSourceNode;
  onGain: GainNode;
  offGain: GainNode;
}

export class EngineSound {
  private c: BaseAudioContext | null = null;
  private layers: Layer[] = [];
  private master!: GainNode;
  private engineBus!: GainNode;
  private cabin!: BiquadFilterNode;
  private intake!: { filter: BiquadFilterNode; gain: GainNode };
  private road!: GainNode;
  private tyres!: GainNode;
  private wind!: GainNode;
  private whine!: { osc: OscillatorNode; gain: GainNode };
  private stumble = 0; // seconds left of a misfire (an overheating engine)

  // Normally it plays to the speakers. Given a context (an offline one), it renders there instead:
  // that's how the sample files are made.
  constructor(private into: BaseAudioContext | null = null) {}

  // rpm and load from the gearbox; speed in m/s; on = the engine should be heard right now;
  // rough 0 to 1 = an overheating engine, missing and stumbling
  update(dt: number, rpm: number, load: number, speed: number, on: boolean, rough = 0, time?: number) {
    if (!this.c) {
      if (!on) return;
      if (!this.build()) return;
    }
    const c = this.c!;
    const s = CONFIG.engine.sound;
    const spec = engineSpec();
    const now = time ?? c.currentTime;
    const ease = (p: AudioParam, v: number, seconds = 0.03) => p.setTargetAtTime(v, now, seconds);

    ease(this.master.gain, on ? s.volume : 0, on ? s.fadeIn : 0.08);
    if (!on) return;

    // Which two loops, and how far between them. Equal-power fades, so the loudness doesn't dip.
    const L = this.layers;
    let i = 0;
    while (i < L.length - 2 && rpm > L[i + 1].rpm) i++;
    const t = Math.min(Math.max((rpm - L[i].rpm) / (L[i + 1].rpm - L[i].rpm), 0), 1);
    const pull = Math.sqrt(load);
    const coast = Math.sqrt(1 - load);
    L.forEach((layer, j) => {
      const w = j === i ? Math.cos((t * Math.PI) / 2) : j === i + 1 ? Math.sin((t * Math.PI) / 2) : 0;
      const rate = rpm / layer.rpm;
      ease(layer.on.playbackRate, rate, 0.02);
      ease(layer.off.playbackRate, rate, 0.02);
      ease(layer.onGain.gain, w * pull, 0.04);
      ease(layer.offGain.gain, w * coast * s.coastLevel, 0.04);
    });

    // Louder and brighter when pulling and at high revs
    const top = spec.loops[spec.loops.length - 1];
    const r = Math.min(Math.max((rpm - spec.idleRpm) / (top - spec.idleRpm), 0), 1.2);
    let level = 0.55 + 0.3 * load + 0.35 * r;
    // An overheating engine misses: now and then it drops out for a moment
    if (rough > 0) {
      this.stumble -= dt;
      if (this.stumble <= 0 && Math.random() < rough * dt * 5) this.stumble = 0.05 + Math.random() * 0.12;
      if (this.stumble > 0) level *= 0.25;
    }
    ease(this.engineBus.gain, level, 0.015);
    ease(this.cabin.frequency, s.cabinLow[0] + (s.cabinLow[1] - s.cabinLow[0]) * Math.min(load * 0.6 + r * 0.6, 1), 0.08);

    ease(this.intake.filter.frequency, 250 + rpm * 0.35);
    ease(this.intake.gain.gain, s.intake * load * (0.3 + r));
    ease(this.whine.osc.frequency, (rpm / 60) * 11);
    ease(this.whine.gain.gain, s.whine * Math.min(speed / 15, 1) * (1 - 0.6 * load));

    const kmh = speed * 3.6;
    ease(this.road.gain, s.road * Math.min(kmh / 60, 1.4), 0.1);
    ease(this.tyres.gain, s.tyres * Math.pow(kmh / 80, 1.5), 0.1);
    ease(this.wind.gain, s.wind * Math.pow(kmh / 80, 2), 0.1);
  }

  // The clunk of a gear change, felt through the floor
  shift(time?: number) {
    const c = this.c;
    if (!c || (time === undefined && this.master.gain.value < 0.01)) return;
    const now = time ?? c.currentTime;
    // A soft, low knock: eased in over a few milliseconds, so it thuds rather than clicks
    const osc = c.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(90, now);
    osc.frequency.exponentialRampToValueAtTime(50, now + 0.08);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(CONFIG.engine.sound.clunk, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
    osc.connect(g).connect(this.master);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  private build() {
    const c = this.into ?? audioContext();
    if (!c) return false;
    this.c = c;
    const s = CONFIG.engine.sound;
    const spec = engineSpec();

    this.master = c.createGain();
    this.master.gain.value = 0;
    this.master.connect(c.destination);

    // Inside the car: a short, dull reverb, mixed in under the dry sound
    const room = c.createConvolver();
    room.buffer = cabinEcho(c);
    const wet = c.createGain();
    wet.gain.value = s.cabinEcho;
    room.connect(wet).connect(this.master);

    this.cabin = c.createBiquadFilter();
    this.cabin.type = "lowpass";
    this.cabin.frequency.value = s.cabinLow[0];
    this.cabin.Q.value = 0.5;
    // The body boom: the cabin's low resonance, which the engine's thrum sets off
    const boom = c.createBiquadFilter();
    boom.type = "peaking";
    boom.frequency.value = 95;
    boom.Q.value = 1.1;
    boom.gain.value = 4;
    this.cabin.connect(boom);
    boom.connect(this.master);
    boom.connect(room);
    this.engineBus = c.createGain();
    this.engineBus.connect(this.cabin);

    spec.loops.forEach((rpm, k) => {
      const make = (pulling: boolean) => {
        const src = c.createBufferSource();
        src.buffer = engineLoop(c, rpm, pulling, 1000 + k * 17 + (pulling ? 0 : 7));
        src.loop = true;
        const g = c.createGain();
        g.gain.value = 0;
        src.connect(g).connect(this.engineBus);
        src.start(c.currentTime + Math.random() * 0.05);
        return [src, g] as const;
      };
      const [on, onGain] = make(true);
      const [off, offGain] = make(false);
      this.layers.push({ rpm, on, off, onGain, offGain });
    });

    const white = noiseBuffer(c, false);
    const brown = noiseBuffer(c, true);
    const noise = (buffer: AudioBuffer, type: BiquadFilterType, hz: number, q: number, out: AudioNode) => {
      const src = c.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const f = c.createBiquadFilter();
      f.type = type;
      f.frequency.value = hz;
      f.Q.value = q;
      const g = c.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(out);
      src.start();
      return { filter: f, gain: g };
    };
    this.intake = noise(white, "bandpass", 600, 1.4, this.cabin);
    this.road = noise(brown, "lowpass", 160, 0.7, this.master).gain;
    this.tyres = noise(white, "bandpass", 900, 0.6, this.cabin).gain;
    this.wind = noise(brown, "bandpass", 500, 0.4, this.master).gain;

    const osc = c.createOscillator();
    osc.type = "sine";
    const wg = c.createGain();
    wg.gain.value = 0;
    osc.connect(wg).connect(this.master);
    osc.start();
    this.whine = { osc, gain: wg };
    return true;
  }
}

// A small fixed random sequence, so the same loop sounds the same every time
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Filter coefficients [b0, b1, b2, a1, a2] (the standard "audio EQ cookbook" ones)
function biquad(type: "lowpass" | "highpass" | "bandpass" | "peak", hz: number, q: number, rate: number, db = 0) {
  const w = (2 * Math.PI * hz) / rate;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  const A = Math.pow(10, db / 40);
  let b: number[];
  let a: number[];
  if (type === "lowpass") {
    b = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2];
    a = [1 + alpha, -2 * cos, 1 - alpha];
  } else if (type === "highpass") {
    b = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
    a = [1 + alpha, -2 * cos, 1 - alpha];
  } else if (type === "bandpass") {
    b = [alpha, 0, -alpha];
    a = [1 + alpha, -2 * cos, 1 - alpha];
  } else {
    b = [1 + alpha * A, -2 * cos, 1 - alpha * A];
    a = [1 + alpha / A, -2 * cos, 1 - alpha / A];
  }
  return [b[0] / a[0], b[1] / a[0], b[2] / a[0], a[1] / a[0], a[2] / a[0]];
}

// Run a filter round a loop: the first pass warms it up, so the end flows into the start
function filterLoop(x: Float32Array, co: number[], passes = 2) {
  const [b0, b1, b2, a1, a2] = co;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const out = new Float32Array(x.length);
  for (let p = 0; p < passes; p++) {
    for (let n = 0; n < x.length; n++) {
      const xn = x[n];
      const yn = b0 * xn + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1;
      x1 = xn;
      y2 = y1;
      y1 = yn;
      if (p === passes - 1) out[n] = yn;
    }
  }
  return out;
}

// One looping recording of the engine held at `rpm`: a whole number of engine cycles (two turns of
// the crank, four firings), written round in a circle so the end runs seamlessly into the start.
function engineLoop(c: BaseAudioContext, rpm: number, pulling: boolean, seed: number) {
  const spec = engineSpec();
  const rand = rng(seed);
  const rate = c.sampleRate;
  const cycles = Math.max(6, Math.round((0.8 * rpm) / 120)); // about 0.8 s
  const len = Math.round((cycles * 120 * rate) / rpm);
  const cycle = len / cycles; // samples per engine cycle
  const gap = cycle / 4; // samples between firings
  const add = (arr: Float32Array, at: number, v: number) => {
    arr[((Math.floor(at) % len) + len) % len] += v;
  };

  // 1. What comes out of the cylinders: a pulse of pressure at each firing (a quick rise, a slower
  // fall) with a burst of turbulent noise in it. Pulling, the pulses are strong and full; coasting,
  // weak and uneven, some firings barely there.
  const pulse = new Float32Array(len);
  const block = new Float32Array(len); // what you hear through the engine block: valves, clatter
  const cylinder = [0, 1, 2, 3].map(() => 0.8 + rand() * 0.4); // no two cylinders quite the same
  const rise = gap * 0.05;
  const fall = gap * (pulling ? 0.24 : 0.14);
  const grit = pulling ? 0.5 : 0.18;
  const knockLen = Math.round(rate * 0.005);
  for (let k = 0; k < cycles; k++) {
    for (let cyl = 0; cyl < 4; cyl++) {
      const start = (k + cyl / 4) * cycle + (rand() - 0.5) * gap * 0.03;
      const weak = pulling ? 1 : rand() < 0.22 ? 0.35 : 1;
      const amp = cylinder[cyl] * (0.88 + rand() * 0.24) * weak * (pulling ? 1 : 0.6);
      let lp = 0;
      const win = Math.ceil(rise + fall * 7);
      for (let n = 0; n < win; n++) {
        const p = n < rise ? Math.sin((Math.PI / 2) * (n / rise)) ** 2 : Math.exp(-(n - rise) / fall);
        lp += (rand() * 2 - 1 - lp) * 0.5;
        add(pulse, start + n, amp * (p + grit * lp * Math.exp(-n / (gap * 0.1))));
      }
      // A diesel's clatter: a hard knock as each cylinder fires, loudest at idle and coasting
      if (spec.knock > 0) {
        const knock = spec.knock * cylinder[cyl] * (0.8 + rand() * 0.4) * (pulling ? 0.7 : 1);
        for (let n = 0; n < knockLen; n++) add(block, start + n, knock * (rand() * 2 - 1) * Math.exp(-n / (rate * 0.0008)));
      }
    }
    // The valves: sixteen small ticks a cycle
    for (let v = 0; v < 16; v++) {
      const start = (k + v / 16 + (rand() - 0.5) * 0.01) * cycle;
      const tick = 0.05 * (0.6 + rand() * 0.8);
      for (let n = 0; n < 40; n++) add(block, start + n, tick * (rand() * 2 - 1) * Math.exp(-n / 8));
    }
  }

  // 2. The exhaust pipe: the pulse runs to the open end and part of it comes back, upside down and a
  // little duller, again and again. That echo is what gives an exhaust its hollow, throaty tone.
  const delay = Math.round((spec.pipeMs * rate) / 1000);
  const pipe = new Float32Array(len);
  let damp = 0;
  for (let pass = 0; pass < 3; pass++) {
    for (let n = 0; n < len; n++) {
      damp += (pipe[(n - delay + len) % len] - damp) * 0.45;
      pipe[n] = pulse[n] - 0.55 * damp;
    }
  }

  // 3. The muffler: takes off the top, leaves a chamber resonance. The rasp: some of the raw edge
  // leaks through anyway, more when pulling.
  const muffled = filterLoop(
    filterLoop(pipe, biquad("lowpass", spec.muffler[pulling ? 1 : 0], 0.8, rate)),
    biquad("peak", 380, 1.4, rate, 5),
  );
  const rasp = filterLoop(pulse, biquad("bandpass", 1600, 1.0, rate));
  const clatter = filterLoop(block, biquad("bandpass", spec.knock > 0 ? 2400 : 4200, 1.0, rate));

  const data = new Float32Array(len);
  let peak = 0;
  for (let n = 0; n < len; n++) {
    data[n] = muffled[n] + spec.rasp * (pulling ? 1 : 0.3) * rasp[n] + clatter[n];
    peak = Math.max(peak, Math.abs(data[n]));
  }
  // 4. Pushed hard, it's gritty: round off the peaks
  const drive = pulling ? spec.drive : 1;
  const norm = Math.tanh(drive);
  for (let n = 0; n < len; n++) data[n] = Math.tanh((drive * data[n]) / (peak || 1)) / norm;

  // No DC offset, and the same loudness (RMS) for every loop, so cross-fades are even
  let mean = 0;
  for (let n = 0; n < len; n++) mean += data[n];
  mean /= len;
  let sq = 0;
  for (let n = 0; n < len; n++) {
    data[n] -= mean;
    sq += data[n] * data[n];
  }
  const scale = 0.25 / Math.sqrt(sq / len || 1);
  for (let n = 0; n < len; n++) data[n] *= scale;

  const buffer = c.createBuffer(1, len, rate);
  buffer.copyToChannel(data, 0);
  return buffer;
}

// The inside of a car: a few early reflections off glass and roof, dying away in a tenth of a second
function cabinEcho(c: BaseAudioContext) {
  const len = Math.round(c.sampleRate * 0.12);
  const buffer = c.createBuffer(1, len, c.sampleRate);
  const d = buffer.getChannelData(0);
  const rand = rng(77);
  let lp = 0;
  for (let n = 0; n < len; n++) {
    lp += (rand() * 2 - 1 - lp) * 0.25; // dull: soft seats and a headliner
    d[n] = lp * Math.exp(-n / (c.sampleRate * 0.022));
  }
  return buffer;
}

// Two seconds of noise: white (hiss), or brown (a deep rumble)
function noiseBuffer(c: BaseAudioContext, brown: boolean) {
  const len = c.sampleRate * 2;
  const buffer = c.createBuffer(1, len, c.sampleRate);
  const d = buffer.getChannelData(0);
  let last = 0;
  for (let n = 0; n < len; n++) {
    const w = Math.random() * 2 - 1;
    if (brown) {
      last = (last + 0.02 * w) / 1.02;
      d[n] = last * 3.5;
    } else d[n] = w;
  }
  // Brown noise wanders: tilt it so the end meets the start and the loop doesn't click
  if (brown) {
    const drift = d[len - 1] - d[0];
    for (let n = 0; n < len; n++) d[n] -= (drift * n) / len;
  }
  return buffer;
}
