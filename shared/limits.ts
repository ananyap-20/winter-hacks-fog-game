import type { Provenance, RoadType, VehicleClass } from "./types";

// The speed limit the plan checks each stretch against.
//
// What is sourced: for a car (the M1 category, up to 8 seats), the Union Ministry of Road Transport and
// Highways set in 2018 a maximum of 120 km/h on expressways, 100 km/h on national highways and 70 km/h on
// urban roads. Reported in The Financial Express, 8 February 2018. States and cities may set lower limits.
//
// What is not: we have no checked national figures for trucks or two-wheelers, and none for a village
// road, so those are our own round numbers. They are marked "illustrative" so the fidelity ledger says so.
//
// Our road types are coarser than the ministry's, so we map them like this:
//   highway -> the national highway figure (an expressway would allow a car 120, we use 100: the cautious side)
//   town    -> the urban road figure
//   village -> no national figure
export interface SpeedLimit {
  kmh: number;
  provenance: Provenance;
}

const LIMITS: Record<VehicleClass, Record<RoadType, SpeedLimit>> = {
  car: {
    highway: { kmh: 100, provenance: "standard" },
    town: { kmh: 70, provenance: "standard" },
    village: { kmh: 50, provenance: "illustrative" },
  },
  truck: {
    highway: { kmh: 80, provenance: "illustrative" },
    town: { kmh: 50, provenance: "illustrative" },
    village: { kmh: 40, provenance: "illustrative" },
  },
  twoWheeler: {
    highway: { kmh: 80, provenance: "illustrative" },
    town: { kmh: 50, provenance: "illustrative" },
    village: { kmh: 40, provenance: "illustrative" },
  },
};

export function speedLimit(vehicle: VehicleClass, roadType: RoadType): SpeedLimit {
  return LIMITS[vehicle][roadType];
}

// For the ledger: where the limits in use come from, given the road types a plan actually has.
export function limitsProvenance(vehicle: VehicleClass, roadTypes: RoadType[]): Provenance {
  const kinds = new Set(roadTypes.map((r) => LIMITS[vehicle][r].provenance));
  return kinds.has("illustrative") ? "illustrative" : "standard";
}
