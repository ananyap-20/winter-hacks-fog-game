import * as THREE from "three";
import { CONFIG } from "./config";
import { seeded } from "./random";

// A line of crooked wooden poles down the right side of the road, with wires sagging between them,
// like on any village road. A small pool of poles is moved ahead of the car as it goes. Each pole
// is placed, leaned and sized from a random number seeded by its number along the road, so the same
// pole is in the same place every time (the rewind relies on that). Each pole owns the wires that
// run from it to the next one.

interface Pole {
  k: number; // its number along the road, counting forward from the start
  group: THREE.Group;
  wires: THREE.Line[];
}

export class Wires {
  group = new THREE.Group();
  private poles: Pole[] = [];

  constructor() {
    const W = CONFIG.wires;
    const wood = new THREE.MeshLambertMaterial({ color: W.wood });
    const wireMat = new THREE.LineBasicMaterial({ color: W.wire });
    const pole = new THREE.CylinderGeometry(0.09, 0.13, 1, 5).translate(0, 0.5, 0);
    const arm = new THREE.BoxGeometry(1, 0.09, 0.09);
    const count = Math.ceil((CONFIG.road.segmentLength * CONFIG.road.segmentCount) / W.spacing) + 2;
    for (let i = 0; i < count; i++) {
      const group = new THREE.Group();
      const upright = new THREE.Mesh(pole, wood);
      const cross = new THREE.Mesh(arm, wood);
      group.add(upright, cross);
      const wires: THREE.Line[] = [];
      for (let w = 0; w < 3; w++) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array((W.points + 1) * 3), 3));
        const line = new THREE.Line(geo, wireMat);
        line.frustumCulled = false; // the bend moves it in the shader
        wires.push(line);
        this.group.add(line);
      }
      this.group.add(group);
      this.poles.push({ k: Number.NaN, group, wires });
    }
  }

  // Where pole k stands, how tall it is and how it leans: all from its number
  private shape(k: number) {
    const W = CONFIG.wires;
    const R = CONFIG.road;
    const rand = seeded(k * 2654435 + 99);
    const z = -k * W.spacing + (rand() - 0.5) * W.jitter;
    const x = R.width / 2 + R.shoulder + W.out[0] + rand() * (W.out[1] - W.out[0]);
    const height = W.height[0] + rand() * (W.height[1] - W.height[0]);
    const leanX = (rand() - 0.5) * 2 * W.lean; // sideways, towards or away from the road
    const leanZ = (rand() - 0.5) * 2 * W.lean;
    const armTurn = (rand() - 0.5) * 0.25;
    const third = rand() < W.thirdWire; // a lower wire too: a phone or cable line
    const sag = W.sag[0] + rand() * (W.sag[1] - W.sag[0]);
    return { x, z, height, leanX, leanZ, armTurn, third, sag };
  }

  // The world positions where its wires are tied on: both ends of the arm, and lower down the pole
  private ties(k: number) {
    const s = this.shape(k);
    const h = s.height - 0.2; // on top of the arm
    const top = new THREE.Vector3(Math.sin(s.leanX) * h, Math.cos(s.leanX) * h, -Math.sin(s.leanZ) * h);
    const base = new THREE.Vector3(s.x, 0, s.z);
    const half = 0.55;
    const across = new THREE.Vector3(Math.cos(s.armTurn), 0, Math.sin(s.armTurn)).multiplyScalar(half);
    const low = top.clone().multiplyScalar(0.72);
    return [base.clone().add(top).sub(across), base.clone().add(top).add(across), base.clone().add(low)];
  }

  update(carZ: number) {
    const W = CONFIG.wires;
    const first = Math.floor(-(carZ + CONFIG.road.segmentLength * 2) / W.spacing);
    for (let k = first; k < first + this.poles.length; k++) {
      const slot = this.poles[((k % this.poles.length) + this.poles.length) % this.poles.length];
      if (slot.k === k) continue;
      slot.k = k;
      this.place(slot);
    }
  }

  private place(p: Pole) {
    const W = CONFIG.wires;
    const s = this.shape(p.k);
    p.group.position.set(s.x, 0, s.z);
    p.group.rotation.set(-s.leanZ, 0, -s.leanX, "XZY");
    const [upright, cross] = p.group.children as THREE.Mesh[];
    upright.scale.set(1, s.height, 1);
    cross.position.set(0, s.height - 0.25, 0);
    cross.scale.set(1.2, 1, 1);
    cross.rotation.y = -s.armTurn;

    // Its wires to the next pole: a sagging curve between the tie points
    const from = this.ties(p.k);
    const to = this.ties(p.k + 1);
    const next = this.shape(p.k + 1);
    p.wires.forEach((line, w) => {
      const on = w < 2 || (s.third && next.third);
      line.visible = on;
      if (!on) return;
      const pos = line.geometry.getAttribute("position") as THREE.BufferAttribute;
      const a = from[w];
      const b = to[w];
      for (let i = 0; i <= W.points; i++) {
        const t = i / W.points;
        const drop = 4 * t * (1 - t) * s.sag * (w === 2 ? 1.3 : 1);
        pos.setXYZ(i, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - drop, a.z + (b.z - a.z) * t);
      }
      pos.needsUpdate = true;
    });
  }
}
