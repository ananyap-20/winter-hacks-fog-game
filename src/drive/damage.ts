import * as THREE from "three";
import { CONFIG } from "./config";
import { seeded } from "./random";

// One broken stretch of road full of potholes. The encounter puts it just ahead of the braking truck,
// so you see the truck crawl through it before you reach it yourself. The same layout every time
// (a fixed seed), so a rewind plays back the same. Everything uses it: the drawing, your car's
// suspension, and the other vehicles slowing for it.

export interface Pothole {
  x: number;
  z: number;
  r: number; // radius across the road, metres
  depth: number; // 0..1, how hard a wheel drops into it
}

export class RoadDamage {
  group = new THREE.Group();
  private potholes: Pothole[] = [];
  private section: { zMin: number; zMax: number } | null = null;
  private holes: THREE.Group[] = [];
  private patch: THREE.Mesh;

  constructor() {
    const D = CONFIG.damage;
    const mat = (color: number) => new THREE.MeshLambertMaterial({ color });
    const gravel = mat(0x6e6a61); // crumbled asphalt and loose stones round the edge: catches the headlights
    const rim = mat(0x9a948a); // the broken lip: pale, like the markings, so it shows in the headlights
    const hole = mat(0x09090a);
    const chunk = mat(0x8a857b);
    // A ragged outline, a few shapes of it so they don't all look the same
    const ragged = (seed: number, n = 10) => {
      const rand = seeded(seed);
      const shape = new THREE.Shape();
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const r = 0.7 + rand() * 0.45;
        if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      return new THREE.ShapeGeometry(shape);
    };
    const shapes = [1, 2, 3, 4, 5].map((s) => ragged(s));
    const flat = (m: THREE.Mesh, y: number) => {
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      return m;
    };
    for (let i = 0; i < D.count; i++) {
      const g = new THREE.Group();
      const outer = flat(new THREE.Mesh(shapes[i % 5], gravel), 0.012);
      outer.scale.setScalar(1.7);
      const lip = flat(new THREE.Mesh(shapes[(i + 2) % 5], rim), 0.014);
      lip.scale.setScalar(1.2);
      const inner = flat(new THREE.Mesh(shapes[(i + 1) % 5], hole), 0.016);
      g.add(outer, lip, inner);
      // A few loose chunks of asphalt thrown out round it
      const rand = seeded(i * 31 + 7);
      for (let j = 0; j < 3; j++) {
        const a = rand() * Math.PI * 2;
        const c = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.09), chunk);
        c.position.set(Math.cos(a) * 1.9, 0.02, Math.sin(a) * 1.9);
        c.rotation.y = rand() * 3;
        g.add(c);
      }
      g.visible = false;
      this.holes.push(g);
      this.group.add(g);
    }
    // The stretch itself: old patched asphalt, a shade lighter than the road, so it shows as bad road
    this.patch = flat(new THREE.Mesh(new THREE.PlaneGeometry(CONFIG.road.width - 0.2, 1, 1, 8), mat(0x3e3d41)), 0.009);
    this.patch.visible = false;
    this.group.add(this.patch);
  }

  // Put the broken stretch on the road, starting `near` (its end closest to you) and running forward
  setSection(near: number) {
    const D = CONFIG.damage;
    const zMax = near;
    const zMin = near - D.length;
    this.section = { zMin, zMax };
    const rand = seeded(D.seed);
    this.potholes = [];
    for (let i = 0; i < D.count; i++) {
      // Spread along the stretch, in either lane, mostly where wheels go, so often only one wheel hits
      const lane = rand() < 0.5 ? -1.75 : 1.75;
      const x = lane + (rand() - 0.5) * 2.6;
      const z = zMax - 1 - (i + rand() * 0.8) * ((D.length - 2) / D.count);
      this.potholes.push({ x, z, r: D.radius[0] + rand() * (D.radius[1] - D.radius[0]), depth: 0.45 + rand() * 0.55 });
    }
    this.potholes.forEach((ph, i) => {
      const g = this.holes[i];
      g.visible = true;
      g.position.set(ph.x, 0, ph.z);
      // Drawn a little long along the road: seen almost edge-on from the seat, a round one is a sliver
      g.scale.set(ph.r * 1.15, 1, ph.r * D.stretch);
      g.rotation.y = Math.sin(ph.x * 3.1 + i) * 0.3;
    });
    this.patch.visible = true;
    this.patch.scale.y = D.length + 4;
    this.patch.position.z = (zMin + zMax) / 2;
  }

  clearSection() {
    this.section = null;
    this.potholes = [];
    for (const g of this.holes) g.visible = false;
    this.patch.visible = false;
  }

  get placed() {
    return this.section !== null;
  }

  // Its near end, or null when there isn't one (for a checkpoint)
  get near() {
    return this.section ? this.section.zMax : null;
  }

  // The deepest pothole a wheel at x rolled over (its middle) moving from zFrom to zTo, or 0
  wheelHit(x: number, zFrom: number, zTo: number) {
    if (Math.abs(zTo - zFrom) > 4) return 0; // a jump (the rewind), not a drive
    const lo = Math.min(zFrom, zTo);
    const hi = Math.max(zFrom, zTo);
    let depth = 0;
    for (const ph of this.potholes) {
      if (Math.abs(ph.x - x) < ph.r && ph.z >= lo && ph.z < hi) depth = Math.max(depth, ph.depth);
    }
    return depth;
  }

  // Inside the broken stretch? (Vehicles stay slow all the way through it.)
  roughAt(z: number) {
    return this.section !== null && z >= this.section.zMin && z <= this.section.zMax;
  }

  // Metres from zFrom to the broken stretch, looking `dir` (-1 forward, the way you drive; +1 the way
  // oncoming traffic drives), up to `range`. 0 inside it, Infinity if it isn't within range.
  // (xMin and xMax are kept for callers: the stretch covers both lanes.)
  ahead(_xMin: number, _xMax: number, zFrom: number, dir: -1 | 1, range: number) {
    const s = this.section;
    if (!s) return Infinity;
    if (zFrom >= s.zMin && zFrom <= s.zMax) return 0;
    const near = dir < 0 ? s.zMax : s.zMin;
    const d = (near - zFrom) * dir;
    return d >= 0 && d < range ? d : Infinity;
  }
}

