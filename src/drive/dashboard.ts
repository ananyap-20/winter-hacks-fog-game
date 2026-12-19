import * as THREE from "three";
import { CONFIG } from "./config";

const TEAL = "#5dffd2"; // lit numbers and ticks
const DIM = "#1c7d66"; // minor ticks
const UNLIT = "#123f35"; // warning lights that are off
const NEEDLE = "#ff5a2c";

// The instrument cluster behind the steering wheel: a rev counter and a speedometer (with a small
// digital readout), fuel and temperature between them, warning lights, and the low/high beam indicators.
// It's drawn on a canvas and shown as a texture.
export class Dashboard {
  mesh: THREE.Mesh;
  private ctx: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;
  private lastKmh = -1;
  private lastHigh: boolean | null = null;
  private lastLamps = "";
  // The rev needle doesn't jump: it eases towards the engine's revs, so a gear change reads as the
  // revs falling away over a moment, like a real tacho.
  private rpm = 800;
  private lastTime = performance.now();

  constructor() {
    const { textureWidth: w, textureHeight: h, width } = CONFIG.dashboard;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    this.ctx = canvas.getContext("2d")!;

    // Smooth, so the dials look like glowing glass rather than blocky pixels
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;

    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, (width * h) / w),
      new THREE.MeshBasicMaterial({ map: this.texture, fog: false, toneMapped: false }),
    );
  }

  update(speedKmh: number, highBeam: boolean, lamps: Lamps = NO_LAMPS) {
    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.1);
    this.lastTime = now;
    // The engine's own revs when the car gives them (they already ease), or a guess from the speed
    const target = lamps.rpm ?? engineRpm(speedKmh);
    const before = this.rpm;
    this.rpm += (target - this.rpm) * (1 - Math.exp(-dt / (lamps.rpm !== undefined ? 0.05 : CONFIG.dashboard.revSettle)));
    const kmh = Math.round(speedKmh);
    const lampKey = `${lamps.fog}${lamps.hazard}${lamps.hazardLit}${lamps.demist}${Math.round(lamps.heat * 40)}`;
    if (kmh === this.lastKmh && highBeam === this.lastHigh && lampKey === this.lastLamps && Math.abs(this.rpm - before) < 5) return;
    this.lastLamps = lampKey;
    this.lastKmh = kmh;
    this.lastHigh = highBeam;
    this.draw(speedKmh, highBeam, lamps);
    this.texture.needsUpdate = true;
  }

  private draw(speedKmh: number, highBeam: boolean, lamps: Lamps) {
    const ctx = this.ctx;
    const { textureWidth: w, textureHeight: h, maxKmh } = CONFIG.dashboard;

    // Dark glass, a touch lighter in the middle
    const glass = ctx.createRadialGradient(w / 2, h / 2, 6, w / 2, h / 2, w * 0.6);
    glass.addColorStop(0, "#07110f");
    glass.addColorStop(1, "#020506");
    ctx.fillStyle = glass;
    ctx.fillRect(0, 0, w, h);

    // ── Rev counter on the left, speedometer on the right, like most cars. Between them: fuel and
    // temperature, the warning lights and the beam indicators.
    const rpm = this.rpm;
    bigDial(ctx, 76, 58, 44, rpm / 1000, 7, 0.5, 1, (v) => String(v), 6);
    ctx.fillStyle = DIM;
    ctx.font = "6px Arial, sans-serif";
    ctx.fillText("x1000", 76, 84);
    ctx.fillText("r/min", 76, 92);

    bigDial(ctx, 244, 58, 46, speedKmh, maxKmh, 5, 20, (v) => String(v), Infinity);
    // Digital readout in the speedometer's gap
    ctx.fillStyle = TEAL;
    ctx.font = "bold 15px Arial, sans-serif";
    ctx.fillText(String(Math.round(speedKmh)), 244, 84);
    ctx.font = "6px Arial, sans-serif";
    ctx.fillText("km/h", 244, 97);

    // ── Fuel and temperature, small, side by side in the middle. Decoration: they never change.
    smallDial(ctx, 143, 92, "E", "F", 0.62, 17);
    smallDial(ctx, 177, 92, "C", "H", 0.4 + lamps.heat * 0.55, 17); // temperature: climbs when the engine overheats

    // ── Warning lights, all off: battery, oil, handbrake
    ctx.strokeStyle = UNLIT;
    ctx.fillStyle = UNLIT;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(129, 14, 11, 7); // battery
    ctx.fillRect(131, 12, 2, 2);
    ctx.fillRect(136, 12, 2, 2);
    ctx.beginPath(); // oil can: a drop
    ctx.moveTo(160, 11);
    ctx.quadraticCurveTo(167, 19, 160, 21);
    ctx.quadraticCurveTo(153, 19, 160, 11);
    ctx.fill();
    ctx.beginPath(); // handbrake: a ring with a mark
    ctx.arc(184, 16, 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillRect(183, 12, 2, 5);
    // Engine temperature: a thermometer over waves, amber once the gauge is nearly at H
    ctx.fillStyle = lamps.heat > 0.8 ? "#ff8a20" : UNLIT;
    ctx.fillRect(206, 9, 2, 9);
    ctx.fillRect(203, 11, 3, 1);
    ctx.fillRect(203, 14, 3, 1);
    ctx.fillRect(201, 19, 12, 1.5);
    ctx.beginPath();
    ctx.arc(207, 18, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // ── Beam indicators: low beam in green, high beam in blue
    drawBeamIcon(ctx, 148, 42, false, highBeam ? "#14301a" : "#3cff5a");
    drawBeamIcon(ctx, 176, 42, true, highBeam ? "#3a8cff" : "#10213a");

    // ── Fog lamps (amber), demister (teal), and the turn-signal arrows, which blink in step with the
    // hazard lamps outside
    drawFogIcon(ctx, 142, 63, lamps.fog ? "#ffb030" : "#3a2a10");
    drawDemistIcon(ctx, 180, 63, lamps.demist ? TEAL : UNLIT);
    drawTurnArrows(ctx, lamps.hazard && lamps.hazardLit);
  }
}

// Engine speed for a road speed: a made-up five-speed box, shifting up as you go faster.
// Idles at 800; in each gear the revs climb from about 1500 to 3200.
function engineRpm(kmh: number) {
  if (kmh < 1) return 800;
  const gears = [0, 18, 35, 55, 80, 200];
  let g = 0;
  while (g < gears.length - 2 && kmh > gears[g + 1]) g++;
  const t = (kmh - gears[g]) / (gears[g + 1] - gears[g]);
  return Math.max(800, 1500 + t * 1700 + (g === 0 ? -700 * (1 - t) : 0));
}

// A big round dial: ticks every `step`, numbered every `major`, a needle and a pivot. The scale from
// `red` up is drawn in the needle's colour, as a redline.
function bigDial(
  ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number,
  value: number, max: number, step: number, major: number, label: (v: number) => string, red: number,
) {
  const start = Math.PI * 0.75; // bottom-left
  const sweep = Math.PI * 1.5; // round to bottom-right
  const angleFor = (v: number) => start + (Math.min(v, max) / max) * sweep;
  ctx.font = "bold 9px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineCap = "butt";
  if (red < max) {
    ctx.strokeStyle = "#8a2a14";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 2, angleFor(red), angleFor(max));
    ctx.stroke();
  }
  const steps = Math.round(max / step);
  for (let i = 0; i <= steps; i++) {
    const v = i * step;
    const a = angleFor(v);
    const isMajor = Math.abs(v / major - Math.round(v / major)) < 1e-6;
    const len = isMajor ? 8 : 4;
    ctx.strokeStyle = isMajor ? TEAL : DIM;
    ctx.lineWidth = isMajor ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - len), cy + Math.sin(a) * (r - len));
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.stroke();
    if (isMajor) {
      ctx.fillStyle = TEAL;
      ctx.fillText(label(Math.round(v)), cx + Math.cos(a) * (r - 17), cy + Math.sin(a) * (r - 17));
    }
  }
  const a = angleFor(value);
  ctx.strokeStyle = NEEDLE;
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(a) * 8, cy - Math.sin(a) * 8);
  ctx.lineTo(cx + Math.cos(a) * (r - 5), cy + Math.sin(a) * (r - 5));
  ctx.stroke();
  ctx.fillStyle = "#0a1210";
  ctx.strokeStyle = TEAL;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

