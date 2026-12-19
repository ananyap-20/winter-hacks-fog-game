import * as THREE from "three";
import { CONFIG } from "./config";
import { seeded } from "./random";

// What grows beside one segment of road. The roadside comes in stretches, each side on its own:
//   grove  - dense trees close to the road, crowns leaning over it, a tunnel when both sides have it
//   grass  - dry grass in clumps, a bush or two, almost no trees
//   farm   - open fields: crop rows, a raised bund at the edge, the odd lone tree far off
//   mixed  - a bit of everything
// Everything is instanced (one draw call per kind of thing per segment) and laid out again only when
// the segment moves to a new stretch, from a random number seeded by where it is, so the same stretch
// looks the same every time (the rewind relies on that). Nothing goes on the road or its shoulder.

type Kind = "grove" | "grass" | "farm" | "mixed";
type Area = { xMin: number; xMax: number; zMin: number; zMax: number };

const KINDS: Kind[] = ["grove", "grass", "farm", "mixed"];

// Which kind of stretch a side of the road is at a given cell (segment index along the road). Left
// and right change at different lengths so they don't switch together; the right side copies the
// left some of the time, which makes the tree tunnels.
export function stretchAt(cell: number, side: -1 | 1): Kind {
  const S = CONFIG.roadside;
  const pick = (zone: number, salt: number) => {
    const r = seeded(zone * 4099 + salt)();
    let acc = 0;
    for (let i = 0; i < KINDS.length; i++) {
      acc += S.weights[KINDS[i]];
      if (r < acc) return KINDS[i];
    }
    return "mixed";
  };
  const left = pick(Math.floor(cell / S.zoneCells[0]), 11);
  if (side < 0) return left;
  const zone = Math.floor((cell + 2) / S.zoneCells[1]);
  return seeded(zone * 613 + 5)() < S.matchChance ? left : pick(zone, 29);
}

