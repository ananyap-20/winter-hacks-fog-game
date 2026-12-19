import * as THREE from "three";
import { CONFIG } from "./config";
import type { Car } from "./car";
import { Truck } from "./truck";
import { TrafficCar } from "./vehicles";
import { CrashScreen } from "./crash";
import { Recorder, RewindEffect, rewindSeconds } from "./replay";
import { REWIND } from "../story/rewind";
import { DRIVES } from "../story/drives";
import { HAZARDS } from "../story/hazards";
import { horn, thump } from "../audio/cabin";
import { RunLog } from "./runLog";
import { GUIDE } from "../story/guide";
import { GhostReplay } from "./ghostReplay";
import { SideRoad } from "./sideRoad";
import { Pileup } from "./pileup";
import { Playback } from "./playback";
import { Bounce, damage } from "./damage";
import { Tractor } from "./tractor";
import { Buffalo } from "./cattle";
import { Motorbike } from "./motorbike";
import { Dhaba } from "./dhaba";
import type { Frame } from "./replay";
import type { Road } from "./road";

// The things that happen on the road, one after another, in the fog.
//
// Two kinds of event take turns, starting with the braking truck:
//
//   brake     a truck shows up ahead, brakes without warning, and either you stop in time or you don't
//   pileup    guided drive only: a crash blocking your lane, hazards going. You stop well back and wait
//   overtake  a slow truck you catch up with. It never brakes. You can wait behind it until it turns
//             off, or pull into the other lane and pass it. Cars keep coming the other way
//
// Running all the time, on top of those:
//
//   oncoming  a car now and then in the right lane, coming at you. You see its lights, then the car, late
//   follower  if you stop on the road for a while, a car comes up behind you. Hazard lights make it slow
//
// Phases of the current event:
//
//   waiting      nothing yet
//   approaching  a truck is still hidden in the fog, you're catching it up
//   ahead        close enough to see its tail lights, driving at its own speed
//   braking      it's braking
//   stopped      you both stopped. You made it
//   leaving      it drives off, then we go back to waiting
//   pileup       the pile-up is on the road ahead
//   clearing     black, "later, the road is cleared": the pile-up goes
//   slowAhead    the slow truck is ahead, doing its slow speed
//   slowLeaving  it has turned off the road
//   crashed      black screen, the bang and what happened
//   playback     the replay: the last seconds before the crash, as they happened, from behind the car
//   replay       after the braking truck: the same moment at other speeds, from above
//   rewinding    the drive plays backwards, like a tape
//   caption      black again, "Let's try that again."
//   finished     the scene is over
//
// After the caption the car is back where it started and everything turns up at the same moment:
// same road, same vehicles, a new chance. The timing comes from seeds that are reused on each try.
type Phase =
  | "waiting" | "approaching" | "ahead" | "braking" | "stopped" | "leaving"
  | "pileup" | "clearing"
  | "cattle" // buffaloes crossing (guided drive)
  | "tractorAhead" | "tractorPulling" // the unlit tractor-trolley (guided drive)
  | "tired" | "parked" | "dhabaCaption" | "dhabaReady" // nodding off, and a rest at the dhaba (guided drive)
  | "wrongWay" // a motorbike coming the wrong way (guided drive)
  | "slowAhead" | "slowLeaving"
  | "crashed" | "playback" | "replay" | "rewinding" | "caption" | "finished";

// A small seeded random number generator, so a retry can repeat the same timing.
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Follower = "none" | "coming" | "braking" | "blind" | "waiting" | "passing";

export class Encounter {
  phase: Phase = "waiting";
  attempt = 1; // which try this is: 1 is the first drive, 2 the second

  private truck = new Truck();
  private slow = new Truck();
  private traffic = [new TrafficCar(), new TrafficCar()];
  private follower = new TrafficCar();
  private screen = new CrashScreen();
  private recorder = new Recorder();
  private effect = new RewindEffect();

  private seed = Math.floor(Math.random() * 2 ** 32);
  private rng = seeded(this.seed);
  private trafficRng = seeded(this.seed ^ 0x9e3779b9);
  private kind: "brake" | "pileup" | "cattle" | "tractor" | "tired" | "wrongWay" | "overtake" = "brake";

  private speed = 0; // the brake truck's speed, m/s
  private timer: number = this.random(CONFIG.truck.firstWait);
  private farTime = 0; // how long the player has been hanging back
  private brakedAt = ""; // how the player was driving when the truck braked
  private brakedKmh = 0;
  private brakedBeam = "low";
  private hazardZ = 0; // where the car was when the truck's brake lights came on
  private hazardGap = 0; // metres to the truck at that moment
  private hazardVisibility = 60; // how far the player could see at that moment
  private replay: GhostReplay;
  private playback: Playback;
  private withGhosts = false; // this crash's replay goes on to the speed comparison
  private sideRoad: SideRoad;
  private pileup: Pileup;
  // The slow truck's turn: where its cab started (x, z), where its back is, how far along it is
  private turnStart = new THREE.Vector2();
  private turnRear = new THREE.Vector2();
  private turnDistance = 0;
  private turnTime = 0;
  private turning = false; // past the corner: it doesn't stop again
  private log = new RunLog();
  visibilityM = 60; // the fog scene keeps this up to date, for the run summary
  hold = false; // the guided drive holds the next truck back until the player is ready for it
  private cleanRun = false; // the first drive ended without a crash: rewind into the guided drive
  private truckBraking = false;
  private startZ: number;

  private slowSpeed = 0;
  // Slowing for potholes and broken road: the most each truck can do right now (m/s), and springs
  private truckCap = Infinity;
  private slowCap = Infinity;
  private creeping = false; // the brake truck is slowing for bad road, brake lights on
  private grace = 0; // seconds before the brake truck may brake for you being close, after the potholes
  private trafficSpeed = [0, 0];
  private bounces = { truck: new Bounce(), slow: new Bounce(), follower: new Bounce(), tractor: new Bounce(), traffic: [new Bounce(), new Bounce()] };
  private behindTime = 0; // seconds spent waiting behind the slow truck
  private tractor = new Tractor();
  private buffaloes = [new Buffalo(), new Buffalo()];
  private cattleGo = false; // they've started across
  private cattleT = 0; // seconds since
  private bike = new Motorbike();
  private bikeSpeed = 0;
  private bikeSaw = 0; // seconds since its rider saw you
  private bikeWobble = 0;
  private tractorSpeed = 0;
  // Pulling over: where the hitch is, which way the tractor points, which way the trolley points
  private pull = { x: 0, z: 0, head: 0, trolley: 0 };
  private tractorCap = Infinity;
  private followT = 0; // seconds spent following the tractor at its speed
  private dhaba = new Dhaba();
  private tiredT = 0; // seconds since you started to get sleepy
  private blinkIn = 0; // seconds to the next blink
  private blinkFor = 0; // how long the blink going on lasts (0: eyes open)
  private blinkT = 0; // seconds into it
  private rumbleT = 0; // for the thud of the tyres on the verge

  private trafficTimer: number = this.trafficRandom(CONFIG.traffic.gap);

  private stillFor = 0; // seconds stopped on the road
  private followerState: Follower = "none";
  private followerSpeed = 0;
  private followerWait = 0;
  private followerFlashed = false;

