import { CONFIG } from "../drive/config";
import { audioContext } from "./cabin";

// The night outside, heard through the glass: wind that gusts and settles, and now and then something
// far off in the fog: a truck's horn, the drone of a lorry on another road. Made in code.
export class Ambience {
  private c: BaseAudioContext | null = null;
  private master!: GainNode;
  private wind!: GainNode;
  private hiss!: GainNode;
  private gust = 0.5; // 0 to 1, wandering
  private gustTo = 0.5;
  private nextGust = 0;
  private nextHorn = 0;
  private nextDrone = 0;
  private nextDog = 0;
  private nextOwl = 0;
  private nextTrain = 0;

  constructor(private into: BaseAudioContext | null = null) {}

  update(dt: number, on: boolean, time?: number) {
    if (!this.c) {
      if (!on) return;
      if (!this.build()) return;
      const A = CONFIG.ambience;
      this.nextHorn = between(A.hornEvery);
      this.nextDrone = between(A.droneEvery);
      this.nextDog = between(A.dogEvery);
      this.nextOwl = between(A.owlEvery);
      this.nextTrain = between(A.trainEvery);
    }
    const c = this.c!;
    const A = CONFIG.ambience;
    const now = time ?? c.currentTime;
    this.master.gain.setTargetAtTime(on ? A.volume : 0, now, on ? 1.0 : 0.15);
    if (!on || dt <= 0) return;

    // Gusts: drift towards a new strength every few seconds
    this.nextGust -= dt;
    if (this.nextGust <= 0) {
      this.gustTo = Math.random();
      this.nextGust = 2 + Math.random() * 5;
    }
    this.gust += (this.gustTo - this.gust) * Math.min(1, dt * 0.5);
    this.wind.gain.setTargetAtTime(A.wind * (0.45 + 0.75 * this.gust), now, 0.3);
    this.hiss.gain.setTargetAtTime(A.hiss * (0.3 + this.gust), now, 0.3);

    this.nextHorn -= dt;
    if (this.nextHorn <= 0) {
      this.horn(now);
      this.nextHorn = between(A.hornEvery);
    }
    this.nextDrone -= dt;
    if (this.nextDrone <= 0) {
      this.drone(now);
      this.nextDrone = between(A.droneEvery);
    }
    this.nextDog -= dt;
    if (this.nextDog <= 0) {
      this.dog(now);
      this.nextDog = between(A.dogEvery);
    }
    this.nextOwl -= dt;
    if (this.nextOwl <= 0) {
      this.owl(now);
      this.nextOwl = between(A.owlEvery);
    }
    this.nextTrain -= dt;
    if (this.nextTrain <= 0) {
      this.train(now);
      this.nextTrain = between(A.trainEvery);
    }
  }

  // A short sound from a random side, a long way off: everything goes through this
  private far(hz: number) {
    const c = this.c!;
    const pan = c.createStereoPanner();
    pan.pan.value = Math.random() * 1.8 - 0.9;
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = hz;
    const g = c.createGain();
    g.gain.value = 0;
    g.connect(lp).connect(pan).connect(this.master);
    return g;
  }

  // A village dog, far off: a few barks, each a quick falling growl
  private dog(now: number) {
    const c = this.c!;
    const g = this.far(900);
    const pitch = 0.8 + Math.random() * 0.5;
    const barks = 2 + Math.floor(Math.random() * 4);
    let t = now;
    for (let b = 0; b < barks; b++) {
      const o = c.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(520 * pitch, t);
      o.frequency.exponentialRampToValueAtTime(260 * pitch, t + 0.14);
      o.connect(g);
      o.start(t);
      o.stop(t + 0.2);
      g.gain.setTargetAtTime(CONFIG.ambience.dog, t, 0.01);
      g.gain.setTargetAtTime(0, t + 0.09, 0.03);
      t += 0.3 + Math.random() * 0.25;
    }
  }

  // An owl in the trees by the road: two low hoots
  private owl(now: number) {
    const c = this.c!;
    const g = this.far(600);
    const hz = 330 + Math.random() * 60;
    for (const [start, len] of [[0, 0.45], [0.7, 0.8]]) {
      const o = c.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(hz, now + start);
      o.frequency.linearRampToValueAtTime(hz * 0.92, now + start + len);
      o.connect(g);
      o.start(now + start);
      o.stop(now + start + len + 0.2);
      g.gain.setTargetAtTime(CONFIG.ambience.owl, now + start, 0.08);
      g.gain.setTargetAtTime(0, now + start + len, 0.1);
    }
  }

