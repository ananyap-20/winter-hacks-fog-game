import * as THREE from "three";
import { ENDING } from "../story/ending";
import type { Car } from "./car";
import { CONFIG } from "./config";
import { TrafficCar } from "./vehicles";

// The ending, after the guided drive: the camera stays at the roadside while the car drives on and
// its tail lamps fade into the fog. Then a few words, and space to drive again.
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

  constructor(
    scene: THREE.Scene,
    private car: Car,
  ) {
    scene.add(this.body.group);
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
    this.sync();
  }

  update(dt: number) {
    if (!this.active || dt === 0) return;
    const E = CONFIG.ending;
    this.t += dt;
    this.sync();
    // The camera stays put and slowly rises, turning to follow the car as it goes
    const p = this.car.group.position;
    this.camera.position.set(this.camStart.x, this.camStart.y + Math.min(1, this.t / 10) * E.rise, this.camStart.z);
    this.look.lerp(new THREE.Vector3(p.x, 0.8, p.z - 2), Math.min(1, dt * 2));
    this.camera.lookAt(this.look);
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
    this.text.remove();
    this.again.remove();
  }
}
