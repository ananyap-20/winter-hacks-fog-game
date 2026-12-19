import * as THREE from "three";
import { CONFIG } from "./config";
import { Kit } from "./interiorKit";

// Buffaloes on the road at night, the way they wander across north Indian highways: big, nearly
// black, no lights and no reflectors. All that shows is a glint of eyeshine in your headlights and,
// close up, a dark bulk. One stands in your lane; another is on the verge, and crosses after it.
// Each one is built facing -z, origin at its middle at road level; crossing, it's turned to face +x.
export class Buffalo {
  group = new THREE.Group();
  private eyes = new THREE.MeshBasicMaterial();
  walkT = 0; // seconds walking, for the bob

  constructor() {
    const mat = (color: number) => new THREE.MeshLambertMaterial({ color });
    const k = new Kit(this.group);
    const hide = mat(0x1b1a19);
    const hideLight = mat(0x252321);
    const horn = mat(0x3a352c);
    const hoof = mat(0x0e0d0c);

    k.rbox(0.9, 0.85, 1.9, 0.25, hide, 0, 1.08, 0); // body
    k.rbox(0.8, 0.4, 1.4, 0.18, hideLight, 0, 0.78, 0.05); // belly
    k.rbox(0.5, 0.5, 0.6, 0.15, hide, 0, 1.12, -1.05, [0.35, 0, 0]); // neck
    k.rbox(0.4, 0.4, 0.6, 0.12, hide, 0, 0.92, -1.38, [0.6, 0, 0]); // head, hanging low
    for (const side of [-1, 1]) {
      // Swept-back horns
      k.box(0.42, 0.08, 0.08, horn, side * 0.32, 1.18, -1.2, [0, side * 0.5, side * -0.3]);
      k.box(0.08, 0.08, 0.3, horn, side * 0.5, 1.2, -1.02, [0.2, 0, 0]);
      for (const z of [-0.68, 0.68]) {
        k.box(0.18, 0.72, 0.18, hide, side * 0.28, 0.4, z); // legs
        k.box(0.19, 0.08, 0.2, hoof, side * 0.28, 0.04, z);
      }
      k.box(0.06, 0.06, 0.04, this.eyes, side * 0.2, 1.0, -1.5); // eyes: they catch your lights
    }
    k.box(0.06, 0.6, 0.06, hide, 0, 0.9, 0.98, [0.15, 0, 0]); // tail
    this.setShine(0);
    this.hide();
  }

  // Eyeshine, 0 (dark) to 1 (right in your headlights): a pale green-white glint, never red
  setShine(strength: number) {
    const R = CONFIG.cattle.eyeshine;
    const s = R.dim + strength * R.bright;
    this.eyes.color.setRGB(s * 0.8, s, s * 0.75);
  }

  place(x: number, z: number) {
    this.group.position.set(x, 0, z);
    this.group.rotation.set(0, -Math.PI / 2, 0); // facing +x: across the road, left to right
    this.walkT = 0;
  }

  // A slow plod: the body rocks a little with each step
  walk(dx: number, dt: number) {
    this.group.position.x += dx;
    this.walkT += dt;
    this.group.position.y = Math.abs(Math.sin(this.walkT * 3)) * 0.03;
    this.group.rotation.z = Math.sin(this.walkT * 3) * 0.025;
  }

  hide() {
    this.group.position.y = -1000;
  }

  get hidden() {
    return this.group.position.y < -100;
  }
}
