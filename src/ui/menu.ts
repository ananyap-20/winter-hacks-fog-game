import "./menu.css";
import { MENU } from "../story/menu";
import { getTonight, type Tonight } from "../plan/tonight";
import { forecastLines } from "../plan/briefing";
import { loadSession, type PlanSession } from "../plan/session";
import { MenuMusic } from "../audio/menuMusic";
import { ROAD, roadById, saveRoad } from "../drive/roads";
import { setGuess } from "../drive/runLog";

// The start of the game, and the pause screen you get when you press Esc.
//   about this simulation -> title screen -> "start driving" -> black, a short briefing -> "press S to drive"
//   -> the screen fades up from black into the car.
// The game itself only runs while `playing` is true.
type Step = "about" | "title" | "briefing" | "ready" | "game";

// Set just before the page reloads for a new road, and used once
function takeSkipAbout() {
  try {
    const yes = sessionStorage.getItem("fog.skipAbout") !== null;
    sessionStorage.removeItem("fog.skipAbout");
    return yes;
  } catch {
    return false;
  }
}

export class Menu {
  playing = false;

  private root = document.getElementById("start")!;
  private fade = document.createElement("div"); // black over everything, faded out when the drive starts
  private started = false; // the drive has begun at least once: Esc now shows the pause screen
  private timers: number[] = [];
  private tonight: Tonight | null = null; // tonight's forecast, once it has arrived. null until then
  private music = new MenuMusic(); // quiet synth, from the first click until the drive starts
  private road = ROAD.id; // the road this page was loaded with (src/drive/roads.ts)
  private step: Step = takeSkipAbout() ? "title" : "about"; // after a road change the page reloads: straight back to the title

  constructor(private canvas: HTMLCanvasElement) {
    this.fade.style.cssText =
      "position: fixed; inset: 0; background: #000; pointer-events: none; opacity: 0; z-index: 30;";
    document.body.append(this.fade);

    // Start fetching tonight's forecast now, so it is usually back by the briefing. Never waited for.
    setGuess(loadSession()?.guessM ?? null); // the planner's guess, for the run summary
    this.fetchTonight();
    // Browsers keep sound off until the first click or key press, so the music starts then
    const startMusic = () => {
      if (!this.needsLaptop && !this.started) this.music.start();
      window.removeEventListener("pointerdown", startMusic);
      window.removeEventListener("keydown", startMusic);
    };
    window.addEventListener("pointerdown", startMusic);
    window.addEventListener("keydown", startMusic);

    document.addEventListener("pointerlockchange", () => {
      this.playing = document.pointerLockElement === this.canvas;
      if (this.playing && !this.started) this.beginDrive();
      this.render();
    });
    window.addEventListener("keydown", (e) => this.onKey(e));
    this.render();
  }

  private fetchTonight() {
    this.tonight = null;
    const road = this.road;
    getTonight(undefined, road).then((t) => { if (road === this.road) this.tonight = t; }, () => {});
  }

  private beginDrive() {
    this.started = true;
    this.music.stop(2);
    this.step = "game";
    // Fade up from black into the car
    this.fade.style.transition = "none";
    this.fade.style.opacity = "1";
    void this.fade.offsetWidth;
    this.fade.style.transition = `opacity ${MENU.fadeInSeconds}s ease-out`;
    this.fade.style.opacity = "0";
  }

  private lock() {
    // Chrome refuses this for a second or so right after Esc. Clicking again works.
    this.canvas.requestPointerLock()?.catch(() => {});
  }

  private make(tag: string, className: string, text = "") {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  }

  private later(seconds: number, fn: () => void) {
    this.timers.push(window.setTimeout(fn, seconds * 1000));
  }

  // A touch screen with no mouse: the drive can't be played there
  private needsLaptop =
    window.matchMedia("(pointer: coarse)").matches && !window.matchMedia("(any-pointer: fine)").matches;

  private renderNeedsLaptop() {
    const N = MENU.needsLaptop;
    const planner = this.make("a", "link", N.planner) as HTMLAnchorElement;
    planner.href = "./";
    this.root.replaceChildren(this.make("h1", "headline", N.headline), this.make("p", "description", N.text), planner);
  }

  private render() {
    document.body.classList.toggle("in-menu", !this.playing);
    this.root.style.display = this.playing ? "none" : "flex";
    this.root.classList.toggle("dark", this.step === "about" || this.step === "briefing" || this.step === "ready");
    if (this.playing) return;

    if (this.needsLaptop) return this.renderNeedsLaptop();
    if (this.started) return this.renderPause();
    if (this.step === "about") return this.renderAbout();
    if (this.step === "title") return this.renderTitle();
    // The briefing and "ready" draw themselves as they go
  }

  private renderTitle() {
    const parts: HTMLElement[] = [
      this.make("div", "gamename", MENU.name),
      this.make("div", "place", MENU.place),
      this.make("h1", "headline", MENU.headline),
      this.make("p", "description", MENU.description),
    ];
    const plan = loadSession();
    if (plan) parts.push(this.planSummary(plan));
    const button = this.make("button", "", MENU.start);
    button.addEventListener("click", () => this.startBriefing());
    // The planner is its own page: it saves the trip and the guess, and links back here
    const planner = this.make("a", "link", plan ? MENU.changePlan : MENU.plan) as HTMLAnchorElement;
    planner.href = "./";
    parts.splice(plan ? 4 : 3, 0, this.roadPicker());
    parts.push(button, planner, this.controls(), this.make("div", "footer", MENU.footer));
    this.root.replaceChildren(...parts);
  }

