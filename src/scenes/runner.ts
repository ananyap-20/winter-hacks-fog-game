import { SCENES } from "./index";
import type { GameScene, SceneContext } from "./types";

// Plays the scenes in SCENES one after another.
// Starts at ?scene=<id> if the URL has one, otherwise at the first scene.
export class SceneRunner {
  private index: number;
  private current: GameScene;

  constructor(private ctx: SceneContext) {
    const wanted = new URLSearchParams(window.location.search).get("scene");
    const found = SCENES.findIndex((s) => s.id === wanted);
    if (wanted && found === -1) {
      console.warn(`No scene called "${wanted}". Scenes: ${SCENES.map((s) => s.id).join(", ")}`);
    }
    this.index = Math.max(found, 0);
    this.current = SCENES[this.index].create(ctx);
  }

  get id() {
    return SCENES[this.index].id;
  }

  update(dt: number) {
    this.current.update(dt);
    // After the last scene, stay on it. The ending will handle what happens next.
    if (this.current.done && this.index < SCENES.length - 1) {
      this.current.dispose();
      this.index++;
      this.current = SCENES[this.index].create(this.ctx);
    }
  }

  // The camera the current scene wants drawn from, or null for the driver's eyes.
  get view() {
    return this.current.view ?? null;
  }

  // Where the road is laid out around: the car, unless the scene says otherwise
  get roadZ() {
    return this.current.roadZ ?? null;
  }

  status() {
    return this.current.status?.() ?? "";
  }
}