  private horned = new Set<object>(); // vehicles that have already sounded their horn
  private rewindT = 0;
  private rewindLen = 0;
  private rewindFrom = 0; // the frame the rewind goes back to: 0, or a checkpoint
  // The guided drive saves one of these at the start of each task: a crash rewinds to it, not the start
  private checkpoint: {
    frame: number;
    car: ReturnType<Car["snapshot"]>;
    kind: Encounter["kind"];
    timer: number;
    section: number | null;
    dhabaZ: number | null;
  } | null = null;
  restores = 0; // counts each time a checkpoint is put back, for the guide

  constructor(scene: THREE.Scene, private car: Car, private road?: Road) {
    this.pileup = new Pileup(scene); // before the loop: it's one of the vehicles
    for (const v of this.vehicles()) scene.add(v);
    this.sideRoad = new SideRoad(scene);
    this.replay = new GhostReplay(scene);
    this.playback = new Playback(scene);
    this.startZ = car.group.position.z;
    this.truck.setCloth(this.attempt >= DRIVES.clothFromTry, DRIVES.cloth);
  }

  // The vehicles you can hear (src/audio/passing.ts)
  soundSources() {
    return [
      { group: this.truck.group, kind: "truck" as const },
      { group: this.slow.group, kind: "truck" as const },
      ...this.traffic.map((t) => ({ group: t.group, kind: "car" as const })),
      { group: this.follower.group, kind: "car" as const },
      { group: this.tractor.group, kind: "tractor" as const },
      { group: this.bike.group, kind: "bike" as const },
    ];
  }

  // Everything that moves besides your car, in a fixed order (the recorder relies on it).
  private vehicles() {
    return [
      this.truck.group, this.slow.group, ...this.traffic.map((t) => t.group), this.follower.group, this.pileup.group,
      this.tractor.group, this.dhaba.group, ...this.buffaloes.map((b) => b.group), this.bike.group,
    ];
  }

  private random([min, max]: readonly [number, number]) {
    return min + this.rng() * (max - min);
  }

  private trafficRandom([min, max]: readonly [number, number]) {
    return min + this.trafficRng() * (max - min);
  }

  private brake(on: boolean) {
    this.truckBraking = on;
    this.truck.setBraking(on);
  }

  // Metres between the front of your car and the back of the brake truck.
  get gap() {
    return this.car.group.position.z - CONFIG.truck.carFront - this.truck.group.position.z;
  }

  // For the tips: is the player driving (not crashed, replaying, rewinding or reading a caption)?
  get driving() {
    return !["crashed", "playback", "replay", "rewinding", "caption", "clearing", "dhabaCaption", "finished"].includes(this.phase);
  }

  // Clear the line in the middle of the screen (the ending takes over)
  clearMessage() {
    this.screen.say("");
  }

  // What's happening, for the guided drive
  get state() {
    return this.phase;
  }

  get truckBrakingAhead() {
    return this.truckBraking && this.phase === "braking";
  }

  // For the tips: metres to what's ahead, or Infinity when there's nothing there.
  get truckGap() {
    const live = this.phase === "approaching" || this.phase === "ahead" || this.phase === "braking";
    return live && this.truck.group.position.y > -100 ? this.gap : Infinity;
  }

  get slowGap() {
    const s = this.slow.group.position;
    const live = this.phase === "slowAhead" || this.phase === "slowLeaving";
    return live && s.y > -100 ? this.car.group.position.z - CONFIG.truck.carFront - s.z : Infinity;
  }

  // Metres to the back of the pile-up, or Infinity when there isn't one
  get pileupGap() {
    if (this.phase !== "pileup" || this.pileup.hidden) return Infinity;
    return this.car.group.position.z - CONFIG.truck.carFront - this.pileup.group.position.z;
  }

  // The car that came up behind you has stopped there
  get followerStopped() {
    return this.followerState === "waiting";
  }

  // The guided drive: you waited long enough. Black, a line, and the road is clear again.
  clearPileup() {
    if (this.phase !== "pileup") return;
    this.screen.caption(GUIDE.pileupCleared);
    this.timer = 0;
    this.phase = "clearing";
  }

  // Metres to the back of the tractor-trolley, or Infinity when it isn't there
  // Seconds you've followed the tractor at its speed (it pulls over after CONFIG.tractor.pullOverAfter)
  get tractorFollowed() {
    return this.phase === "tractorAhead" ? this.followT : 0;
  }

  get tractorGap() {
    const live = this.phase === "tractorAhead" || this.phase === "tractorPulling";
    if (!live || this.tractor.hidden) return Infinity;
    return this.car.group.position.z - CONFIG.truck.carFront - this.tractor.group.position.z;
  }

  // Metres to the near end of the dhaba's forecourt (negative once you're alongside or past it)
  get dhabaGap() {
    if (this.dhaba.hidden) return Infinity;
    return this.car.group.position.z - CONFIG.truck.carFront - (this.dhaba.z + CONFIG.dhaba.length / 2);
  }

  // The car is off the road, on the shoulder or the dhaba's forecourt
  get offRoad() {
    return this.car.group.position.x < -CONFIG.road.width / 2 + 0.3;
  }

  // The guided drive: you've stopped off the road and waited. Black, a line, and on with the drive.
  dhabaWaited() {
    if (this.phase !== "parked") return;
    this.screen.caption(GUIDE.dhabaWaited);
    this.timer = 0;
    this.phase = "dhabaCaption";
  }

  get oncomingGap() {
    const front = this.car.group.position.z - CONFIG.truck.carFront;
    let best = Infinity;
    for (const t of this.traffic) {
      const p = t.group.position;
      if (p.y < -100) continue;
      const gap = front - (p.z + t.length / 2);
      if (gap > -2 && gap < best) best = gap;
    }
    return best;
  }

  // The camera to draw from instead of the driver's eyes, while the ghost replay is on.
  get view() {
    if (this.playback.active) return this.playback.camera;
    return this.replay.active ? this.replay.camera : null;
  }

  // The speed comparison is on: the fog is lifted for it
  get ghostsShowing() {
    return this.replay.active;
  }

  // True once the scene is over (see src/story/drives.ts).
  get finished() {
    return this.phase === "finished";
  }

  // Is your car overlapping a box on the road? x is the box's middle, z runs from zMin (front) to zMax.
  private hits(x: number, zMin: number, zMax: number, halfWidth: number) {
    const car = this.car.group.position;
    const front = car.z - CONFIG.truck.carFront;
    const back = car.z + CONFIG.follower.carBack;
    return Math.abs(car.x - x) < 0.95 + halfWidth && front < zMax && back > zMin;
  }

  // withGhosts: after the replay, the same moment at other speeds (the braking truck only)
  private crashWith(detail: string, tip = "", withGhosts = false) {
    this.withGhosts = withGhosts;
    this.screen.crash(detail, tip, this.recorder.frames.length > 0);
    this.screen.onRetry = () => {
      if (this.phase === "crashed") this.startRewind();
    };
    this.screen.onReplay = () => {
      if (this.phase !== "crashed") return;
      this.playback.start(this.recorder.frames);
      this.screen.reveal();
      this.phase = "playback";
    };
    this.car.speed = 0;
    this.timer = 0;
    this.phase = "crashed";
  }

