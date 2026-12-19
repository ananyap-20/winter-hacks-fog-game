import { CONFIG } from "../../drive/config";
import { Encounter } from "../../drive/encounter";
import { Guide } from "../../drive/guide";
import { Ending } from "../../drive/ending";
import { MOCK_PLAN } from "../../drive/mockPlan";
import { segmentAt } from "../../drive/plan";
import type { GameScene, SceneContext } from "../types";
import { Ambience } from "../../audio/ambience";
import { PassingSounds } from "../../audio/passing";

// The fog drive: the plan sets how thick the fog is on each stretch,
// and a truck brakes in front of you every so often.
// It never ends on its own yet. Later scenes will decide when it's over.
export function createFogScene({ scene, car, fog, road }: SceneContext): GameScene {
  const encounter = new Encounter(scene, car, road);
  const guide = new Guide(car, encounter, fog);
  if (import.meta.env.DEV) Object.assign(window, { __encounter: encounter, __guide: guide }); // for testing
  const ending = new Ending(scene, car);
  let endingWait = 0; // seconds since the last task was done
  const startZ = car.group.position.z;
  const plan = MOCK_PLAN; // swap for the real plan once the planner exists
  let segment = segmentAt(plan, 0);
  const ambience = new Ambience(); // the night outside
  const passing = new PassingSounds(); // the traffic going by
  if (import.meta.env.DEV) Object.assign(window, { __ambience: ambience, __passing: passing });

  return {
    // Over once you have got past the truck on a retry (see src/story/drives.ts)
    get done() {
      return encounter.finished;
    },

    get view() {
      return encounter.view ?? (ending.active ? ending.camera : null);
    },

    update(dt) {
      // The guided drive done: a few seconds on, the ending shot
      if (guide.complete && !ending.active) {
        endingWait += dt;
        if (endingWait > CONFIG.ending.after) {
          encounter.clearMessage();
          guide.hideList();
          ending.start();
        }
      }
      ending.update(dt);
      const visibility = ending.active
        ? CONFIG.ending.visibility
        : (guide.visibility ?? Math.min(segment.visibilityM, CONFIG.plan.maxVisibility));
      encounter.visibilityM = visibility;
      encounter.update(dt);
      car.engineOn = encounter.driving && !ending.active; // not over crashes, rewinds, replays or the ending
      const p = car.group.position;
      passing.update(dt, { x: p.x, z: p.z }, car.speed, encounter.soundSources(), car.engineOn && dt > 0);
      ambience.update(dt, dt > 0 && (encounter.driving || ending.active));
      const driven = startZ - car.group.position.z; // forward is -z
      segment = segmentAt(plan, driven);
      fog.setLowBeamVisibility(visibility);
      fog.setFogLampBoost(car.fogLamps ? CONFIG.fogLamps.visibilityBoost : 0);
      fog.setReplay(encounter.ghostsShowing);
      fog.setOutside(ending.active || encounter.view !== null);
      guide.update(dt);
    },

    dispose() {
      ambience.stop();
      passing.stop();
      encounter.dispose();
      guide.dispose();
      ending.dispose();
    },

    status() {
      return `drive ${encounter.attempt} · km ${segment.km} · plan ${segment.visibilityM} m, safe ${segment.safeSpeedKmh} km/h`;
    },
  };
}
