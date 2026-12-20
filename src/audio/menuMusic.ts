import { CONFIG } from "../drive/config";
import { audioContext } from "./cabin";

// Quiet 80s synth for the start menus: a slow pad, a soft arpeggio with an echo, and a low bass.
// A minor, four chords, made in code. start() needs a click or key press first (the browser blocks sound before).
const CHORDS = [
  { root: 33, notes: [57, 60, 64] }, // Am
  { root: 29, notes: [53, 57, 60] }, // F
  { root: 36, notes: [55, 60, 64] }, // C
  { root: 31, notes: [55, 59, 62] }, // G
];
const ARP = [0, 1, 2, 1, 2, 1, 0, 2]; // which chord note, one per eighth, up an octave

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

export class MenuMusic {
  private c: AudioContext | null = null;
  private master!: GainNode;
  private bus!: GainNode; // everything goes through here, then into the echo and the master
  private timer = 0;
  private nextTime = 0;
  private bar = 0;
  private running = false;

  start() {
    if (this.running) return;
    const c = audioContext();
    if (!c) return;
    this.running = true;
    if (!this.c) this.build(c);
    const M = CONFIG.music;
    this.master.gain.cancelScheduledValues(c.currentTime);
    this.master.gain.setTargetAtTime(M.volume, c.currentTime, 2.5); // a slow fade in
    this.nextTime = c.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 250);
    this.schedule();
  }

  stop(fadeSeconds = 1.5) {
    if (!this.running || !this.c) return;
    this.running = false;
    window.clearInterval(this.timer);
    this.master.gain.cancelScheduledValues(this.c.currentTime);
    this.master.gain.setTargetAtTime(0, this.c.currentTime, fadeSeconds / 3);
  }

  private build(c: AudioContext) {
    this.c = c;
    this.master = c.createGain();
    this.master.gain.value = 0;
    this.master.connect(c.destination);
    this.bus = c.createGain();
    this.bus.connect(this.master);
    // Echo: a dotted-eighth delay, fed back a little, darker each time round
    const eighth = 60 / CONFIG.music.bpm / 2;
    const delay = c.createDelay(2);
    delay.delayTime.value = eighth * 1.5;
    const fb = c.createGain();
    fb.gain.value = 0.38;
    const dark = c.createBiquadFilter();
    dark.type = "lowpass";
    dark.frequency.value = 1500;
    const wet = c.createGain();
    wet.gain.value = 0.55;
    this.bus.connect(delay);
    delay.connect(dark).connect(fb).connect(delay);
    dark.connect(wet).connect(this.master);
  }

  // Queue the next second or so of notes
  private schedule() {
    const c = this.c;
    if (!c || !this.running) return;
    const eighth = 60 / CONFIG.music.bpm / 2;
    while (this.nextTime < c.currentTime + 1) {
      const chord = CHORDS[this.bar % CHORDS.length];
      const t0 = this.nextTime;
      this.pad(chord.notes, t0, eighth * 8);
      this.bass(chord.root, t0, eighth * 8);
      for (let i = 0; i < 8; i++) {
        // Leave a gap now and then, so it breathes
        if (i === 3 || i === 7) continue;
        this.pluck(chord.notes[ARP[i]] + 12, t0 + i * eighth, eighth * 1.4);
      }
      this.nextTime += eighth * 8;
      this.bar++;
    }
  }

  // Three slightly detuned saws per note, warm and slow
  private pad(notes: number[], t: number, len: number) {
    const c = this.c!;
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(500, t);
    lp.frequency.linearRampToValueAtTime(1100, t + len * 0.6);
    lp.frequency.linearRampToValueAtTime(500, t + len);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.05, t + len * 0.35);
    g.gain.linearRampToValueAtTime(0, t + len * 1.15);
    lp.connect(g).connect(this.bus);
    for (const n of notes) {
      for (const cents of [-9, 0, 9]) {
        const o = c.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = hz(n);
        o.detune.value = cents;
        o.connect(lp);
        o.start(t);
        o.stop(t + len * 1.2);
      }
    }
  }

  private bass(root: number, t: number, len: number) {
    const c = this.c!;
    const o = c.createOscillator();
    o.type = "triangle";
    o.frequency.value = hz(root);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.12, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.03, t + len * 0.9);
    g.gain.linearRampToValueAtTime(0, t + len);
    o.connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + len + 0.1);
  }

  private pluck(note: number, t: number, len: number) {
    const c = this.c!;
    const o = c.createOscillator();
    o.type = "square";
    o.frequency.value = hz(note);
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(2400, t);
    lp.frequency.exponentialRampToValueAtTime(500, t + len);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.035, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(lp).connect(g).connect(this.bus);
    o.start(t);
    o.stop(t + len + 0.05);
  }
}