  // The roads to choose from. The pick is kept for the briefing, and for the planner's session if there is one.
  private roadPicker() {
    const box = this.make("div", "roads");
    box.append(this.make("div", "roads-label", MENU.roadsLabel));
    const row = this.make("div", "road-row");
    for (const r of MENU.roads) {
      const b = this.make("button", r.id === this.road ? "road selected" : "road");
      b.append(this.make("span", "road-name", r.name), this.make("span", "road-note", r.note));
      b.setAttribute("aria-pressed", String(r.id === this.road));
      b.addEventListener("click", () => this.pickRoad(r.id));
      row.append(b);
    }
    box.append(row);
    return box;
  }

  private pickRoad(id: string) {
    if (id === this.road) return;
    // The bends and hills are patched into the shaders when the page loads, so a new road needs a reload.
    saveRoad(id);
    try {
      sessionStorage.setItem("fog.skipAbout", "1");
    } catch {
      // the about screen shows again: harmless
    }
    window.location.reload();
  }

  // What the player planned on the planner page, and their guess, which the run is compared with
  private planSummary(plan: PlanSession) {
    const route = plan.corridor
      .split("-")
      .map((w) => w[0].toUpperCase() + w.slice(1))
      .join(" to ");
    const time = new Date(plan.departureISO).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });
    const box = this.make("div", "plan");
    box.append(this.make("div", "", MENU.yourPlan.replace("{route}", route).replace("{time}", time)));
    if (plan.guessM !== null) {
      box.append(this.make("div", "", MENU.yourGuess.replace("{m}", String(plan.guessM)).replace("{kmh}", String(plan.guessSpeedKmh))));
    }
    return box;
  }

  // What the simulation is for, and a few facts about the roads it's set on
  private renderAbout() {
    const A = MENU.about;
    const box = this.make("div", "about");
    box.append(this.make("div", "place", A.label));
    for (const text of A.paragraphs) box.append(this.make("p", "", text));
    const facts = this.make("div", "facts");
    for (const [figure, text] of A.facts) {
      const row = this.make("div", "fact");
      row.append(this.make("span", "figure", figure), this.make("span", "", text));
      facts.append(row);
    }
    box.append(facts, this.make("div", "source", A.source));
    const button = this.make("button", "", A.next);
    button.addEventListener("click", () => this.toTitle());
    box.append(button);
    this.root.replaceChildren(box);
    button.focus({ preventScroll: true });
  }

  private toTitle() {
    this.step = "title";
    this.render();
  }

  private renderPause() {
    const button = this.make("button", "", MENU.resume);
    button.addEventListener("click", () => this.lock());
    this.root.replaceChildren(this.make("h1", "headline", MENU.paused), button, this.controls());
  }

  private controls() {
    const controls = this.make("div", "controls");
    for (const [key, action] of MENU.controls) {
      controls.append(this.make("span", "key", key), this.make("span", "action", action));
    }
    return controls;
  }

  // Black, then the briefing lines one at a time, then the button to drive
  private startBriefing() {
    this.step = "briefing";
    this.render();
    const box = this.make("div", "briefing");
    this.root.replaceChildren(box);
    MENU.briefing.forEach((line, i) => {
      const road = MENU.roads.find((x) => x.id === this.road) ?? MENU.roads[0];
      const text = line === "{route}" ? `${road.name}, on ${road.road}.` : line === "{feature}" ? (roadById(road.id)?.feature ?? "") : line;
      const p = this.make("p", line === "{forecast}" ? "line forecast" : "line", line === "{forecast}" ? "" : text);
      box.append(p);
      this.later(MENU.briefingFirst + i * MENU.briefingEach, () => {
        if (line === "{forecast}") this.showForecast(p); // uses whatever has arrived by now, else the fallback
        p.classList.add("shown");
      });
    });
    const skip = this.make("div", "hint", MENU.skipHint);
    skip.id = "skip-hint";
    this.root.append(skip);
    this.later(MENU.briefingFirst + MENU.briefing.length * MENU.briefingEach + MENU.briefingHold, () => this.ready());
  }

  // Fills the forecast line (and, for a real forecast, the small source line under it)
  private showForecast(p: HTMLElement) {
    const { line, source } = forecastLines(this.tonight);
    p.textContent = line;
    if (source && !p.querySelector(".source")) p.append(this.make("div", "source", source));
  }

  // The last screen before the drive, under the briefing: S, Enter or the button locks the mouse and
  // starts it. Skipping the briefing shows all its lines at once.
  private ready() {
    if (this.step !== "briefing") return;
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.step = "ready";
    const forecast = this.root.querySelector<HTMLElement>(".line.forecast");
    if (forecast && !forecast.textContent) this.showForecast(forecast); // skipped before its turn
    this.root.querySelectorAll(".line").forEach((p) => p.classList.add("shown"));
    this.root.querySelector("#skip-hint")?.remove();
    const button = this.make("button", "", MENU.drive);
    button.addEventListener("click", () => this.lock());
    this.root.append(button);
    this.render();
  }

  private onKey(e: KeyboardEvent) {
    if (this.playing || e.repeat) return;
    if (this.step === "about" && (e.code === "Enter" || e.code === "Space")) {
      e.preventDefault();
      this.toTitle();
      return;
    }
    if (this.step === "briefing" && (e.code === "Enter" || e.code === "Space" || e.code === "KeyS")) {
      this.ready();
      return;
    }
    if (this.step === "ready" && (e.code === "KeyS" || e.code === "Enter")) {
      this.lock(); // a key press counts as a user gesture, so the browser allows the lock
      return;
    }
  }
}
