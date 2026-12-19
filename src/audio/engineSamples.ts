// Dev only: renders the engine sound over a scripted drive into a WAV file, faster than real time, with
// the browser's own audio engine (so it's exactly what the game plays). Not loaded by the game.
// From the browser console on the dev server:
//   const m = await import("/src/audio/engineSamples.ts"); await m.renderEngine("name")
import { CONFIG } from "../drive/config";
import { Gearbox } from "../drive/gearbox";
import { EngineSound } from "./engine";
import { Ambience } from "./ambience";
import { PassingSounds, type SoundSource } from "./passing";
import { crashSound, relay } from "./cabin";

// [seconds, throttle 0-1 (or "brake"), what it is]
const RUN: [number, number | "brake"][] = [
  [2.5, 0], // idling at a stop
  [12, 1], // floored, up through the gears
  [3, 0], // off the throttle, coasting
  [4, "brake"], // braking to a stop
  [2.5, 0], // idle
  [8, 0.45], // pulling away gently: early gear changes
  [4, -1], // holding a steady speed (cruise)
];

export async function renderEngine(name: string, character: "petrol" | "diesel" = CONFIG.engine.character, rough = 0, send = "http://127.0.0.1:5199/") {
  const was = CONFIG.engine.character;
  (CONFIG.engine as { character: string }).character = character;
  const rate = 44100;
  const seconds = RUN.reduce((s, [t]) => s + t, 0);
  const ctx = new OfflineAudioContext(1, Math.ceil(seconds * rate), rate);
  const sound = new EngineSound(ctx);
  const gearbox = new Gearbox();
  gearbox.reset(0);
  let time = 0;
  gearbox.onShift = () => sound.shift(time);
  const c = CONFIG.car;
  let speed = 0;
  const dt = 1 / 120;
  for (const [length, what] of RUN) {
    for (let t = 0; t < length; t += dt) {
      let throttle = 0;
      if (what === "brake") speed -= c.brakeDecel * dt;
      else if (what === -1) throttle = CONFIG.engine.cruiseLoad;
      else if (what > 0) {
        throttle = what;
        speed += c.accel * what * dt;
      } else speed -= c.coastDecel * dt;
      speed = Math.min(Math.max(speed, 0), c.maxSpeedKmh / 3.6);
      gearbox.update(dt, speed, throttle, what === "brake");
      sound.update(dt, gearbox.rpm, gearbox.load, speed, true, rough, time);
      time += dt;
    }
  }
  const buffer = await ctx.startRendering();
  (CONFIG.engine as { character: string }).character = was;
  const wav = toWav(buffer.getChannelData(0), rate);
  if (send) await fetch(send + name + ".wav", { method: "POST", body: wav });
  let peak = 0;
  for (const v of buffer.getChannelData(0)) peak = Math.max(peak, Math.abs(v));
  return { name, seconds, peak };
}

// A stretch of night driving at 50 km/h, heard from the driver's seat: the engine, the night outside,
// oncoming cars and a truck going by, then stopping with the hazards on, and a crash.
export async function renderScene(name: string, send = "http://127.0.0.1:5199/") {
  const rate = 44100;
  const seconds = 30;
  const ctx = new OfflineAudioContext(2, seconds * rate, rate);
  const engine = new EngineSound(ctx);
  const ambience = new Ambience(ctx);
  const passing = new PassingSounds(ctx);
  const gearbox = new Gearbox();
  let speed = 50 / 3.6;
  gearbox.reset(speed);
  const you = { x: -1.75, z: 0 };
  // Oncoming in the other lane (+x, moving +z), each appearing out of the fog at a set time
  const make = (kind: SoundSource["kind"]) => ({ group: { position: { x: 1.75, y: -1000, z: 0 } } as unknown as SoundSource["group"], kind });
  const cars = [
    { s: make("car"), at: 2, kmh: 60 },
    { s: make("truck"), at: 9, kmh: 45 },
    { s: make("car"), at: 15, kmh: 70 },
  ];
  // Ambience events come quicker in a sample
  const A = CONFIG.ambience as unknown as { hornEvery: number[]; droneEvery: number[] };
  const was = [A.hornEvery, A.droneEvery];
  A.hornEvery = [4, 8];
  A.droneEvery = [3, 6];
  const dt = 1 / 120;
  let lit = false;
  for (let time = 0; time < seconds; time += dt) {
    const stopping = time > 20;
    if (stopping) speed = Math.max(0, speed - 5 * dt);
    you.z -= speed * dt;
    for (const c of cars) {
      const p = c.s.group.position;
      if (time >= c.at && p.y < -100 && p.z === 0) {
        p.y = 0;
        p.z = you.z - 130;
      }
      if (p.y > -100) p.z += (c.kmh / 3.6) * dt;
      if (p.y > -100 && p.z > you.z + 80) p.y = -1000;
    }
    gearbox.update(dt, speed, stopping ? 0 : CONFIG.engine.cruiseLoad, stopping);
    engine.update(dt, gearbox.rpm, gearbox.load, speed, time < 27.0, 0, time);
    passing.update(dt, you, speed, cars.map((c) => c.s), time < 27.0, time);
    ambience.update(dt, time < 27.0, time);
    // Hazards on once stopped
    if (time > 23 && time < 27) {
      const now = Math.floor((time - 23) * 3) % 2 === 0;
      if (now !== lit) relay((lit = now), 0.09, ctx, time);
    }
    if (Math.abs(time - 27) < dt / 2) crashSound(CONFIG.crash.volume, ctx, time);
  }
  [A.hornEvery, A.droneEvery] = was;
  const buffer = await ctx.startRendering();
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  const mono = new Float32Array(left.length * 2);
  for (let i = 0; i < left.length; i++) {
    mono[i * 2] = left[i];
    mono[i * 2 + 1] = right[i];
  }
  if (send) await fetch(send + name + ".wav", { method: "POST", body: toWav(mono, rate, 2) });
  return { name, seconds };
}

function toWav(data: Float32Array, rate: number, channels = 1) {
  const out = new DataView(new ArrayBuffer(44 + data.length * 2));
  const text = (at: number, s: string) => [...s].forEach((ch, i) => out.setUint8(at + i, ch.charCodeAt(0)));
  text(0, "RIFF");
  out.setUint32(4, 36 + data.length * 2, true);
  text(8, "WAVEfmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, channels, true);
  out.setUint32(24, rate, true);
  out.setUint32(28, rate * 2 * channels, true);
  out.setUint16(32, 2 * channels, true);
  out.setUint16(34, 16, true);
  text(36, "data");
  out.setUint32(40, data.length * 2, true);
  // Loudness for listening: the game plays it quieter under everything else
  let peak = 0;
  for (const v of data) peak = Math.max(peak, Math.abs(v));
  const gain = peak > 0 ? 0.89 / peak : 1;
  data.forEach((v, i) => out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v * gain)) * 32767, true));
  return new Blob([out.buffer], { type: "audio/wav" });
}
