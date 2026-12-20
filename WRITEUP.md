# Writeup (draft)

Draft for the submission form. Fill the `[ ]` blanks, cut what doesn't fit the form's limits.
Every number below was checked against the repo or a cited source. Nothing here claims the game reduces accidents.

## One line

A fog-driving game for north India's winter highways, with a pre-trip planner that turns tonight's real visibility forecast into one question: could you stop inside the distance you can see?

## The problem

Every winter, dense fog sits on the highways of north India for weeks, and people still have to drive home through it at night. In the ministry's *Road Accidents in India 2022* report, 34,262 crashes happened in foggy or misty weather, and 14,583 people died in them. People know fog is dangerous. What they don't have is a feel for it: how little 20 metres of visibility is at 60 km/h, and how long a car takes to stop.

## What we built

Two parts, one link apart.

**1. The planner (the front page).** You pick a road (Delhi to Karnal, Delhi to Agra, Ambala to Ludhiana), a vehicle, the road surface and your reaction time. We take the hourly visibility forecast for points along that road and turn it into a stopping-distance check for each stretch, using the Indian Roads Congress method (IRC 66): reaction distance plus braking distance. You are asked to guess your own stopping distance first, then shown the calculated one. It finds the best time to leave, shows a trip card with what the plan assumes and how far to trust it, and can write the message you'd send home before the trip.

**2. The simulation (behind a button).** A short first-person drive on that road at night, in a low-poly PS1 style. It is one road and one task at a time:
slow down for what you can see, low beam, fog lamps, demister, keep your distance, brake for a truck, hazard lights, a fog patch, a pile-up to stop well back from, buffaloes crossing, an unlit tractor you follow without overtaking, nodding off at the wheel and a rest at a dhaba, and a motorbike coming the wrong way down your lane. When you get one wrong you crash, the tape rewinds to just before that task, and you try again. After a crash you see the last seven seconds from behind the car, and after the braking-truck crash a ghost replay shows what cars at 60, 80 and 100 km/h would have done from the same spot. It ends warm: the fog thins and you drive on towards the lights of a village.

The briefing before the drive shows tonight's real forecast for the road, so the fog you are about to drive through is tied to real conditions.

## How it fits the theme

The theme is making winter easier for someone. For the many people who must drive through fog in winter, the planner makes the decision easier before they leave (when to go, how fast is too fast for the visibility), and the simulation lets them feel what that means without being on the road. It is awareness, not a promise: nothing in it claims to make fog driving safe.

## Built on AWS

The backend runs in `ap-south-1` (Mumbai), deployed with AWS SAM:
- **Amazon API Gateway (HTTP API)** in front of the endpoints `/corridors`, `/plan`, `/run`, `/debrief` and `/stats`
- **AWS Lambda**, seven functions: the endpoints above and `/coach`, plus one on a schedule (`rate(3 hours)`) that refreshes the visibility forecast from Open-Meteo
- **Amazon DynamoDB**, three tables: the cached forecast, the finished runs, and the run counters. Counters use atomic updates so two players finishing at once can't lose a count
- **Amazon CloudWatch Logs** for each function
- **AWS Amplify Hosting** serves the site: [AMPLIFY URL]

What the player sees come from AWS: the forecast line in the briefing and the planner's visibility numbers (fetched and cached by the scheduled Lambda), and each finished run is sent to the `/run` endpoint, which validates it and updates counters. If the API is down the game still works: the client times out after 4 seconds, retries once, and then says it is showing a typical night instead of tonight's forecast, never presenting offline numbers as live.

**Amazon Bedrock** is used in one place: the `/coach` Lambda asks a Claude model to explain your last drive in plain words. The coach is built to be safe: it can only call tools that run the stopping-distance calculation, every number in its answer is checked against those results, anything about accidents or blame is rejected, and on any failure the player sees a fixed template debrief instead. [CHECK BEFORE SUBMITTING: confirm /coach really reaches Bedrock on the deployed stack. If the account can't call the model, the template is what players see, and this paragraph should say so.]

## How we built it

Vite, TypeScript and Three.js, all in the browser. The fog is a custom shader, rendered at low resolution on purpose. Every sound, from the engine to the passing traffic to the night ambience, is generated in code, so no audio files are used. The stopping distances come from one shared module so the planner and the simulation can't disagree. The three of us split it: the simulation, the planning and AI work, and the backend and deployment.

## Credits and data

- Three.js and Vite (MIT)
- Route lines and town positions: OpenStreetMap contributors (ODbL), drawn with the OSRM demo server and read through the Overpass API
- Visibility forecast: Weather data by Open-Meteo.com (CC BY 4.0)
- Stopping-distance method: Indian Roads Congress, IRC 66-1976 (constants only)
- Speed limits for cars: Ministry of Road Transport and Highways, 2018 notification
- Crash figures: Ministry of Road Transport and Highways, *Road Accidents in India 2022*. The fog crash count is from the ministry's press release of 11 Dec 2024. The fog death count (14,583) as reported by the Times of India from the same data. The speeding (71.2% of deaths) and wrong-side driving (5.4%) shares are as reported by Business Standard and others from the same report
- Full list in `CREDITS.md`

## AI coding tools used

Claude Code (Anthropic), by all three of us, for most of the code. Every figure, source and design decision was checked by a person.

## Limits, honestly

- It is built for a laptop with a keyboard and a mouse. On a phone, the planner works and the simulation shows a short note asking for a laptop.
- The simulation is one guided drive on one road, not a driving simulator. The traffic and the crashes are faked, with no physics.
- The stopping distances use IRC 66's standard figures and a default 2.5 second reaction time, and say so on screen. They are a teaching tool, not a safety guarantee.
- The forecast is a forecast: Open-Meteo's visibility for six points along a road, not a measurement of the stretch you are on.
- The run counters hold few runs, since few people have played so far.

## Links

- Play it: [AMPLIFY URL]
- Code: https://github.com/Aryan-2656/winter-hacks-fog-game
- Demo video: [YOUTUBE URL]
