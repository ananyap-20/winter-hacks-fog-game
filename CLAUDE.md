# CLAUDE.md

Read all of this before doing anything in this repo.

## First: who are you working for?

Three people are building this game, each with their own Claude Code: **Aryan, Ishaan and Ananya**. You're working for one of them, and you work on that person's part only.

Who they are is saved in `CLAUDE.local.md`, in the root of this project. It's gitignored, so every laptop has its own.

**If `CLAUDE.local.md` doesn't exist, this is your first time with this person.** As soon as they ask you to read this file, or ask you for anything at all:

1. **Ask them their name.** That's your whole first reply. Don't summarise this file or start any work before they answer.
2. Look up their assigned work in `TEAM.md`.
3. Create `CLAUDE.local.md` with both, like this:
   ```
   Name: Ishaan
   Assigned work: not decided yet
   ```
4. Tell them what their work is, or that it hasn't been decided yet.

**If `CLAUDE.local.md` exists, don't ask again.** At the start of every session:

1. Run `git pull`, then read `TEAM.md`.
2. Compare their work there with what `CLAUDE.local.md` says.
3. If it's different, tell them what changed before doing anything else, and update `CLAUDE.local.md`.

`TEAM.md` is the source of truth for who does what. Assigned work will change, so never go by what you remember from an earlier session. If `TEAM.md` and `CLAUDE.local.md` disagree, `TEAM.md` wins.

If your person tells you the team has decided or changed who does what, update `TEAM.md` and remind them to push it, or the others won't see it.

If they say they're new to game dev, explain things simply and handle the technical parts yourself.

## The game

A short first-person game in the browser about driving in north Indian winter fog. It teaches road safety. The style is Fears to Fathom, but it's not horror.

The game starts on a guided drive: one road, one task at a time. When you get one wrong, you crash and the tape rewinds to just before that task: *"Back to just before that. Try it again."* It ends warm. (Setting `GUIDE.guidedFromTry` to 2 brings back an unguided first drive.)

Controls: `W` speed up, `S` brake, `L` low/high beam, `F` fog lamps, `H` hazard lights, `C` demister, `A`/`D` change lane, `P` phone (not built), `E` interact (not built), mouse to look. The car stays in its lane by itself until you change lane.

## What exists right now

