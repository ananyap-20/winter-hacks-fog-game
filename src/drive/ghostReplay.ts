import * as THREE from "three";
import { roadOffset } from "./bend";
import { frictionCoefficient, maxSafeSpeedKmh, stoppingBreakdown, IRC_REACTION_TIME_S } from "../../shared/stopping";
import { CONFIG } from "./config";
import { TrafficCar } from "./vehicles";
import { GHOSTS } from "../story/ghosts";

// The ghost replay. After a crash at the braking truck, the same moment is played again from above,
// with the fog lifted: the truck stands where the player's lights reached, and see-through cars at a
// few speeds start from the same spot, react, brake, and either stop short or hit it.
// All the numbers come from Ishaan's shared/stopping.ts (IRC 66), so the sim and the planner agree.

interface Run {
  kmh: number;
  safe: boolean;
  ghost: TrafficCar;
  tails: THREE.Mesh[];
  reactS: number; // seconds before the brakes go on
  decel: number; // m/s² while braking
  endM: number; // where it ends up, metres from the start
  impactKmh: number; // 0 if it stops short
  tag: HTMLDivElement;
  done: boolean;
}

export class GhostReplay {
  readonly camera = new THREE.PerspectiveCamera(CONFIG.replay.fov, 1, 0.1, 600);
  private runs: Run[] = [];
  private ghosts = [new TrafficCar(), new TrafficCar(), new TrafficCar(), new TrafficCar()];
  private ghostTails: THREE.Mesh[][] = [];
  private line: THREE.Mesh;
  private light = new THREE.HemisphereLight(0xb8c4d0, 0x30302c, 0);
  private baseText = "";
  private tailOff = new THREE.MeshBasicMaterial({ color: 0x3a1010, transparent: true, opacity: 0.6 });
  private tailOn = new THREE.MeshBasicMaterial();
  private text = document.createElement("div");
  private tags = document.createElement("div");
  private time = 0;
  private startZ = 0;
  private visibilityM = 0;
  private finishedAt = -1;
  private wantsContinue = false;
  active = false;
  ready = false; // every car has stopped and the prompt is up

