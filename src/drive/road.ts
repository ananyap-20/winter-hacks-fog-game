import * as THREE from "three";
import "./bend"; // bends and hills: patches the shaders, so it has to load before anything is drawn
import { CONFIG } from "./config";
import { seeded } from "./random";
import { damage } from "./damage";

// An endless road made of segments that get moved ahead of the car once the car has passed them.
// Each segment is laid out again whenever it moves to a new stretch of road, from a random number
// seeded by that stretch's position: so the roadside is always different, but the same stretch looks
// the same every time you drive it (the rewind relies on that).
//
// The road is straight here. The bends and hills are added in the shader (see bend.ts).

interface Segment {
  group: THREE.Group;
  cell: number; // which stretch of road it's on now: 0 at the start, counting up as you go forward
  trees: THREE.Group[];
  bushes: THREE.Mesh[];
  pole: THREE.Group;
  milestone: THREE.Group;
}

// A mesh put at a position, for building things in one line
function at<T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T {
  o.position.set(x, y, z);
  return o;
}

export class Road {
  group = new THREE.Group();
  private segments: Segment[] = [];
  private ground: THREE.Mesh;
  // Roadside things that a side road can clear away: trees, bushes, and the posts on the left
  private clearable: THREE.Object3D[] = [];
  // Areas kept clear, in world space: a side road going off to the left (see SideRoad)
  private clear: { xMin: number; xMax: number; zMin: number; zMax: number }[] = [];