- **Built:**
  - The planner is the front page (`index.html`, Ishaan's `src/plan/`), with a "go to the simulation" button. The sim is `sim.html` (`src/main.ts`). The planner hands the sim its plan and stopping-distance guess through `sessionStorage` (`fog.plan.v1`), and the sim hands back the finished run (`fog.lastRun.v1`, written in `src/drive/runLog.ts`) for the planner's "Your last drive". On a phone (touch only) the sim shows "This one needs a laptop." with a link back to the planner.
  - Start menu and pause screen (`src/ui/`, words in `src/story/menu.ts`).
  - The scene system (`src/scenes/`), with one fog driving scene so far.
  - A road that bends and climbs (done in the shader, `src/drive/bend.ts`: the game logic still treats it as straight), a roadside that changes in stretches (tree tunnels, dry grass, open fields with crop rows, a mix; `src/drive/roadside.ts`, tuning in `CONFIG.roadside`), crooked wooden poles with sagging wires down the right side (`src/drive/wires.ts`), white posts and milestones, and one stretch of potholes (`src/drive/damage.ts`), put just ahead of the braking truck so you see it crawl through first. Each wheel jolts on its own; trucks and oncoming cars slow down and bounce through it.
  - The car's body dips when you brake hard and drops into potholes with a thump.
  - Working mirrors: the rear-view and both door mirrors show the road behind, fogged, low-res and flipped (`src/drive/mirrors.ts`). The car that stops behind you flashes its high beam as it closes in.
  - Endless road, plan-driven fog, low and high beam, driving and braking, steering between lanes (it turns the car, and only when moving), fog lamps, hazard lights, windscreen mist and a demister.
  - A full car interior with a working speedometer, rev counter, beam, fog, demister and turn-signal lights, and a hazard button on the centre stack.
  - Switch text on screen ("fog lamps on", "hazard lights on"). Words and timing in `src/story/toasts.ts`.
  - Traffic: a truck that brakes in front of you, oncoming cars, and a car that comes up behind if you stop on the road. Code in `src/drive/encounter.ts` and `vehicles.ts`; tuning in `src/drive/config.ts`.
  - Crash, then a crash screen that says what went wrong and what to do next time, then a "try again" button and a tape rewind. The braking truck has a red cloth. Words in `src/story/rewind.ts`, `hazards.ts` and `drives.ts`.
  - Sound effects made in code in `src/audio/`: switch clicks, a hazard relay tick-tock, horn, pothole thumps, a muffled crash with a ringing in the ears, the rewind whoosh. Passing traffic has its own sound, tyre roar and engine with Doppler and panning (`src/audio/passing.ts`), and there's a night ambience outside: gusting wind, a far-off truck horn, a lorry droning on another road (`src/audio/ambience.ts`). Levels in `CONFIG.passing` and `CONFIG.ambience`.
  - An engine sound that works like a driving game's: loops made in code at five rev levels, pulling and coasting, cross-faded and pitched by a five-speed gearbox that changes by itself (`src/drive/gearbox.ts`, `src/audio/engine.ts`), plus intake, gearbox whine, road, tyre and wind noise and a cabin echo. The loops are modelled on a real engine (firing pulses through an exhaust pipe and muffler), petrol or diesel (`CONFIG.engine.character`). The rev counter reads the same revs. Tuning in `CONFIG.engine`. `src/audio/engineSamples.ts` renders it to WAV files for listening (dev only).
  - A start flow: an "about this simulation" screen (what it's for, and a few MoRTH 2022 facts about fog, speeding and wrong-side driving, with the source), then the title screen, then a short briefing before the drive (`src/ui/menu.ts`, words in `src/story/menu.ts`).
  - A replay after any crash: the last 7 seconds as they happened, from behind the car (`src/drive/playback.ts`). After the braking-truck crash it goes on to a ghost replay: an overhead view of cars at the safe speed, 60, 80 and 100 km/h braking from where your lights reached (`src/drive/ghostReplay.ts`, words in `src/story/ghosts.ts`).
  - Stopping distances everywhere come from Ishaan's `shared/stopping.ts` (IRC 66).
  - The guided drive: one task at a time (slow down, low beam, fog lamps, demister, distance, brake, hazards, fog patch, a pile-up to stop well back from, buffaloes crossing to stop and wait for, an unlit tractor-trolley to follow without overtaking until it pulls over, nodding off at the wheel (eyelids, drifting to the edge, [D] to steer back) and a rest at a dhaba off the road, a motorbike coming the wrong way down your lane), with a task list. Tractor in `src/drive/tractor.ts`, buffaloes in `src/drive/cattle.ts`, motorbike in `src/drive/motorbike.ts`, dhaba in `src/drive/dhaba.ts`. A crash on it rewinds only to the start of that task (a checkpoint), not the whole drive. Code in `src/drive/guide.ts`, words and order in `src/story/guide.ts`.
  - After the guided drive, an ending shot from the roadside: the fog thins, the car drives off past lone flickering lamp posts towards the few lights of a village, with a faint glow over it in the fog (`src/drive/ending.ts`, the glow in `fog.ts`, tuning in `CONFIG.ending`, words in `src/story/ending.ts`). The slow truck that turned into a side road (`src/drive/sideRoad.ts`) is no longer on the drive.
- **Not built:** the phone, interact (`E`), proper sound design, the other scenes, any story text beyond the lines above

**About the scene system:** each scene has its own folder in `src/scenes/`. They'll play in order, and `?scene=dhaba` will jump straight to one. If you add a scene, copy how `src/scenes/fog/` is set up.

## Stay in your part

- Only edit the folders `TEAM.md` gives your person. Reading anything is fine.
- If you need a change in someone else's folder, or you spot a bug there, **don't fix it.** Tell your person, with a short message they can send to the owner.
- Shared files (`src/main.ts`, `index.html`, `package.json`, `CLAUDE.md`): only touch them if the task can't be done otherwise. Tell your person first so they can warn the team.
- Don't refactor, rename or reformat anything outside your task.
- Everyone can add assets to `public/` and add rows to `CREDITS.md`.

## How it should look

**Look at these before you make anything visual:**
- `docs/look/low-beam.jpg`
- `docs/look/high-beam.jpg`
- `docs/look/back-seat.jpg`

A PS1 game, at night, in thick fog. Quiet, lonely, a bit tense. Not horror, not cartoony.

- **Low-res and chunky.** Rendered at half resolution, no antialiasing, nearest-neighbour filtering, small textures.
- **Low-poly.** Simple shapes, few segments, flat colours, `MeshLambertMaterial`. No shiny materials, no photo textures.
- **Dark and muted.** Charcoal, blue-grey, dusty brown. The only bright things are light sources.
- **Be careful with red.** Tail lights in the fog are how the player spots danger. Don't put other bright red things in your scene.
- **On-screen text** is small monospace, light grey (`#cfd3d6`), with a soft black shadow. No cards, gradients or emoji.
- **Illustrated stills** use the same palette and should look low-res too. Save the warm colours for the happy ending.
- **It's India.** Traffic on the left, driver on the right side of the car.

Colours already in the game. Start from these:

| What | Colour |
|---|---|
| Fog, low beam | `#22262b` |
| Fog, high beam | `#5d6267` |
| Headlights | `#fff2d8` |
| Asphalt | `#2b2b2d` |
| Road markings | `#d8d8d0` |
| Ground | `#1d1a16` |
| Trees | `#1c241c` |
| Car dashboard / seats / roof | `#1c1c1e` / `#262320` / `#302d29` |
| Speedometer numbers | `#ffb070` (amber) |

## Technical notes

- Vite + TypeScript + Three.js. Units are metres. `y` is up, `-z` is forward.
- The fog is custom, in `src/drive/fog.ts`. **Don't add your own fog.** Anything you put in the scene gets fogged automatically.
- Things inside the car need to be on `INTERIOR_LAYER` (exported from `fog.ts`), or they'll get fogged over.
- For something that should shine through the fog (a bulb, a tail light), use `MeshBasicMaterial` with colour values above 1, e.g. `material.color.setRGB(4, 0.12, 0.06)`.
- Tuning numbers go in a config file in your folder, not inside the code. See `src/drive/config.ts`.
- Story text and timings are plain data in `src/story/`, so they can be edited without touching code.
- Don't model vehicles or people from scratch. Use downloaded low-poly models. No people animated in 3D: use silhouettes or stills.
- Fake the crashes: horn, headlights, flash to black. No physics.
- Don't add libraries or abstractions without a real need. This is a 3-day hackathon.

## Run it

```
npm install
npm run dev        # http://localhost:5173 (planner), /sim.html (the sim)
npm run build      # typecheck + build. Must pass before you push
```

In dev, `window.__car` and `window.__input` are exposed for testing. Mouse look needs a real click.

## Git

- Commit or push only when your person asks.
- `git pull` before you start and again before you push.
- Commit small, push every few hours. `main` should always run.
- **Stage your files by name. Never `git add -A` or `git add .`**, so you don't commit someone else's work.
- If there's a merge conflict in a file your person doesn't own, stop and tell them.
- No force-pushing, no rewriting history. All commits must be within the hackathon dates, 17 to 20 Dec 2026.

## Always

- **Never commit keys, tokens or `.env` files.** This repo will be public.
- Anything we didn't make (model, sound, font, image) goes in `CREDITS.md` in the same commit, with author, link and license. Check the license first, prefer CC0.
- It's an awareness game. Never claim it reduces accidents, never reward speeding, no gore, no "based on a true story". Show the safety lessons through what happens, never lecture.
- Stopping distances should be realistic: reaction distance + braking distance.
- The game has no name yet. Don't make one up.
- Submissions close at midnight IST at the end of 20 Dec 2026. Hosted on AWS Amplify, with Lambda + DynamoDB for the end-of-game counter.
