import { CONFIG } from "./config";

// The road you picked on the title screen, and what makes it different to drive.
// Each road bends and climbs in its own way (waves of [height in metres, length in metres, phase], see
// bend.ts), and has its own mix of roadside and its own number of wooden poles.
//
// The bends are patched into the shaders when the page loads, so changing road reloads the page:
// the choice is kept in sessionStorage, and this file applies it to CONFIG before anything else reads it.
// Keep curves gentle: a wave bends the road by about height / length² per metre. The headlights don't follow
// the bend, so a very tight one would light the wrong place.
type Waves = readonly (readonly [number, number, number])[];
type Mix = { grove: number; grass: number; farm: number; mixed: number };

export interface RoadProfile {
  id: string; // matches data/corridors
  side: Waves; // sideways bends
  height: Waves; // hills
  mix: Mix; // how common each kind of roadside is
  poleSpacing: number; // metres between wooden poles: more = fewer
  feature: string; // one line in the briefing, about what is special about this road
}

export const ROADS: RoadProfile[] = [
  {
    // The old Grand Trunk Road: gentle bends, towns running into villages
    id: "delhi-karnal",
    side: [[14, 120, 0], [5, 52, 1.3], [1.6, 27, 2.2]],
    height: [[3.5, 85, 0.6], [0.8, 31, 2.0]],
    mix: { grove: 0.3, grass: 0.27, farm: 0.25, mixed: 0.18 },
    poleSpacing: 36,
    feature: "Towns run into villages, and dhaba lights come and go in the fog.",
  },
  {
    // Flat Malwa plain, long lazy curves around canals, dry grass and fields
    id: "ambala-ludhiana",
    side: [[18, 160, 0.4], [6, 70, 2.1], [1.4, 30, 0.7]],
    height: [[1.8, 120, 1.0], [0.6, 40, 2.6]],
    mix: { grove: 0.12, grass: 0.3, farm: 0.46, mixed: 0.12 },
    poleSpacing: 34,
    feature: "Wide wheat fields, and fog that settles on the open ground like milk.",
  },
  {
    // A six-lane expressway: long, wide sweeps, almost no poles, nothing on the verge
    id: "delhi-agra",
    side: [[60, 180, 0.2], [12, 80, 1.9]],
    height: [[2.6, 130, 0.3], [0.7, 48, 1.4]],
    mix: { grove: 0.08, grass: 0.2, farm: 0.6, mixed: 0.12 },
    poleSpacing: 420,
    feature: "Long sweeping curves with nothing to slow you, and the fog makes it feel faster than it is.",
  },
  {
    // NH9 through Rohtak: rolling, farm fields, crowded with poles and tractors
    id: "delhi-hisar",
    side: [[15, 105, 1.1], [7, 58, 0.2], [2, 26, 1.6]],
    height: [[2.8, 95, 0.9], [1.1, 38, 2.4]],
    mix: { grove: 0.2, grass: 0.3, farm: 0.38, mixed: 0.12 },
    poleSpacing: 30,
    feature: "Mustard fields and tractor-trolleys, with a sharp little bend at every village.",
  },
  {
    // The foothills: tree tunnels, long climbs and drops, sweeping bends
    id: "delhi-dehradun",
    side: [[22, 110, 2.0], [9, 55, 0.5], [2.4, 26, 1.1]],
    height: [[5, 85, 0.2], [1.4, 36, 1.7]],
    mix: { grove: 0.55, grass: 0.12, farm: 0.13, mixed: 0.2 },
    poleSpacing: 42,
    feature: "Sal forest closes in as the road climbs towards the hills, and the fog comes down from them.",
  },
  {
    // Expressway across the plain: wide S-curves, empty fields and lonely bridges
    id: "agra-lucknow",
    side: [[70, 200, 1.8], [12, 85, 0.6]],
    height: [[2.2, 140, 2.2], [0.6, 46, 0.9]],
    mix: { grove: 0.05, grass: 0.25, farm: 0.62, mixed: 0.08 },
    poleSpacing: 500,
    feature: "Hours of empty expressway, where one stopped truck is the only thing in the fog.",
  },
  {
    // GT Road: avenue trees, a bend in every few hundred metres, all the poles
    id: "amritsar-jalandhar",
    side: [[12, 90, 0.9], [8, 48, 2.2], [3, 24, 0.4]],
    height: [[1.6, 70, 1.4], [0.6, 28, 0.2]],
    mix: { grove: 0.42, grass: 0.16, farm: 0.28, mixed: 0.14 },
    poleSpacing: 26,
    feature: "An old avenue of trees and a bend every few hundred metres, with traffic from both sides of the border.",
  },
  {
    // Hill road: winding and steep, forest on the slopes
    id: "chandigarh-shimla",
    side: [[22, 70, 0.3], [8, 40, 1.7], [2, 22, 0.9]],
    height: [[6, 70, 0.5], [1.6, 32, 2.0]],
    mix: { grove: 0.62, grass: 0.1, farm: 0.04, mixed: 0.24 },
    poleSpacing: 48,
    feature: "Winding and steep: pine forest on one side, and a long way down on the other.",
  },
  {
    // Foothills at the edge of Jammu: dry hill slopes, rolling, wide river valley
    id: "pathankot-jammu",
    side: [[20, 100, 1.5], [8, 50, 0.1], [2, 25, 2.5]],
    height: [[4, 80, 1.3], [1.2, 32, 0.6]],
    mix: { grove: 0.26, grass: 0.46, farm: 0.1, mixed: 0.18 },
    poleSpacing: 40,
    feature: "Dry hill slopes and river bridges, with army convoys that don't slow for anyone.",
  },
  {
    // A quiet state road in Malwa: narrow-feeling, farm tracks, poles every few steps
    id: "bathinda-sirsa",
    side: [[16, 125, 2.6], [6, 62, 1.0], [2.2, 28, 0.3]],
    height: [[1.2, 100, 0.5], [0.4, 36, 1.8]],
    mix: { grove: 0.08, grass: 0.4, farm: 0.4, mixed: 0.12 },
    poleSpacing: 32,
    feature: "A quiet road through cotton fields. No lamps, no signs, and very little traffic: that's the danger.",
  },
];

const KEY = "fog.road.v1"; // the road picked on the title screen
const SESSION_KEY = "fog.plan.v1"; // the planner's session, if the player came from there (src/plan/session.ts)

export function roadById(id: string | null | undefined): RoadProfile | undefined {
  return ROADS.find((r) => r.id === id);
}

// Which road this page load is using: the title-screen pick, else the planner's, else Delhi to Karnal.
function pickedId(): string {
  try {
    const own = sessionStorage.getItem(KEY);
    if (roadById(own)) return own!;
    const planned = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "null")?.corridor;
    if (roadById(planned)) return planned;
  } catch {
    // storage blocked: the default road
  }
  return ROADS[0].id;
}

export const ROAD: RoadProfile = roadById(pickedId())!;

// Remember a pick for the next page load, and for the planner's session too, so the two agree.
export function saveRoad(id: string) {
  try {
    sessionStorage.setItem(KEY, id);
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (raw) sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...JSON.parse(raw), corridor: id }));
  } catch {
    // nothing to do
  }
}

// CONFIG is read-only to the rest of the code. This is the one place that sets the road's shape in it.
const shape = CONFIG as unknown as {
  bend: { side: Waves; height: Waves };
  roadside: { weights: Mix };
  wires: { spacing: number };
};
shape.bend.side = ROAD.side;
shape.bend.height = ROAD.height;
shape.roadside.weights = ROAD.mix;
shape.wires.spacing = ROAD.poleSpacing;