  // A train across the fields: a two-tone horn, long and dull
  private train(now: number) {
    const c = this.c!;
    const g = this.far(420);
    const len = 2.2 + Math.random() * 1.2;
    g.gain.setTargetAtTime(CONFIG.ambience.train, now, 0.25);
    g.gain.setTargetAtTime(0, now + len, 0.5);
    for (const hz of [349, 440]) {
      const o = c.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = hz;
      o.connect(g);
      o.start(now);
      o.stop(now + len + 2.5);
    }
  }

  // A truck horn somewhere far off: dull, one or two blasts, from a random side
  private horn(now: number) {
    const c = this.c!;
    const pan = c.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 450;
    const g = c.createGain();
    g.gain.value = 0;
    g.connect(lp).connect(pan).connect(this.master);
    const pitch = 0.85 + Math.random() * 0.3;
    const blasts = Math.random() < 0.5 ? 1 : 2;
    let t = now;
    for (let b = 0; b < blasts; b++) {
      const len = 0.3 + Math.random() * 0.8;
      g.gain.setTargetAtTime(CONFIG.ambience.horn, t, 0.04);
      g.gain.setTargetAtTime(0, t + len, 0.12);
      t += len + 0.25;
    }
    for (const hz of [310, 370]) {
      const o = c.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = hz * pitch;
      o.connect(g);
      o.start(now);
      o.stop(t + 1);
    }
  }

  // A lorry on a road somewhere out in the fields: a low rumble that swells and fades, drifting across
  private drone(now: number) {
    const c = this.c!;
    const len = 9 + Math.random() * 5;
    const pan = c.createStereoPanner();
    const side = Math.random() < 0.5 ? -1 : 1;
    pan.pan.setValueAtTime(side * 0.9, now);
    pan.pan.linearRampToValueAtTime(-side * 0.6, now + len);
    const g = c.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(CONFIG.ambience.drone, now + len * 0.45);
    g.gain.linearRampToValueAtTime(0, now + len);
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 160;
    g.connect(lp).connect(pan).connect(this.master);
    const o = c.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(34 + Math.random() * 8, now);
    o.frequency.linearRampToValueAtTime(30 + Math.random() * 6, now + len);
    o.connect(g);
    o.start(now);
    o.stop(now + len + 0.1);
  }

  private build() {
    const c = this.into ?? audioContext();
    if (!c) return false;
    this.c = c;
    this.master = c.createGain();
    this.master.gain.value = 0;
    // Heard through the car: the top taken off
    const glass = c.createBiquadFilter();
    glass.type = "lowpass";
    glass.frequency.value = 1800;
    glass.connect(c.destination);
    this.master.connect(glass);

    const noise = (brown: boolean, type: BiquadFilterType, hz: number, q: number) => {
      const len = c.sampleRate * 3;
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02;
        d[i] = brown ? last * 3.5 : w;
      }
      if (brown) {
        const drift = d[len - 1] - d[0];
        for (let i = 0; i < len; i++) d[i] -= (drift * i) / len;
      }
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const f = c.createBiquadFilter();
      f.type = type;
      f.frequency.value = hz;
      f.Q.value = q;
      const g = c.createGain();
      g.gain.value = 0;
      src.connect(f).connect(g).connect(this.master);
      src.start();
      return g;
    };
    this.wind = noise(true, "lowpass", 300, 0.6);
    this.hiss = noise(false, "bandpass", 2200, 0.5);

    // Crickets: a high tone chopped fast by a second oscillator, so it chirrs
    const chirp = c.createOscillator();
    chirp.type = "sine";
    chirp.frequency.value = 4300;
    const chop = c.createGain();
    chop.gain.value = 0;
    const lfo = c.createOscillator();
    lfo.type = "square";
    lfo.frequency.value = 17;
    const depth = c.createGain();
    depth.gain.value = CONFIG.ambience.crickets;
    lfo.connect(depth).connect(chop.gain);
    chirp.connect(chop).connect(this.master);
    chirp.start();
    lfo.start();
    return true;
  }

  stop() {
    if (this.c) this.master.gain.setTargetAtTime(0, this.c.currentTime, 0.2);
  }
}

function between([a, b]: readonly [number, number]) {
  return a + Math.random() * (b - a);
}
