import * as THREE from "three";
import "./bend"; // bends and hills: patches the shaders, so it has to load before anything is drawn
import { CONFIG } from "./config";
import { damage } from "./damage";
import { Roadside } from "./roadside";
import { Wires } from "./wires";

// An endless road made of segments that get moved ahead of the car once the car has passed them.
// Each segment is laid out again whenever it moves to a new stretch of road, from a random number
// seeded by that stretch's position: so the roadside is always different, but the same stretch looks
// the same every time you drive it (the rewind relies on that).
//
// The road is straight here. The bends and hills are added in the shader (see bend.ts).

interface Segment {
  group: THREE.Group;
  cell: number; // which stretch of road it's on now: 0 at the start, counting up as you go forward
  side: Roadside;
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
  private wires = new Wires();
  private ground: THREE.Mesh;
  // Roadside things that a side road can clear away: the posts on the left and the milestones (the
  // trees, grass and fields are left out by Roadside itself)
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
    const stoneWhite = mat(0xb8b6ae);
    const stoneYellow = mat(0x9c8a3a);

    const roadGeo = new THREE.PlaneGeometry(width, L, 1, rows);
    const shoulderGeo = new THREE.PlaneGeometry(R.shoulder, L, 1, rows);
    const dashGeo = new THREE.PlaneGeometry(0.15, dashLength, 1, 2);
    const edgeGeo = new THREE.PlaneGeometry(0.12, L, 1, rows);
    const postGeo = new THREE.BoxGeometry(0.12, 1.0, 0.12);
    const reflectorGeo = new THREE.BoxGeometry(0.13, 0.12, 0.13);

    const shared = Roadside.shared();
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

      // Trees, bushes, grass and fields: laid out by layout()
      const roadside = new Roadside(g, shared);

      // A milestone: white stone with a yellow top, the kind on every national highway
      const milestone = new THREE.Group();
      milestone.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, 0.18), stoneWhite), 0, 0.27, 0));
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.18, 8, 1, false, 0, Math.PI), stoneYellow);
      cap.rotation.set(Math.PI / 2, 0, Math.PI / 2);
      cap.position.y = 0.55;
      milestone.add(cap);
      g.add(milestone);
      this.clearable.push(milestone);

      const seg: Segment = { group: g, cell: Number.NaN, side: roadside, milestone };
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
    this.group.add(this.wires.group); // wooden poles and wires down the right side
  }

  // Lay out the roadside of a segment for the stretch of road it's on now
  private layout(seg: Segment) {
    const R = CONFIG.road;
    const L = R.segmentLength;
    const cell = Math.round(-seg.group.position.z / L);
    if (cell === seg.cell) return;
    seg.cell = cell;
    const edge = R.width / 2;
    seg.side.layout(cell, seg.group.position.z, this.clear);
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
    this.wires.update(carZ);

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
    for (const seg of this.segments) seg.cell = Number.NaN; // lay them out again around it

  }
}
