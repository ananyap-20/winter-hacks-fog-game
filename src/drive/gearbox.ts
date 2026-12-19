import { CONFIG } from "./config";

// The engine in use: the shared numbers with the chosen character's on top
export function engineSpec() {
  const e = CONFIG.engine;
  return { ...e, ...e[e.character] };
}

// The engine's revs, from the road speed, the gear and how hard you are on the throttle. A made-up
// five-speed box that shifts by itself like an automatic would: up early when you're gentle, later
// when you floor it, down when the revs drop. The rev counter and the engine sound both read from here.
export class Gearbox {
  gear = 1;
  rpm: number = engineSpec().idleRpm;
  load = 0; // 0 off the throttle, 1 floored, eased
  onShift: ((up: boolean) => void) | null = null;
  private shiftT = 0; // seconds left of a gear change
  private shiftUp = true;
  private since = 10; // seconds since the last change

  // Revs in a gear at this road speed (m/s), with the clutch fully up
  rpmIn(gear: number, speed: number) {
    const e = engineSpec();
    const wheelRpm = (speed / (2 * Math.PI * e.wheelRadius)) * 60;
    return wheelRpm * e.ratios[gear - 1] * e.finalDrive;
  }

  // Straight into the right gear for this speed, with no change heard (a new drive, a checkpoint)
  reset(speed: number) {
    const e = engineSpec();
    this.gear = 1;
    while (this.gear < e.ratios.length && this.rpmIn(this.gear, speed) > e.upshift[0]) this.gear++;
    this.rpm = Math.max(this.rpmIn(this.gear, speed), e.idleRpm);
    this.load = 0;
    this.shiftT = 0;
    this.since = 10;
  }

  // throttle 0 to 1; braking makes it change down sooner, as you would for engine braking
  update(dt: number, speed: number, throttle: number, braking: boolean) {
    if (dt <= 0) return;
    const e = engineSpec();
    this.since += dt;
    const top = e.ratios.length;

    // Choose the gear. Not while changing, and not again straight after one (no hunting). Nearly
    // stopped, it's back in first with the clutch in, whatever happened before.
    if (speed * 3.6 < e.clutchKmh && this.gear > 1 && this.shiftT <= 0) {
      this.gear = 1;
      this.since = 0;
    } else if (this.shiftT <= 0 && this.since > e.shiftCooldown) {
      const now = this.rpmIn(this.gear, speed);
      const upAt = e.upshift[0] + (e.upshift[1] - e.upshift[0]) * throttle;
      const downAt = braking ? e.downshift[1] : e.downshift[0] + (e.downshift[1] - e.downshift[0]) * throttle;
      if (this.gear < top && now > upAt && this.rpmIn(this.gear + 1, speed) > downAt + 150) this.change(true);
      else if (this.gear > 1 && now < downAt && speed * 3.6 > e.clutchKmh) this.change(false);
    }

    // The revs it's heading for. In first, at a crawl, the clutch slips: the engine runs above the wheels.
    let target = this.rpmIn(this.gear, speed);
    if (this.gear === 1 && speed * 3.6 < e.clutchKmh) {
      const slip = 1 - (speed * 3.6) / e.clutchKmh;
      target = Math.max(target, e.idleRpm + throttle * slip * (e.launchRpm - e.idleRpm));
    }
    target = Math.min(Math.max(target, e.idleRpm), e.redline);

    let load = throttle;
    let settle = e.rpmSettle;
    if (this.shiftT > 0) {
      this.shiftT -= dt;
      const t = 1 - Math.max(this.shiftT, 0) / (this.shiftUp ? e.shiftTime : e.shiftTime * 0.7);
      if (this.shiftUp) {
        load = t < 0.75 ? 0 : throttle; // foot off while the clutch is in, then back on
        settle = e.rpmSettle * 2.5; // the revs fall away rather than snap
      } else {
        load = t < 0.4 ? Math.max(throttle, 0.55) : throttle; // a blip to match the revs
        settle = e.rpmSettle * 1.5;
      }
    }
    this.rpm += (target - this.rpm) * (1 - Math.exp(-dt / settle));
    this.load += (load - this.load) * (1 - Math.exp(-dt / e.loadSettle));
  }

  private change(up: boolean) {
    this.gear += up ? 1 : -1;
    this.shiftUp = up;
    this.shiftT = up ? CONFIG.engine.shiftTime : CONFIG.engine.shiftTime * 0.7;
    this.since = 0;
    this.onShift?.(up);
  }
}
