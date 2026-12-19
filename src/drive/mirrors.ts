import * as THREE from "three";
import { CONFIG } from "./config";
import type { FogRenderer } from "./fog";

// The three mirrors show the road behind: the rear-view mirror and both door mirrors. Each has a small
// camera at the glass looking back, drawn through the same fog as the main view into a tiny low-res
// picture, shown on the glass flipped left to right like a real mirror. One mirror is redrawn per
// frame, in turn, so they cost about one extra pass. The glass meshes are tagged in the interior
// (userData.mirror = "rear" | "left" | "right").
interface Mirror {
  camera: THREE.PerspectiveCamera;
  scratch: THREE.WebGLRenderTarget; // the raw scene, with depth, for the fog pass
  output: THREE.WebGLRenderTarget; // the finished, fogged picture on the glass
}

export class Mirrors {
  private mirrors: Mirror[] = [];
  private next = 0;

  constructor(private car: THREE.Group, private fog: FogRenderer) {
    const M = CONFIG.mirrors;
    car.updateMatrixWorld(true);
    const glasses: THREE.Mesh[] = [];
    car.traverse((o) => {
      if (o instanceof THREE.Mesh && o.userData.mirror) glasses.push(o);
    });
    for (const glass of glasses) {
      const kind = glass.userData.mirror as "rear" | "left" | "right";
      const spec = kind === "rear" ? M.rear : M.side;
      const [w, h] = spec.size;
      const target = (depth: boolean) => {
        const t = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
        if (depth) t.depthTexture = new THREE.DepthTexture(w, h);
        return t;
      };
      const output = target(false);
      // Flipped left to right, as a mirror is
      output.texture.wrapS = THREE.RepeatWrapping;
      output.texture.repeat.x = -1;
      output.texture.offset.x = 1;

      // The camera sits at the glass, looking back (+z), turned out a little for the door mirrors
      const camera = new THREE.PerspectiveCamera(spec.fov, w / h, spec.near, M.far);
      const at = car.worldToLocal(glass.getWorldPosition(new THREE.Vector3()));
      camera.position.copy(at);
      const side = kind === "left" ? -1 : kind === "right" ? 1 : 0;
      // Turned round, out a little for the door mirrors, and tipped down like a real mirror
      camera.rotation.order = "YXZ";
      camera.rotation.set(-spec.tilt, Math.PI + side * M.side.outward, 0);
      car.add(camera);

      // Stretch the glass's texture coordinates over its face, left to right and bottom to top (the
      // interior kit gives them in metres)
      const geo = glass.geometry;
      geo.computeBoundingBox();
      const box = geo.boundingBox!;
      const pos = geo.attributes.position;
      const uv = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        uv.setXY(i, (pos.getX(i) - box.min.x) / (box.max.x - box.min.x), (pos.getY(i) - box.min.y) / (box.max.y - box.min.y));
      }
      uv.needsUpdate = true;
      const glassMat = new THREE.MeshBasicMaterial({ map: output.texture });
      glassMat.color.setScalar(M.brightness);
      glass.material = glassMat;

      this.mirrors.push({ camera, scratch: target(true), output });
    }
  }

  // Draw the next mirror. Call before the main frame. Skip it while the view is outside the car.
  render(scene: THREE.Scene) {
    if (this.mirrors.length === 0) return;
    const m = this.mirrors[this.next];
    this.next = (this.next + 1) % this.mirrors.length;
    scene.updateMatrixWorld();
    this.fog.renderMirror(scene, m.camera, this.car, m.scratch, m.output);
  }
}
