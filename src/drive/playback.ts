import * as THREE from "three";
import { GHOSTS } from "../story/ghosts";
import type { Car } from "./car";
import { CONFIG } from "./config";
import type { Frame } from "./replay";
import { TrafficCar } from "./vehicles";

// The real replay: the last few seconds before a crash, played forwards from the recording, in the
// same fog, from a camera following behind your car. You see what actually happened: your speed,
// when the brake lights came on, and the moment you hit.
// The player's car has no outside, so a plain car body follows it for the shot (as in the ending).
export class Playback {
  readonly camera = new THREE.PerspectiveCamera(CONFIG.playback.fov, 1, 0.05, 500);
  active = false;
  private body = new TrafficCar();
  private frames: Frame[] = [];
  private i = 0;
  private t = 0;
  private t0 = 0;
  private endT = 0;
  private held = 0;
  private skip = false;
  private brakeGap: number | null = null; // metres to the truck when its brake lights came on
  private label = document.createElement("div");
  private text = document.createElement("div");

  constructor(scene: THREE.Scene) {
    scene.add(this.body.group);
    const font = "font-family: monospace; color: #cfd3d6; text-shadow: 0 0 4px #000, 0 0 2px #000; pointer-events: none;";
    this.label.style.cssText = `position: fixed; left: 4%; top: 7%; font-size: 20px; letter-spacing: 2px; opacity: 0; ${font}`;
    this.text.style.cssText = `position: fixed; left: 0; right: 0; bottom: 8%; text-align: center; font-size: 14px; line-height: 1.9; white-space: pre-line; opacity: 0; ${font}`;
    const start = document.getElementById("start");
    document.body.insertBefore(this.label, start);
    document.body.insertBefore(this.text, start);
    const go = () => {
      if (this.active) this.skip = true;
    };
    window.addEventListener("keydown", (e) => {
      if (e.code === "Space") go();
    });
    window.addEventListener("mousedown", go);
  }

  // Play the last `CONFIG.playback.seconds` of these frames
  start(frames: Frame[]) {
    this.frames = frames;
    this.endT = frames.length ? frames[frames.length - 1].t : 0;
    this.t0 = Math.max(0, this.endT - CONFIG.playback.seconds);
    this.i = Math.max(0, frames.findIndex((f) => f.t >= this.t0));
    this.t = this.t0;
    this.held = 0;
    this.skip = false;
    this.brakeGap = null;
    this.active = true;
    this.label.style.opacity = "1";
    this.text.style.opacity = "1";
  }

  // Puts the world back as it was at this moment. Returns true when it's over (or skipped).
  update(dt: number, apply: (f: Frame) => void, car: Car): boolean {
    if (!this.active) return false;
    const P = CONFIG.playback;
    // The last second plays slowly, so the moment itself can be seen
    const slow = this.endT - this.t < P.slowLast ? P.slowSpeed : 1;
    this.t = Math.min(this.t + dt * slow, this.endT);
    while (this.i < this.frames.length - 1 && this.frames[this.i + 1].t <= this.t) this.i++;
    const f = this.frames[this.i];
    if (!f) return true;
    apply(f);

    // The car body where your car is
    const g = car.group;
    this.body.place(g.position.x, g.position.z, "away");
    this.body.group.rotation.y = g.rotation.y;

    // Camera: behind and a little above your car, off to the side of the road's centre
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(f.carX + P.side, P.height, f.carZ + P.back);
    this.camera.lookAt(f.carX, 0.9, f.carZ - P.lookAhead);

    // The words: the clock, your speed, and when the brake lights came on
    const left = this.endT - this.t;
    this.label.textContent = `\u25B6 ${GHOSTS.playbackLabel}   -${left.toFixed(1)}`;
    const front = f.carZ - CONFIG.truck.carFront;
    if (f.truckBraking && this.brakeGap === null && f.truckY > -100) this.brakeGap = front - f.truckZ;
    const lines = [fill(GHOSTS.playbackSpeed, { kmh: Math.round(f.carSpeed * 3.6) })];
    if (this.brakeGap !== null) lines.push(fill(GHOSTS.playbackBrake, { m: Math.round(this.brakeGap) }));
    this.text.textContent = lines.join("\n");

    if (this.t >= this.endT) this.held += dt;
    return this.skip || this.held > P.holdAtEnd;
  }

  stop() {
    this.active = false;
    this.body.hide();
    this.label.style.opacity = "0";
    this.text.style.opacity = "0";
  }
}

function fill(template: string, values: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (_, k) => String(values[k] ?? ""));
}