  constructor(scene: THREE.Scene) {
    this.tailOn.color.setRGB(3, 0.08, 0.04);
    // Added from the start at zero, so turning it up later doesn't recompile shaders
    this.light.layers.enableAll();
    scene.add(this.light);

    // See-through ghosts: every part pale and half transparent, the headlamps still bright
    const body = new THREE.MeshBasicMaterial({ color: 0x9fb2c4, transparent: true, opacity: CONFIG.replay.opacity, depthWrite: false });
    const lamp = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9 });
    lamp.color.setRGB(3, 2.8, 2.3);
    for (const g of this.ghosts) {
      const tails: THREE.Mesh[] = [];
      g.group.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const c = (o.material as THREE.MeshBasicMaterial).color;
        if (c && c.r > 10) o.material = lamp;
        else if (c && c.r > 1.5 && c.g < 0.2) {
          o.material = this.tailOff;
          tails.push(o);
        } else o.material = body;
      });
      this.ghostTails.push(tails);
      scene.add(g.group);
    }

    // A pale line across the road where the truck is: the edge of what you could see
    const lineMat = new THREE.MeshBasicMaterial();
    lineMat.color.setRGB(2.2, 2.1, 1.8);
    this.line = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.04, 0.35), lineMat);
    this.line.position.y = -1000;
    scene.add(this.line);

    const font = "font-family: monospace; color: #cfd3d6; text-shadow: 0 0 4px #000, 0 0 2px #000; pointer-events: none;";
    this.text.style.cssText = `position: fixed; left: 0; right: 0; bottom: 6%; text-align: center; font-size: 14px; line-height: 1.9; white-space: pre-line; opacity: 0; transition: opacity 0.6s; ${font}`;
    this.tags.style.cssText = `position: fixed; inset: 0; ${font}`;
    const start = document.getElementById("start");
    document.body.insertBefore(this.text, start);
    document.body.insertBefore(this.tags, start);

    // Pointer lock stays on during the replay, so a click or Space carries on
    const go = () => {
      if (this.ready) this.wantsContinue = true;
    };
    window.addEventListener("keydown", (e) => {
      if (e.code === "Space") go();
    });
    window.addEventListener("mousedown", go);
  }

  // Lay the moment out from above. startZ: where the front of the player's car was. truck: placed
  // `visibilityM` ahead of it. reactionTimeS: optional, IRC 66's 2.5 s by default.
  start(startZ: number, visibilityM: number, truck: { place(x: number, z: number): void }, reactionTimeS?: number) {
    this.active = true;
    this.ready = false;
    this.wantsContinue = false;
    this.time = 0;
    this.finishedAt = -1;
    this.startZ = startZ;
    this.visibilityM = visibilityM;
    const reactS = reactionTimeS ?? IRC_REACTION_TIME_S;

    truck.place(CONFIG.road.laneX, startZ - visibilityM);
    this.light.intensity = CONFIG.replay.light;
    this.line.position.set(0, 0.03, startZ - visibilityM);

    let speeds = [...GHOSTS.speeds];
    const safe = Math.floor(maxSafeSpeedKmh(visibilityM, { reactionTimeS: reactS }));
    if (GHOSTS.includeSafeSpeed && safe > 0 && !speeds.includes(safe)) speeds.push(safe);
    speeds = speeds.sort((a, b) => a - b).slice(0, this.ghosts.length);

    this.tags.replaceChildren();
    this.runs = speeds.map((kmh, i) => {
      const v = kmh / 3.6;
      const decel = 9.8 * frictionCoefficient(kmh);
      const total = stoppingBreakdown(kmh, { reactionTimeS: reactS }).totalM;
      let impactKmh = 0;
      if (total > visibilityM) {
        const reactM = v * reactS;
        const vi = reactM >= visibilityM ? v : Math.sqrt(Math.max(v * v - 2 * decel * (visibilityM - reactM), 0));
        impactKmh = Math.max(1, Math.round(vi * 3.6));
      }
      const ghost = this.ghosts[i];
      const x = CONFIG.replay.lanes[i] ?? 0;
      ghost.place(x, startZ + ghost.length / 2, "away");
      for (const t of this.ghostTails[i]) t.material = this.tailOff;
      const tag = document.createElement("div");
      tag.style.cssText = "position: absolute; transform: translate(-50%, -100%); font-size: 13px; white-space: nowrap;";
      tag.textContent = `${kmh}`;
      this.tags.append(tag);
      return {
        kmh,
        safe: kmh === safe,
        ghost,
        tails: this.ghostTails[i],
        reactS,
        decel,
        endM: Math.min(total, visibilityM),
        impactKmh,
        tag,
        done: false,
      };
    });
    for (let i = this.runs.length; i < this.ghosts.length; i++) this.ghosts[i].hide();

    this.baseText = `${fill(GHOSTS.title, { vis: Math.round(visibilityM) })}\n${fill(GHOSTS.reactionLine, { react: reactS.toFixed(1) })}`;
    this.text.textContent = this.baseText;
    this.text.style.opacity = "1";
    this.tags.style.display = "block";
  }

  // Returns true once the player clicks or presses Space after everything has stopped.
  update(dt: number): boolean {
    if (!this.active) return false;
    this.time += dt;

    for (const r of this.runs) {
      const v = r.kmh / 3.6;
      const t = this.time;
      let s: number;
      let stopped = false;
      if (t <= r.reactS) s = v * t;
      else {
        const tb = Math.min(t - r.reactS, v / r.decel);
        stopped = tb >= v / r.decel;
        s = v * r.reactS + v * tb - 0.5 * r.decel * tb * tb;
      }
      if (s >= r.endM || stopped) {
        s = r.endM;
        if (!r.done) {
          r.done = true;
          this.writeResults();
        }
      }
      const braking = t > r.reactS && !(r.done && r.impactKmh);
      for (const m of r.tails) m.material = braking ? this.tailOn : this.tailOff;
      r.ghost.group.position.z = this.startZ + r.ghost.length / 2 - s;
    }

    if (this.finishedAt < 0 && this.runs.every((r) => r.done)) this.finishedAt = this.time;
    if (this.finishedAt >= 0 && !this.ready && this.time - this.finishedAt >= GHOSTS.holdAfter) {
      this.ready = true;
      this.writeResults();
    }

    this.aimCamera();
    this.placeTags();
    return this.ready && this.wantsContinue;
  }

  // The results so far, slowest first, then the prompt once everything has stopped
  private writeResults() {
    const lines = this.runs
      .filter((r) => r.done)
      .map((r) => {
        const line = r.impactKmh
          ? fill(GHOSTS.hits, { kmh: r.kmh, impact: r.impactKmh })
          : this.visibilityM - r.endM < 1
            ? fill(GHOSTS.stopsJustShort, { kmh: r.kmh })
            : fill(GHOSTS.stopsShort, { kmh: r.kmh, m: Math.round(this.visibilityM - r.endM) });
        return line + (r.safe ? ` ${GHOSTS.safeTag}` : "");
      });
    this.text.textContent = [this.baseText, ...lines].join("\n") + (this.ready ? `\n\n${GHOSTS.pressToRetry}` : "");
  }

  stop() {
    this.active = false;
    this.light.intensity = 0;
    this.ready = false;
    for (const g of this.ghosts) g.hide();
    this.line.position.y = -1000;
    this.text.style.opacity = "0";
    this.tags.style.display = "none";
  }

  private aimCamera() {
    const R = CONFIG.replay;
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    // Glide forward with the cars (their average distance so far), always aimed at the truck's end of the road
    const gone = this.runs.length ? this.runs.reduce((a, r) => a + (this.startZ + r.ghost.length / 2 - r.ghost.group.position.z), 0) / this.runs.length : 0;
    this.camera.position.set(0, R.cameraHeight, this.startZ + R.cameraBack - gone * R.follow);
    this.camera.lookAt(0, 0, this.startZ - this.visibilityM * R.lookAhead);
    this.camera.updateMatrixWorld();
  }

  // The speed above each ghost, as screen text
  private placeTags() {
    const p = new THREE.Vector3();
    this.runs.forEach((r, i) => {
      // Bent like the road is drawn (see bend.ts), so the tag stays over its car
      const g = r.ghost.group.position;
      const bend = roadOffset(g.z, this.camera.position.z);
      p.set(g.x + bend.x, 2 + i * CONFIG.replay.tagRise + bend.y, g.z).project(this.camera);
      r.tag.style.left = `${((p.x + 1) / 2) * window.innerWidth}px`;
      r.tag.style.top = `${((1 - p.y) / 2) * window.innerHeight}px`;
    });
  }
}

function fill(template: string, values: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (_, k) => String(values[k] ?? ""));
}
