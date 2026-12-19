// Your eyelids, when you're nodding off: two dark lids that close from the top and bottom, and the
// edges of the view going dark as you tire. Driven by car.eyes and car.drowsy (src/drive/encounter.ts).
export class Eyelids {
  private top = lid("top");
  private bottom = lid("bottom");
  private edge = document.createElement("div");

  constructor() {
    this.edge.style.cssText =
      "position: fixed; inset: 0; pointer-events: none; z-index: 3; opacity: 0;" +
      "background: radial-gradient(ellipse at 50% 50%, transparent 45%, #000 100%);";
    document.body.append(this.edge, this.top, this.bottom);
  }

  // shut: 0 open to 1 closed. sleepy: 0 to 1, darkens the edges
  set(shut: number, sleepy: number) {
    // The lids meet a little past the middle, so fully shut is fully black
    const h = `${(shut * 52).toFixed(2)}vh`;
    this.top.style.height = h;
    this.bottom.style.height = h;
    this.edge.style.opacity = (sleepy * 0.75).toFixed(3);
  }

  dispose() {
    this.top.remove();
    this.bottom.remove();
    this.edge.remove();
  }
}

function lid(side: "top" | "bottom") {
  const el = document.createElement("div");
  // A soft edge, so it reads as a lid and not a letterbox
  el.style.cssText =
    `position: fixed; left: -5vw; right: -5vw; ${side}: 0; height: 0; background: #000; pointer-events: none; z-index: 3;` +
    `border-radius: ${side === "top" ? "0 0 50% 50%" : "50% 50% 0 0"} / ${side === "top" ? "0 0 4vh 4vh" : "4vh 4vh 0 0"};` +
    "box-shadow: 0 0 6vh 3vh #000;";
  return el;
}
