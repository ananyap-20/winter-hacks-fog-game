import * as THREE from "three";
import { ENDING } from "../story/ending";
import type { Car } from "./car";
import { CONFIG } from "./config";
import { TrafficCar } from "./vehicles";
import { roadOffset } from "./bend";

// The ending, after the guided drive: the camera stays at the roadside while the car drives on. The
// fog thins, and far down the road the lights of a small town come through it: street lamps, lit
// windows, a warm haze in the sky. The car's tail lamps head towards them. Then a few words, and
// space to drive again.
// The player's car has no outside, so a plain car body follows it for the shot.
export class Ending {
  camera = new THREE.PerspectiveCamera(CONFIG.ending.fov, window.innerWidth / window.innerHeight, 0.05, 500);
  active = false;
  private body = new TrafficCar();
  private t = 0;
  private look = new THREE.Vector3();
  private text = document.createElement("div");
  private again = document.createElement("div");
  private camStart = new THREE.Vector3();
  private town = new THREE.Group();
  private glowAt = new THREE.Vector3();
  private posts: { m: THREE.MeshBasicMaterial; c: readonly number[]; faulty: boolean; level: number; dip: number; stutter: number }[] = [];

  constructor(
    scene: THREE.Scene,
    private car: Car,
  ) {
    scene.add(this.body.group);
    this.buildTown();
    scene.add(this.town);
    const style =
      "position: fixed; left: 0; right: 0; text-align: center; pointer-events: none; opacity: 0;" +
      "font-family: monospace; color: #cfd3d6; text-shadow: 0 0 4px #000, 0 0 2px #000; white-space: pre-line;";
    this.text.style.cssText = style + "top: 30%; font-size: 17px; line-height: 2; transition: opacity 2.5s;";
    this.again.style.cssText = style + "bottom: 12%; font-size: 13px; color: #8a9094; transition: opacity 1.5s;";
    this.text.textContent = ENDING.lines.join("\n");
    this.again.textContent = ENDING.again;
    document.body.append(this.text, this.again);
    window.addEventListener("keydown", (e) => {
      if (this.active && this.t > CONFIG.ending.againAfter && e.code === "Space") window.location.reload();
      if (this.active && this.t > CONFIG.ending.againAfter && e.code === "KeyP") window.location.href = "./";
    });
    window.addEventListener("resize", () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
    });
  }

  start() {
    const E = CONFIG.ending;
    const p = this.car.group.position;
    this.active = true;
    this.t = 0;
    this.car.autoKmh = E.kmh;
    this.car.setHighBeam(false);
    this.hud(false); // the line of numbers at the bottom: not in the shot
    this.camStart.set(p.x + E.cameraSide, E.cameraHeight, p.z + E.cameraBack);
    this.camera.position.copy(this.camStart);
    this.look.set(p.x, 0.8, p.z);
    this.town.position.set(0, 0, this.camStart.z - E.town.distance);
    this.sync();
  }

  // How strongly the town's glow shows in the fog right now (it comes up as the fog thins), and where
  // it is: the middle of the town, bent like the road so it sits where the road leads
  get townGlow() {
    const E = CONFIG.ending;
    const T = E.town;
    const t = Math.min(1, Math.max(0, (this.t - E.clearAfter) / E.clearTime));
    const z = this.camStart.z - T.distance - T.depth / 2;
    const bend = roadOffset(z, this.camera.position.z);
    this.glowAt.set(CONFIG.road.laneX + 1.75 + bend.x, T.glowHeight + bend.y, z);
    return { strength: this.active ? T.glow * (0.4 + 0.6 * t) : 0, at: this.glowAt };
  }

  // How far you can see right now: the fog thins as the shot goes on
  get visibility() {
    const E = CONFIG.ending;
    const t = Math.min(1, Math.max(0, (this.t - E.clearAfter) / E.clearTime));
    const ease = t * t * (3 - 2 * t);
    return E.visibility + (E.clearVisibility - E.visibility) * ease;
  }

  // Small lights, brighter than white so they show through the fog. Fixed positions (a seeded
  // shuffle), so it's the same town every time.
  private buildTown() {
    const T = CONFIG.ending.town;
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const lit = (c: readonly number[]) => {
      const m = new THREE.MeshBasicMaterial();
      m.color.setRGB(c[0], c[1], c[2]);
      return m;
    };
    const sodium = lit(T.sodium);
    const window = lit(T.window);
    const tube = lit(T.tube);
    const dot = new THREE.PlaneGeometry(1, 1);
    const put = (m: THREE.Material, x: number, y: number, z: number, w: number, h: number) => {
      const mesh = new THREE.Mesh(dot, m);
      mesh.position.set(x, y, z);
      mesh.scale.set(w, h, 1);
      this.town.add(mesh);
    };
    const roadX = CONFIG.road.laneX + 1.75; // the middle of the road
    // Street lamps down both sides of the road into the town, getting closer together
    for (let i = 0; i < T.lampsAlongRoad; i++) {
      const z = -i * (T.depth / T.lampsAlongRoad);
      for (const side of [-1, 1]) put(sodium, roadX + side * (6 + rand() * 2), 6.5, z + side * 3, 1.1, 0.6);
    }
    // Lit windows, mostly near the road and thinning out to the sides, on one or two floors
    for (let i = 0; i < T.windows; i++) {
      const side = rand() < 0.5 ? -1 : 1;
      const x = roadX + side * (12 + Math.pow(rand(), 1.6) * T.width / 2);
      const z = -rand() * T.depth;
      const floor = rand() < 0.65 ? 0 : 1;
      put(window, x, 2 + floor * 3 + rand() * 0.6, z, 1.4 + rand(), 1 + rand() * 0.4);
      if (rand() < 0.35) put(window, x + 2.2, 2 + floor * 3, z, 1.2, 1); // a neighbour lit too
    }
    // A few cold tube lights: a shop, a petrol pump, a temple gate
    for (let i = 0; i < T.tubes; i++) {
      const side = rand() < 0.5 ? -1 : 1;
      put(tube, roadX + side * (9 + rand() * 30), 3 + rand() * 2, -rand() * T.depth * 0.7, 2.2, 0.25);
    }
    // Lone lamp posts on the way in: a dark pole and arm, the lamp on its own material so it can flicker
    const P = T.posts;
    const pole = new THREE.MeshLambertMaterial({ color: 0x1a1a1a });
    const box = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0, z = P.from; z > 4; i++, z -= P.every) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = roadX + side * (5.2 + rand());
      const upright = new THREE.Mesh(box, pole);
      upright.position.set(x, P.height / 2, z);
      upright.scale.set(0.18, P.height, 0.18);
      const arm = new THREE.Mesh(box, pole);
      arm.position.set(x - side * 0.9, P.height, z);
      arm.scale.set(1.8, 0.12, 0.14);
      this.town.add(upright, arm);
      const c = i % P.tubeEvery === P.tubeEvery - 1 ? T.tube : P.color;
      const lamp = lit(c);
      const head = new THREE.Mesh(dot, lamp);
      head.position.set(x - side * 1.6, P.height - 0.15, z);
      head.scale.set(i % P.tubeEvery === P.tubeEvery - 1 ? 1.2 : 0.7, 0.3, 1);
      this.town.add(head);
      this.posts.push({ m: lamp, c, faulty: (P.faulty as readonly number[]).includes(i), level: 1, dip: 0, stutter: 0 });
    }
    this.town.position.y = -1000; // out of sight until the ending
  }

  // The lamp posts flicker: a slight hum, the odd dip, and the failing ones stutter on and off
  private flicker(dt: number) {
    const P = CONFIG.ending.town.posts;
    for (const l of this.posts) {
      let on = 1 - P.hum * Math.random();
      if (l.dip > 0) { l.dip -= dt; on *= 0.35; }
      else if (Math.random() < P.dipsPerSecond * dt) l.dip = 0.05 + Math.random() * 0.1;
      if (l.faulty) {
        if (l.stutter > 0) {
          l.stutter -= dt;
          if (Math.random() < dt * 14) l.level = l.level > 0.5 ? 0.04 : 1;
        } else if (Math.random() < dt * 0.6) l.stutter = 0.4 + Math.random() * 1.2;
        else if (Math.random() < dt * 0.3) l.level = l.level > 0.5 ? 0.04 : 1; // goes out for a while, or back on
        on *= l.level;
      }
      l.m.color.setRGB(l.c[0] * on, l.c[1] * on, l.c[2] * on);
    }
  }

  update(dt: number) {
    if (!this.active || dt === 0) return;
    const E = CONFIG.ending;
    this.t += dt;
    this.sync();
    this.flicker(dt);
    // The camera stays put and slowly rises, turning to follow the car as it goes
    const p = this.car.group.position;
    this.camera.position.set(this.camStart.x, this.camStart.y + Math.min(1, this.t / 10) * E.rise, this.camStart.z);
    this.look.lerp(new THREE.Vector3(p.x, 0.8, p.z - 2), Math.min(1, dt * 2));
    this.camera.lookAt(this.look);
    // It pulls up as it reaches the town (the road isn't laid out past it)
    if (p.z < this.camStart.z - E.town.distance + E.stopBefore) this.car.autoKmh = 0;
    if (this.t > E.textAfter) this.text.style.opacity = "1";
    if (this.t > E.againAfter) this.again.style.opacity = "1";
  }

  // The car body sits where the player's car is
  private sync() {
    const g = this.car.group;
    this.body.place(g.position.x, g.position.z, "away");
    this.body.group.rotation.y = g.rotation.y;
  }

  private hud(on: boolean) {
    const el = document.getElementById("hud");
    if (el) el.style.visibility = on ? "" : "hidden";
  }

  dispose() {
    this.hud(true);
    this.town.removeFromParent();
    this.text.remove();
    this.again.remove();
  }
}