// Which of the switches are on, for the little lights in the cluster.
export interface Lamps {
  fog: boolean;
  hazard: boolean;
  hazardLit: boolean; // the blink: on for half of each beat
  demist: boolean;
  heat: number; // engine temperature, 0 normal to 1 the warning
  rpm?: number; // engine revs
}
const NO_LAMPS: Lamps = { fog: false, hazard: false, hazardLit: false, demist: false, heat: 0 };

// A lamp with three rays and a wavy line through them: the fog lamp symbol.
function drawFogIcon(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.5;
  ctx.lineCap = "butt";
  ctx.beginPath();
  ctx.moveTo(x + 2, y - 5);
  ctx.bezierCurveTo(x + 10, y - 5, x + 10, y + 5, x + 2, y + 5);
  ctx.closePath();
  ctx.fill();
  for (const dy of [-4, 0, 4]) {
    ctx.beginPath();
    ctx.moveTo(x, y + dy);
    ctx.lineTo(x - 7, y + dy);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(x - 9, y - 6);
  ctx.quadraticCurveTo(x - 6, y - 3, x - 9, y);
  ctx.quadraticCurveTo(x - 12, y + 3, x - 9, y + 6);
  ctx.stroke();
}

// The two turn-signal arrows, either side of the middle of the cluster: they blink together when the
// hazards are on. They sit low enough to show under the hood over the cluster.
function drawTurnArrows(ctx: CanvasRenderingContext2D, lit: boolean) {
  ctx.fillStyle = lit ? "#3cff5a" : "#0e3416";
  for (const [x, dir] of [[127, -1], [195, 1]] as const) {
    const y = 53;
    ctx.beginPath();
    ctx.moveTo(x + dir * 5, y); // the point
    ctx.lineTo(x - dir * 0.5, y - 6);
    ctx.lineTo(x - dir * 0.5, y - 2.5);
    ctx.lineTo(x - dir * 5, y - 2.5);
    ctx.lineTo(x - dir * 5, y + 2.5);
    ctx.lineTo(x - dir * 0.5, y + 2.5);
    ctx.lineTo(x - dir * 0.5, y + 6);
    ctx.closePath();
    ctx.fill();
  }
}

// A windscreen with three wavy arrows rising on it: the demister symbol.
function drawDemistIcon(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x - 10, y + 7);
  ctx.quadraticCurveTo(x, y - 9, x + 10, y + 7);
  ctx.closePath();
  ctx.stroke();
  for (const dx of [-4, 0, 4]) {
    ctx.beginPath();
    ctx.moveTo(x + dx, y + 5);
    ctx.quadraticCurveTo(x + dx - 2, y + 2, x + dx, y);
    ctx.quadraticCurveTo(x + dx + 2, y - 2, x + dx, y - 4);
    ctx.stroke();
  }
}