// One for the whole game: the road draws it, the cars feel it
export const damage = new RoadDamage();

// A vehicle body on its springs: up and down (heave), nose up and down (pitch) and side to side
// (roll). Each wheel feels its own pothole, so one wheel dropping in tips the body that way.
export class Bounce {
  heave = 0;
  pitch = 0; // + is nose up
  roll = 0; // + is the left side down (left as seen from your seat, -x)
  private heaveV = 0;
  private pitchV = 0;
  private rollV = 0;
  private prevZ = Number.NaN;
  private rearQueue: { at: number; strength: number; side: number }[] = [];
  private t = 0;

  // A vehicle with its wheels `track` apart, `wheelbase` long, facing `dir` (-1 forward, +1 towards you).
  // Call every frame with the middle of the vehicle; it returns how hard it hit something this frame.
  update(dt: number, x: number, z: number, speed: number, track: number, wheelbase: number, dir: -1 | 1, softness = 1) {
    this.t += dt;
    let hit = 0;
    const front = z + (dir * wheelbase) / 2;
    const f = Math.min(Math.max(speed / 8, 0.6), 2.4) * softness; // faster = harder
    if (!Number.isNaN(this.prevZ)) {
      const prevFront = this.prevZ + (dir * wheelbase) / 2;
      for (const side of [-1, 1]) {
        const depth = damage.wheelHit(x + (side * track) / 2, prevFront, front);
        if (depth === 0) continue;
        // No two the same: how the tyre meets the edge changes every time
        const s = depth * f * (0.6 + Math.random() * 0.8);
        hit = Math.max(hit, s);
        this.kick(s, -1, side);
        if (speed > 0.3) this.rearQueue.push({ at: this.t + wheelbase / speed, strength: s * (0.55 + Math.random() * 0.5), side });
      }
    }
    this.prevZ = z;
    while (this.rearQueue.length && this.rearQueue[0].at <= this.t) {
      const r = this.rearQueue.shift()!;
      this.kick(r.strength, 1, r.side);
    }
    const S = CONFIG.damage.spring;
    const step = (v: number, p: number, stiff: number) => v + (-stiff * p - S.damping * v) * dt;
    this.heaveV = step(this.heaveV, this.heave, S.stiffness);
    this.pitchV = step(this.pitchV, this.pitch, S.stiffness);
    this.rollV = step(this.rollV, this.roll, S.stiffness * 1.4); // roll settles a little quicker
    this.heave += this.heaveV * dt;
    this.pitch += this.pitchV * dt;
    this.roll += this.rollV * dt;
    return hit;
  }

  // One wheel drops in. end: -1 front, +1 back; side: -1 left, +1 right. That corner drops: the body
  // goes down a bit, tips towards that end, and rolls towards that side.
  private kick(strength: number, end: -1 | 1, side: number) {
    const K = CONFIG.damage.kick;
    const jitter = 0.8 + Math.random() * 0.4;
    this.heaveV -= K.heave * strength * jitter;
    this.pitchV += end * K.pitch * strength * (0.8 + Math.random() * 0.4);
    this.rollV -= side * K.roll * strength * jitter;
  }

  reset() {
    this.heave = this.pitch = this.roll = 0;
    this.heaveV = this.pitchV = this.rollV = 0;
    this.prevZ = Number.NaN;
    this.rearQueue = [];
  }
}
