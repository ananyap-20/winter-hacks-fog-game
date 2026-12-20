// Rebuilds data/corridors/*.json from OpenStreetMap. Run: node data/corridors/build.mjs
// Needs the internet. The output is committed, so the game never calls these services.
//
//   route line   OSRM public demo server (router.project-osrm.org), which routes on OpenStreetMap data
//   road type    OpenStreetMap place nodes from the Overpass API (overpass-api.de):
//                near a city or town centre -> "town", near a village -> "village", otherwise "highway"
//
// Data (c) OpenStreetMap contributors, ODbL. See CREDITS.md.
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));

// Start and end are [lat, lon]. The ids must match the ids the backend uses.
const ROUTES = [
  { id: "delhi-karnal", name: "Delhi to Karnal (NH44)", from: [28.707, 77.17], to: [29.686, 76.99] },
  { id: "delhi-agra", name: "Delhi to Agra (Yamuna Expressway)", from: [28.707, 77.17], to: [27.1767, 78.0081] },
  { id: "ambala-ludhiana", name: "Ambala to Ludhiana (NH44)", from: [30.378, 76.776], to: [30.901, 75.857] },
  { id: "delhi-hisar", name: "Delhi to Hisar (NH9)", from: [28.683, 77.03], to: [29.1492, 75.7217] },
  { id: "delhi-dehradun", name: "Delhi to Dehradun (Delhi-Meerut Expressway, NH334)", from: [28.707, 77.17], to: [30.3165, 78.0322] },
  { id: "agra-lucknow", name: "Agra to Lucknow (Expressway)", from: [27.1767, 78.0081], to: [26.8467, 80.9462] },
  { id: "amritsar-jalandhar", name: "Amritsar to Jalandhar (GT Road, NH3)", from: [31.634, 74.8723], to: [31.326, 75.5762] },
  { id: "chandigarh-shimla", name: "Chandigarh to Shimla (NH5)", from: [30.7333, 76.7794], to: [31.1048, 77.1734] },
  { id: "pathankot-jammu", name: "Pathankot to Jammu (NH44)", from: [32.2643, 75.6421], to: [32.7266, 74.857] },
  { id: "bathinda-sirsa", name: "Bathinda to Sirsa (Malwa plains)", from: [30.211, 74.9455], to: [29.5349, 75.0288] },
];

// Rebuild only some: ONLY=delhi-hisar,agra-lucknow node data/corridors/build.mjs
const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : null;

const TOWN_RADIUS_KM = { city: 3.0, town: 1.5 }; // from the place's centre
const VILLAGE_RADIUS_KM = 0.5;
const SAMPLE_EVERY_KM = 0.25;
const MIN_STRETCH_KM = 1.0; // a shorter stretch is folded into the one before it

const R = 6371;
const rad = (d) => (d * Math.PI) / 180;
function haversineKm(a, b) {
  const dLat = rad(b[0] - a[0]);
  const dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const HEADERS = { "User-Agent": "winter-fog-game-corridor-build/1.0 (hackathon project)", Accept: "*/*" };

async function getJson(url, init = {}) {
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { ...init, headers: { ...HEADERS, ...init.headers } });
      if (res.ok) return await res.json();
    } catch {}
    await new Promise((r) => setTimeout(r, 4000));
  }
  throw new Error("failed: " + url.slice(0, 80));
}

// Overpass has several public mirrors. Try them in turn.
const OVERPASS = [
  "https://overpass-api.de/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
async function overpass(query) {
  for (const url of OVERPASS) {
    try {
      return await getJson(url, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "data=" + encodeURIComponent(query),
      });
    } catch {}
  }
  throw new Error("no Overpass mirror answered");
}

// The route as [lat, lon] points with the km travelled at each one.
async function route(from, to) {
  const url = `https://router.project-osrm.org/route/v1/driving/${from[1]},${from[0]};${to[1]},${to[0]}?overview=full&geometries=geojson`;
  const data = await getJson(url);
  const line = data.routes[0].geometry.coordinates.map(([lon, lat]) => [lat, lon]);
  const km = [0];
  for (let i = 1; i < line.length; i++) km.push(km[i - 1] + haversineKm(line[i - 1], line[i]));
  return { line, km };
}

