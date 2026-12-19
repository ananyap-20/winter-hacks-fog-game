import type * as THREE from "three";
import { CONFIG } from "../drive/config";
import { audioContext } from "./cabin";

// The traffic you can hear: every truck, car and tractor near you has a voice of its own, the roar of
// its tyres and the drone of its engine. Louder as it nears, panned to its side, and Doppler-shifted:
// higher as it comes at you, dropping as it goes by. An oncoming car out of the fog is a rising
// whoosh that drops away behind you.
export interface SoundSource {
  group: THREE.Group; // hidden when its y is below -100
  kind: "car" | "truck" | "tractor" | "bike";
}

interface Voice {
  roar: GainNode;
  band: BiquadFilterNode;
  engine: OscillatorNode;
  engineGain: GainNode;
  pan: StereoPannerNode;
  last: { x: number; z: number } | null;
}

const SOUND_SPEED = 343;

export class PassingSounds {
  private c: BaseAudioContext | null = null;
  private master!: GainNode;
  private voices = new Map<THREE.Group, Voice>();

  constructor(private into: BaseAudioContext | null = null) {}

  // you: where you are and your speed forward (m/s, along -z)
  update(dt: number, you: { x: number; z: number }, yourSpeed: number, sources: SoundSource[], on: boolean, time?: number) {
    if (!this.c) {
      if (!on) return;
      if (!this.build()) return;
    }
    const c = this.c!;
    const P = CONFIG.passing;
    const now = time ?? c.currentTime;
    this.master.gain.setTargetAtTime(on ? P.volume : 0, now, on ? 0.3 : 0.08);
    if (!on || dt <= 0) return;

    for (const s of sources) {
      const v = this.voice(s);
      const p = s.group.position;
      const ease = (param: AudioParam, value: number, seconds = 0.04) => param.setTargetAtTime(value, now, seconds);
      if (p.y < -100) {
        ease(v.roar.gain, 0, 0.05);
        ease(v.engineGain.gain, 0, 0.05);
        v.last = null;
        continue;
      }
      // Its velocity, from where it was last frame
      const vx = v.last ? (p.x - v.last.x) / dt : 0;
      const vz = v.last ? (p.z - v.last.z) / dt : 0;
      v.last = { x: p.x, z: p.z };
      if (Math.hypot(vx, vz) > 80) continue; // it jumped (placed somewhere new): wait for the next frame

      // From you to its middle (its origin is its back; it faces -z, or +z when oncoming)
      const length = s.kind === "truck" ? 9 : s.kind === "tractor" ? 8.4 : s.kind === "bike" ? 2 : 4.2;
      const mid = p.z + (vz > 0.5 ? length / 2 : -length / 2);
      const dx = p.x - you.x;
      const dz = mid - you.z;
      const d = Math.sqrt(dx * dx + dz * dz + 1);
      // Moving apart (+) or together (-), from both of you moving
      const rel = ((vx - 0) * dx + (vz + yourSpeed) * dz) / d;
      const doppler = SOUND_SPEED / (SOUND_SPEED + rel);
      const speed = Math.hypot(vx, vz);

      const near = (k: number) => 1 / (1 + (d / k) * (d / k));
      const K = P[s.kind];
      ease(v.roar.gain, K.roar * Math.min(speed / 20, 1.2) * near(P.roarFalloff));
      ease(v.band.frequency, P.roarHz * doppler);
      ease(v.engineGain.gain, K.engine * near(P.engineFalloff));
      ease(v.engine.frequency, K.hz * (0.85 + Math.min(speed / 25, 1) * 0.4) * doppler);
      ease(v.pan.pan, Math.max(-0.9, Math.min(0.9, dx / (Math.abs(dx) + 3))));
    }
  }

  stop() {
    if (this.c) this.master.gain.setTargetAtTime(0, this.c.currentTime, 0.08);
  }

  private voice(s: SoundSource) {
    let v = this.voices.get(s.group);
    if (v) return v;
    const c = this.c!;
    const pan = c.createStereoPanner();
    pan.connect(this.master);

    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const band = c.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = CONFIG.passing.roarHz;
    band.Q.value = 0.7;
    const roar = c.createGain();
    roar.gain.value = 0;
    src.connect(band).connect(roar).connect(pan);
    src.start(c.currentTime + Math.random()); // so no two voices hiss in step

    const engine = c.createOscillator();
    engine.type = s.kind === "car" || s.kind === "bike" ? "sawtooth" : "square"; // diesels: knockier
    engine.frequency.value = CONFIG.passing[s.kind].hz;
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 320;
    const engineGain = c.createGain();
    engineGain.gain.value = 0;
    engine.connect(lp).connect(engineGain).connect(pan);
    engine.start();

    v = { roar, band, engine, engineGain, pan, last: null };
    this.voices.set(s.group, v);
    return v;
  }

  private noise!: AudioBuffer;

  private build() {
    const c = this.into ?? audioContext();
    if (!c) return false;
    this.c = c;
    this.master = c.createGain();
    this.master.gain.value = 0;
    const glass = c.createBiquadFilter(); // heard from inside the car
    glass.type = "lowpass";
    glass.frequency.value = 2200;
    this.master.connect(glass).connect(c.destination);
    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }
}
