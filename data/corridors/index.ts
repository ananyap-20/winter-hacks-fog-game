// The baked routes. Rebuild them with `node data/corridors/build.mjs` (needs the internet).
// Nothing here calls a network: the JSON files are committed.
import type { Corridor, RoadType } from "../../shared/types";
import agraLucknow from "./agra-lucknow.json";
import ambalaLudhiana from "./ambala-ludhiana.json";
import amritsarJalandhar from "./amritsar-jalandhar.json";
import bathindaSirsa from "./bathinda-sirsa.json";
import chandigarhShimla from "./chandigarh-shimla.json";
import delhiAgra from "./delhi-agra.json";
import delhiDehradun from "./delhi-dehradun.json";
import delhiHisar from "./delhi-hisar.json";
import delhiKarnal from "./delhi-karnal.json";
import pathankotJammu from "./pathankot-jammu.json";

const ROAD_TYPES: RoadType[] = ["highway", "town", "village"];

// Returns what is wrong with a corridor, or an empty list. The stretches must start at 0, join up with no
// gaps, and end at lengthKm, so the planner can trust them.
export function checkCorridor(c: Corridor): string[] {
  const problems: string[] = [];
  if (!c.id || !c.name) problems.push("missing id or name");
  if (!(c.lengthKm > 0)) problems.push("lengthKm must be more than 0");
  if (!c.source) problems.push("missing source");
  if (c.stretches.length === 0) problems.push("no stretches");
  c.stretches.forEach((s, i) => {
    if (!ROAD_TYPES.includes(s.roadType)) problems.push(`stretch ${i}: unknown road type "${s.roadType}"`);
    if (!(s.endKm > s.startKm)) problems.push(`stretch ${i}: ends before it starts`);
    const prev = c.stretches[i - 1];
    if (i === 0 && s.startKm !== 0) problems.push("the first stretch must start at 0");
    if (prev && s.startKm !== prev.endKm) problems.push(`stretch ${i}: does not join the one before`);
    for (const p of [s.start, s.end]) {
      if (p.length !== 2 || Math.abs(p[0]) > 90 || Math.abs(p[1]) > 180) problems.push(`stretch ${i}: bad coordinates`);
    }
  });
  const end = c.stretches[c.stretches.length - 1]?.endKm;
  if (end !== undefined && Math.abs(end - c.lengthKm) > 0.05) problems.push("the last stretch must end at lengthKm");
  (c.places ?? []).forEach((p, i, list) => {
    if (p.km < 0 || p.km > c.lengthKm + 0.5) problems.push(`place ${p.name}: outside the route`);
    if (i > 0 && p.km < list[i - 1].km) problems.push("places must be sorted by km");
  });
  return problems;
}

// The JSON files carry road types as plain strings, so we check them before trusting the cast.
export const CORRIDORS: Corridor[] = ([
  delhiKarnal,
  delhiAgra,
  ambalaLudhiana,
  delhiHisar,
  delhiDehradun,
  agraLucknow,
  amritsarJalandhar,
  chandigarhShimla,
  pathankotJammu,
  bathindaSirsa,
] as unknown as Corridor[]).map((c) => {
  const problems = checkCorridor(c);
  if (problems.length) throw new Error(`Corridor ${c.id} is broken: ${problems.join("; ")}`);
  return c;
});

export function getCorridor(id: string): Corridor | undefined {
  return CORRIDORS.find((c) => c.id === id);
}