// A small half-dial with a red needle, for fuel and temperature.
function smallDial(ctx: CanvasRenderingContext2D, cx: number, cy: number, low: string, high: string, level: number, r = 30) {
  const from = Math.PI * 1.15;
  const sweep = Math.PI * 0.7;
  ctx.lineCap = "butt";
  for (let i = 0; i <= 6; i++) {
    const a = from + (i / 6) * sweep;
    const len = i % 3 === 0 ? 7 : 4;
    ctx.strokeStyle = i % 3 === 0 ? TEAL : DIM;
    ctx.lineWidth = i % 3 === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - len), cy + Math.sin(a) * (r - len));
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.stroke();
  }
  ctx.fillStyle = TEAL;
  ctx.font = "bold 8px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `bold ${r < 20 ? 6 : 8}px Arial, sans-serif`;
  ctx.fillText(low, cx + Math.cos(from) * (r - 9), cy + Math.sin(from) * (r - 9) + 4);
  ctx.fillText(high, cx + Math.cos(from + sweep) * (r - 9), cy + Math.sin(from + sweep) * (r - 9) + 4);

  const a = from + level * sweep;
  ctx.strokeStyle = NEEDLE;
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(a) * (r - 5), cy + Math.sin(a) * (r - 5));
  ctx.stroke();
  ctx.fillStyle = "#0a1210";
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fill();
}

// The standard headlight symbol: a lamp with rays on the left.
// Low beam rays point down, high beam rays are straight.
function drawBeamIcon(ctx: CanvasRenderingContext2D, px: number, py: number, high: boolean, color: string, scale = 0.72) {
  // Drawn at the origin and scaled down, so the size is one number
  ctx.save();
  ctx.translate(px, py);
  ctx.scale(scale, scale);
  const x = 0;
  const y = 0;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = "butt";

  ctx.beginPath();
  ctx.moveTo(x + 3, y - 7);
  ctx.bezierCurveTo(x + 16, y - 7, x + 16, y + 7, x + 3, y + 7);
  ctx.closePath();
  ctx.fill();

  for (const dy of [-5.5, -2, 1.5, 5]) {
    ctx.beginPath();
    ctx.moveTo(x, y + dy);
    ctx.lineTo(x - 11, y + dy + (high ? 0 : 3.5));
    ctx.stroke();
  }
  ctx.restore();
}
