import * as THREE from "three";
import { CONFIG } from "./config";
import { Kit } from "./interiorKit";

// A tractor pulling a trolley piled high with sugarcane, the way they crawl along north Indian
// highways on winter nights: no tail lamps at all. The only things that show from behind are two small
// reflectors, and only once your own headlights reach them, which is very late. Some cane sticks out
// past the back. Its origin is the middle of the trolley's back, at road level, facing -z. The tractor
// is its own part, hinged at the hitch, so it can turn ahead of the trolley.
export class Tractor {
  group = new THREE.Group(); // the trolley
  private head = new THREE.Group(); // the tractor, turning about the hitch
  readonly length = CONFIG.tractor.length;
  readonly hitch = -5.35; // z of the hitch on the trolley
  readonly trailing = 2.95; // metres from the hitch back to the trolley's axle
  private reflector = new THREE.MeshBasicMaterial();

  constructor() {
    const mat = (color: number) => new THREE.MeshLambertMaterial({ color });
    const k = new Kit(this.group);
    const wood = mat(0x3e3222);
    const woodDark = mat(0x2a2218);
    const steel = mat(0x2a2b2d);
    const tyre = mat(0x0c0c0c);
    const hub = mat(0x3c3a34);
    const cane = mat(0x4b4a30); // dusty olive cane
    const caneDry = mat(0x5a5238);
    const leaf = mat(0x34392a);
    const paint = mat(0x34434c); // a faded blue-grey tractor
    const seat = mat(0x1d1b19);

    // ── The trolley: a deck on two big wheels, plank sides, the load of cane, the drawbar
    k.box(2.2, 0.12, 4.3, woodDark, 0, 1.0, -2.15);
    k.box(2.3, 0.1, 4.4, steel, 0, 0.9, -2.15);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) k.box(0.06, 0.18, 4.2, wood, side * 1.1, 1.18 + i * 0.2, -2.15);
      k.disc(0.55, 0.28, tyre, side * 1.0, 0.55, -2.4, [0, 0, Math.PI / 2], 14);
      k.disc(0.3, 0.3, hub, side * 1.0, 0.55, -2.4, [0, 0, Math.PI / 2], 10);
    }
    for (let i = 0; i < 3; i++) k.box(2.2, 0.18, 0.06, i % 2 ? wood : woodDark, 0, 1.18 + i * 0.2, -0.02); // tailgate
    // The load: a mound of cane, wider than the trolley, with stalks poking out of the back
    k.rbox(2.5, 1.1, 4.4, 0.25, cane, 0, 2.05, -2.2);
    k.rbox(2.2, 0.5, 3.6, 0.2, caneDry, 0, 2.75, -2.3, [0, 0.03, 0]);
    for (let i = 0; i < 14; i++) {
      const x = -1.0 + (i % 7) * 0.33 + (i > 6 ? 0.15 : 0);
      const y = 1.7 + (i > 6 ? 0.55 : 0.15) + (i % 3) * 0.12;
      const out = 0.35 + ((i * 37) % 5) * 0.12;
      k.box(0.05, 0.05, out + 0.8, i % 2 ? cane : caneDry, x, y, out / 2 - 0.4, [((i % 4) - 1.5) * 0.04, 0, 0]);
    }
    for (const z of [-0.9, -2.2, -3.5]) k.box(2.6, 0.04, 0.04, leaf, 0, 2.62, z); // ropes over the top
    k.box(0.12, 0.1, 1.2, steel, 0, 0.75, -4.75); // drawbar to the tractor
    // The two reflectors, low on the tailgate. Their brightness comes from your headlights (setReflect).
    for (const x of [-0.85, 0.85]) k.box(0.12, 0.12, 0.03, this.reflector, x, 1.08, 0.03);
    this.setReflect(0);

    // ── The tractor: big rear wheels, small front ones, the bonnet, an exhaust pipe, an open seat.
    // Built round the hitch, which is where it turns.
    this.head.position.z = this.hitch;
    this.group.add(this.head);
    const k2 = new Kit(this.head);
    const back = -5.6 - this.hitch; // its rear axle
    for (const side of [-1, 1]) {
      k2.disc(0.78, 0.4, tyre, side * 0.92, 0.78, back, [0, 0, Math.PI / 2], 16);
      k2.disc(0.42, 0.42, hub, side * 0.92, 0.78, back, [0, 0, Math.PI / 2], 10);
      k2.box(0.46, 0.06, 1.2, paint, side * 0.92, 1.62, back); // mudguard
      k2.disc(0.38, 0.22, tyre, side * 0.72, 0.38, back - 2.1, [0, 0, Math.PI / 2], 12);
    }
    k2.box(0.9, 0.7, 1.1, paint, 0, 1.0, back - 0.2); // gearbox and seat base
    k2.box(0.45, 0.1, 0.4, seat, 0, 1.45, back + 0.05); // seat
    k2.box(0.45, 0.4, 0.08, seat, 0, 1.68, back + 0.25);
    k2.rbox(0.72, 0.78, 1.8, 0.08, paint, 0, 1.12, back - 1.5); // bonnet
    k2.box(0.08, 0.9, 0.08, steel, 0.25, 1.9, back - 1.0); // exhaust stack
    k2.disc(0.1, 0.08, steel, 0, 1.55, back - 0.8, [0.6, 0, 0], 10); // steering wheel
    this.hide();
  }

  // How brightly the reflectors throw your headlights back, 0 (dark) to 1 (right in front of you)
  setReflect(strength: number) {
    const R = CONFIG.tractor.reflector;
    const s = R.dim + strength * R.bright;
    this.reflector.color.setRGB(s, s * 0.8, s * 0.45); // a dull amber-white, not red
  }

  place(x: number, z: number) {
    this.group.position.set(x, 0, z);
    this.group.rotation.set(0, 0, 0);
    this.head.rotation.set(0, 0, 0);
  }

  // Placed by its hitch: where the hitch is, and which way the tractor and the trolley each point
  // (radians, + is turned left)
  pose(hitchX: number, hitchZ: number, headYaw: number, trolleyYaw: number) {
    this.group.position.x = hitchX - this.hitch * Math.sin(trolleyYaw);
    this.group.position.z = hitchZ - this.hitch * Math.cos(trolleyYaw);
    this.group.rotation.y = trolleyYaw;
    this.head.rotation.y = headYaw - trolleyYaw;
  }

  hide() {
    this.group.position.y = -1000;
  }

  get hidden() {
    return this.group.position.y < -100;
  }
}
