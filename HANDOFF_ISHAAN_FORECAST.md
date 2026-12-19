# Handoff to Ishaan: tonight's real fog forecast in the briefing

Written by Aryan's Claude on 19 Dec 2026, for Ishaan and his Claude. Aryan has handed this task to Ishaan.
Read `CLAUDE.md` and `TEAM.md` first, as always. This file says what to build and why.

## Why

The submission's demo video has to show AWS being used, and right now nothing on screen shows it. Ananya's
backend is live (Lambda + API Gateway + DynamoDB in ap-south-1, see `docs/ananya-status.md`), but the game
only posts runs to it (`src/drive/runLog.ts`) and never shows anything that comes back.

The player counters (`GET /stats`) only fill up once real people play, so they can't carry the demo. The
forecast can: Ananya's backend already fetches hourly visibility forecasts for six points on Delhi to Karnal
from Open-Meteo every 3 hours. Showing tonight's real forecast for that road in the briefing works on the
very first play, it's real data, and it ties the game to the hackathon theme ("make winter easier for
someone"): the drive starts from tonight's actual conditions on NH-44. It's also the team's direction in
`TEAM.md` (a forecast turned into a stopping-distance check, with the sim as its explanation).

## What to build

1. **A small function in `src/plan/`** (your folder) that gets tonight's forecast for the corridor, e.g.
   `src/plan/tonight.ts`:

   ```ts
   export interface Tonight {
     live: boolean;            // true only when the numbers are a real forecast (source "open-meteo" or "open-meteo-stale")
     worst: { place: string; visibilityM: number; km: number }; // the foggiest point on the way
     points: { place: string; visibilityM: number; km: number }[]; // a few points along the road, in order
     fetchedAtISO: string | null;
   }
   export async function getTonight(): Promise<Tonight>
   ```

   Use Ananya's client: `api.postPlan({ corridor: "delhi-karnal" })` from `src/api/`. Its result has
   `offline` (true when it fell back to the baked snapshot) and the plan has `source`
   (`open-meteo` | `open-meteo-stale` | `illustrative` | `snapshot`, see `backend/types.ts`). Place names come
   from `api.getCorridors()` (corridor points have `name` and `km`; plan segments have `km`). The client
   already times out after 4 s, retries once, and falls back to the snapshot, so it never throws.

2. **Show it in the briefing.** The briefing is the black screen after "start driving": three lines that
   fade in one at a time, then the button to drive. Its words are `MENU.briefing` in `src/story/menu.ts`; the
   code is `startBriefing()` in `src/ui/menu.ts`. These are Aryan's files, and **Aryan is fine with you
   editing those two for this.** Something like:

   > Delhi to Karnal, on NH-44.
   > Forecast tonight: visibility 150 m near Panipat, 80 m near Karnal.
   > Saturday, 11:10 at night.

   - Start the fetch early (when the page loads, or when the title screen shows) so it's ready by the time
     the briefing runs. Never make the player wait: if it isn't back in time, use the fallback line.
   - **Keep the words in `src/story/menu.ts`** as plain data (templates with blanks for the numbers), not
     inside the code. That's a rule in `CLAUDE.md`.
   - **Be honest about where the numbers came from.** When `live` is false, don't present them as tonight's.
     Say something like "A typical December night: visibility under 60 metres." instead.
   - **On a clear night** the forecast might say 10 km. Then say so, e.g. "Clear tonight. This is what a
     foggy night on this road looks like." The game is still about fog.
   - A small source line is good, like the about screen has: "forecast: Open-Meteo, via our AWS backend".
   - Same look as the rest of the menu: small monospace, light grey `#cfd3d6`, no cards or emoji.

## What NOT to change

- **The fog during the guided drive stays as it is.** The guided drive deliberately gives every player the
  same 60 m of low-beam fog (`CONFIG.guide.visibility` in `src/drive/config.ts`, read by the `visibility`
  getter in `src/drive/guide.ts`). Every task is tuned around it: the safe speed, where the pile-up,
  buffaloes, tractor and wrong-way motorbike appear. Feeding a live forecast into it would make tasks
  unwinnable or trivial on some nights. So the forecast is shown, not driven.
- The trip plan in `src/scenes/fog/index.ts` (`MOCK_PLAN`, swapped in "once the planner exists") only sets
  the fog when the guide isn't active, which is never on the current drive. Swapping in the real plan
  there is fine and harmless, but it won't change what players see today.
- Don't touch anything else in `src/drive/`, `src/scenes/`, `src/ui/` or `src/story/` beyond the briefing.
  If something else there needs changing, send Aryan a message.
- No new libraries. No keys: the API is public and its address comes from `VITE_API_URL`.

## How to test

- Live API: put `VITE_API_URL=https://8nux68vnrb.execute-api.ap-south-1.amazonaws.com` in `.env.local`
  (gitignored; never commit it), then `npm run dev` and open `http://localhost:5173` (the API only allows
  that origin for now; Ananya has to add the Amplify address too).
- Offline: remove the variable. The briefing must show the fallback line, and nothing should hang or error.
- Slow: throttle the network in devtools. The briefing must not wait for the fetch.
- Start flow: about screen, then title, then "start driving", then the briefing, then "start the drive".
- `npm run build` must pass before you push.

## Separately (not yours, just so you know)

- Aryan may build a run summary after the ending that shows the player counter from `GET /stats`. The
  current counters are about guesses of stopping distance, which the guided drive doesn't ask for, so
  Ananya would need to add counters that fit it (drives finished, tries per task). Aryan will ask her.
