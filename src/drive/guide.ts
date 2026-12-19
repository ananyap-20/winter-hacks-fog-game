import { maxSafeSpeedKmh } from "../../shared/stopping";
import { GUIDE } from "../story/guide";
import { hideHint, showHint, tickHint } from "../ui/hint";
import type { Car } from "./car";
import { CONFIG } from "./config";
import type { Encounter } from "./encounter";
import type { FogRenderer } from "./fog";

// The guided drive: after the first rewind, the same road, one task at a time. The car starts too
// fast and on high beam; the windscreen mists up just before the demister task. Each task waits until it's done, and the trucks
// wait until the player is ready for them. Words in src/story/guide.ts, numbers in CONFIG.guide.
type StageId = keyof typeof GUIDE.stages;
const ORDER: StageId[] = [
  "slow", "lowBeam", "fogLamps", "demist", "steady", "distance", "brake", "hazards", "pullAway", "patch",
  "pileup", "pileupHazards", "pileupWait", "pileupGo",
  "cattle", "cattleWait",
  "tractor", "tractorWait", "tractorPass", "tired", "pullIn", "parkHazards", "dhabaWait", "dhabaGo",
  "wrongWay",
];
// The tasks during which the next event on the road may come (the rest hold it back)
const LETS_TRAFFIC_COME: StageId[] = ["distance", "pileup", "cattle", "tractor", "tired", "wrongWay"];

export class Guide {
  private active = false;
  private forAttempt = 0; // the drive the opening was set up for
  private stage = -1; // index into ORDER, -1 during the intro
  private wait = 0; // seconds before the next thing shows
  private held = 0; // seconds a "hold it for a while" condition has held
  private patchT = 0; // seconds into the fog patch
  private done = false;
  private ticked = new Set<number>(); // finished tasks, by index into ORDER
  private listHidden = false;
  private showing = false; // the current task's instruction is on screen
  private list = document.createElement("div");
  // Where the guide was at the encounter's last checkpoint, and which put-back it has seen
  private saved: { stage: number; ticked: Set<number> } | null = null;
  private seenRestores = 0;

  constructor(
    private car: Car,
    private encounter: Encounter,
    private fog: FogRenderer,
  ) {
    this.list.style.cssText =
      "position: fixed; left: 18px; top: 16px; pointer-events: none; font-family: monospace; font-size: 13px;" +
      "line-height: 1.7; color: #cfd3d6; text-shadow: 0 0 4px #000; white-space: pre; display: none;";
    document.body.insertBefore(this.list, document.getElementById("start"));
  }

  // Every task done: the ending can start
  get complete() {
    return this.done;
  }

  // Take the task list off the screen (the ending)
  hideList() {
    this.listHidden = true;
    this.list.style.display = "none";
  }

  // Low-beam visibility for the fog, or null to leave it to the trip plan.
  get visibility(): number | null {
    if (!this.active) return null;
    const G = CONFIG.guide;
    if (this.id === "patch" && !this.done) return this.patchT < G.patchClearSeconds ? G.patchClear : G.patchWall;
    return G.visibility;
  }

  private get id(): StageId | null {
    return this.stage >= 0 && this.stage < ORDER.length ? ORDER[this.stage] : null;
  }

  // The fastest speed that stops inside the low-beam visibility (IRC 66's 2.5 s to react)
  private safeKmh(lowBeamMetres: number) {
    return Math.floor(maxSafeSpeedKmh(lowBeamMetres));
  }

