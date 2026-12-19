import * as THREE from "three";
import { CONFIG } from "./config";
import { INTERIOR_LAYER } from "./fog";

// The inside of the windscreen misting up, which it does in cold, damp air on a long drive.
// A pale, speckled film laid just inside the glass. It builds slowly, gets in the way of the view,
// and the demister (C) clears it. Nothing says when to use it.
//
// The shape matches the windscreen in interior.ts: the bottom edge is at the belt line, the top edge
// at y 1.45, z -0.35, and the sides follow the glass edge there.
const BOTTOM = { y: CONFIG.interior.beltLine + 0.02, z: -1.08 };
const TOP = { y: 1.43, z: -0.35 };
const halfWidth = (s: number) => 0.79 - 0.12 * s + 0.012 * Math.sin(Math.PI * s) - 0.03;

export class Mist {
  mesh: THREE.Mesh;
  level = 0; // 0 = clear, 1 = fully misted
  rising = true; // false: it doesn't build up by itself (the guided drive builds it when it wants)
  private material: THREE.MeshBasicMaterial;

  constructor() {
    const rows = 6;
    const positions: number[] = [];
    const uvs: number[] = [];
    const index: number[] = [];
    // A little inside the glass: down and back from the slope, so it never fights with it
    const inward = new THREE.Vector3(0, -(TOP.z - BOTTOM.z), TOP.y - BOTTOM.y).normalize().multiplyScalar(0.012);
    for (let r = 0; r <= rows; r++) {
      const s = r / rows;
      const y = BOTTOM.y + (TOP.y - BOTTOM.y) * s + inward.y;
      const z = BOTTOM.z + (TOP.z - BOTTOM.z) * s + inward.z;
      const w = halfWidth(s);
      positions.push(-w, y, z, w, y, z);
      uvs.push(0, s, 1, s);
      if (r < rows) {
        const a = r * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(index);

    this.material = new THREE.MeshBasicMaterial({
      map: makeTexture(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.layers.set(INTERIOR_LAYER);
    this.mesh.renderOrder = 10; // after the rest of the cabin
    this.mesh.visible = false;
  }

  update(dt: number, demister: boolean) {
    const m = CONFIG.mist;
    if (demister) this.level -= dt / m.clearSeconds;
    else if (this.rising) this.level += dt / m.riseSeconds;
    this.level = Math.min(Math.max(this.level, 0), 1);
    // Slow to be noticed at first, then it closes in
    this.material.opacity = Math.pow(this.level, 1.3) * m.maxOpacity;
    this.mesh.visible = this.level > 0.02;
  }

  reset() {
    this.level = 0;
    this.rising = true;
    this.material.opacity = 0;
    this.mesh.visible = false;
  }
}

// A cold-grey film with soft blotches and tiny droplets, drawn once. Low-res on purpose.
function makeTexture() {
  const w = 256;
  const h = 128;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#8d979d";
  ctx.fillRect(0, 0, w, h);
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = `rgba(${rand() < 0.5 ? "205,214,219" : "110,120,127"},${0.1 + rand() * 0.16})`;
    ctx.beginPath();
    ctx.arc(rand() * w, rand() * h, 4 + rand() * 18, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = `rgba(225,232,236,${0.1 + rand() * 0.18})`;
    ctx.beginPath();
    ctx.arc(rand() * w, rand() * h, 0.6 + rand() * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  return map;
}
