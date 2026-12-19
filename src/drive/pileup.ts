import * as THREE from "three";
import { CONFIG } from "./config";
import { Truck } from "./truck";
import { TrafficCar } from "./vehicles";

// A pile-up blocking your lane: a truck stopped dead, a car that ran into the back of it, and another
// that ran into that one, all with their hazard lights going. The right lane is left open, but you
// can't see what's beyond, so the only safe thing is to stop well back.
// Built facing -z. Origin: the back of the last car, on your lane's centre line, at road level.
export class Pileup {
  group = new THREE.Group();
  readonly length = 24; // metres from the back of the last car to the front of the truck
  private amber = new THREE.MeshBasicMaterial();
  // One amber light blinking with the hazards, so the glow spreads into the fog like real ones.
  // Made once with the rest and only dimmed, never added or removed (that would recompile shaders).
  private glow = new THREE.PointLight(0xffa030, 0, 16, 1);
  private t = 0;

  constructor(scene: THREE.Scene) {
    const truck = new Truck();
    truck.place(-0.15, -14.5);
    truck.group.rotation.y = 0.06;
    truck.setBraking(false);

    // The car that hit the truck: nose under its tailgate, slewed round
    const first = new TrafficCar();
    first.place(0.25, -12.4, "away");
    first.group.rotation.y = 0.32;

    // The one behind it, skewed the other way, its nose towards the centre line
    const second = new TrafficCar();
    second.place(0.35, -2.2, "away");
    second.group.rotation.y = -0.42;

    // Hazard lamps on every vehicle: amber boxes over the rear corners, blinking together
    const geo = new THREE.BoxGeometry(0.3, 0.16, 0.06);
    const lamp = (parent: THREE.Object3D, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(geo, this.amber);
      m.position.set(x, y, z);
      parent.add(m);
    };
    for (const x of [-0.95, 0.95]) lamp(truck.group, x, 1.06, 0.1);
    for (const car of [first, second]) for (const x of [-0.7, 0.7]) lamp(car.group, x, 0.86, 1.92);

    // Brake lights on in the crashed cars: they stopped hard
    for (const car of [first, second]) {
      car.group.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
        if (m && m.color && m.color.r > 2 && m.color.g < 0.1) m.color.setRGB(6, 0.25, 0.1);
      });
    }

    this.glow.layers.enableAll();
    this.glow.position.set(0.35, 1.2, 0.6); // just behind the last car
    this.group.add(truck.group, first.group, second.group, this.glow);
    scene.add(this.group);
    this.hide();
  }

  place(z: number) {
    this.group.position.set(CONFIG.road.laneX, 0, z);
    this.t = 0;
  }

  hide() {
    this.group.position.y = -1000;
  }

  get hidden() {
    return this.group.position.y < -100;
  }

  update(dt: number) {
    this.t += dt;
    const lit = Math.floor(this.t * CONFIG.pileup.blinkHz * 2) % 2 === 0;
    if (lit) this.amber.color.setRGB(9, 4.2, 0.3);
    else this.amber.color.setRGB(0.25, 0.18, 0.05);
    this.glow.intensity = lit ? CONFIG.pileup.glow : 0;
  }
}