// A tuft of dry grass: thin blades fanning out from one point, a metre tall before scaling
function tuft() {
  const blades = 7;
  const pos: number[] = [];
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + (i % 2) * 0.4;
    const lean = 0.2 + (i % 3) * 0.12;
    const h = 0.65 + ((i * 37) % 10) / 28;
    const w = 0.05;
    const cx = Math.cos(a);
    const cz = Math.sin(a);
    // Base across the blade, tip out and up
    pos.push(-cz * w, 0, cx * w, cz * w, 0, -cx * w, cx * lean, h, cz * lean);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

const tmp = new THREE.Object3D();
const color = new THREE.Color();

export class Roadside {
  private cone: THREE.InstancedMesh;
  private squat: THREE.InstancedMesh;
  private trunk: THREE.InstancedMesh;
  private crown: THREE.InstancedMesh;
  private bush: THREE.InstancedMesh;
  private grass: THREE.InstancedMesh;
  private crops: THREE.InstancedMesh;
  private verge: THREE.Mesh[] = [];
  private vergeMats: Record<Kind, THREE.Material>;

  constructor(group: THREE.Group, shared: ReturnType<typeof Roadside.shared>) {
    const S = CONFIG.roadside;
    this.vergeMats = shared.verge;
    const make = (geo: THREE.BufferGeometry, n: number) => {
      const m = new THREE.InstancedMesh(geo, geo === shared.grass ? shared.blades : shared.white, n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.setColorAt(0, color.set(0xffffff)); // makes the colour buffer
      m.frustumCulled = false; // the bend moves it in the shader, so three.js's bounds are wrong
      m.count = 0;
      group.add(m);
      return m;
    };
    this.cone = make(shared.cone, S.max.trees);
    this.squat = make(shared.squat, S.max.trees);
    this.trunk = make(shared.trunk, S.max.trees);
    this.crown = make(shared.crown, S.max.trees);
    this.bush = make(shared.bush, S.max.bushes);
    this.grass = make(shared.grass, S.max.grass);
    this.crops = make(shared.box, S.max.crops);
    for (const side of [-1, 1]) {
      const v = new THREE.Mesh(shared.vergeGeo, shared.verge.mixed);
      v.rotation.x = -Math.PI / 2;
      v.position.set(side * (CONFIG.road.width / 2 + CONFIG.road.shoulder + S.vergeWidth / 2), -0.014, 0);
      group.add(v);
      this.verge.push(v);
    }
  }

  // Geometry and materials, made once and shared by every segment
  static shared() {
    const R = CONFIG.road;
    const S = CONFIG.roadside;
    const lambert = (c: number) => new THREE.MeshLambertMaterial({ color: c });
    const verge = {} as Record<Kind, THREE.MeshLambertMaterial>;
    for (const k of KINDS) verge[k] = lambert(S.ground[k]);
    return {
      white: lambert(0xffffff), // instance colours carry the real colour
      blades: new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }),
      cone: new THREE.ConeGeometry(1.6, 6, 6).translate(0, 3, 0),
      squat: new THREE.ConeGeometry(2.2, 4, 7).translate(0, 2, 0),
      trunk: new THREE.CylinderGeometry(0.16, 0.22, 4, 5).translate(0, 2, 0),
      crown: new THREE.IcosahedronGeometry(2.2, 0),
      bush: new THREE.IcosahedronGeometry(1, 0),
      grass: tuft(),
      box: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
      vergeGeo: new THREE.PlaneGeometry(S.vergeWidth, R.segmentLength, 1, Math.ceil(R.segmentLength / 2.5)),
      verge,
    };
  }

  // Lay it all out for the stretch at `cell`, whose middle is at world z `segZ`, leaving out
  // anything inside the clear areas (a side road, the dhaba)
  layout(cell: number, segZ: number, clear: Area[]) {
    const R = CONFIG.road;
    const S = CONFIG.roadside;
    const L = R.segmentLength;
    const edge = R.width / 2 + R.shoulder; // where the shoulder ends
    const rand = seeded(cell * 7919 + 17);
    const between = (a: readonly number[]) => a[0] + rand() * (a[1] - a[0]);
    const pickColor = (list: readonly number[]) => color.set(list[Math.floor(rand() * list.length)]);
    for (const m of [this.cone, this.squat, this.trunk, this.crown, this.bush, this.grass, this.crops]) m.count = 0;

    const cleared = (x: number, z: number) =>
      clear.some((a) => x >= a.xMin && x <= a.xMax && segZ + z >= a.zMin && segZ + z <= a.zMax);
    const add = (m: THREE.InstancedMesh, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry: number) => {
      if (m.count >= m.instanceMatrix.count || cleared(x, z)) return false;
      tmp.position.set(x, y, z);
      tmp.scale.set(sx, sy, sz);
      tmp.rotation.set(0, ry, 0);
      tmp.updateMatrix();
      m.setMatrixAt(m.count, tmp.matrix);
      m.setColorAt(m.count, color);
      m.count++;
      return true;
    };

    // A tree: tall cone, squat cone, or a trunk with a rough round crown (neem, sheesham, eucalyptus).
    // `lean` pushes the crown towards the road, for the tunnels.
    const tree = (side: number, out: number, z: number, roundShare: number, lean: number) => {
      const x = side * out;
      if (cleared(x, z)) return;
      const s = 0.7 + rand() * 0.8;
      const h = 0.75 + rand() * 0.7;
      pickColor(S.colors.leaves);
      const r = rand();
      if (r < roundShare) {
        const tall = h * (1 + rand() * 0.5);
        const crownX = x - side * lean * rand();
        // A crown that leans over the road keeps its underside above any truck
        const y = lean > 0 ? Math.max(4.8 * tall + 0.8, S.canopyClear + 2.2 * s * 0.85) : 4.8 * tall + 0.8;
        add(this.crown, crownX, y, z, s * 1.2, s * 0.85, s * 1.2, rand() * Math.PI);
        color.set(S.colors.trunk);
        add(this.trunk, x, 0, z, 1, y / 4, 1, 0);
      } else if (r < roundShare + (1 - roundShare) / 2) add(this.squat, x, 0, z, s, h, s, rand() * Math.PI);
      else add(this.cone, x, 0, z, s, h, s, rand() * Math.PI);
    };
    const bush = (side: number, out: number, z: number) => {
      pickColor(S.colors.bush);
      const s = 0.4 + rand() * 0.8;
      add(this.bush, side * out, s * 0.3, z, s * (1 + rand() * 0.6), s * 0.6, s, rand() * Math.PI);
    };
    // A clump of dry grass: a few tufts around a point
    const clump = (side: number, out: number, z: number, tufts: number) => {
      for (let i = 0; i < tufts; i++) {
        pickColor(S.colors.grass);
        const h = between(S.grassHeight);
        const w = 0.6 + rand() * 0.9;
        add(this.grass, side * (out + (rand() - 0.5) * 1.6), 0, z + (rand() - 0.5) * 2.2, w, h, w, rand() * Math.PI);
      }
    };

    for (const side of [-1, 1] as const) {
      const kind = stretchAt(cell, side);
      this.verge[side < 0 ? 0 : 1].material = this.vergeMats[kind];
      const z = () => (rand() - 0.5) * L;
      const C = S.counts[kind];
      for (let i = 0; i < C.trees; i++) {
        const near = kind === "grove";
        const out = near ? edge + 1.2 + Math.pow(rand(), 1.3) * 12 : kind === "farm" ? edge + between(S.loneTreeOut) : edge + 2 + Math.pow(rand(), 1.6) * 22;
        tree(side, out, z(), near ? 0.7 : 0.35, near ? S.lean : 0);
      }
      if (kind === "farm" && rand() < S.loneTreeChance) tree(side, edge + between(S.loneTreeOut), z(), 0.8, 0);
      for (let i = 0; i < C.bushes; i++) bush(side, edge - R.shoulder * 0.4 + rand() * 6, z());
      for (let i = 0; i < C.clumps; i++) clump(side, edge + 0.6 + Math.pow(rand(), 1.5) * (kind === "grass" ? 9 : 4), z(), 3 + Math.floor(rand() * 4));

      if (kind === "farm") {
        // The field: a bund along its edge, then crop rows running with the road. One crop per field,
        // so the colour is picked from the zone, not the segment.
        const field = seeded(Math.floor(cell / S.zoneCells[0]) * 31 + side * 7)();
        color.set(S.colors.crops[Math.floor(field * S.colors.crops.length)]);
        const crop = color.getHex();
        color.set(S.colors.bund);
        add(this.crops, side * (edge + 0.9), 0, 0, 0.7, 0.35, L, 0);
        for (let row = 0; row < S.cropRows; row++) {
          const x = side * (edge + 2 + row * S.rowSpacing);
          for (let zz = -L / 2; zz < L / 2 - 1; ) {
            const len = between([3, 7]);
            color.set(crop).multiplyScalar(0.85 + rand() * 0.3);
            add(this.crops, x, 0, zz + len / 2, 0.45, between(S.cropHeight), len - 0.4, 0);
            zz += len + rand() * 1.5;
          }
        }
      }
    }
    for (const m of [this.cone, this.squat, this.trunk, this.crown, this.bush, this.grass, this.crops]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}