// The point on the route at a given distance
function pointAt(r, d) {
  let i = 1;
  while (i < r.km.length - 1 && r.km[i] < d) i++;
  const span = r.km[i] - r.km[i - 1] || 1;
  const t = Math.min(1, Math.max(0, (d - r.km[i - 1]) / span));
  const a = r.line[i - 1];
  const b = r.line[i];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

async function places(r) {
  // A thinned line (about every 3 km) keeps the Overpass query short
  const pts = [];
  for (let d = 0; d < r.km.at(-1); d += 3) pts.push(pointAt(r, d));
  pts.push(r.line.at(-1));
  const flat = pts.map((p) => `${p[0].toFixed(4)},${p[1].toFixed(4)}`).join(",");
  const q = `[out:json][timeout:60];(node["place"~"^(city|town)$"](around:5000,${flat});node["place"="village"](around:1500,${flat}););out;`;
  const data = await overpass(q);
  return data.elements.map((e) => ({ kind: e.tags.place, name: e.tags["name:en"] ?? e.tags.name ?? "", at: [e.lat, e.lon] }));
}

function typeAt(p, ps) {
  let kind = "highway";
  for (const pl of ps) {
    const d = haversineKm(p, pl.at);
    if (pl.kind === "village" && d <= VILLAGE_RADIUS_KM && kind === "highway") kind = "village";
    if (pl.kind !== "village" && d <= TOWN_RADIUS_KM[pl.kind]) kind = "town";
  }
  return kind;
}

function stretches(r, ps) {
  const total = r.km.at(-1);
  const runs = []; // { startKm, endKm, roadType }
  for (let d = 0; d < total; d += SAMPLE_EVERY_KM) {
    const end = Math.min(total, d + SAMPLE_EVERY_KM);
    const t = typeAt(pointAt(r, (d + end) / 2), ps);
    const last = runs.at(-1);
    if (last && last.roadType === t) last.endKm = end;
    else runs.push({ startKm: d, endKm: end, roadType: t });
  }
  // Fold short runs into the one before, then join neighbours of the same type
  const kept = [];
  for (const run of runs) {
    const last = kept.at(-1);
    if (last && (run.endKm - run.startKm < MIN_STRETCH_KM || last.roadType === run.roadType)) last.endKm = run.endKm;
    else kept.push({ ...run });
  }
  if (kept.length > 1 && kept[0].endKm - kept[0].startKm < MIN_STRETCH_KM) {
    kept[1].startKm = 0;
    kept.shift();
  }
  const merged = [];
  for (const k of kept) {
    const last = merged.at(-1);
    if (last && last.roadType === k.roadType) last.endKm = k.endKm;
    else merged.push(k);
  }
  const round = (n) => Math.round(n * 10) / 10;
  const ll = (p) => [Math.round(p[0] * 1e4) / 1e4, Math.round(p[1] * 1e4) / 1e4];
  return merged.map((s, i) => ({
    startKm: i === 0 ? 0 : round(s.startKm),
    endKm: i === merged.length - 1 ? round(total) : round(s.endKm),
    roadType: s.roadType,
    start: ll(pointAt(r, s.startKm)),
    end: ll(pointAt(r, s.endKm)),
  }));
}

// The cities and towns the route passes through, with the km at which it passes closest.
function namedPlaces(r, ps) {
  const found = [];
  for (const pl of ps) {
    if (pl.kind === "village" || !pl.name || !/^[\x20-\x7e]+$/.test(pl.name)) continue; // English names only
    let best = { d: Infinity, km: 0 };
    for (let km = 0; km <= r.km.at(-1); km += SAMPLE_EVERY_KM) {
      const d = haversineKm(pointAt(r, km), pl.at);
      if (d < best.d) best = { d, km };
    }
    if (best.d <= 3) found.push({ name: pl.name, km: Math.round(best.km * 10) / 10 });
  }
  found.sort((a, b) => a.km - b.km);
  return found.filter((p, i) => found.findIndex((q) => q.name === p.name) === i);
}

for (const def of ROUTES) {
  if (ONLY && !ONLY.includes(def.id)) continue;
  console.log("building", def.id);
  const r = await route(def.from, def.to);
  const ps = await places(r);
  const list = stretches(r, ps);
  // Make the stretches meet exactly (rounding can leave 0.1 km gaps)
  for (let i = 1; i < list.length; i++) list[i].startKm = list[i - 1].endKm;
  const corridor = {
    id: def.id,
    name: def.name,
    lengthKm: Math.round(r.km.at(-1) * 10) / 10,
    source: "OpenStreetMap contributors (route from OSRM, road types from OSM place nodes)",
    places: namedPlaces(r, ps),
    stretches: list,
  };
  await writeFile(join(HERE, `${def.id}.json`), JSON.stringify(corridor, null, 2) + "\n");
  const byType = {};
  for (const s of list) byType[s.roadType] = (byType[s.roadType] ?? 0) + (s.endKm - s.startKm);
  console.log("  ", corridor.lengthKm, "km,", list.length, "stretches", byType, ps.length, "places");
}