  constructor() {
    const R = CONFIG.road;
    const { width, segmentLength: L, segmentCount, dashLength, dashPeriod, postSpacing } = R;
    // Enough rows along the road for the bends to curve smoothly instead of in straight pieces
    const rows = Math.ceil(L / 2.5);

    const mat = (color: number) => new THREE.MeshLambertMaterial({ color });
    const asphalt = mat(0x2b2b2d);
    const paint = mat(0xd8d8d0);
    const post = mat(0xe6e6e6);
    const reflector = new THREE.MeshBasicMaterial({ color: 0x8a2a1a });
    const shoulder = mat(0x27221b);
    const treeMats = [mat(0x1c241c), mat(0x1a2119), mat(0x222a1f), mat(0x1f2620)];
    const trunkMat = mat(0x2a2520);
    const bushMats = [mat(0x1f271d), mat(0x26251a), mat(0x1b2219)];
    const poleMat = mat(0x3a3a38);
    const stoneWhite = mat(0xb8b6ae);
    const stoneYellow = mat(0x9c8a3a);

    const roadGeo = new THREE.PlaneGeometry(width, L, 1, rows);
    const shoulderGeo = new THREE.PlaneGeometry(R.shoulder, L, 1, rows);
    const dashGeo = new THREE.PlaneGeometry(0.15, dashLength, 1, 2);
    const edgeGeo = new THREE.PlaneGeometry(0.12, L, 1, rows);
    const postGeo = new THREE.BoxGeometry(0.12, 1.0, 0.12);
    const reflectorGeo = new THREE.BoxGeometry(0.13, 0.12, 0.13);
    // Tree shapes: a tall cone, a squat cone, and a trunk with a rough round top (like a neem or a eucalyptus)
    const cone = new THREE.ConeGeometry(1.6, 6, 6);
    const squat = new THREE.ConeGeometry(2.2, 4, 7);
    const crown = new THREE.IcosahedronGeometry(2.2, 0);
    const trunk = new THREE.CylinderGeometry(0.16, 0.22, 4, 5);
    const bushGeo = new THREE.IcosahedronGeometry(1, 0);
    const poleGeo = new THREE.BoxGeometry(0.16, 8, 0.16);
    const armGeo = new THREE.BoxGeometry(1.4, 0.08, 0.08);

    for (let i = 0; i < segmentCount; i++) {
      const g = new THREE.Group();
      const flat = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number) => {
        const mesh = new THREE.Mesh(geo, m);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(x, y, 0);
        g.add(mesh);
      };
      flat(roadGeo, asphalt, 0, 0);
      for (const side of [-1, 1]) flat(shoulderGeo, shoulder, side * (width / 2 + R.shoulder / 2), -0.01);

      // Centre dashes
      for (let z = -L / 2; z < L / 2; z += dashPeriod) {
        const dash = new THREE.Mesh(dashGeo, paint);
        dash.rotation.x = -Math.PI / 2;
        dash.position.set(0, 0.01, z + dashLength / 2);
        g.add(dash);
      }
      // Edge lines
      for (const side of [-1, 1]) flat(edgeGeo, paint, side * (width / 2 - 0.2), 0.01);

      // Roadside posts
      for (let z = -L / 2; z < L / 2; z += postSpacing) {
        for (const side of [-1, 1]) {
          const p = new THREE.Mesh(postGeo, post);
          p.position.set(side * (width / 2 + 1), 0.5, z);
          const r = new THREE.Mesh(reflectorGeo, reflector);
          r.position.set(side * (width / 2 + 1), 0.85, z);
          g.add(p, r);
          if (side < 0) this.clearable.push(p, r);
        }
      }

      // Trees: a fixed set per segment, shaped and placed by layout()
      const trees: THREE.Group[] = [];
      for (let t = 0; t < R.treesPerSegment; t++) {
        const tree = new THREE.Group();
        const m = treeMats[t % treeMats.length];
        const kind = t % 3;
        if (kind === 0) tree.add(at(new THREE.Mesh(cone, m), 0, 3, 0));
        else if (kind === 1) tree.add(at(new THREE.Mesh(squat, m), 0, 2.6, 0));
        else {
          const tr = new THREE.Mesh(trunk, trunkMat);
          tr.position.y = 2;
          const top = new THREE.Mesh(crown, m);
          top.position.y = 4.8;
          top.scale.set(1, 0.75, 1);
          tree.add(tr, top);
        }
        g.add(tree);
        trees.push(tree);
        this.clearable.push(tree);
      }

      // Bushes along the shoulder
      const bushes: THREE.Mesh[] = [];
      for (let b = 0; b < R.bushesPerSegment; b++) {
        const bush = new THREE.Mesh(bushGeo, bushMats[b % bushMats.length]);
        g.add(bush);
        bushes.push(bush);
        this.clearable.push(bush);
      }

      // An electricity pole with a cross-arm, on the right side
      const pole = new THREE.Group();
      pole.add(at(new THREE.Mesh(poleGeo, poleMat), 0, 4, 0));
      pole.add(at(new THREE.Mesh(armGeo, poleMat), 0, 7.6, 0));
      g.add(pole);

      // A milestone: white stone with a yellow top, the kind on every national highway
      const milestone = new THREE.Group();
      milestone.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, 0.18), stoneWhite), 0, 0.27, 0));
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.18, 8, 1, false, 0, Math.PI), stoneYellow);
      cap.rotation.set(Math.PI / 2, 0, Math.PI / 2);
      cap.position.y = 0.55;
      milestone.add(cap);
      g.add(milestone);
      this.clearable.push(milestone);

      const seg: Segment = { group: g, cell: Number.NaN, trees, bushes, pole, milestone };
      g.position.z = L - i * L;
      this.segments.push(seg);
      this.group.add(g);
      this.layout(seg);
    }

    // Dirt on both sides, follows the car. Split into rows so it bends with the road.
    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400, 24, 160),
      new THREE.MeshLambertMaterial({ color: 0x1d1a16 }),
    );
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = -0.02;
    this.group.add(this.ground);
    this.group.add(damage.group); // potholes and broken stretches
  }

  // Lay out the roadside of a segment for the stretch of road it's on now
  private layout(seg: Segment) {
    const R = CONFIG.road;
    const L = R.segmentLength;
    const cell = Math.round(-seg.group.position.z / L);
    if (cell === seg.cell) return;
    seg.cell = cell;
    const rand = seeded(cell * 7919 + 17);
    const edge = R.width / 2;
    // Some stretches are thick with trees, some nearly open fields
    const density = rand();
    seg.trees.forEach((tree) => {
      const on = rand() < 0.25 + density * 0.75;
      const side = rand() < 0.5 ? -1 : 1;
      const out = edge + R.shoulder + 2 + Math.pow(rand(), 1.6) * 22;
      tree.userData.on = on;
      tree.position.set(side * out, 0, (rand() - 0.5) * L);
      const s = 0.7 + rand() * 0.8;
      tree.scale.set(s, 0.75 + rand() * 0.7, s);
      tree.rotation.y = rand() * Math.PI;
    });
    seg.bushes.forEach((bush) => {
      const on = rand() < 0.35 + density * 0.5;
      const side = rand() < 0.5 ? -1 : 1;
      bush.userData.on = on;
      const s = 0.4 + rand() * 0.8;
      bush.scale.set(s * (1 + rand() * 0.6), s * 0.6, s);
      bush.position.set(side * (edge + R.shoulder * 0.6 + rand() * 6), s * 0.3, (rand() - 0.5) * L);
      bush.rotation.y = rand() * Math.PI;
    });
    seg.pole.visible = cell % R.poleEvery === 0;
    seg.pole.position.set(edge + R.shoulder + 1.2, 0, 0);
    seg.milestone.userData.on = cell > 2 && cell % R.milestoneEvery === 5;
    seg.milestone.position.set(-(edge + R.shoulder * 0.7), 0, L * 0.25);
  }

  update(carZ: number) {
    const { segmentLength, segmentCount } = CONFIG.road;
    const total = segmentCount * segmentLength;
    const edge = carZ + segmentLength; // the nearest end of the road: one segment behind the car
    for (const seg of this.segments) {
      // Keep every segment within one road-length ahead of that edge. This works both ways, so the
      // road is still there when the car is put back at the start (the rewind does that).
      const behind = edge - seg.group.position.z;
      const wrapped = ((behind % total) + total) % total;
      seg.group.position.z = edge - wrapped;
      this.layout(seg);
    }
    this.ground.position.z = carZ;

    // Show what the layout wants, except inside the side road's clearing. Segments move, so every frame.
    for (const o of this.clearable) {
      const x = o.position.x;
      const z = o.parent!.position.z + o.position.z;
      const cleared = this.clear.some((a) => x >= a.xMin && x <= a.xMax && z >= a.zMin && z <= a.zMax);
      o.visible = o.userData.on !== false && !cleared;
    }
  }

  // Keep an area clear of roadside trees and posts, or pass null to clear none
  setClearArea(area: { xMin: number; xMax: number; zMin: number; zMax: number } | null) {
    this.clear = area ? [area] : [];
  }
}
