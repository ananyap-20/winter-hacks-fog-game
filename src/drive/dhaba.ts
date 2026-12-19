import * as THREE from "three";
import { CONFIG } from "./config";
import { Kit } from "./interiorKit";
import { GUIDE } from "../story/guide";

// A roadside dhaba on the left: a packed-earth forecourt off the road, a low brick building with a tin
// awning, charpais out front, a tube light and a hand-painted sign. Somewhere to get the car off the
// road. Its origin is the edge of the road (x = -road width / 2) at the middle of the forecourt.
export class Dhaba {
  group = new THREE.Group();
  private light: THREE.PointLight;

  constructor() {
    const D = CONFIG.dhaba;
    const mat = (color: number) => new THREE.MeshLambertMaterial({ color });
    const k = new Kit(this.group);
    const earth = mat(0x2c2721);
    const brick = mat(0x3a3029);
    const plaster = mat(0x4a4740);
    const tin = mat(0x34373a);
    const wood = mat(0x3a2e20);
    const rope = mat(0x4f4636);
    const dark = mat(0x0e0d0c);

    // The forecourt: flat earth from the road edge out to the building
    const yard = new THREE.Mesh(new THREE.PlaneGeometry(D.depth, D.length, 4, 12), earth);
    yard.rotation.x = -Math.PI / 2;
    yard.position.set(-D.depth / 2, 0.008, 0);
    this.group.add(yard);

    // The building, set back, facing the road
    const bx = -D.depth - 2.5;
    k.box(5, 3, D.length * 0.55, brick, bx, 1.5, 0);
    k.box(0.1, 1.4, D.length * 0.5, plaster, bx + 2.52, 2.1, 0); // the plastered front wall above the openings
    k.box(0.12, 2.0, 2.4, dark, bx + 2.52, 1.0, -2.5); // the open kitchen door
    k.box(0.12, 1.2, 3.2, dark, bx + 2.52, 1.5, 3.0); // a serving hatch
    k.box(3.2, 0.06, D.length * 0.6, tin, bx + 3.6, 2.55, 0, [0, 0, -0.12]); // tin awning
    for (const z of [-6, 0, 6]) k.box(0.1, 2.5, 0.1, wood, bx + 5.1, 1.25, z); // its poles
    // Two charpais (rope beds) under the awning, and a clay stove
    for (const z of [-3.5, 2.5]) {
      k.box(0.9, 0.06, 1.9, rope, bx + 4.0, 0.45, z);
      for (const [dx, dz] of [[-0.4, -0.9], [0.4, -0.9], [-0.4, 0.9], [0.4, 0.9]]) k.box(0.06, 0.45, 0.06, wood, bx + 4.0 + dx, 0.22, z + dz);
    }
    k.disc(0.35, 0.5, mat(0x3c2c22), bx + 3.0, 0.25, -5.5, [0, 0, 0], 8);

    // A tube light under the awning: cool white, above 1 so it shows through the fog
    const tube = new THREE.MeshBasicMaterial();
    const t = D.tube;
    tube.color.setRGB(t, t * 1.02, t * 1.06);
    k.box(0.08, 0.06, 1.2, tube, bx + 4.6, 2.35, 0);
    this.light = new THREE.PointLight(0xdfe8ff, D.light, 24, 1.6);
    this.light.position.set(bx + 4.4, 2.2, 0);
    this.group.add(this.light);

    // The sign, on two posts by the road
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.9), new THREE.MeshLambertMaterial({ map: signTexture() }));
    const sz = D.length / 2 + 1;
    sign.position.set(-1.8, 2.3, sz);
    sign.rotation.y = 0.4; // facing you as you come, turned a little towards the road
    this.group.add(sign);
    for (const end of [-1, 1]) k.box(0.08, 2.3, 0.08, wood, -1.8 + end * 1.47, 1.15, sz - end * 0.62);
    this.hide();
  }

  place(z: number) {
    this.group.position.set(-CONFIG.road.width / 2, 0, z);
  }

  hide() {
    this.group.position.y = -1000;
  }

  get hidden() {
    return this.group.position.y < -100;
  }

  // The forecourt runs this far along the road, either side of the middle
  get z() {
    return this.group.position.z;
  }
}

// Hand-painted letters on a board: small, chunky, low-res
function signTexture() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 36;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#5a5035";
  ctx.fillRect(0, 0, 128, 36);
  ctx.fillStyle = "#cfc8b0";
  ctx.font = "bold 15px monospace";
  ctx.textAlign = "center";
  ctx.fillText(GUIDE.dhabaSign, 64, 17);
  ctx.font = "9px monospace";
  ctx.fillText(GUIDE.dhabaSignSmall, 64, 30);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
