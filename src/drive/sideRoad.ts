import * as THREE from "three";
import { CONFIG } from "./config";

// A narrow village road going off to the left of the highway, for the slow truck to turn into.
// Built along -x from the highway's left edge, centred on z = 0; place() moves it to where it's needed.
export class SideRoad {
  group = new THREE.Group();

  constructor(scene: THREE.Scene) {
    const S = CONFIG.sideRoad;
    const edgeX = -CONFIG.road.width / 2;
    const asphalt = new THREE.MeshLambertMaterial({ color: 0x29292b });
    const paint = new THREE.MeshLambertMaterial({ color: 0xb8b8b0 });
    const post = new THREE.MeshLambertMaterial({ color: 0xe6e6e6 });
    const reflector = new THREE.MeshBasicMaterial({ color: 0x8a2a1a });

    const flat = (w: number, d: number, mat: THREE.Material, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, y, z);
      this.group.add(m);
      return m;
    };
    // The road, a little above the highway so it covers the highway's edge line at the mouth
    flat(S.length, S.width, asphalt, edgeX - S.length / 2, 0.012, 0);
    // The mouth, flared so a truck can swing in: a wider piece where it meets the highway
    flat(S.flare, S.width + S.flare * 2, asphalt, edgeX - S.flare / 2, 0.011, 0);
    // Worn edge lines along it
    for (const side of [-1, 1]) flat(S.length - S.flare, 0.1, paint, edgeX - S.flare - (S.length - S.flare) / 2, 0.016, side * (S.width / 2 - 0.25));
    // Posts with reflectors on the two corners, so the gap reads in the fog
    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.0, 0.12), post);
      p.position.set(edgeX - 1, 0.5, side * (S.width / 2 + S.flare + 0.6));
      const r = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.12, 0.13), reflector);
      r.position.set(edgeX - 1, 0.85, p.position.z);
      this.group.add(p, r);
    }
    scene.add(this.group);
    this.hide();
  }

  // Put its centre line at this z
  place(z: number) {
    this.group.position.set(0, 0, z);
  }

  hide() {
    this.group.position.y = -1000;
  }
}
