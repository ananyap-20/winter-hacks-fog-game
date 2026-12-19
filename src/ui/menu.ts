import "./menu.css";
import { MENU } from "../story/menu";

// The start of the game, and the pause screen you get when you press Esc.
//   title screen -> "start driving" -> black, a short briefing -> "press S to drive"
//   -> the screen fades up from black into the car.
// The game itself only runs while `playing` is true.
type Step = "title" | "briefing" | "ready" | "game";

export class Menu {
  playing = false;

  private root = document.getElementById("start")!;
  private fade = document.createElement("div"); // black over everything, faded out when the drive starts
  private step: Step = "title";
  private started = false; // the drive has begun at least once: Esc now shows the pause screen
  private timers: number[] = [];

  constructor(private canvas: HTMLCanvasElement) {
    this.fade.style.cssText =
      "position: fixed; inset: 0; background: #000; pointer-events: none; opacity: 0; z-index: 30;";
    document.body.append(this.fade);

    document.addEventListener("pointerlockchange", () => {
      this.playing = document.pointerLockElement === this.canvas;
      if (this.playing && !this.started) this.beginDrive();
      this.render();
    });
    window.addEventListener("keydown", (e) => this.onKey(e));
    this.render();
  }

  private beginDrive() {
    this.started = true;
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

  private render() {
    document.body.classList.toggle("in-menu", !this.playing);
    this.root.style.display = this.playing ? "none" : "flex";
    this.root.classList.toggle("dark", this.step === "briefing" || this.step === "ready");
    if (this.playing) return;

    if (this.started) return this.renderPause();
    if (this.step === "title") return this.renderTitle();
    // The briefing and "ready" draw themselves as they go
  }

  private renderTitle() {
    const parts: HTMLElement[] = [
      this.make("div", "place", MENU.place),
      this.make("h1", "headline", MENU.headline),
      this.make("p", "description", MENU.description),
    ];
    const button = this.make("button", "", MENU.start);
    button.addEventListener("click", () => this.startBriefing());
    parts.push(button, this.controls(), this.make("div", "footer", MENU.footer));
    this.root.replaceChildren(...parts);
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
      const p = this.make("p", "line", line);
      box.append(p);
      this.later(MENU.briefingFirst + i * MENU.briefingEach, () => p.classList.add("shown"));
    });
    const skip = this.make("div", "hint", MENU.skipHint);
    skip.id = "skip-hint";
    this.root.append(skip);
    this.later(MENU.briefingFirst + MENU.briefing.length * MENU.briefingEach + MENU.briefingHold, () => this.ready());
  }

  // The last screen before the drive, under the briefing: S, Enter or the button locks the mouse and
  // starts it. Skipping the briefing shows all its lines at once.
  private ready() {
    if (this.step !== "briefing") return;
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.step = "ready";
    this.root.querySelectorAll(".line").forEach((p) => p.classList.add("shown"));
    this.root.querySelector("#skip-hint")?.remove();
    const button = this.make("button", "", MENU.drive);
    button.addEventListener("click", () => this.lock());
    this.root.append(button);
    this.render();
  }

  private onKey(e: KeyboardEvent) {
    if (this.playing || e.repeat) return;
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
