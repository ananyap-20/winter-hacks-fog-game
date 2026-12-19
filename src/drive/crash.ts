import { crashSound } from "../audio/cabin";
import { CONFIG } from "./config";
import { REWIND } from "../story/rewind";
import { HAZARDS } from "../story/hazards";
import { GHOSTS } from "../story/ghosts";

// What the player sees and hears when a drive ends. Kept simple on purpose:
// the proper rewind effect and sound design can replace this later.
export class CrashScreen {
  private black = document.createElement("div");
  private title = document.createElement("div");
  private detail = document.createElement("div");
  private message = document.createElement("div");
  private button = document.createElement("button");
  private replayButton = document.createElement("button");
  private buttons = document.createElement("div");
  private canReplay = false;
  onRetry: () => void = () => {};
  onReplay: () => void = () => {};

  constructor() {
    const text = "font-family: monospace; color: #cfd3d6; text-shadow: 0 0 4px #000; text-align: center;";
    const overlay = "position: fixed; opacity: 0; pointer-events: none;";

    this.black.style.cssText = `${overlay} ${text} inset: 0; background: #000; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px;`;
    this.title.style.cssText = "font-size: 22px; opacity: 0; transition: opacity 0.8s;";
this.detail.style.cssText = "font-size: 14px; line-height: 1.8; color: #9ba0a4; opacity: 0; transition: opacity 0.8s; white-space: pre-line; max-width: 52ch;";
    this.buttons.style.cssText = "display: flex; gap: 14px; margin-top: 22px;";
    const style = (b: HTMLButtonElement, label: string, then: () => void) => {
      b.textContent = label;
      b.style.cssText =
        "padding: 10px 26px; background: transparent; color: #cfd3d6; border: 1px solid #cfd3d6;" +
        "font: inherit; font-size: 14px; letter-spacing: 0.15em; cursor: pointer; opacity: 0; pointer-events: none; transition: opacity 0.8s;";
      b.addEventListener("mouseenter", () => (b.style.background = "#1f2224"));
      b.addEventListener("mouseleave", () => (b.style.background = "transparent"));
      b.addEventListener("click", () => {
        this.setButton(false);
        document.querySelector("canvas")?.requestPointerLock()?.catch(() => {}); // back into the game
        then();
      });
    };
    style(this.replayButton, GHOSTS.replayButton, () => this.onReplay());
    style(this.button, REWIND.tryAgain, () => this.onRetry());
    this.buttons.append(this.replayButton, this.button);
    this.black.append(this.title, this.detail, this.buttons);

    this.message.style.cssText = `${overlay} ${text} left: 0; right: 0; top: 12%; font-size: 16px; line-height: 1.8; white-space: pre-line; transition: opacity 0.5s;`;

    // Under the start screen, so "click to start" still shows if you press Esc.
    const start = document.getElementById("start");
    document.body.insertBefore(this.black, start);
    document.body.insertBefore(this.message, start);
  }

  private setButton(on: boolean) {
    for (const b of [this.button, this.replayButton]) {
      const show = on && (b === this.button || this.canReplay);
      b.style.opacity = show ? "1" : "0";
      b.style.pointerEvents = show ? "auto" : "none";
      b.style.display = b === this.replayButton && !this.canReplay ? "none" : "";
    }
  }

  crash(detail: string, tip = "", canReplay = false) {
    this.canReplay = canReplay;
    this.say("");
    this.title.textContent = "";
    const what = document.createElement("div");
    what.textContent = detail;
    const next = document.createElement("div");
    next.style.cssText = "margin-top: 16px; color: #cfd3d6;";
    next.textContent = tip ? `${HAZARDS.tipLabel}: ${tip}` : "";
    this.detail.replaceChildren(what, next);
    this.black.style.transition = "none"; // to black instantly
    this.black.style.opacity = "1";
    // The text and button fade in by themselves after a moment. They can't wait on the game loop:
    // letting go of the mouse pauses it.
    const delay = `${REWIND.detailAfter}s`;
    this.detail.style.transition = `opacity 0.8s ${delay}`;
    for (const b of [this.button, this.replayButton]) b.style.transition = `opacity 0.8s ${delay}`;
    this.detail.style.opacity = "1";
    this.setButton(true);
    this.black.style.zIndex = "20"; // over the pause screen, so the button can be clicked
    this.black.style.pointerEvents = "auto";
    // The mouse is locked to the game while you drive. Let go of it so you can click
    document.exitPointerLock();
    playBang();
  }

  // Call every frame while crashed, with the seconds since the crash.
  tick(seconds: number) {
    void seconds; // the fade-in is timed in CSS now
  }

  // Black with a line of text, fading in. Used between the rewind and the new drive.
  caption(line: string) {
    this.detail.style.transition = "opacity 0.3s";
    this.detail.style.opacity = "0";
    this.title.textContent = line;
    this.title.style.transition = `opacity ${REWIND.captionFadeIn}s`;
    this.black.style.transition = "none";
    this.black.style.opacity = "1";
    this.title.style.opacity = "1";
  }

  // The black lifting, over `seconds`, so the new drive fades in.
  lift(seconds: number) {
    this.black.style.transition = `opacity ${seconds}s`;
    this.black.style.opacity = "0";
    this.title.style.transition = `opacity ${Math.min(seconds, 0.6)}s`;
    this.title.style.opacity = "0";
    this.detail.style.opacity = "0";
  }

  // Take the black away for the rewind, quickly, so the picture is there for it.
  reveal() {
    this.black.style.pointerEvents = "none";
    this.black.style.transition = "opacity 0.35s";
    this.black.style.opacity = "0";
    this.title.style.opacity = "0";
    this.detail.style.opacity = "0";
  }

  clear() {
    this.black.style.transition = "opacity 0.8s";
    this.black.style.opacity = "0";
    this.title.style.opacity = "0";
    this.detail.style.opacity = "0";
  }

  // A line of text at the top of the screen. Empty string hides it.
  say(line: string) {
    if (line) this.message.textContent = line;
    this.message.style.opacity = line ? "1" : "0";
  }
}

// The crash itself: a heavy, muffled thud (src/audio/cabin.ts)
function playBang() {
  crashSound(CONFIG.crash.volume);
}