  update(dt: number) {
    tickHint();
    const e = this.encounter;
    const car = this.car;
    const G = CONFIG.guide;

    // A new guided drive starts when the rewind hands over the road
    if (e.attempt >= GUIDE.guidedFromTry && e.attempt !== this.forAttempt && e.driving) this.begin();
    if (!this.active) return;
    // A crash rewound to the last checkpoint: back to that task, with the list as it was then
    if (e.restores !== this.seenRestores) {
      this.seenRestores = e.restores;
      if (this.saved) {
        this.stage = this.saved.stage;
        this.ticked = new Set(this.saved.ticked);
        this.done = false;
        this.showing = false;
        this.held = 0;
        this.patchT = 0;
        this.wait = 0;
        hideHint();
      }
    }
    e.hold = !LETS_TRAFFIC_COME.includes(this.id as StageId);
    if (!e.driving) {
      hideHint();
      this.list.style.display = "none"; // the crash, replay and rewind have the screen
      return;
    }
    if (dt === 0) return;
    this.render();
    if (this.done) return;

    if (this.wait > 0) {
      this.wait -= dt;
      if (this.wait <= 0) this.next();
      return;
    }
    const id = this.id;
    if (!id) return;

    const kmh = car.speedKmh;
    const safe = this.safeKmh(G.visibility);
    const inOtherLane = car.laneX !== CONFIG.road.laneX;
    let finished = false;
    let urgent: string | null = null;

    switch (id) {
      case "slow":
        this.held = kmh <= safe + G.marginKmh ? this.held + dt : 0;
        finished = this.held > G.slowHold;
        break;
      case "lowBeam":
        finished = !car.highBeam;
        break;
      case "fogLamps":
        finished = car.fogLamps;
        break;
      case "demist":
        finished = car.demister && car.mist.level < G.mistClear;
        if (!finished && !this.showing && car.mist.level < G.startMist) {
          // The windscreen mists over first, then the task shows
          car.mist.level = Math.min(G.startMist, car.mist.level + (G.startMist * dt) / G.mistBuild);
          return hideHint();
        }
        car.mist.rising = true; // from here on it mists up again if the demister goes off
        break;
      case "steady":
        this.held = kmh <= safe + G.marginKmh && kmh >= G.steadyMinKmh && !inOtherLane ? this.held + dt : 0;
        finished = this.held > G.steadySeconds;
        break;
      case "distance":
        // The task only shows once the tail lights are actually in sight: later on high beam
        if (!this.showing && e.truckGap > this.fog.visibility) return hideHint();
        if (e.truckBrakingAhead) {
          // No pause: the brake task has to show at once
          this.ticked.add(this.stage);
          this.next();
          return;
        }
        break;
      case "brake":
        finished = e.state === "stopped";
        break;
      case "hazards":
        if (kmh > 3) {
          // Only while stopped. If the player drove on once the road cleared, move on without a tick
          if (e.state === "waiting") this.next();
          return hideHint();
        }
        finished = car.hazards;
        break;
      case "pullAway":
        if (e.state === "stopped" || e.state === "leaving") return hideHint(); // the truck is still there
        finished = kmh > G.pullAwayKmh && !car.hazards;
        break;
      case "patch": {
        this.patchT += dt;
        const wall = this.patchT >= G.patchClearSeconds;
        if (wall && kmh > this.safeKmh(G.patchWall) + G.marginKmh) urgent = GUIDE.tooFastWall;
        finished = this.patchT > G.patchClearSeconds + G.patchWallSeconds && !urgent;
        break;
      }
      case "pileup": {
        const gap = e.pileupGap;
        if (gap === Infinity && e.state !== "pileup") {
          // You went round it (the guide said not to): on with the drive, no ticks
          if (this.showing) this.skipPileup();
          return hideHint();
        }
        if (!this.showing && gap > CONFIG.pileup.showWithin) return hideHint();
        finished = kmh < 1;
        if (finished && gap < CONFIG.pileup.stopBack) {
          // Stopped, but too close: say so, and give it time to be read
          this.finishNow();
          this.wait = 3.5;
          showHint(GUIDE.tooClosePileup, 3);
          return;
        }
        break;
      }
      case "pileupHazards":
      case "pileupWait":
        if (e.state !== "pileup") {
          this.skipPileup();
          return hideHint();
        }
        if (kmh > 3) urgent = GUIDE.stages.pileupWait.text;
        if (id === "pileupHazards") finished = car.hazards;
        else {
          this.held = kmh < 1 ? this.held + dt : 0;
          if (e.followerStopped) this.patchT += dt; // reused: seconds since the car behind stopped
          if (e.followerStopped && !urgent) urgent = GUIDE.followerStopped;
          if (this.patchT > CONFIG.pileup.waitSeconds || this.held > CONFIG.pileup.waitMax) {
            e.clearPileup();
            finished = true;
          }
        }
        break;
      case "pileupGo":
        finished = kmh > G.pullAwayKmh && !car.hazards;
        break;
      case "cattle":
        if (!this.showing && e.cattleGap > CONFIG.cattle.showWithin) return hideHint();
        if (inOtherLane) urgent = GUIDE.backInLane;
        finished = (kmh < 2 && e.cattleGap > 0) || e.cattleClear;
        break;
      case "cattleWait":
        if (kmh > 3 && !e.cattleClear && e.cattleGap > 0) urgent = GUIDE.cattleNotYet;
        finished = e.cattleClear || e.cattleGap === Infinity;
        break;
      case "wrongWay":
        if (!this.showing && e.bikeGap > CONFIG.wrongWay.showWithin) return hideHint();
        if (inOtherLane) urgent = GUIDE.backInLane;
        else if (kmh > safe + G.marginKmh && e.bikeGap > 0) urgent = GUIDE.bikeSlower;
        finished = e.bikeGap < -4;
        break;
      case "tractor": {
        const gap = e.tractorGap;
        if (gap === Infinity && e.state !== "tractorAhead" && e.state !== "waiting" && e.state !== "cattle") {
          // You overtook it (into the other lane, in fog): on with the drive, no ticks
          this.skipTo("tired");
          return hideHint();
        }
        if (!this.showing && gap > CONFIG.tractor.showWithin) return hideHint();
        if (inOtherLane) urgent = GUIDE.backInLane;
        finished = e.tractorFollowed > CONFIG.tractor.waitTaskAfter || e.state === "tractorPulling";
        break;
      }
      case "tractorWait":
        if (e.tractorGap === Infinity && e.state !== "tractorAhead") {
          this.skipTo("tired"); // you overtook it anyway: on with the drive, no ticks
          return hideHint();
        }
        if (inOtherLane) urgent = GUIDE.backInLane;
        finished = e.state === "tractorPulling";
        break;
      case "tractorPass":
        if (kmh > G.passKmh) urgent = GUIDE.passSlowly;
        finished = e.tractorGap === Infinity;
        break;
      case "tired":
        if (e.state !== "tired") return hideHint(); // not yet
        if (e.drifting) {
          showHint(GUIDE.drifting, 0.2); // even before the task shows: you've nodded off
          return;
        }
        if (!this.showing && car.drowsy < CONFIG.tired.dhabaAt) return hideHint(); // let it creep up first
        if (kmh < 1 && !e.offRoad) urgent = GUIDE.notOnRoad;
        finished = e.dhabaGap < CONFIG.tired.showDhabaWithin || e.offRoad;
        break;
      case "pullIn":
        const pullingOff = car.laneX < CONFIG.road.laneX - 0.5;
        if (e.drifting) urgent = GUIDE.drifting;
        else if (e.dhabaGap < -CONFIG.dhaba.length + 12 && !pullingOff) urgent = GUIDE.missedDhaba;
        else if (kmh < 1 && !e.offRoad) urgent = GUIDE.notOnRoad;
        finished = e.state === "parked";
        break;
      case "parkHazards":
        finished = car.hazards;
        break;
      case "dhabaWait":
        this.held = kmh < 1 && car.hazards ? this.held + dt : 0;
        if (this.held > CONFIG.tired.waitSeconds) {
          e.dhabaWaited();
          finished = true;
        }
        break;
      case "dhabaGo":
        finished = e.state === "waiting" && !car.hazards;
        break;
    }
    if (finished) return this.finishNow();
    this.showing = true;
    showHint(urgent ?? this.text(id), 0.5);
  }