  update(dt: number) {
    if (dt === 0) return;
    const c = CONFIG.truck;
    const car = this.car;

    // Remember every frame of the drive, so a crash can be played backwards
    if (this.phase !== "crashed" && this.phase !== "playback" && this.phase !== "replay" && this.phase !== "rewinding" && this.phase !== "caption") {
      this.log.tick(dt, car.speedKmh, car.highBeam, car.fogLamps);
      const p = this.truck.group.position;
      const others: number[] = [];
      for (const v of this.vehicles()) others.push(v.position.x, v.position.y, v.position.z);
      this.recorder.add(dt, {
        carZ: car.group.position.z,
        carX: car.group.position.x,
        carYaw: car.yaw,
        carSpeed: car.speed,
        truckX: p.x,
        truckY: p.y,
        truckZ: p.z,
        truckBraking: this.truckBraking,
        others,
      });
    }

    // Cars coming the other way, and the one that comes up behind if you stop. They run through every
    // phase of the drive except the crash, the rewind and the end.
    if (this.phase !== "crashed" && this.phase !== "playback" && this.phase !== "replay" && this.phase !== "rewinding" && this.phase !== "caption" && this.phase !== "clearing" && this.phase !== "dhabaCaption" && this.phase !== "finished") {
      this.updateTraffic(dt);
      this.updateFollower(dt);
      if ((this.phase as Phase) === "crashed") return;
      this.moveBodies(dt);
    }

    switch (this.phase) {
      case "waiting":
        if (car.speedKmh > 15 && !this.hold) this.timer -= dt;
        if (this.timer <= 0) {
          if (this.kind === "brake") {
            this.truck.place(CONFIG.road.laneX, car.group.position.z - c.carFront - c.spawnGap);
            this.brake(false);
            this.speed = Math.max(0, car.speed - c.closingSpeed);
            this.phase = "approaching";
          } else if (this.kind === "pileup") {
            this.pileup.place(car.group.position.z - c.carFront - CONFIG.pileup.spawnGap);
            this.phase = "pileup";
          } else if (this.kind === "tractor") {
            this.tractor.place(CONFIG.road.laneX, car.group.position.z - c.carFront - CONFIG.tractor.spawnGap);
            this.tractorSpeed = CONFIG.tractor.kmh / 3.6;
            this.tractorCap = Infinity;
            this.followT = 0;
            this.phase = "tractorAhead";
          } else if (this.kind === "cattle") {
            const C = CONFIG.cattle;
            const z = car.group.position.z - c.carFront - C.spawnGap;
            this.buffaloes.forEach((b, i) => b.place(C.startX[i], z + C.zOffset[i]));
            this.cattleGo = false;
            this.cattleT = 0;
            this.phase = "cattle";
          } else if (this.kind === "wrongWay") {
            const W = CONFIG.wrongWay;
            this.bike.place(W.startX, car.group.position.z - c.carFront - W.spawnGap);
            this.bikeSpeed = W.kmh / 3.6;
            this.bikeSaw = 0;
            this.phase = "wrongWay";
          } else if (this.kind === "tired") {
            this.wakeUp(); // the dhaba comes once you're nodding off (updateTired)
            this.phase = "tired";
          } else {
            this.slow.place(CONFIG.road.laneX, car.group.position.z - c.carFront - c.spawnGap);
            this.slowSpeed = CONFIG.overtake.slowSpeed;
            this.behindTime = 0;
            this.phase = "slowAhead";
          }
        }
        return;

      case "approaching":
        this.speed = Math.max(0, car.speed - c.closingSpeed);
        if (this.gap <= c.lockGap) {
          // The broken stretch, just ahead of the truck: you'll see it crawl through before you get there
          if (this.kind === "brake" && !damage.placed) {
            damage.setSection(this.truck.group.position.z - CONFIG.overtake.length - CONFIG.damage.lead);
          }
          this.timer = this.random(c.followTime);
          this.farTime = 0;
          this.phase = "ahead";
        }
        break;

      case "ahead":
        // Crawling through the potholes (or picking up speed after): it doesn't brake meanwhile, unless
        // you're right on top of it. Then it gets a fresh wait before the braking.
        if (this.truckCap !== Infinity && this.gap > 8) {
          this.timer = Math.max(this.timer, c.followTime[0]);
          this.grace = CONFIG.damage.grace;
          this.farTime = 0;
          break;
        }
        this.timer -= dt;
        this.grace -= dt;
        this.farTime = this.gap > c.lockGap + 5 ? this.farTime + dt : 0;
        if (this.farTime > c.patience) {
          this.phase = "approaching";
        } else if ((this.gap <= c.brakeGap && this.grace <= 0) || (this.timer <= 0 && this.gap <= c.lockGap)) {
          this.brake(true);
          this.speed = Math.min(this.speed, this.truckCap); // from whatever it was doing for the road
          this.brakedAt = "yes";
          this.brakedKmh = Math.round(car.speedKmh);
          this.brakedBeam = car.highBeam ? "high" : "low";
          this.hazardZ = car.group.position.z;
          this.hazardGap = this.gap;
          this.hazardVisibility = this.visibilityM;
          this.phase = "braking";
        }
        break;

      case "braking":
        this.speed = Math.max(0, this.speed - c.brakeDecel * dt);
        if (this.speed === 0 && car.speed < 0.3 && this.gap > 0) {
          const guessLine = this.log.finish(
            this.attempt,
            this.brakeEvent(true, this.gap),
            this.hazardZ - car.group.position.z,
          );
          this.screen.say(`You stopped with ${Math.max(this.gap, 0.1).toFixed(1)} m to spare.${guessLine ? `\n${guessLine}` : ""}`);
          this.timer = CONFIG.crash.messageTime;
          this.phase = "stopped";
        }
        break;

      case "stopped":
        this.timer -= dt;
        if (this.timer <= 0) {
          this.screen.say("");
          this.brake(false);
          this.brakedAt = "";
          this.phase = "leaving";
        }
        break;

      case "leaving":
        this.speed += c.leaveAccel * dt;
        if (this.gap > c.spawnGap) {
          this.truck.hide();
          this.timer = this.random(c.nextWait);
          // Next up: the pile-up on the guided drive, then the slow truck
          this.kind = this.attempt >= GUIDE.guidedFromTry ? "pileup" : "overtake";
          this.phase = "waiting";
          return;
        }
        break;

      case "pileup": {
        this.pileup.update(dt);
        const back = this.pileup.group.position.z;
        // Your lane is blocked from its back to the truck's front. The right lane is open.
        if (this.hits(CONFIG.road.laneX + 0.6, back - this.pileup.length, back + 0.3, 1.5)) {
          this.crashWith(HAZARDS.crash.pileup, HAZARDS.tips.pileup);
          return;
        }
        // You went round it: it's behind you, on with the drive
        if (car.group.position.z + CONFIG.follower.carBack < back - this.pileup.length - 5) this.endPileup();
        return;
      }

      case "clearing":
        this.car.speed = 0; // black screen: nothing moves
        this.pileup.update(dt);
        this.timer += dt;
        if (this.timer >= REWIND.captionFadeIn + REWIND.captionHold) {
          this.endPileup();
          // The car that stopped behind you has gone round in the meantime
          this.follower.hide();
          this.followerState = "none";
          this.stillFor = 0;
          this.screen.lift(REWIND.captionFadeOut);
        }
        return;

      case "tractorAhead":
      case "tractorPulling":
        this.updateTractor(dt);
        return;

      case "cattle":
        this.updateCattle(dt);
        return;

      case "wrongWay":
        this.updateWrongWay(dt);
        return;

      case "tired":
        this.updateTired(dt);
        return;

      case "parked":
        car.pullOffX = null;
        car.eyes = 0;
        car.driftX = 0;
        return;

      case "dhabaCaption":
        car.speed = 0; // black screen: nothing moves
        this.timer += dt;
        if (this.timer >= REWIND.captionFadeIn + REWIND.captionHold) {
          this.wakeUp(); // rested
          this.screen.lift(REWIND.captionFadeOut);
          this.phase = "dhabaReady";
        }
        return;

      case "dhabaReady":
        // Back on the road and moving: on with the drive
        if (car.group.position.x > CONFIG.road.laneX - 0.4 && car.speedKmh > 8) {
          this.timer = this.random(CONFIG.wrongWay.wait);
          this.kind = "wrongWay";
          this.phase = "waiting";
        }
        return;

      case "slowAhead":
        this.updateSlowTruck(dt, false);
        return;

      case "slowLeaving":
        this.updateSlowTruck(dt, true);
        return;

      case "finished":
        return;

      case "crashed":
        car.speed = 0;
        this.timer += dt; // seconds since the crash
        this.screen.tick(this.timer);
        return; // waits for the try again button


      case "playback":
        if (this.playback.update(dt, (f) => this.applyFrame(f), car)) {
          this.playback.stop();
          // The moment as it happened is back on the road: put the car back where it crashed
          this.applyFrame(this.recorder.frames[this.recorder.frames.length - 1]);
          car.speed = 0;
          if (this.withGhosts) this.startGhosts();
          else this.startRewind();
        }
        return;

      case "replay":
        car.speed = 0;
        if (this.replay.update(dt)) {
          this.replay.stop();
          this.startRewind();
        }
        return;

      case "rewinding": {
        this.rewindT += dt;
        const p = Math.min(this.rewindT / this.rewindLen, 1);
        // Starts slow, runs fast, slows at the end, like a tape getting up to speed
        const eased = p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p);
        this.applyFrame(this.recorder.at(eased, this.rewindFrom));
        this.effect.update(p, this.recorder.since(this.rewindFrom), performance.now() / 1000);
        if (p >= 1) {
          this.effect.stop();
          const lines = REWIND.retryLines;
          this.screen.caption(
            this.checkpoint ? GUIDE.backToCheckpoint : this.cleanRun ? GUIDE.cleanFirstDrive : lines[Math.min(this.attempt - 1, lines.length - 1)],
          );
          this.cleanRun = false;
          this.timer = 0;
          this.phase = "caption";
        }
        return;
      }

      case "caption":
        car.speed = 0;
        this.timer += dt;
        if (this.timer >= REWIND.captionFadeIn + REWIND.captionHold) {
          if (this.checkpoint) this.restoreCheckpoint();
          else this.reset();
          this.screen.lift(REWIND.captionFadeOut);
        }
        return;
    }

