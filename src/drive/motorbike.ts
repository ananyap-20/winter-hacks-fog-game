import * as THREE from "three";
import { Kit } from "./interiorKit";

// A motorbike ridden the wrong way, against the traffic, along the left edge of your lane: common on
// Indian highways, to save a long ride round to the next U-turn. One weak headlamp, low down. The
// rider is a dark shape wrapped in a shawl. Built facing -z, origin at its middle at road level.
export class Motorbike {
  group = new THREE.Group();
  readonly length = 2;

  constructor() {
    const mat = (color: number) => new THREE.MeshLambertMaterial({ color });
    const k = new Kit(this.group);
    const frame = mat(0x26272a);
    const tyre = mat(0x0c0c0c);
    const seat = mat(0x141312);
    const shawl = mat(0x2c2a27);
    const trousers = mat(0x1e1f22);
    const skin = mat(0x3a2c22);
    const lamp = new THREE.MeshBasicMaterial();
    lamp.color.setRGB(7, 6.2, 4); // dimmer and yellower than a car's: an old bulb
    const tail = new THREE.MeshBasicMaterial();
    tail.color.setRGB(1.2, 0.05, 0.03);

    for (const z of [-0.68, 0.62]) k.disc(0.32, 0.1, tyre, 0, 0.32, z, [0, 0, Math.PI / 2], 12);
    k.box(0.16, 0.26, 1.05, frame, 0, 0.55, -0.02, [0.12, 0, 0]); // frame and engine
    k.rbox(0.3, 0.22, 0.45, 0.08, frame, 0, 0.82, -0.25); // tank
    k.box(0.26, 0.1, 0.62, seat, 0, 0.84, 0.25); // seat
    k.box(0.05, 0.55, 0.05, frame, 0, 0.72, -0.62, [-0.35, 0, 0]); // forks
    k.box(0.7, 0.04, 0.04, frame, 0, 1.02, -0.52); // handlebar
    k.box(0.17, 0.17, 0.06, lamp, 0, 0.88, -0.74); // the one headlamp
    k.box(0.1, 0.06, 0.03, tail, 0, 0.8, 0.6);
    // The rider: hunched forward against the cold
    k.rbox(0.46, 0.62, 0.32, 0.1, shawl, 0, 1.3, 0.12, [-0.3, 0, 0]);
    k.ball(0.13, skin, 0, 1.72, -0.06);
    k.rbox(0.3, 0.14, 0.3, 0.06, shawl, 0, 1.8, -0.04); // muffler wrapped round the head
    for (const side of [-1, 1]) {
      k.box(0.14, 0.14, 0.5, trousers, side * 0.17, 0.92, 0.02); // thighs
      k.box(0.12, 0.42, 0.12, trousers, side * 0.2, 0.62, -0.2); // shins
      k.box(0.1, 0.45, 0.1, shawl, side * 0.26, 1.25, -0.25, [-0.9, 0, 0]); // arms to the bars
    }
    this.hide();
  }

  // facing +z: towards you
  place(x: number, z: number) {
    this.group.position.set(x, 0, z);
    this.group.rotation.set(0, Math.PI, 0);
  }

  hide() {
    this.group.position.y = -1000;
  }

  get hidden() {
    return this.group.position.y < -100;
  }
}
