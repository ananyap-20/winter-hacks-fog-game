// The fidelity ledger: for each thing the plan assumes, how far to trust it.
// Never drop this from the screen: it is what makes the numbers honest.
import { limitsProvenance } from "../../shared/limits";
import { assumptions } from "../../shared/stopping";
import type { Assumption, Plan, Provenance } from "../../shared/types";
import type { ForecastVia } from "./forecast";
import { WORDS } from "./words";

export function buildLedger(plan: Plan, via: ForecastVia): Assumption[] {
  const L = WORDS.ledger;
  const rows: Assumption[] = [
    ...assumptions({ reactionTimeS: plan.reactionTimeS, condition: plan.roadCondition, vehicle: plan.vehicle }),
  ];
  const roadTypes = [...new Set(plan.segments.map((s) => s.roadType))];
  rows.push({
    id: "limits",
    text: `${L.limits} ${plan.vehicle === "car" ? L.limitsCar : L.limitsOther}`,
    provenance: limitsProvenance(plan.vehicle, roadTypes),
  });
  rows.push(
    via === "illustrative"
      ? { id: "forecast", text: L.forecastMade, provenance: "illustrative" }
      : { id: "forecast", text: L.forecastData, provenance: "data" },
  );
  rows.push(
    { id: "route", text: L.routeData, provenance: "data" },
    { id: "road-types", text: L.roadTypes, provenance: "illustrative" },
    { id: "gap", text: L.gap, provenance: "illustrative" },
    { id: "foggiest", text: L.foggiest, provenance: "illustrative" },
    { id: "arrival", text: L.arrival, provenance: "illustrative" },
  );
  return rows;
}

export function countByProvenance(rows: Assumption[]): Record<Provenance, number> {
  const out: Record<Provenance, number> = { standard: 0, data: 0, player: 0, illustrative: 0 };
  for (const r of rows) out[r.provenance]++;
  return out;
}