    // The brake truck moves, and you either hit it or you don't. Hitting needs you to be in its lane:
    // pulling out round it is possible, if the other lane is clear.
    const t = this.truck.group.position;
    const length = CONFIG.overtake.length;
    t.z -= this.truckSpeed(dt) * dt;
    if (this.hits(t.x, t.z - length, t.z, 1.25)) {
      if (!this.brakedAt) {
        // Not the planned braking: it slowed for bad road (or you just drove into it)
        this.crashWith(HAZARDS.crash.truckPothole, HAZARDS.tips.truckPothole);
        return;
      }
      this.crashWith(
        this.brakeTruckLine(),
        this.brakedBeam === "high" ? HAZARDS.tips.brakeTruckHighBeam : HAZARDS.tips.brakeTruckSpeed,
        this.brakedAt !== "",
      );
    } else if (this.gap < -(length + 2) && (this.phase === "approaching" || this.phase === "ahead" || this.phase === "braking")) {
      // You went round it and are past. It is behind you now
      this.truck.hide();
      this.brake(false);
      this.brakedAt = "";
      this.speed = 0;
      this.timer = this.random(c.nextWait);
      this.kind = "overtake";
      this.phase = "waiting";
    }
  }

  // The slow truck: ahead of you at its own slow speed. It never brakes. If you wait behind it long
  // enough it turns off the road. If you pull out and pass it, that works too, if the lane is clear.
  private updateSlowTruck(dt: number, leaving: boolean) {
    const O = CONFIG.overtake;
    const car = this.car;
    const s = this.slow.group.position;
    const gap = car.group.position.z - CONFIG.truck.carFront - s.z; // positive while you are behind it
    if (leaving) this.turnSlowTruck(dt, gap);
    else {
      // If you're slower than it, it waits out of sight ahead instead of driving away for good
      this.slowSpeed = gap > CONFIG.truck.spawnGap ? Math.min(O.slowSpeed, car.speed * 0.7) : O.slowSpeed;
      this.slowCap = this.capFor(dt, this.slowCap, this.slowSpeed, s.x, s.z, O.length);
      s.z -= Math.min(this.slowSpeed, this.slowCap) * dt;
    }
    // Hitting it: only while it's still mostly straight in the lane
    if (Math.abs(this.slow.group.rotation.y) < 0.3 && this.hits(s.x, s.z - O.length, s.z, 1.25)) {
      const rear = Math.abs(car.group.position.x - s.x) < 0.8;
      this.crashWith(
        rear ? HAZARDS.crash.slowTruckRear : HAZARDS.crash.slowTruckSide,
        rear ? HAZARDS.tips.slowTruckRear : HAZARDS.tips.slowTruckSide,
      );
      return;
    }
    if (!leaving && gap > 0 && gap < O.behindWithin && Math.abs(car.group.position.x - s.x) < 2.2) this.behindTime += dt;
    if (!leaving && this.behindTime > O.turnOffAfter) this.beginTurn();

    // Past it (you overtook), or it has gone off down the side road
    if ((!leaving && gap < -(O.length + 3)) || (leaving && s.x <= O.turn.goneAtX)) {
      this.slow.hide();
      this.timer = this.random(CONFIG.truck.nextWait);
      this.kind = "brake";
      if (this.attempt >= DRIVES.endFromTry) {
        // The scene is over: no more cars, just a line on the screen
        for (const t of this.traffic) t.hide();
        this.follower.hide();
        this.screen.say(GUIDE.finished);
        this.phase = "finished";
      } else {
        // A clean first drive: rewind into the guided one
        this.cleanRun = true;
        this.startRewind();
      }
    }
  }

  // The slow truck turns off: a side road appears ahead on the left, and the truck signals, slows and
  // swings into it. Its cab follows the path; the back of it trails behind, like a real truck.
  private beginTurn() {
    const T = CONFIG.overtake.turn;
    const s = this.slow.group.position;
    this.turnStart.set(s.x, s.z - CONFIG.overtake.length); // the front of the cab
    this.turnRear.set(s.x, s.z);
    this.turnDistance = 0;
    this.turnTime = 0;
    this.turning = false;
    const sideZ = this.turnStart.y - T.approach - T.radius; // the side road's centre line
    this.sideRoad.place(sideZ);
    const S = CONFIG.sideRoad;
    const half = S.width / 2 + S.flare + 1;
    this.road?.setClearArea({ xMin: -200, xMax: -CONFIG.road.width / 2 - 0.5, zMin: sideZ - half, zMax: sideZ + half });
    this.phase = "slowLeaving";
  }

  private turnSlowTruck(dt: number, gap: number) {
    const T = CONFIG.overtake.turn;
    const arc = (T.radius * Math.PI) / 2;
    this.turnTime += dt;
    // Slow down on the way to the turn, go round slowly, then drive off down the side road
    if (!this.turning && gap > T.within && this.turnDistance >= T.approach - 2.5) {
      // Wait at the corner, indicator going, until you're close enough to see it turn
      this.slowSpeed = Math.max(0, this.slowSpeed - 2.5 * dt);
    } else if (this.turnDistance < T.approach) this.slowSpeed = Math.max(T.speed, this.slowSpeed - T.slowDecel * dt);
    else if (this.turnDistance > T.approach + arc) this.slowSpeed = Math.min(T.awaySpeed, this.slowSpeed + T.awayAccel * dt);
    else this.slowSpeed = T.speed;
    this.turnDistance += this.slowSpeed * dt;
    if (!this.turning && gap > T.within) this.turnDistance = Math.min(this.turnDistance, T.approach - 0.5);
    if (this.turnDistance >= T.approach) this.turning = true;

    // Where the front of the cab is on the path
    const d = this.turnDistance;
    const { x: x0, y: z0 } = this.turnStart;
    const zA = z0 - T.approach;
    const front = new THREE.Vector2();
    if (d < T.approach) front.set(x0, z0 - d);
    else if (d < T.approach + arc) {
      const a = (d - T.approach) / T.radius;
      front.set(x0 - T.radius + T.radius * Math.cos(a), zA - T.radius * Math.sin(a));
    } else front.set(x0 - T.radius - (d - T.approach - arc), zA - T.radius);

    // The back follows the front at the truck's length, so it cuts the corner a little
    const dir = front.clone().sub(this.turnRear).normalize();
    this.turnRear.copy(front).addScaledVector(dir, -CONFIG.overtake.length);
    const g = this.slow.group;
    g.position.x = this.turnRear.x;
    g.position.z = this.turnRear.y;
    g.rotation.y = Math.atan2(-dir.x, -dir.y);
    this.slow.setIndicator(Math.floor(this.turnTime * T.blinkHz * 2) % 2 === 0);
  }

  // Cars coming the other way in the right lane. They are always there, so pulling out is always a risk.
  private updateTraffic(dt: number) {
    const T = CONFIG.traffic;
    const car = this.car;
    this.trafficTimer -= dt;
    for (const t of this.traffic) {
      const p = t.group.position;
      if (t.hidden) {
        if (this.trafficTimer <= 0 && this.phase !== "cattle") {
          t.place(CONFIG.lane.rightX, car.group.position.z - T.spawnDistance, "towards");
          this.trafficSpeed[this.traffic.indexOf(t)] = T.speed;
          this.trafficTimer = this.trafficRandom(T.gap);
        }
        continue;
      }
      // It slows right down for a pothole or broken road in its lane, then speeds up again
      const i = this.traffic.indexOf(t);
      const D = CONFIG.damage;
      const front = p.z + T.length / 2;
      const v = this.trafficSpeed[i] || T.speed;
      const range = Math.max(D.lookAhead, (v * v) / 8 + 6); // far enough to slow down at 4 m/s²
      const bad = damage.ahead(p.x - 0.9, p.x + 0.9, front, 1, range) < range || damage.roughAt(front);
      const want = bad ? D.creepKmh / 3.6 : T.speed;
      this.trafficSpeed[i] = want < v ? Math.max(want, v - 4 * dt) : Math.min(want, v + 2 * dt);
      p.z += this.trafficSpeed[i] * dt;
      // If you are in its lane, it sounds its horn once when it is close
      const closing = car.group.position.z - CONFIG.truck.carFront - p.z; // metres between you, positive while it is ahead
      if (car.group.position.x > -0.5 && closing > 0 && closing < 55 && !this.horned.has(t)) {
        this.horned.add(t);
        horn(0.1, 0.6);
      }
      if (p.z > car.group.position.z) this.horned.delete(t);
      if (this.hits(p.x, p.z - T.length / 2, p.z + T.length / 2, 0.85)) {
        this.crashWith(HAZARDS.crash.oncoming, HAZARDS.tips.oncoming);
        return;
      }
      if (p.z > car.group.position.z + 40) t.hide();
    }
  }

  // A car that comes up behind you if you stop on the road for a while. If your hazard lights are on when
  // it gets close, it sees you and slows. If not, it doesn't see you in time.
  private updateFollower(dt: number) {
    const F = CONFIG.follower;
    const car = this.car;
    const f = this.follower;
    const p = f.group.position;
    const waiting =
      ["waiting", "approaching", "ahead", "slowAhead", "pileup", "tractorAhead", "tractorPulling", "tired", "cattle", "wrongWay"].includes(this.phase) &&
      car.group.position.x > -CONFIG.road.width / 2; // not when you're off the road

    if (f.hidden) {
      this.stillFor = waiting && car.speed < 0.5 ? this.stillFor + dt : 0;
      if (this.stillFor > F.after) {
        f.place(car.group.position.x, car.group.position.z + F.spawnDistance, "away");
        this.horned.delete(f);
        this.followerSpeed = F.speed;
        this.followerState = "coming";
        this.followerWait = 0;
        this.followerFlashed = false;
      }
      return;
    }
    // You drove off, so it has nothing to do with you any more
    if (car.speed > 3 && this.followerState !== "passing") {
      f.hide();
      this.followerState = "none";
      this.stillFor = 0;
      return;
    }

    const gap = p.z - 1.9 - (car.group.position.z + F.carBack); // its nose to your rear bumper
    if (this.followerState === "coming" && gap < F.seeHazardsAt) {
      this.followerState = car.hazards ? "braking" : "blind";
    }
    // Close enough to be seen in your mirrors: a flash of high beam, "I've seen you"
    if (this.followerState === "braking" && !this.followerFlashed && gap < F.flashAt) {
      this.followerFlashed = true;
      f.flash();
    }
    f.update(dt);
    if (this.followerState === "braking") {
      // Slow down smoothly to stop about 6 m behind you
      const cap = Math.sqrt(2 * F.brakeDecel * Math.max(gap - 6, 0));
      this.followerSpeed = Math.min(this.followerSpeed, cap);
      if (this.followerSpeed < 0.05 && gap < 12) {
        this.followerSpeed = 0;
        this.followerState = "waiting";
      }
    } else if (this.followerState === "waiting") {
      this.followerWait += dt;
      // It waits behind you while the road ahead is blocked
      if (this.followerWait > F.waitAfterStop && this.phase !== "pileup") this.followerState = "passing";
    } else if (this.followerState === "passing") {
      this.followerSpeed = Math.min(this.followerSpeed + 3 * dt, 9);
      p.x = Math.min(p.x + 1.5 * dt, CONFIG.lane.rightX);
    }
    p.z -= this.followerSpeed * dt;

    if (this.followerState === "blind" && gap < 30 && !this.horned.has(f)) {
      this.horned.add(f);
      horn(0.14, 0.9);
    }
    if (this.followerState === "blind" && this.hits(p.x, p.z - 1.9, p.z + 1.9, 0.85)) {
      this.crashWith(HAZARDS.crash.follower, HAZARDS.tips.follower);
      return;
    }
    if (this.followerState === "passing" && p.z < car.group.position.z - 30) {
      f.hide();
      this.followerState = "none";
      this.stillFor = 0;
    }
  }

  // Take everything out of the world and clear any message, for when the scene ends.
  dispose() {
    this.effect.stop();
    this.replay.stop();
    this.screen.clear();
    this.screen.say("");
    for (const v of this.vehicles()) v.removeFromParent();
  }

  // The black screen is gone and the tape is rolling: show the world running backwards.
  // What went wrong with the brake truck, in numbers: how fast you were, and how far that takes to stop
  // (1.5 s to react, then braking at the same rate the car brakes).
  private brakeTruckLine() {
    if (!this.brakedAt) return "";
    const stop = Math.round(RunLog.needed(this.brakedKmh));
    // In a crash: how far short the gap at the brake lights was of what this speed needs. If there
    // was room and the player just braked too late, it's 0: the sim can't tell how far in they went.
    const guessLine = this.log.finish(this.attempt, this.brakeEvent(false, Math.min(this.hazardGap - stop, 0)), stop);
    return HAZARDS.brakeTruck
      .replace("{kmh}", String(this.brakedKmh))
      .replace("{beam}", this.brakedBeam)
      .replace("{stop}", String(stop)) + (guessLine ? `\n${guessLine}` : "");
  }

  // The braking truck moment, for the run summary.
  private brakeEvent(stoppedInTime: boolean, marginM: number) {
    return {
      km: (this.startZ - this.hazardZ) / CONFIG.plan.metresPerKm,
      speedKmh: this.brakedKmh,
      visibilityM: Math.round(this.visibilityM),
      stoppedInTime,
      marginM,
    };
  }

  // The tractor-trolley: it crawls along in your lane with no lights. Follow it patiently at its speed
  // and it pulls onto the shoulder to let you by. Its reflectors only show in your headlights.
  private updateTractor(dt: number) {
    const T = CONFIG.tractor;
    const car = this.car;
    const p = this.tractor.group.position;
    const gap = car.group.position.z - CONFIG.truck.carFront - p.z;
    if (this.phase === "tractorAhead") {
      // If you're slower than it, it waits out of sight ahead rather than driving off for good
      const want = gap > T.spawnGap ? Math.min(T.kmh / 3.6, car.speed * 0.7) : T.kmh / 3.6;
      this.tractorCap = this.capFor(dt, this.tractorCap, want, p.x, p.z, T.length);
      this.tractorSpeed = Math.min(want, this.tractorCap);
      const [near, far] = T.followWithin;
      if (gap > near && gap < far && Math.abs(car.group.position.x - p.x) < 1 && car.speedKmh <= T.kmh + T.followSlack) this.followT += dt;
      if (this.followT > T.pullOverAfter) {
        // The hitch is ahead of the trolley's back (hitch is negative: forward is -z)
        this.pull = { x: p.x, z: p.z + this.tractor.hitch, head: 0, trolley: 0 };
        this.phase = "tractorPulling";
      }
      p.z -= this.tractorSpeed * dt;
    } else {
      // Pulling over, driven like a real one: the tractor steers left towards the shoulder, harder the
      // further it has to go, and straightens up as it gets there. The trolley follows on its hitch,
      // swinging round a moment later. Once it's mostly over, it slows to a stop.
      const k = this.pull;
      const v = this.tractorSpeed;
      const off = k.x - T.pullX; // metres still to go left
      const want = Math.min(Math.max(off * T.steer, 0), T.maxTurn);
      k.head += Math.min(Math.max(want - k.head, -T.turnRate * dt), T.turnRate * dt) * Math.min(v / 2, 1);
      k.x -= v * Math.sin(k.head) * dt;
      k.z -= v * Math.cos(k.head) * dt;
      k.trolley += (v / this.tractor.trailing) * Math.sin(k.head - k.trolley) * dt;
      if (off < T.slowWithin) this.tractorSpeed = Math.max(0, v - T.stopDecel * dt);
      this.tractor.pose(k.x, k.z, k.head, k.trolley);
    }

    // The reflectors light up only once your headlights reach them
    const reach = car.highBeam ? T.reflector.reachHigh : T.reflector.reachLow;
    const behind = Math.abs(car.group.position.x - p.x) < 3 && gap > 0;
    this.tractor.setReflect(behind ? Math.pow(Math.max(0, 1 - gap / reach), 0.7) : 0);

    // The cane sticks out past the back of the trolley
    if (this.hits(p.x, p.z - T.length, p.z + 0.7, 1.25)) {
      this.crashWith(HAZARDS.crash.tractor, HAZARDS.tips.tractor);
      return;
    }
    if (gap < -(T.length + 4)) {
      // You're past it
      this.tractor.hide();
      this.tractorCap = Infinity;
      this.timer = this.random(CONFIG.tired.wait);
      this.kind = "tired";
      this.phase = "waiting";
    }
  }

  // Nodding off. Late at night, staring into grey: your eyes start to droop, you blink longer and
  // longer, and then for a second or two they shut. While they're shut the car wanders towards the
  // edge of the road: the thud of the tyres on the verge wakes you, and [D] steers back. Once you're
  // really sleepy there's a dhaba ahead to stop at; drive on past it and the sleeps get longer,
  // until one of them takes you off the road. [A] pulls off: onto the forecourt, or the shoulder.
  private updateTired(dt: number) {
    const R = CONFIG.tired;
    const car = this.car;
    const p = car.group.position;
    this.tiredT += dt;
    car.drowsy = Math.min(1, this.tiredT / R.sleepyAfter);
    const pullingOff = car.laneX !== CONFIG.road.laneX && car.laneX !== CONFIG.lane.rightX;
    if (pullingOff) car.driftX = 0; // you're awake enough for that

    // Blinks: a quick one now and then, slower and closer together as you tire; later, a sleep
    if (this.blinkFor > 0) {
      this.blinkT += dt;
      if (this.blinkT >= this.blinkFor) this.blinkFor = 0;
    } else if (car.drowsy >= R.blinksFrom && car.speed > 1) {
      this.blinkIn -= dt;
      if (this.blinkIn <= 0) {
        const sleep = car.drowsy >= R.sleepsFrom && !pullingOff;
        const longer = Math.max(0, this.tiredT - R.sleepyAfter) * R.longerPerSecond; // pushing on
        this.blinkFor = sleep ? R.sleep[0] + Math.random() * (R.sleep[1] - R.sleep[0]) + longer : R.blink;
        this.blinkT = 0;
        // Off to one side as you nod: it keeps going until you steer back
        if (sleep && car.driftX === 0) car.driftX = -0.01;
        const gap = R.gapFrom + (R.gapTo - R.gapFrom) * car.drowsy;
        this.blinkIn = gap * (0.7 + Math.random() * 0.6);
      }
    }
    // How shut your eyes are: heavy lids between blinks, and the blink itself
    let shut = car.drowsy * R.droop * (0.8 + 0.2 * Math.sin(this.tiredT * 1.3));
    if (this.blinkFor > 0) {
      const close = Math.min(R.closeTime, this.blinkFor / 3);
      const t = this.blinkT;
      const lid = t < close ? t / close : t > this.blinkFor - close ? (this.blinkFor - t) / close : 1;
      shut = Math.max(shut, lid);
    }
    car.eyes = Math.min(1, Math.max(0, shut));

    // The wander: slow, and only when moving
    if (car.driftX < 0) car.driftX -= R.drift * Math.min(car.speed / 8, 1) * dt;
    if (car.driftX < 0 && p.x < R.vergeX && car.speed > 2) {
      // The tyres hit the rough edge: it wakes you
      this.rumbleT -= dt;
      if (this.rumbleT <= 0) {
        thump(0.12 + Math.random() * 0.08);
        this.rumbleT = 0.09 + Math.random() * 0.05;
      }
      if (this.blinkFor > 0 && this.blinkT < this.blinkFor - R.closeTime) this.blinkT = this.blinkFor - R.closeTime;
    }
    if (car.driftX < 0 && p.x < R.ditchX && car.speed > 1) {
      this.crashWith(HAZARDS.crash.asleep, HAZARDS.tips.asleep);
      return;
    }

    const L = CONFIG.dhaba.length;
    const front = p.z - CONFIG.truck.carFront;
    // Properly sleepy now (the guide says so from here): the dhaba is out there, a way ahead
    if (this.dhaba.hidden && car.drowsy >= R.dhabaAt) this.placeDhaba(front - R.dhabaGap - L / 2);
    if (this.dhaba.hidden) return;
    // From just before the forecourt to where there's still room to turn in and stop
    const alongside = front < this.dhaba.z + L / 2 + 4 && front > this.dhaba.z - L / 2 + 12;
    car.pullOffX = alongside ? R.pullInX : R.shoulderX;
    // On the forecourt and nearly at its far end: there's a ditch beyond, so it stops
    if (car.laneX === R.pullInX && front < this.dhaba.z - L / 2 + 3) car.speed = Math.max(0, car.speed - 6 * dt);
    if (this.offRoad && pullingOff && car.speed < 0.3) {
      car.pullOffX = null;
      this.phase = "parked";
    }
  }

  // Wide awake again (rested, or starting over)
  private wakeUp() {
    this.tiredT = 0;
    this.blinkFor = this.blinkT = 0;
    this.blinkIn = 0;
    this.car.drowsy = this.car.eyes = this.car.driftX = 0;
  }

  // Wandering off the road with your eyes shut (the guide tells you to steer back)
  get drifting() {
    return this.phase === "tired" && this.car.driftX < -0.15;
  }

  // Buffaloes crossing. One stands in your lane, another on the verge; once you're close (or have
  // stopped) they plod across to the far side, one after the other. Hit one and it's a crash.
  private updateCattle(dt: number) {
    const C = CONFIG.cattle;
    const car = this.car;
    const front = car.group.position.z - CONFIG.truck.carFront;
    const gap = this.cattleGap;
    if (!this.cattleGo && (gap < C.startWithin || (car.speed < 0.5 && gap < C.spawnGap))) this.cattleGo = true;
    if (this.cattleGo) this.cattleT += dt;
    const reach = car.highBeam ? C.eyeshine.reachHigh : C.eyeshine.reachLow;
    this.buffaloes.forEach((b, i) => {
      const p = b.group.position;
      if (this.cattleT > C.delays[i] && p.x < C.offX) b.walk(C.walk * dt, dt);
      const d = front - p.z;
      const inBeam = d > 0 && Math.abs(p.x - car.group.position.x) < 4;
      b.setShine(inBeam ? Math.pow(Math.max(0, 1 - d / reach), 0.7) : 0);
      if (Math.abs(p.x) < CONFIG.road.width / 2 + 0.6 && this.hits(p.x, p.z - 0.5, p.z + 0.5, 1.15)) {
        this.crashWith(HAZARDS.crash.cattle, HAZARDS.tips.cattle);
      }
    });
    if (this.phase !== "cattle") return;
    // Well past them: on with the drive
    if (car.group.position.z < this.buffaloes[0].group.position.z - 30) {
      for (const b of this.buffaloes) b.hide();
      this.timer = this.random(CONFIG.tractor.wait);
      this.kind = "tractor";
      this.phase = "waiting";
    }
  }

  // Metres from your front to the nearest buffalo still ahead (Infinity when there are none)
  get cattleGap() {
    if (this.phase !== "cattle") return Infinity;
    return this.car.group.position.z - CONFIG.truck.carFront - this.buffaloes[0].group.position.z;
  }

  // Every buffalo across both lanes
  get cattleClear() {
    return this.phase === "cattle" && this.buffaloes.every((b) => b.group.position.x > CONFIG.road.width / 2 - 0.2);
  }

  // A motorbike coming the wrong way down your lane. Its rider sees you late, through the same fog,
  // then needs a moment to react and swerve onto the edge. Slow enough, and there's time for that.
  private updateWrongWay(dt: number) {
    const W = CONFIG.wrongWay;
    const car = this.car;
    const p = this.bike.group.position;
    const front = car.group.position.z - CONFIG.truck.carFront;
    const gap = front - (p.z + this.bike.length / 2);
    if (gap < W.seeAt) this.bikeSaw += dt;
    if (this.bikeSaw > W.reaction) {
      p.x = Math.max(W.edgeX, p.x - W.sideSpeed * dt);
      this.bikeSpeed = Math.max(W.kmh / 3.6 / 2, this.bikeSpeed - W.slowDecel * dt);
    } else p.x = W.startX + Math.sin(this.bikeWobble += dt * 1.7) * 0.06; // a little wobble
    p.z += this.bikeSpeed * dt;
    if (this.hits(p.x, p.z - this.bike.length / 2, p.z + this.bike.length / 2, 0.35)) {
      this.crashWith(HAZARDS.crash.wrongWay, HAZARDS.tips.wrongWay);
      return;
    }
    if (p.z > car.group.position.z + 40) {
      this.bike.hide();
      this.timer = this.random(CONFIG.truck.nextWait);
      this.kind = "brake";
      // The last thing on the guided drive: the road is yours, and the ending comes
      for (const t of this.traffic) t.hide();
      this.follower.hide();
      this.screen.say(GUIDE.finished);
      this.phase = "finished";
    }
  }

  // Metres to the motorbike while it's still ahead (negative once it's beside or behind you)
  get bikeGap() {
    if (this.phase !== "wrongWay" || this.bike.hidden) return Infinity;
    return this.car.group.position.z - CONFIG.truck.carFront - (this.bike.group.position.z + this.bike.length / 2);
  }

  // The brake truck's speed this frame: what the event wants, but slowed for potholes and broken road
  private truckSpeed(dt: number) {
    const road = this.phase === "approaching" || this.phase === "ahead" || this.phase === "leaving";
    if (!road) {
      this.truckCap = Infinity;
      return this.speed;
    }
    const t = this.truck.group.position;
    this.truckCap = this.capFor(dt, this.truckCap, this.speed, t.x, t.z, CONFIG.overtake.length);
    const v = Math.min(this.speed, this.truckCap);
    // Brake lights while it's slowing for the road (not the real braking, which sets truckBraking)
    const creeping = v < this.speed - 0.2;
    if (creeping !== this.creeping && !this.truckBraking) this.truck.setBraking(creeping);
    this.creeping = creeping;
    return v;
  }

  // How fast a truck (origin at its back, this long) may go: down to a crawl for bad road ahead of
  // it, then back up gently once it's past.
  private capFor(dt: number, cap: number, speed: number, x: number, backZ: number, length: number) {
    const D = CONFIG.damage;
    const front = backZ - length;
    const now = Math.min(cap, speed);
    // It looks far enough ahead to slow down in time at the speed it's doing
    const range = Math.max(D.lookAhead, (now * now) / (2 * D.creepDecel) + 6);
    const creep = D.creepKmh / 3.6;
    if (damage.roughAt(front) || damage.roughAt(backZ)) return Math.max(creep, now - D.creepDecel * dt);
    const dist = damage.ahead(x - 1.1, x + 1.1, front, -1, range);
    // Braking smoothly so it's down to a crawl just as its front wheels reach the broken road
    if (dist < range) return Math.max(creep, Math.min(now, Math.sqrt(creep * creep + 2 * D.creepDecel * dist)));
    if (cap === Infinity) return cap;
    const up = cap + D.creepAccel * dt;
    return up >= speed ? Infinity : up;
  }

  // Every vehicle rides its springs over the potholes and broken road
  private moveBodies(dt: number) {
    const b = this.bounces;
    const T = CONFIG.traffic;
    const ride = (g: THREE.Group, bounce: Bounce, middleZ: number, speed: number, track: number, wheelbase: number, dir: -1 | 1) => {
      if (g.position.y < -100) {
        bounce.reset();
        return;
      }
      bounce.update(dt, g.position.x, middleZ, speed, track, wheelbase, dir, 0.8);
      g.position.y = bounce.heave;
      // Turned round (oncoming), its own left and right are the other way
      g.rotation.x = dir < 0 ? bounce.pitch : -bounce.pitch;
      g.rotation.z = dir < 0 ? bounce.roll : -bounce.roll;
    };
    const L = CONFIG.overtake.length;
    const tr = this.truck.group;
    ride(tr, b.truck, tr.position.z - L / 2, this.creeping ? Math.min(this.speed, this.truckCap) : this.speed, 2, 5, -1);
    const sl = this.slow.group;
    if (this.phase === "slowLeaving") {
      b.slow.reset();
      sl.rotation.x = 0;
      sl.rotation.z = 0;
    } else ride(sl, b.slow, sl.position.z - L / 2, Math.min(this.slowSpeed, this.slowCap), 2, 5, -1);
    this.traffic.forEach((t, i) => ride(t.group, b.traffic[i], t.group.position.z, this.trafficSpeed[i] || T.speed, 1.5, 2.5, 1));
    ride(this.follower.group, b.follower, this.follower.group.position.z, this.followerSpeed, 1.5, 2.5, -1);
    const tc = this.tractor.group;
    ride(tc, b.tractor, tc.position.z - 2.5, this.tractorSpeed, 1.9, 3.4, -1); // big tyres, no real springs: it bounces
  }

  // Put your car and every other vehicle back as they were in this frame of the recording
  private applyFrame(f: Frame) {
    const car = this.car;
    car.group.position.z = f.carZ;
    car.group.position.x = f.carX;
    car.setYaw(f.carYaw);
    car.speed = f.carSpeed;
    this.truck.group.position.set(f.truckX, f.truckY, f.truckZ);
    this.truck.setBraking(f.truckBraking);
    this.vehicles().forEach((v, i) => {
      if (i > 0) v.position.set(f.others[i * 3], f.others[i * 3 + 1], f.others[i * 3 + 2]);
    });
  }

  // The speed comparison, from above: only the truck, where the lights reached, and the ghosts
  private startGhosts() {
    for (const v of this.vehicles()) if (v !== this.truck.group) v.position.y = -1000;
    this.truck.setBraking(true);
    const front = this.car.group.position.z - CONFIG.truck.carFront;
    this.replay.start(front, this.hazardVisibility, this.truck);
    this.phase = "replay";
  }

  private endPileup() {
    this.pileup.hide();
    this.timer = this.random(CONFIG.cattle.wait);
    this.kind = "cattle"; // only the guided drive has the pile-up; buffaloes, then the tractor, come next
    this.phase = "waiting";
  }

  // The guided drive: remember this moment, so a crash comes back here. Only between events, when
  // the road ahead is clear. Returns whether it saved.
  saveCheckpoint() {
    if (this.phase !== "waiting") return false;
    this.checkpoint = {
      frame: this.recorder.frames.length,
      car: this.car.snapshot(),
      kind: this.kind,
      timer: this.timer,
      section: damage.near,
      dhabaZ: this.dhaba.hidden ? null : this.dhaba.z,
    };
    return true;
  }

  // Back to the checkpoint: the car as it was, nothing on the road, the same event coming up next
  private restoreCheckpoint() {
    const k = this.checkpoint!;
    this.recorder.truncate(k.frame);
    this.truck.hide();
    this.slow.hide();
    this.slow.group.rotation.set(0, 0, 0);
    this.sideRoad.hide();
    this.pileup.hide();
    this.tractor.hide();
    for (const b of this.buffaloes) b.hide();
    this.bike.hide();
    for (const t of this.traffic) t.hide();
    this.follower.hide();
    this.horned.clear();
    this.followerState = "none";
    this.stillFor = 0;
    this.brake(false);
    this.truckCap = this.slowCap = this.tractorCap = Infinity;
    this.creeping = false;
    this.grace = 0;
    this.brakedAt = "";
    this.speed = 0;
    this.behindTime = 0;
    this.followT = 0;
    this.wakeUp();
    if (k.section === null) damage.clearSection();
    else damage.setSection(k.section);
    if (k.dhabaZ === null) {
      this.dhaba.hide();
      this.road?.setClearArea(null);
    } else this.placeDhaba(k.dhabaZ);
    this.kind = k.kind;
    this.timer = k.timer;
    this.car.restore(k.car);
    this.phase = "waiting";
    this.restores++;
  }

  private placeDhaba(z: number) {
    this.dhaba.place(z);
    const half = CONFIG.dhaba.length / 2 + 6;
    this.road?.setClearArea({ xMin: -40, xMax: -CONFIG.road.width / 2, zMin: z - half, zMax: z + half });
  }

  private startRewind() {
    this.slow.group.rotation.y = 0; // the rewind only plays positions back
    this.slow.setIndicator(false);
    this.rewindT = 0;
    // On the guided drive, only back to the last checkpoint
    this.rewindFrom = this.checkpoint ? Math.min(this.checkpoint.frame, this.recorder.frames.length - 1) : 0;
    this.rewindLen = rewindSeconds(this.recorder.since(this.rewindFrom));
    this.screen.reveal();
    this.effect.start();
    this.phase = "rewinding";
  }

  // Back to the start of the road for another try, with the same vehicles at the same moments.
  private reset() {
    this.attempt++;
    this.checkpoint = null;
    this.log.reset();
    this.truck.setCloth(this.attempt >= DRIVES.clothFromTry, DRIVES.cloth);
    this.recorder.clear();
    this.rng = seeded(this.seed);
    this.trafficRng = seeded(this.seed ^ 0x9e3779b9);
    this.truck.hide();
    this.slow.hide();
    this.sideRoad.hide();
    this.pileup.hide();
    this.tractor.hide();
    for (const b of this.buffaloes) b.hide();
    this.bike.hide();
    this.dhaba.hide();
    damage.clearSection();
    this.road?.setClearArea(null);
    for (const t of this.traffic) t.hide();
    this.follower.hide();
    this.horned.clear();
    this.followerState = "none";
    this.stillFor = 0;
    this.kind = "brake";
    this.brake(false);
    this.truckCap = this.slowCap = this.tractorCap = Infinity;
    this.creeping = false;
    this.car.resetControls();
    this.car.group.position.z = this.startZ;
    this.car.speed = CONFIG.car.startSpeedKmh / 3.6;
    this.car.gearbox.reset(this.car.speed);
    this.brakedAt = "";
    this.speed = 0;
    this.timer = this.random(CONFIG.truck.firstWait);
    this.trafficTimer = this.trafficRandom(CONFIG.traffic.gap);
    this.phase = "waiting";
  }
}
