import * as THREE from "three";
import { Kit } from "./interiorKit";
import { CONFIG } from "./config";

// An ordinary car on the road: dark, low, with two headlamps. Used for the cars that come the other
// way, and for the one that comes up behind you. It is a plain shape on purpose: in the fog you see
// its lights first, and only the dim shape of it when it is already close.
// It is built facing -z, like the truck. Origin: the middle of the car, at road level.
export class TrafficCar {
  group = new THREE.Group();
  readonly length = 3.8;
  private lamp = new THREE.MeshBasicMaterial();
  private flashT = -1; // seconds into a headlight flash, or -1

  constructor() {
    const mat = (color: number) => new THREE.MeshLambertMaterial({ color });
    const k = new Kit(this.group);
    const paint = mat(0x3a3f44);
    const glass = mat(0x0b1013);
    const rubber = mat(0x0b0b0c);
    // Bright white, above 1 so it shines through fog like a lamp
    const lamp = this.lamp;
    this.setLamps(1);
    const tail = new THREE.MeshBasicMaterial();
    tail.color.setRGB(2.2, 0.06, 0.03);

    k.rbox(1.62, 0.62, 3.8, 0.12, paint, 0, 0.62, 0); // body
    k.rbox(1.42, 0.5, 1.9, 0.14, glass, 0, 1.12, 0.25); // glass cabin
    k.rbox(1.38, 0.08, 1.7, 0.03, paint, 0, 1.4, 0.25); // roof
    for (const z of [-1.2, 1.2]) {
      for (const x of [-0.82, 0.82]) k.disc(0.3, 0.2, rubber, x, 0.3, z, [0, 0, Math.PI / 2], 10);
    }
    for (const x of [-0.55, 0.55]) {
      k.box(0.38, 0.22, 0.06, lamp, x, 0.7, -1.9); // headlamps at the front
      k.box(0.24, 0.12, 0.05, tail, x, 0.72, 1.9); // tail lamps at the back
    }
    this.hide();
  }

  // Headlamp brightness: 1 dipped, more on high beam
  private setLamps(f: number) {
    this.lamp.color.setRGB(16 * f, 14.4 * f, 11 * f);
  }

  // Flash the headlights: high beam on and off twice ("I've seen you")
  flash() {
    this.flashT = 0;
  }

  update(dt: number) {
    if (this.flashT < 0) return;
    this.flashT += dt;
    const F = CONFIG.traffic.flash;
    const beat = Math.floor(this.flashT / F.beat); // on, off, on, off...
    this.setLamps(beat % 2 === 0 ? F.bright : 1);
    if (beat >= F.times * 2) {
      this.flashT = -1;
      this.setLamps(1);
    }
  }

  place(x: number, z: number, facing: "away" | "towards") {
    this.group.position.set(x, 0, z);
    // "towards": it is driving towards the player, so turn it round (its front faces +z)
    this.group.rotation.y = facing === "towards" ? Math.PI : 0;
  }

  // Moved out of the way, rather than switched off, to avoid shader recompiles (see Truck.hide)
  hide() {
    this.group.position.y = -1000;
  }

  get hidden() {
    return this.group.position.y < -100;
  }
}
