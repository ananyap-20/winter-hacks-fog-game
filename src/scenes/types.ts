import type * as THREE from "three";
import type { Car } from "../drive/car";
import type { FogRenderer } from "../drive/fog";
import type { Road } from "../drive/road";

// What every scene gets handed: the shared world it plays in.
export interface SceneContext {
  scene: THREE.Scene;
  car: Car;
  fog: FogRenderer;
  road: Road;
}

// One scene of the game. Each lives in its own folder in src/scenes/ and is listed in
// src/scenes/index.ts, in the order they play.
export interface GameScene {
  // Called every frame. dt is 0 while the game is paused.
  update(dt: number): void;
  // Set to true when the scene is over. The next one starts on the following frame.
  readonly done: boolean;
  // Remove everything this scene added to the world.
  dispose(): void;
  // Optional camera to draw from instead of the driver's eyes (the ghost replay uses one).
  readonly view?: THREE.PerspectiveCamera | null;
  // Optional: where the road should be laid out around, instead of the car (the ending's roadside camera)
  readonly roadZ?: number | null;
  // Optional line for the debug HUD.
  status?(): string;
}

export interface SceneEntry {
  id: string; // used in the URL: ?scene=<id>
  create(ctx: SceneContext): GameScene;
}