  private begin() {
    const G = CONFIG.guide;
    this.active = true;
    this.forAttempt = this.encounter.attempt;
    this.stage = -1;
    this.done = false;
    this.ticked.clear();
    this.saved = null;
    this.seenRestores = this.encounter.restores;
    this.wait = G.introSeconds;
    // The opening: too fast, on high beam, a clear windscreen, and no traffic yet
    this.car.speed = G.startKmh / 3.6;
    this.car.cruise = true;
    this.car.setHighBeam(true);
    this.car.mist.level = 0;
    this.car.mist.rising = false;
    showHint(GUIDE.intro, G.introSeconds);
  }

  private finishNow() {
    this.held = 0;
    if (this.stage === ORDER.length - 1) {
      this.ticked.add(this.stage);
      this.done = true;
      this.stage = ORDER.length;
      hideHint();
      this.render();
      return;
    }
    this.ticked.add(this.stage); // ticked in the list now, the next one shows after the pause
    this.wait = CONFIG.guide.gapSeconds;
    hideHint();
    this.render();
  }

  // Move on to the next task. Ones the player has already done (low beam before being asked) tick at once.
  private next() {
    this.showing = false;
    this.stage++;
    this.held = 0;
    this.patchT = 0;
    const car = this.car;
    const already: Partial<Record<StageId, boolean>> = {
      lowBeam: !car.highBeam,
      fogLamps: car.fogLamps,
      demist: car.demister && car.mist.level < CONFIG.guide.mistClear,
      pileupHazards: car.hazards,
      parkHazards: car.hazards,
    };
    const id = this.id;
    if (id && already[id]) {
      this.ticked.add(this.stage);
      this.next();
      return;
    }
    // The start of a task: a crash from here on comes back here (if the road is clear right now)
    if (id && this.encounter.saveCheckpoint()) this.saved = { stage: this.stage, ticked: new Set(this.ticked) };
  }

  // Past the pile-up without stopping: on to the tractor, leaving those tasks unticked
  private skipPileup() {
    this.skipTo("tractor");
  }

  private skipTo(id: StageId) {
    this.showing = false;
    this.stage = ORDER.indexOf(id);
    this.held = 0;
    this.patchT = 0;
  }

  private text(id: StageId) {
    const G = CONFIG.guide;
    const metres = id === "patch" && this.patchT >= G.patchClearSeconds ? G.patchWall : G.visibility;
    const stage = id === "patch" && this.patchT >= G.patchClearSeconds ? GUIDE.stages.patchWall : GUIDE.stages[id];
    return stage.text.replace("{safe}", String(this.safeKmh(metres)));
  }

  // The task list, top left: finished tasks ticked, the current one, nothing of what's coming
  private render() {
    const lines = [GUIDE.listTitle];
    ORDER.forEach((id, i) => {
      if (this.ticked.has(i)) lines.push(`${GUIDE.doneMark} ${GUIDE.stages[id].label}`);
      else if (i === this.stage && this.showing) lines.push(`> ${GUIDE.stages[id].label}`);
    });
    this.list.textContent = lines.join("\n");
    this.list.style.display = this.active && !this.listHidden ? "block" : "none";
  }

  dispose() {
    hideHint();
    this.list.remove();
  }
}
