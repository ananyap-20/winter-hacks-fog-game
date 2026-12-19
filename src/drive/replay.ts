import { REWIND } from "../story/rewind";

// One frame of a drive: just enough to put the world back exactly as it was.
export interface Frame {
  t: number; // seconds since the drive started
  carZ: number;
  carX: number;
  carYaw: number; // how far the car is turned, radians
  carSpeed: number; // m/s
  others: number[]; // x, y, z of every other vehicle, one after another
  truckX: number;
  truckY: number; // -1000 when the truck is hidden
  truckZ: number;
  truckBraking: boolean;
}

// Remembers a drive, so it can be played backwards.
export class Recorder {
  frames: Frame[] = [];
  private t = 0;

  add(dt: number, f: Omit<Frame, "t">) {
    this.t += dt;
    this.frames.push({ t: this.t, ...f });
  }

  clear() {
    this.frames = [];
    this.t = 0;
  }

  get duration() {
    return this.t;
  }

  // The frame at `progress`: 0 = the end of the drive, 1 = frame `from` (the start, or a checkpoint).
  at(progress: number, from = 0): Frame {
    const last = this.frames.length - 1;
    const i = Math.round(from + (1 - progress) * (last - from));
    return this.frames[Math.min(Math.max(i, 0), last)];
  }

  // Seconds of drive from frame `from` to the end
  since(from: number) {
    const f = this.frames[Math.min(from, this.frames.length - 1)];
    return f ? this.t - f.t : this.t;
  }

  // Forget everything after frame `n` (back at a checkpoint)
  truncate(n: number) {
    this.frames.length = Math.min(n, this.frames.length);
    this.t = this.frames.length ? this.frames[this.frames.length - 1].t : 0;
  }
}

// How long the rewind of a drive this long should take.
export function rewindSeconds(driveSeconds: number) {
  return Math.min(Math.max(driveSeconds / REWIND.speedUp, REWIND.minSeconds), REWIND.maxSeconds);
}

// The look and sound of a tape rewinding: tracking bars rolling up the screen, scanlines, a cool tint,
// a "REW" label with a counting-down timecode, and a rising whirr. All made in code.
export class RewindEffect {
  private root = document.createElement("div");
  private bars = document.createElement("div");
  private label = document.createElement("div");
  private ctx: AudioContext | null = null;
  private whirr: OscillatorNode | null = null;
  private band: BiquadFilterNode | null = null;
  private gain: GainNode | null = null;

  constructor() {
    const text = "font-family: monospace; color: #cfd3d6; text-shadow: 0 0 4px #000;";
    this.root.style.cssText =
      "position: fixed; inset: 0; opacity: 0; pointer-events: none; transition: opacity 0.2s;" +
      // Scanlines, and a cool wash over the picture
      "background: repeating-linear-gradient(to bottom, rgba(0,0,0,0.0) 0, rgba(0,0,0,0.0) 2px, rgba(0,0,0,0.22) 3px, rgba(0,0,0,0.0) 4px)," +
      "rgba(70, 90, 140, 0.16); mix-blend-mode: normal;";
    // Wide bands of static that roll up the screen, the way a tape loses tracking
    this.bars.style.cssText =
      "position: absolute; left: 0; right: 0; height: 22%; top: 100%;" +
      "background: linear-gradient(to bottom, rgba(255,255,255,0) 0%, rgba(205,211,214,0.16) 45%, rgba(205,211,214,0.28) 50%, rgba(205,211,214,0.16) 55%, rgba(255,255,255,0) 100%);";
    this.label.style.cssText = `${text} position: absolute; left: 4%; top: 7%; font-size: 20px; letter-spacing: 2px;`;
    this.root.append(this.bars, this.label);
    const start = document.getElementById("start");
    document.body.insertBefore(this.root, start);
  }

  start() {
    this.root.style.opacity = "1";
    this.startSound();
  }

  // progress: 0 at the start of the rewind, 1 at the end. driveSeconds is the length of the drive.
  update(progress: number, driveSeconds: number, now: number) {
    const left = Math.max(driveSeconds * (1 - progress), 0);
    const mm = String(Math.floor(left / 60)).padStart(2, "0");
    const ss = String(Math.floor(left % 60)).padStart(2, "0");
    this.label.textContent = `\u25C0\u25C0 ${REWIND.label}   ${mm}:${ss}`;
    // Two bands rolling up at different speeds, plus a little jitter on the whole picture
    const roll = (now * 0.9) % 1;
    this.bars.style.top = `${110 - roll * 135}%`;
    this.root.style.transform = `translateX(${Math.sin(now * 61) * 2}px)`;
    if (this.whirr && this.ctx) {
      this.whirr.frequency.setTargetAtTime(70 + progress * 90, this.ctx.currentTime, 0.1);
      this.band?.frequency.setTargetAtTime(300 + progress * 900, this.ctx.currentTime, 0.1);
    }
  }

  stop() {
    this.root.style.opacity = "0";
    this.stopSound();
  }

  // A soft whoosh: noise through a band that sweeps up as the tape speeds, over a faint low hum.
  // No buzzing tones, and it fades in and out so nothing clicks.
  private startSound() {
    try {
      const ctx = new AudioContext();
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(REWIND.volume, ctx.currentTime, 0.25);
      gain.connect(ctx.destination);

      const noise = ctx.createBufferSource();
      const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < d.length; i++) {
        last = last * 0.92 + (Math.random() * 2 - 1) * 0.08; // brown-ish noise: soft, no hiss
        d[i] = last * 6;
      }
      noise.buffer = buf;
      noise.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = 300;
      band.Q.value = 0.8;
      noise.connect(band).connect(gain);

      const hum = ctx.createOscillator();
      hum.type = "sine";
      hum.frequency.value = 70;
      const humGain = ctx.createGain();
      humGain.gain.value = 0.25;
      hum.connect(humGain).connect(gain);

      noise.start();
      hum.start();
      this.ctx = ctx;
      this.whirr = hum;
      this.band = band;
      this.gain = gain;
    } catch {
      // No audio available: the picture still works
    }
  }

  private stopSound() {
    const ctx = this.ctx;
    if (!ctx) return;
    // A click as the tape stops, then everything fades out
    this.gain?.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
    setTimeout(() => void ctx.close(), 900);
    this.ctx = null;
    this.whirr = null;
    this.band = null;
    this.gain = null;
  }
}
