# Ananya's part: status

Backend and deployment, as proposed in `DUTIES.md` (the team hasn't confirmed the split yet, so `TEAM.md` still says "not decided").
Last updated 19 Dec 2026. The backend is deployed (see "Deployed" below). No keys and no `.env` anywhere in the repo.

## Deployed

- **Stack:** `fog-dev`
- **Region:** `ap-south-1`
- **ApiUrl:** `https://8nux68vnrb.execute-api.ap-south-1.amazonaws.com` (no trailing slash, this is the value for `VITE_API_URL`)
- **Date:** 19 Dec 2026
- **Checked by hand the same day:** `GET /corridors`, `POST /plan`, `POST /run`, `GET /stats`, `POST /debrief`, a bad-input `POST /run` (400) and a CORS preflight from `http://localhost:5173`.
- `AllowedOrigins` is still the default (`http://localhost:5173`). It needs the Amplify address added once there is one.
- The counters hold one run from that check, so `/stats` currently says "1 run".

### Run the game against the live API (for Aryan, and anyone else)

You don't need AWS access. The API is public and only needs the address. In PowerShell, from the repo root:

```powershell
$env:VITE_API_URL = "https://8nux68vnrb.execute-api.ap-south-1.amazonaws.com"
npm run dev
```

That variable only lasts for that PowerShell window. Or put `VITE_API_URL=...` in a `.env.local` file in the repo root (gitignored). Use `http://localhost:5173` for the dev server, since the API only allows that origin for now. Without the variable, `src/api/` doesn't call anything and uses its baked Delhi to Karnal snapshot, so the game still works. Nothing in the game calls `src/api/` yet: it's ready to be used from `src/main.ts` or a scene.

## What's built

The API is live and was checked by hand (see "Deployed"). `cd backend && npm run check` runs the typecheck and 90 tests (Node's built-in test runner, no AWS needed).

| Piece | Where | What it does |
|---|---|---|
| Six Lambdas | `backend/src/handlers/` | `GET /corridors`, `POST /plan`, `POST /run`, `POST /debrief`, `GET /stats`, and a forecast refresh every 3 hours |
| Validation | `backend/src/validate.ts` | Hand-written. Unknown corridors, extra fields (also inside `beam`), bodies over 16 KB, guess/actual outside 1 to 500 m, speeds outside 0 to 200 km/h, visibility outside 1 to 50 000 m, `phoneGlances` not a whole number 0 to 100, more than 600 speed samples |
| Errors and CORS | `backend/src/http.ts` | Every response, errors included, has CORS headers. Errors are `{"error":"bad_request","message":"..."}`. No stack traces, no internal details |
| Storage | `backend/src/storage.ts`, `dynamo.ts` | One interface, an in-memory version (tests) and a DynamoDB version. Counters use one `UpdateItem` with `ADD`, so two runs at once can't lose a count |
| Open-Meteo | `backend/src/forecast.ts` | One call for the 6 Delhi to Karnal points, hourly `visibility`, `timeformat=unixtime`. Cached 3 hours. If the fetch fails, the old copy is served (`open-meteo-stale`). If there is no copy, illustrative numbers (`illustrative`) |
| Stats | `backend/src/stats.ts` | Run count, average guess error, share of guesses that were too short, first drive vs second drive. `null` with no data. With one run it says "1 run" and gives no average |
| Debrief | `backend/src/debrief.ts` | Template text only. No AI, no Bedrock. Says what happened. Makes no claim about accidents |
| SAM template | `backend/template.yaml` | See "Infrastructure" below. `sam validate --lint` passes and `sam build` succeeds (esbuild, Node 22, arm64) |
| API client | `src/api/` | Reads `VITE_API_URL`. 4 s timeout, one retry, then a baked Delhi to Karnal snapshot. Returns `{ data, offline, reason? }` so the game can tell |
| Guess vs actual | `src/stats/` | `compareGuess(summary)` (pure) and `showRunResult(div, run)` (toast-style text). Exported, **not wired into `src/main.ts`** |
| Amplify build | `amplify.yml` | Node 22, `npm ci`, `npm run build`, publish `dist`. Prepared, not connected |
| Credits | `CREDITS.md` | Open-Meteo row (CC BY 4.0) |
| AWS notes | `docs/aws-setup.md` | Account decisions, my login steps, the deploy and redeploy steps, cost notes |

### Infrastructure (in `backend/template.yaml`, ap-south-1)

- HTTP API, throttled to 10 requests a second with bursts of 20. CORS from the `AllowedOrigins` parameter, default `http://localhost:5173`.
- Lambdas: Node 22, arm64, 128 MB, 10 s timeout. One IAM role each, limited to its own tables and actions:
  - `/corridors` and `/debrief`: no tables
  - `/plan`: forecast table, `GetItem` and `PutItem`
  - `/run`: runs table `PutItem`, counters table `UpdateItem`
  - `/stats`: counters table `GetItem`
  - refresh: forecast table `PutItem`
- DynamoDB: provisioned, 5 read and 5 write units per table (15 and 15 of the free 25 and 25). Forecast rows expire after 3 hours, run rows after 30 days (TTL).
- Logs kept 7 days. EventBridge schedule `rate(3 hours)` for the refresh.

## What's a stand-in

These are temporary and marked as such at the top of each file. They get deleted when Ishaan's parts land.

| Stand-in | Replace with | Notes |
|---|---|---|
| `backend/types.ts` | `shared/types.ts` | `RunSummary` is now Ishaan's shared one (plus `drive` and `fogLampSeconds`). Still stand-ins: the `Corridor` and `Plan` types, which differ from the shared ones (a shared corridor has stretches and places, not points), so they go with `backend/corridors.ts` and `backend/plan.ts` below. The API-only types (`PlanResponse`, `Stats`...) stay here because `shared/types.ts` has none |
| `backend/plan.ts` | `shared/stopping.ts`, `shared/plan.ts` | Same maths as `src/drive/mockPlan.ts`: 1.5 s reaction, 7 m/s² braking, `gapM` measured at 80 km/h. A test checks it reproduces the mock plan's numbers. Extra on my side: safe speed is rounded down and capped at 120 km/h, and the ETAs assume the driver goes at the safe speed (between 20 and 80 km/h) |
| `backend/corridors.ts` | `data/corridors/` | One route, Delhi to Karnal, 6 towns with **approximate** NH44 coordinates. Only good for asking Open-Meteo about the weather near each town. Not for navigation |
| Illustrative visibilities | the real forecast | Only used when there is no forecast at all. Same shape as the mock plan: thin near Panipat, then lifting. Always labelled `illustrative` or `snapshot` |
| `/debrief` templates | Ishaan's `coach/` | The response has a `source` field (`template`) so the game can tell them apart later |

`backend/types.ts` stays until the corridor and plan swap is done.

## Data shapes

All JSON. Times are ISO 8601. Plans use Indian time (`+05:30`).

**`GET /corridors`** returns `{ "corridors": [ { "id": "delhi-karnal", "name": "Delhi to Karnal (NH44)", "lengthKm": 125, "points": [ { "name": "Sonipat", "km": 44, "lat": 28.994, "lon": 77.019, "roadType": "town" } ] } ] }`

**`POST /plan`** takes `{ "corridor": "delhi-karnal", "departISO": "2026-12-19T23:10:00+05:30" }` (`departISO` is optional, defaults to now, and needs a time zone). Returns the `Plan` from `src/drive/plan.ts` plus where the numbers came from:

```json
{
  "corridor": "delhi-karnal",
  "source": "open-meteo",
  "forecastFetchedAtISO": "2026-12-19T12:00:00.000Z",
  "segments": [
    { "km": 0, "etaISO": "2026-12-19T23:10:00+05:30", "visibilityM": 120, "safeSpeedKmh": 114, "gapM": -51, "roadType": "town" }
  ]
}
```

`source` is `open-meteo` (fetched in the last 3 hours), `open-meteo-stale` (the fetch failed, older copy), `illustrative` (no forecast at all, made-up numbers) or `snapshot` (set by the browser client when the API can't be reached). Anything not `open-meteo` should be shown to the player as "not a real forecast". The forecast only reaches a couple of days ahead. A departure past that gets `illustrative`.

**`POST /run`** takes a `RunSummary` and returns `201 { "ok": true }`. The shape is Ishaan's `RunSummary` from `shared/types.ts`, plus `drive` and `fogLampSeconds`:

```json
{
  "corridor": "delhi-karnal",
  "vehicle": "car",
  "roadCondition": "dry",
  "guessM": 40,
  "actualStopM": 62,
  "measuredReactionTimeS": null,
  "speedSamples": [{ "t": 0, "kmh": 0 }, { "t": 5, "kmh": 40 }, { "t": 10, "kmh": 62 }],
  "beamSeconds": { "low": 80, "high": 12 },
  "phoneGlances": 2,
  "brakeEvent": { "km": 56.3, "speedKmh": 62, "visibilityM": 45, "stoppedInTime": false, "marginM": -17.5 },
  "drive": "first",
  "fogLampSeconds": 30
}
```

No names, ids or IP addresses, and any field not listed here is refused with a 400. The server adds a random id and a 30-day expiry to the stored copy. `drive` is `"first"` or `"second"`. `guessM`, `actualStopM`, `measuredReactionTimeS` and `brakeEvent` can be `null`. A run with no guess or no stop is stored but not counted in `/stats`, because the stats are about how good the guesses were. The old shape (`v`, `guessStopM`, `beam`, `speedSamplesKmh` and so on) is no longer accepted.

**`POST /debrief`** takes the same `RunSummary` and returns `{ "source": "template", "lines": ["You guessed 40 m. It took 62 m. That was 22 m short.", "..."] }`.

**`GET /stats`** returns `{ "stats": null }` with no data. With one run: `{ "stats": { "runs": 1, "label": "1 run", "avgGuessErrorM": null, "shareTooShort": null, "byDrive": {...} } }`. With two or more:

```json
{ "stats": { "runs": 4, "label": null, "avgGuessErrorM": 17.5, "shareTooShort": 0.75,
  "byDrive": { "first": { "runs": 2, "avgGuessErrorM": 31 }, "second": { "runs": 2, "avgGuessErrorM": 4 } } } }
```

"Too short" means the guess was less than the real stopping distance.

**Errors** are `{ "error": "bad_request", "message": "..." }` with status 400 (bad input), 405 (wrong method), 413 (`payload_too_large`) or 500 (`internal`).

**In the game**, `src/api/` returns `{ data, offline, reason? }`. When `offline` is true, `data` is the baked snapshot (`source: "snapshot"`), a `/run` that couldn't be sent comes back as `{ ok: false }`, and `/stats` is `{ stats: null }`.

## Open questions

For the team:

1. **Which speed is `gapM` measured at?** I used 80 km/h like Aryan's mock. `DUTIES.md` proposes "the planned cruising speed", which would make `gapM` change per segment.
2. **Who sends `POST /run`, and when?** Aryan's sim should send it at the end of a drive. The guess comes from Ishaan's before-drive guess screen, so someone has to carry it into the sim. `showRunResult` is ready to be called from the crash screen or the end card, but it isn't wired in.
3. **`RunSummary` is my guess at the contract.** Aryan emits it, Ishaan's coach reads it. Check the field names and the "what is `actualStopM`" definition (distance from the moment the player brakes, or from the hazard appearing?).
4. **What does `/plan` need as input?** It takes a corridor and a departure only. Ishaan's planner will want a vehicle, a reaction time and a road condition too. I haven't added them. They'd go in the request and in `validate.ts`.
5. **Open-Meteo credit in the game.** CC BY 4.0 needs "Weather data by Open-Meteo.com" visible wherever forecast numbers are shown. That text belongs in Ishaan's trip card. Open-Meteo's free API is for non-commercial use, which fits a hackathon.
6. **One stats row for everyone.** `/stats` is global, not per corridor. Fine with one corridor.
7. **Nothing reads the runs table yet.** Only the counters feed `/stats`. The runs table is there for the writeup and for later analysis, and it deletes itself after 30 days.

## What's next

What I need from the others:

- **Aryan:** agree the `RunSummary` shape and send it from the sim at the end of a drive. Let AWS Amplify read the GitHub repo (it's in his account), so it can build `main`. Show "Weather data by Open-Meteo.com" wherever forecast numbers appear. Set `VITE_API_URL` when building.
- **Ishaan:** swap `backend/types.ts` and `backend/plan.ts` for `shared/types.ts` and `src/plan/` when they exist. Put the Open-Meteo credit on the trip card.

What I do:

- Connect Amplify once the repo is readable, then add its address to `AllowedOrigins` (a redeploy with `--parameter-overrides`) and set `VITE_API_URL` in Amplify.
- MFA on the root account and on my `ananya` user. Look at the Billing page and confirm it shows $0.
- The architecture diagram and submission writeup from `DUTIES.md`.
- Not tested against the real Amplify build. DynamoDB is now tested for real through the deployed API (a run was stored and counted), but only by hand, one request at a time.
