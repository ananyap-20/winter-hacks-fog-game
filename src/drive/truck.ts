import * as THREE from "three";
import { CONFIG } from "./config";
import { Kit, roundedOutline } from "./interiorKit";

// A loaded Indian goods truck, seen mostly from behind: a wooden tailgate in a steel frame, a tarpaulin
// over the load, tied down with rope, a rear bar with reflector tape, mud flaps, dual rear tyres and
// the two low tail lamps. Its origin is the middle of its back end, at road level. It faces -z.
//
// Colours are dusty and muted on purpose. The only bright things are the tail lamps, because those
// are how the player spots the truck in the fog.
export class Truck {
  private indicatorMaterial = new THREE.MeshBasicMaterial();
  group = new THREE.Group();
  private lampMaterial = new THREE.MeshBasicMaterial();
  private lamps: THREE.Mesh[] = [];
  private glow: THREE.PointLight;
  private cloth = new THREE.Group();
  private clothMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

  constructor() {
    const mat = (color: number) => new THREE.MeshLambertMaterial({ color });
    const k = new Kit(this.group);

    const wood = mat(0x4a3c27);
    const woodDark = mat(0x2d2519);
    const steel = mat(0x2b2c2e);
    const steelLight = mat(0x4a4c4f);
    const rubber = mat(0x0b0b0c);
    const tarp = mat(0x3b4236);
    const rope = mat(0x24201a);
    const cabPaint = mat(0x384541);
    const band = mat(0x7b6a3a); // a faded painted stripe, like the ones on every truck
    const glass = mat(0x0b1013);
    const plate = mat(0x7d7034);
    const tape = mat(0x8c8a80); // reflector tape: dull, it should not compete with the tail lamps

    // ── Chassis: two long rails with cross members, springs, and the rear axle's housing
    for (const x of [-0.72, 0.72]) k.box(0.16, 0.26, 7.6, steel, x, 0.82, -3.9);
    for (const z of [-0.5, -1.9, -3.4, -4.9, -6.3]) k.box(1.6, 0.14, 0.14, steel, 0, 0.8, z);
    for (const z of [-1.3, -2.4]) {
      k.box(2.0, 0.16, 0.16, steel, 0, 0.5, z); // axle
      k.ball(0.2, steelLight, 0, 0.5, z, 1); // differential
      for (const x of [-0.8, 0.8]) k.box(0.1, 0.07, 1.0, steelLight, x, 0.7, z); // leaf spring
    }
    k.disc(0.2, 0.95, steel, 1.12, 0.72, -3.9, [0, 0, Math.PI / 2], 14); // fuel tank on the side

    // ── Rear underrun bar with reflector tape in short slanted stripes
    k.rbox(2.4, 0.2, 0.1, 0.03, steel, 0, 0.52, -0.1);
    for (let i = 0; i < 9; i++) {
      k.box(0.1, 0.16, 0.012, i % 2 ? tape : mat(0x6b2a22), -1.0 + i * 0.25, 0.52, -0.04, [0, 0, 0.5]);
    }
    for (const x of [-1.05, 1.05]) k.box(0.08, 0.34, 0.08, steel, x, 0.68, -0.15); // its uprights

    // ── Load bed: a deck, with the sides and tailgate built up from planks
    k.box(2.45, 0.14, 5.7, woodDark, 0, 1.0, -2.85);
    k.box(2.5, 0.1, 5.75, steel, 0, 0.9, -2.85); // steel edge under it
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) k.box(0.07, 0.2, 5.6, wood, side * 1.2, 1.28 + i * 0.22, -2.85); // side planks
      for (const z of [-0.1, -1.5, -2.9, -4.3, -5.6]) k.box(0.1, 0.95, 0.1, steel, side * 1.24, 1.5, z); // posts
    }
    // Tailgate: planks inside a steel frame, with a painted stripe and latches at each end
    for (let i = 0; i < 4; i++) k.box(2.3, 0.21, 0.07, i % 2 ? wood : mat(0x54452c), 0, 1.28 + i * 0.22, -0.04);
    for (const x of [-1.2, 1.2]) k.box(0.1, 1.0, 0.1, steel, x, 1.5, -0.04); // frame uprights
    k.box(2.5, 0.1, 0.1, steel, 0, 2.0, -0.04); // top rail
    k.box(2.5, 0.08, 0.09, steel, 0, 1.12, -0.04); // bottom rail
    k.box(2.3, 0.06, 0.02, band, 0, 1.82, 0.0); // painted stripe
    for (const x of [-1.12, 1.12]) {
      k.box(0.07, 0.14, 0.05, steelLight, x, 1.45, 0.02); // latch
      k.box(0.03, 0.2, 0.03, steelLight, x, 1.6, 0.04); // its lever
    }
    // The painted sign, on the top rail
    k.add(this.makeSign(), 0, 1.58, 0.012);

    // ── The load under a tarpaulin, with its rear edge gathered and tied
    const load = roundedOutline(
      [
        [-0.15, 2.0, 0.05],
        [-0.15, 3.0, 0.45],
        [-1.0, 3.3, 0.5],
        [-5.0, 3.28, 0.5],
        [-5.55, 3.0, 0.4],
        [-5.55, 2.0, 0.05],
      ],
      0.3,
    );
    k.extrude(load, 2.2, 0.16, tarp, 0, 0, 0);
    for (const z of [-0.6, -1.8, -3.0, -4.2]) {
      // A rope band over the top and down each side, and a bump of load under the tarp
      k.box(2.24, 0.05, 0.05, rope, 0, 3.27, z);
      for (const x of [-1.13, 1.13]) k.box(0.05, 1.2, 0.05, rope, x, 2.68, z);
    }
    for (const [x, z, w] of [[-0.3, -1.5, 0.9], [0.5, -3.3, 1.0], [-0.5, -4.4, 0.8]] as const) {
      k.rbox(w, 0.22, 0.9, 0.1, tarp, x, 3.36, z, [0, 0.3, 0.05]);
    }
    // Rope across the rear face, lacing the tarp to the tailgate
    for (const y of [2.15, 2.5, 2.85]) k.box(2.0, 0.035, 0.035, rope, 0, y, 0.12);
    for (const x of [-0.6, 0, 0.6]) k.box(0.035, 0.8, 0.035, rope, x, 2.5, 0.13);

    // ── Wheels: single at the front, dual on the two rear axles, with hubs and nuts
    const tyre = mat(0x0c0c0c);
    const hub = mat(0x3a3b3c);
    const wheel = (x: number, z: number, dual: boolean) => {
      const offsets = dual ? [-0.2, 0.2] : [0];
      for (const o of offsets) {
        k.disc(0.5, 0.3, tyre, x + o, 0.5, z, [0, 0, Math.PI / 2], 16);
        k.disc(0.3, 0.32, hub, x + o, 0.5, z, [0, 0, Math.PI / 2], 12);
      }
    };
    for (const x of [-1.05, 1.05]) {
      wheel(x, -1.3, true);
      wheel(x, -2.4, true);
      wheel(x, -6.4, false);
    }

    // ── Mud flaps behind the rear wheels: black rubber with a pale reflector band near the bottom
    for (const x of [-1.05, 1.05]) {
      k.box(0.6, 0.5, 0.03, rubber, x, 0.5, -0.72);
      k.box(0.5, 0.05, 0.035, tape, x, 0.3, -0.71);
      k.box(0.65, 0.05, 0.05, steel, x, 0.78, -0.72); // its bracket
    }

    // ── Number plate, hung under the tailgate, with a small lamp over it
    k.box(0.52, 0.14, 0.02, plate, 0, 0.98, 0.03);
    k.box(0.42, 0.03, 0.01, mat(0x1c1a10), 0, 0.98, 0.045); // a stripe of dark "digits"
    k.box(0.08, 0.03, 0.05, steelLight, 0, 1.1, 0.04); // its lamp, unlit

    // ── Tail lamps: a dark housing round each, low on the rear. These are the bright things.
    for (const x of [-0.95, 0.95]) {
      k.rbox(0.36, 0.26, 0.1, 0.04, steel, x, 0.88, 0.02); // housing
      this.lamps.push(k.box(0.26, 0.17, 0.08, this.lampMaterial, x, 0.88, 0.07));
      // The indicator lenses. The left one (-x, seen from behind) blinks when it turns off the road
      k.box(0.14, 0.05, 0.03, x < 0 ? this.indicatorMaterial : mat(0x4a3a14), x, 1.06, 0.06);
    }

    // ── Cab, at the front: seen from behind only at the top and sides of the load
    const cab = roundedOutline(
      [
        [-5.75, 1.0, 0.05],
        [-5.75, 3.0, 0.08],
        [-7.0, 3.12, 0.12],
        [-7.5, 2.35, 0.1],
        [-7.5, 1.0, 0.05],
      ],
      0.08,
    );
    k.extrude(cab, 2.3, 0.05, cabPaint, 0, 0, 0);
    k.box(2.34, 0.1, 1.3, band, 0, 1.98, -6.6); // painted stripe round the cab
    for (const x of [-1.16, 1.16]) {
      k.box(0.03, 0.7, 1.2, glass, x, 2.55, -6.5); // side windows
      k.rbox(0.1, 0.4, 0.2, 0.04, steel, x * 1.1, 2.5, -7.25); // mirrors
    }
    k.box(2.0, 0.6, 0.03, glass, 0, 2.65, -7.55, [-0.25, 0, 0]); // windscreen
    k.box(2.4, 0.1, 0.4, cabPaint, 0, 3.15, -7.3, [0.12, 0, 0]); // sun visor
    k.rbox(2.4, 0.3, 0.25, 0.08, steel, 0, 0.95, -7.55); // front bumper
    for (const x of [-0.75, 0.75]) k.box(0.3, 0.2, 0.03, mat(0x6a6247), x, 1.45, -7.56); // headlamps, off

    // ── A reflective cloth knotted to the tailgate and hanging down it, shown only when asked for
    // (see setCloth). Bright enough to read through fog, like the tail lamps.
    {
      const ck = new Kit(this.cloth);
      ck.box(0.36, 0.78, 0.015, this.clothMaterial, 0, 0, 0, [0.04, 0, 0.06]);
      ck.box(0.16, 0.5, 0.012, this.clothMaterial, 0.14, -0.1, 0.012, [0.0, 0, -0.1]); // a second fold
      ck.ball(0.06, this.clothMaterial, 0, 0.4, 0.02, 0); // the knot
      k.add(this.cloth, 0.55, 1.45, 0.07);
      this.cloth.visible = false;
    }

    this.glow = new THREE.PointLight(0xff2010, 1, 9, 1);
    this.glow.layers.enableAll();
    this.glow.position.set(0, 0.9, 0.7);
    this.group.add(this.glow);

    this.setBraking(false);
    this.hide();
  }

  place(x: number, z: number) {
    this.group.position.set(x, 0, z);
    this.group.rotation.y = 0;
    this.setIndicator(false);
  }

  // The left indicator: amber and bright enough to read through fog when lit
  setIndicator(lit: boolean) {
    if (lit) this.indicatorMaterial.color.setRGB(3.2, 1.5, 0.1);
    else this.indicatorMaterial.color.setRGB(0.29, 0.23, 0.08);
  }

  // Moved out of the way instead of `visible = false`, which would switch off its
  // light and make three.js recompile every shader (a stutter) when it comes back.
  hide() {
    this.group.position.y = -1000;
  }

  // The reflective cloth on the tailgate. `colour` is red, green, blue; above 1 it shines through fog.
  setCloth(on: boolean, colour: readonly number[] = [3, 0.14, 0.07]) {
    this.cloth.visible = on;
    this.clothMaterial.color.setRGB(colour[0], colour[1], colour[2]);
  }

  setBraking(on: boolean) {
    const { idle, braking } = CONFIG.truck.tailLight;
    const [r, g, b] = on ? braking : idle;
    this.lampMaterial.color.setRGB(r, g, b);
    for (const lamp of this.lamps) lamp.scale.setScalar(on ? 1.4 : 1);
    this.glow.intensity = on ? 10 : 1.5;
  }

  // "HORN OK PLEASE" in faded paint on a board, the way trucks have it painted across the back.
  private makeSign() {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 40;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#8a7a4a";
    ctx.fillRect(0, 0, 256, 40);
    ctx.fillStyle = "#6f6238";
    ctx.fillRect(0, 0, 256, 3);
    ctx.fillRect(0, 37, 256, 3);
    ctx.fillStyle = "#1c2a28";
    ctx.font = "bold 22px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("HORN  OK  PLEASE", 128, 21);

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.magFilter = THREE.NearestFilter;
    return new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.3), new THREE.MeshLambertMaterial({ map }));
  }
}
