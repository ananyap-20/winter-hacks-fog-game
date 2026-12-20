import * as THREE from "three";
import { CONFIG } from "./config";
import { Kit, cabinMat, glowMat } from "./interiorKit";
import { makeLabel } from "./textures";

// The small things that make the car feel lived in, but looked after:
// air vents, radio and climate controls, cup holders with spare change and a water bottle,
// the mirror with prayer beads hanging from it, a phone in its holder, sun visors, door handles, speakers, seat belts, floor mats, a tissue box
// and a shawl on the back seat.
// Same coordinates as interior.ts: metres, x right, y up, -z forward, driver at x = dx.

interface Frame {
  dx: number; // driver's seat offset
  wsTilt: number; // windshield lean, radians
  wsBottom: THREE.Vector2; // windshield bottom edge, as (y, z)
  lift: number; // how much the dashboard has been raised
}

const FRONT = -0.615; // the face of the dashboard, where the centre stack sits

export function buildDetails(g: THREE.Group, { dx, wsTilt, wsBottom, lift }: Frame) {
  const k = new Kit(g);
  const d = CONFIG.interior.details;
  const c = CONFIG.interior.colors;

  const frame = cabinMat(d.ventFrame, "plastic");
  const hole = cabinMat(d.ventInside);
  const knob = cabinMat(d.knob, "plastic");
  const chrome = cabinMat(d.chrome);
  const panel = cabinMat(d.headUnit, "plastic");
  const trim = cabinMat(c.trim, "plastic");
  const accent = cabinMat(c.accent, "plastic");
  const bezel = cabinMat(c.bezel, "plastic");
  bezel.emissiveIntensity = 0;

  // Dashboard-mounted things ride with the raised dashboard
  const dashGroup = new THREE.Group();
  dashGroup.position.y = lift;
  g.add(dashGroup);
  const kd = k.on(dashGroup);
  const STACK = FRONT + CONFIG.interior.stackReach; // the face of the centre stack, out from the dash
  // Everything on the stack is built at full size and then scaled down about the middle of the
  // stack's face, so the whole unit fits the narrow stack of a small hatchback.
  const stackScale = 0.9;
  const stackGroup = new THREE.Group();
  stackGroup.position.set(0, 0.62 * (1 - stackScale), STACK * (1 - stackScale));
  stackGroup.scale.setScalar(stackScale);
  dashGroup.add(stackGroup);
  const ks = k.on(stackGroup);
  // ── The centre stack itself is modelled in interior.ts, as one piece with the console.
  // Everything below sits set into its face.

  // ── Centre air vents: a frame, a dark opening and angled slats
  const vent = (x: number, y: number) => {
    const w = 0.11, h = 0.065;
    ks.rbox(w, h, 0.02, 0.008, frame, x, y, STACK);
    ks.box(w - 0.016, h - 0.016, 0.005, hole, x, y, STACK + 0.011);
    for (let i = -1; i <= 1; i++) {
      ks.box(w - 0.02, 0.004, 0.014, frame, x, y + i * 0.015, STACK + 0.012, [-0.35, 0, 0]);
    }
    ks.box(0.014, 0.009, 0.01, knob, x, y, STACK + 0.02); // the little tab you aim it with
  };
  vent(-0.094, 0.715);
  vent(0.094, 0.715);

  // Hazard switch: the red triangle button at the top of the stack, between the vents and above the
  // radio, where many cars have it. The triangle lights up softly red while the hazards are on.
  ks.rbox(0.07, 0.046, 0.01, 0.01, accent, 0, 0.715, STACK);
  ks.rbox(0.06, 0.036, 0.014, 0.008, knob, 0, 0.715, STACK + 0.004);
  const hazardGlyph = makeLabel(32, 28, (ctx) => {
    ctx.fillStyle = "#101012";
    ctx.fillRect(0, 0, 32, 28);
    ctx.strokeStyle = "#c8402e";
    ctx.lineWidth = 3;
    ctx.lineJoin = "miter";
    ctx.beginPath();
    ctx.moveTo(16, 3);
    ctx.lineTo(29, 25);
    ctx.lineTo(3, 25);
    ctx.closePath();
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(16, 11);
    ctx.lineTo(23, 21);
    ctx.lineTo(9, 21);
    ctx.closePath();
    ctx.stroke();
  });
  const hazardGlyphMat = glowMat(0xffffff, 0.5, hazardGlyph);
  ks.add(new THREE.Mesh(new THREE.PlaneGeometry(0.04, 0.034), hazardGlyphMat), 0, 0.715, STACK + 0.0115);

  // ── Radio: a dim amber display, buttons and two knobs
  // A gloss-black surround with a satin rim holds the vents, radio and climate controls together
  ks.rbox(0.305, 0.29, 0.006, 0.02, accent, 0, 0.615, STACK - 0.006);
  ks.rbox(0.293, 0.278, 0.008, 0.016, bezel, 0, 0.615, STACK - 0.004);
  ks.rbox(0.3, 0.085, 0.015, 0.006, panel, 0, 0.62, STACK);
  const radioText = makeLabel(64, 16, (ctx) => {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, 64, 16);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 10px monospace";
    ctx.textBaseline = "middle";
    ctx.fillText("FM 93.5", 6, 8);
  });
  ks.box(0.1, 0.025, 0.002, glowMat(d.radioText, d.radioBrightness, radioText), 0, 0.634, STACK + 0.008);
  // A few tiny green status lights beside the display
  for (const [x, y] of [[0.075, 0.642], [0.09, 0.642], [0.075, 0.627], [0.09, 0.627]]) {
    ks.box(0.007, 0.007, 0.002, glowMat(0x3cff8a, 1.3), x, y, STACK + 0.008);
  }
  for (let i = 0; i < 6; i++) {
    ks.box(0.026, 0.012, 0.006, knob, -0.1 + i * 0.04, 0.6, STACK + 0.009);
  }
  for (const x of [-0.125, 0.125]) {
    ks.disc(0.015, 0.014, knob, x, 0.632, STACK + 0.012);
    ks.disc(0.017, 0.003, chrome, x, 0.632, STACK + 0.006);
  }

  // ── Climate controls: fan, temperature, air direction
  ks.rbox(0.3, 0.07, 0.012, 0.005, panel, 0, 0.53, STACK);
  for (const x of [-0.09, 0, 0.09]) {
    ks.disc(0.024, 0.004, chrome, x, 0.53, STACK + 0.007);
    ks.disc(0.021, 0.018, knob, x, 0.53, STACK + 0.014);
    ks.box(0.004, 0.014, 0.003, trim, x, 0.54, STACK + 0.024); // pointer
  }
  // Lit rings round two of the knobs: temperature (blue to red) on the left, fan (cyan) on the right
  const ring = (colour: number, x: number, arc: number, turn: number, brightness: number) =>
    ks.add(
      new THREE.Mesh(new THREE.TorusGeometry(0.031, 0.0032, 6, 24, arc), glowMat(colour, brightness)),
      x, 0.53, STACK + 0.011, [0, 0, turn],
    );
  ring(0x3a78ff, -0.09, Math.PI, 0, 1.5);
  ring(0xff4a2a, -0.09, Math.PI, Math.PI, 1.1);
  ring(0x39e6ff, 0.09, Math.PI * 2, 0, 1.5);

  // ── Round vents at each end of the dashboard
  for (const side of [-1, 1]) {
    const x = side * 0.76, y = 0.7;
    kd.add(new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.009, 8, 24), frame), x, y, FRONT + 0.006);
    kd.disc(0.036, 0.01, hole, x, y, FRONT);
    for (const dy of [-0.012, 0.012]) kd.box(0.068, 0.004, 0.012, frame, x, y + dy, FRONT + 0.006);
  }
  // Air freshener clipped to the driver's side vent
  kd.box(0.012, 0.03, 0.012, knob, 0.76, 0.7, FRONT + 0.012);
  kd.disc(0.022, 0.014, cabinMat(d.freshener, "plastic"), 0.76, 0.69, FRONT + 0.026);

  // ── Gear stick, with a leather boot round the base
  k.box(0.14, 0.01, 0.14, trim, 0, 0.507, -0.3);
  const boot = k.add(new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.07, 4, 1, true), cabinMat(c.steeringWheel, "plastic", 12)), 0, 0.545, -0.3, [0, Math.PI / 4, 0]);
  boot.material.side = THREE.DoubleSide;
  k.box(0.022, 0.12, 0.022, trim, 0, 0.6, -0.305, [0.12, 0, 0]);
  k.disc(0.02, 0.006, chrome, 0, 0.638, -0.31, [0, 0, 0], 10); // ring under the knob
  k.ball(0.03, cabinMat(d.gearKnob, "plastic", 12), 0, 0.665, -0.31, 1);

  // ── Cup holders: one with spare change, one with a water bottle
  const holderZ = [-0.17, -0.08];
  for (const z of holderZ) {
    k.disc(0.037, 0.004, hole, 0, 0.506, z, [0, 0, 0], 16);
    k.add(new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.005, 6, 24), trim), 0, 0.508, z, [Math.PI / 2, 0, 0]);
  }
  // Coins: a few one- and five-rupee coins, slightly tipped against each other
  const coins: [number, number, number, number, number][] = [
    // x, z offset, radius, tip, brass?
    [-0.01, 0.006, 0.0115, 0.05, 0],
    [0.012, -0.004, 0.0125, 0.18, 1],
    [-0.004, -0.015, 0.011, 0.3, 0],
    [0.004, 0.016, 0.012, 0.12, 1],
    [0.015, 0.012, 0.0105, 0.4, 0],
  ];
  const silver = cabinMat(d.coinSilver);
  const gold = cabinMat(d.coinBrass);
  coins.forEach(([x, dz, r, tip, isBrass], i) => {
    k.disc(r, 0.002, isBrass ? gold : silver, x, 0.51 + i * 0.0022, holderZ[0] + dz, [tip, i * 1.3, tip * 0.6], 14);
  });
  // Water bottle, sitting a few centimetres down in the holder
  const bottle = new THREE.MeshLambertMaterial({
    color: d.bottle,
    emissive: d.bottle,
    emissiveIntensity: CONFIG.interior.selfLight,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    fog: false,
  });
  const bz = holderZ[1];
  k.disc(0.032, 0.19, bottle, 0, 0.58, bz, [0, 0, 0], 10);
  k.disc(0.0325, 0.05, cabinMat(0x3f4c52), 0, 0.59, bz, [0, 0, 0], 10); // label
  k.disc(0.015, 0.03, bottle, 0, 0.69, bz, [0, 0, 0], 8); // neck
  k.disc(0.017, 0.018, cabinMat(d.bottleCap), 0, 0.712, bz, [0, 0, 0], 8);

  // ── Handbrake, behind the cup holders. Hinged at the back, by the seats, lying along the console
  // and rising towards the dash, with the grip and release button at the front end.
  const brake = new THREE.Group();
  k.add(brake, 0, 0.512, 0.2, [0.28, Math.PI, 0]); // hinged at the back, by the seats; the grip points forward and up, clear of the bottle
  const hb = k.on(brake);
  hb.rbox(0.05, 0.014, 0.06, 0.006, trim, 0, -0.004, 0.0); // bracket at the hinge
  hb.rbox(0.026, 0.024, 0.2, 0.009, trim, 0, 0.008, 0.1); // the lever
  hb.rbox(0.036, 0.034, 0.1, 0.014, knob, 0, 0.012, 0.17); // rubber grip
  hb.disc(0.008, 0.008, chrome, 0, 0.012, 0.222, [0, 0, 0], 10); // release button on the end

  // ── Rear-view mirror, turned towards the driver, with prayer beads hanging from it
  k.box(0.02, 0.07, 0.02, trim, 0, 1.43, -0.335); // hangs from the strip above the glass
  const mirror = k.rbox(0.22, 0.065, 0.03, 0.012, trim, 0, 1.38, -0.355, [0, 0.18, 0]);
  k.on(mirror).box(0.2, 0.05, 0.004, glowMat(d.mirrorGlass, 1.3), 0, 0, 0.016).userData.mirror = "rear"; // see mirrors.ts

  const beads = new THREE.Group(); // swings from where it's tied, under the mirror
  k.add(beads, 0, 1.35, -0.345);
  const bk = k.on(beads);
  const beadMat = cabinMat(d.bead);
  const count = 18;
  for (let i = 0; i < count; i++) {
    const t = (i / count) * Math.PI * 2;
    bk.ball(0.0065, beadMat, 0.022 * Math.sin(t), -0.055 * (1 - Math.cos(t)), 0);
  }

  // ── Wiper blades, parked along the bottom of the windshield
  const wiper = cabinMat(0x0e0e10, "plastic");
  for (const [x, turn] of [[-0.4, 0.04], [0.2, 0.04]] as const) {
    k.box(0.56, 0.01, 0.022, wiper, x, wsBottom.x + 0.012, wsBottom.y - 0.03, [0, 0, turn]); // outside, on the cowl
    k.box(0.01, 0.01, 0.1, wiper, x + 0.27, wsBottom.x + 0.014, wsBottom.y - 0.07, [0, 0.4, 0]); // the arm, down to its spindle
  }

  // ── Phone in a holder on the dashboard, screen off
  // A suction cup on the dash top, a short arm with a ball joint, and a cradle: a back plate, two
  // side clamps whose lips grip the phone's edges, and two feet it rests on. Turned towards the driver.
  const holderMat = cabinMat(c.phoneHolder, "plastic");
  const holder = new THREE.Group();
  k.add(holder, 0.13, 0.775 + lift, -0.74); // standing on the (raised) dash top
  const h = k.on(holder);
  h.disc(0.034, 0.008, holderMat, 0, 0.004, 0, [0, 0, 0], 20); // suction cup, lying flat
  h.disc(0.02, 0.014, holderMat, 0, 0.014, 0, [0, 0, 0], 16); // its locking ring
  h.mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.075, 10), holderMat, 0, 0.055, 0.008, [0.2, 0, 0]); // arm
  h.ball(0.014, holderMat, 0, 0.095, 0.016); // ball joint
  const cradle = new THREE.Group();
  h.add(cradle, 0, 0.17, 0.03, [-0.3, 0.3, 0]);
  const cr = k.on(cradle);
  cr.rbox(0.07, 0.11, 0.012, 0.008, holderMat, 0, 0, 0); // back plate
  for (const s of [-1, 1]) {
    cr.rbox(0.012, 0.075, 0.026, 0.004, holderMat, s * 0.044, 0, 0.01); // side clamp
    cr.rbox(0.007, 0.065, 0.006, 0.002, holderMat, s * 0.036, 0, 0.022); // its lip, over the phone's edge
    cr.rbox(0.016, 0.012, 0.024, 0.003, holderMat, s * 0.022, -0.084, 0.01); // foot
    cr.rbox(0.016, 0.01, 0.005, 0.002, holderMat, s * 0.022, -0.078, 0.021); // foot lip
  }
  const phone = cr.rbox(0.075, 0.155, 0.009, 0.006, cabinMat(d.phone), 0, -0.002, 0.0125);
  k.on(phone).rbox(0.069, 0.145, 0.001, 0.004, glowMat(d.phoneScreen, 1), 0, 0.001, 0.005);

  // ── Sun visors, folded up. Vanity mirror cover underneath, a toll receipt tucked into the driver's
  for (const side of [-1, 1]) {
    const visor = k.rbox(0.5, 0.02, 0.2, 0.009, trim, side * dx, 1.472, -0.22, [-0.15, 0, 0]); // flat against the arched roof
    const v = k.on(visor);
    v.box(0.16, 0.004, 0.08, knob, -side * 0.08, -0.012, 0.01);
    v.box(0.012, 0.012, 0.04, trim, side * 0.23, 0.014, 0.06); // hinge
    if (side === 1) v.box(0.05, 0.002, 0.09, cabinMat(d.paper), 0.13, -0.012, -0.1, [0, 0.15, 0]);
  }

  // ── Roof light, switched off
  k.box(0.16, 0.025, 0.09, trim, 0, 1.488, -0.2);
  const domeLensMat = glowMat(d.domeLens, 0.7); // lit warm by setDome() when the cabin light is on
  k.box(0.1, 0.004, 0.05, domeLensMat, 0, 1.474, -0.2);

  // ── Grab handles above the passenger door and both rear doors
  for (const [side, z] of [[-1, 0.05], [-1, 1.0], [1, 1.0]] as const) {
    const x = side * 0.8;
    k.rbox(0.02, 0.02, 0.2, 0.008, trim, x, 1.35, z);
    for (const end of [-0.09, 0.09]) k.box(0.02, 0.05, 0.02, trim, x - side * 0.012, 1.385, z + end);
  }

  // ── Doors: speakers, handles, lock pins, window switches
  const grille = cabinMat(d.headUnit, "grille", 60);
  for (const side of [-1, 1]) {
    const face = side * 0.85; // inner face of the door panel
    for (const z of [-0.6, 0.75]) {
      k.disc(0.072, 0.006, trim, face - side * 0.002, 0.5, z, [0, 0, Math.PI / 2], 14);
      k.disc(0.064, 0.006, grille, face - side * 0.005, 0.5, z, [0, 0, Math.PI / 2], 14);
    }
    for (const z of [-0.32, 0.62]) {
      k.box(0.006, 0.04, 0.1, hole, face, 0.88, z);
      k.box(0.012, 0.022, 0.07, chrome, face - side * 0.006, 0.88, z);
    }
    k.box(0.008, 0.025, 0.008, knob, face - side * 0.02, 1.0, 0.35); // lock pin
  }
  // Window switches: four on the driver's armrest, one on the passenger's
  // They sit in a gloss-black panel with a satin rim, set into the front of the armrest pad.
  k.rbox(0.07, 0.006, 0.145, 0.006, accent, 0.818, 0.812, -0.06);
  k.rbox(0.062, 0.008, 0.135, 0.005, bezel, 0.818, 0.815, -0.06);
  for (const [x, z] of [[0.807, -0.1], [0.829, -0.1], [0.807, -0.03], [0.829, -0.03]]) {
    k.rbox(0.015, 0.009, 0.026, 0.003, knob, x, 0.82, z);
  }
  k.box(0.03, 0.008, 0.05, panel, -0.81, 0.829, -0.05);
  k.box(0.014, 0.008, 0.025, knob, -0.81, 0.835, -0.05);

  // ── Seat belts hanging down the pillars, and the passenger's buckle
  for (const side of [-1, 1]) {
    k.box(0.006, 0.7, 0.045, cabinMat(d.seatbelt, "fabric", 30), side * 0.826, 0.93, 0.43);
    k.box(0.012, 0.03, 0.05, chrome, side * 0.83, 1.28, 0.43);
  }
  k.box(0.02, 0.1, 0.03, knob, -0.115, 0.53, 0.3);

  // ── Rubber floor mats
  const mat = cabinMat(c.floorMat, "rubber", 6);
  k.box(0.5, 0.01, 0.55, mat, dx, 0.385, -0.4);
  k.box(0.5, 0.01, 0.55, mat, -dx, 0.385, -0.35);
  for (const x of [-0.45, 0.45]) k.box(0.55, 0.01, 0.4, mat, x, 0.385, 0.75);

  // ── Back of the car: a tissue box on the parcel shelf and a folded shawl on the seat
  const tissueBox = k.rbox(0.22, 0.085, 0.12, 0.01, cabinMat(d.tissueBox, "plastic"), -0.45, 1.053, 1.7, [0, 0.15, 0]);
  const tb = k.on(tissueBox);
  tb.box(0.1, 0.002, 0.03, hole, 0, 0.043, 0);
  tb.box(0.05, 0.035, 0.035, cabinMat(d.tissue, "fabric", 40), 0, 0.055, 0, [0.2, 0.1, 0.3]);
  k.rbox(0.4, 0.04, 0.3, 0.018, cabinMat(0x3a3530, "fabric", 10), 0.45, 0.54, 1.15, [0, -0.2, 0]);

  // ── Stickers on the inside of the windshield: a pollution check (PUC) and a toll tag
  // t: metres up the glass from its bottom edge. Nudged 4 mm towards the driver.
  const onGlass = (t: number) => ({
    y: wsBottom.x + Math.cos(wsTilt) * t,
    z: wsBottom.y + Math.sin(wsTilt) * t + 0.004,
  });
  const puc = makeLabel(32, 32, (ctx) => {
    ctx.fillStyle = "#c8d0bf";
    ctx.beginPath();
    ctx.arc(16, 16, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#5a6a52";
    ctx.font = "bold 9px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("PUC", 16, 13);
    ctx.font = "7px monospace";
    ctx.fillText("12/26", 16, 22);
  });
  const tag = makeLabel(32, 12, (ctx) => {
    ctx.fillStyle = "#d4d4cc";
    ctx.fillRect(0, 0, 32, 12);
    ctx.fillStyle = "#3a3a3a";
    for (let x = 3; x < 29; x += 2 + (x % 3)) ctx.fillRect(x, 3, 1, 6);
  });
  const sticker = (tex: THREE.Texture, w: number, h: number, x: number, t: number) => {
    const m = glowMat(0xffffff, 0.22, tex);
    m.transparent = true;
    const { y, z } = onGlass(t);
    k.add(new THREE.Mesh(new THREE.PlaneGeometry(w, h), m), x, y, z, [wsTilt, 0, 0]);
  };
  sticker(puc, 0.07, 0.07, -0.68, 0.12);
  sticker(tag, 0.09, 0.034, -0.14, 0.72);

  // ── Beads swing like a pendulum: they lean forward when you brake and back when you speed up.
  const b = CONFIG.interior.beads;
  let angle = 0, velocity = 0, time = 0;

  return {
    // The roof light's lens: dull plastic when off, a warm glow when on
    setDome(on: boolean) {
      if (on) domeLensMat.color.set(0xffc870).multiplyScalar(2);
      else domeLensMat.color.set(d.domeLens).multiplyScalar(0.7);
    },
    // The hazard button's triangle: dim when off, a soft red glow when the hazards are on
    setHazards(on: boolean) {
      const v = on ? 2.1 : 0.5;
      hazardGlyphMat.color.setRGB(v, on ? v * 0.7 : v, on ? v * 0.7 : v);
    },
    update(dt: number, accel: number, speed: number) {
      if (dt === 0) return;
      time += dt;
      const target = -accel / 9.81; // forward lean when braking
      velocity += (b.stiffness * (target - angle) - b.damping * velocity) * dt;
      angle += velocity * dt;
      beads.rotation.x = angle;
      beads.rotation.z = Math.sin(time * 1.7) * b.sway * Math.min(speed / 20, 1);
    },
  };
}
