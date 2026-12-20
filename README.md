# Fogbound: a winter fog planner and driving simulation

Built for the WeMakeDevs x AWS Builder Center Winter Hacks (17 to 20 Dec 2026).

Every winter, dense fog sits on the highways of north India for weeks, and people still have to drive home through it at night. This project has two parts:

- **The planner** (the front page). Pick a road, a vehicle, the road surface and your reaction time. It takes the hourly visibility forecast for points along that road and asks one question for each stretch: at the speed limit, could you stop inside the distance you can see? You guess your own stopping distance first, then see the calculated one (reaction distance plus braking distance, from the Indian Roads Congress method, IRC 66). It suggests a better time to leave, lists what the plan assumes and how far to trust it, and writes the message you'd send home.
- **The simulation** (behind the "go to the simulation" button). A short first-person night drive in fog, in a low-poly PS1 style. One task at a time: slow down, low beam, fog lamps, demister, keep your distance, brake for a truck, a pile-up, buffaloes crossing, an unlit tractor you don't overtake, nodding off and a rest at a dhaba, a motorbike coming the wrong way. Get one wrong and you crash, the tape rewinds to just before it, and you try again. After a crash you see a replay, and after the truck a ghost replay of what 60, 80 and 100 km/h would have done. It ends with the fog thinning towards the lights of a village. Back on the planner, "Your last drive" explains what happened, in plain words.

The briefing before the drive shows tonight's real visibility forecast for the Delhi to Karnal road.

It is built for a laptop with a keyboard, a mouse and headphones. On a phone the planner works and the simulation asks for a laptop.

**Play it:** [AMPLIFY URL] · **Demo video:** [YOUTUBE URL]

## Controls (simulation)

`W` speed up · `S` brake · `L` low / high beam · `F` fog lamps · `H` hazard lights · `C` demister · `A` / `D` change lane · mouse to look · `Esc` pause

## Built on AWS

Region `ap-south-1` (Mumbai), deployed with AWS SAM (`backend/template.yaml`):

- **Amazon API Gateway** (HTTP API): `/corridors`, `/plan`, `/run`, `/debrief`, `/stats`, `/coach`
- **AWS Lambda**: one function per endpoint, plus one on a 3-hour schedule that refreshes the visibility forecast from Open-Meteo
- **Amazon DynamoDB**: the cached forecast, finished runs, and run counters
- **Amazon Bedrock**: `/coach` asks a Claude model to explain your last drive. It may only call tools that run the stopping-distance maths, every number it writes is checked against them, and on any failure a fixed template is shown instead
- **AWS Amplify Hosting** serves the site

The game never depends on the API: every call times out after 4 seconds, and the game says so instead of pretending offline numbers are live.

## Run it locally

```
npm install
npm run dev        # http://localhost:5173 (planner), /sim.html (simulation)
npm run build      # typecheck and build
npx vitest run     # tests
```

To use the live API, put `VITE_API_URL=<the API address>` in a `.env.local` file (it is gitignored). Without it, everything still works from baked data.

## How it's made

Vite, TypeScript and Three.js in the browser. The fog is a custom shader, rendered at low resolution on purpose. Every sound (engine, traffic, wind, the crash) is generated in code. The planner and the simulation share one stopping-distance module (`shared/stopping.ts`), so they can't disagree.

| Folder | What |
|---|---|
| `src/drive/`, `src/scenes/`, `src/ui/`, `src/audio/`, `src/story/` | The simulation |
| `src/plan/`, `shared/`, `data/corridors/`, `coach/` | The planner, the shared maths, the routes and the coach |
| `backend/`, `src/api/`, `src/stats/` | The AWS backend and its client |

## Honest limits

- It is awareness, not a promise. Nothing here makes fog driving safe, and it makes no claim to reduce accidents.
- The traffic and the crashes are faked, with no physics. It is one guided drive, not a driving simulator.
- Stopping distances use IRC 66's standard figures and a default 2.5 s reaction time, and say so on screen.
- The forecast is Open-Meteo's visibility for points along the road, not a measurement of the stretch you are on.

## Credits

Full list in [`CREDITS.md`](CREDITS.md). Route data © OpenStreetMap contributors (ODbL). Weather data by Open-Meteo.com (CC BY 4.0). Crash figures from the Ministry of Road Transport and Highways, *Road Accidents in India 2022*.

**AI coding tools:** Claude Code (Anthropic), used by all three of us.

Made by Aryan, Ishaan and Ananya.
