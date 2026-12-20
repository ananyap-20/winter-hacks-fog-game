import * as THREE from "three";
import { CONFIG } from "./config";
import { Kit, cabinMat, roundedOutline, type Corner } from "./interiorKit";
import { buildDetails } from "./interiorDetails";
import { loft, roundRect, surface, smooth, band } from "./loft";

// The inside of the car: the shell (dashboard, doors, seats, roof) in this file,
// and the small things (vents, cup holders, mirror, clutter) in interiorDetails.ts.
// Coordinates are relative to the car: x right, y up, -z forward.
// The car's centre line is x = 0. The driver sits at x = seatOffsetX (right-hand drive).
export interface Interior {
  group: THREE.Group;
  // Where the instrument cluster's screen goes: on the front of its housing, tilted up at the driver.
  clusterMount: { position: THREE.Vector3; tilt: number };
  // Call every frame. accel is the car's acceleration in m/s² (negative when braking).
  update(dt: number, accel: number, speed: number): void;
  // Lights the hazard button's red triangle on the centre stack, or dims it.
  setHazards(on: boolean): void;
  // Lights the roof light's lens, or dims it.
  setDome(on: boolean): void;
}

export function buildInterior(): Interior {
  const g = new THREE.Group();
  const k = new Kit(g);
  const { seatOffsetX: dx } = CONFIG.driver;
  const c = CONFIG.interior.colors;

  const dash = cabinMat(c.dashboard, "vinyl", CONFIG.interior.vinylTiles);
  const trim = cabinMat(c.trim, "plastic");
  const headliner = cabinMat(c.headliner, "felt");
  const black = cabinMat(c.pillarBlack, "plastic"); // windshield frame, wheel column, housings
  const door = cabinMat(c.door, "plastic");
  const seat = cabinMat(c.seat, "fabric", 8);
  const insert = cabinMat(c.seatInsert, "fabricInsert", 8);
  // The centre panel lies right on top of the seat, so it needs to win the depth fight.
  insert.polygonOffset = true;
  insert.polygonOffsetFactor = -2;
  insert.polygonOffsetUnits = -2;
  const carpet = cabinMat(c.carpet, "carpet", 8);
  const wheelMat = cabinMat(c.wheel, "plastic", 10);
  wheelMat.side = THREE.DoubleSide; // the spokes are lofts, so keep lighting right whichever way they wind
  const paint = cabinMat(c.bodyPaint);
  // Accents, so the parts read as separate pieces instead of blending into one dark mass
  const accentMat = cabinMat(c.accent, "plastic");
  accentMat.side = THREE.DoubleSide;
  const bezelMat = cabinMat(c.bezel, "plastic");
  bezelMat.emissiveIntensity = 0; // stays properly black, a contrast against the grey around it

  // Windshield: bottom edge at (y 0.80, z -1.08), top edge at (y 1.45, z -0.35).
  const lift = CONFIG.interior.dashLift;
  const wsBottom = new THREE.Vector2(CONFIG.interior.beltLine, -1.08); // (y, z): the glass starts level with the bonnet and the side windows
  const wsTop = new THREE.Vector2(1.45, -0.35);
  const wsTilt = Math.atan2(wsTop.y - wsBottom.y, wsTop.x - wsBottom.x); // leans back

  // ── Bonnet and front wings, seen through the windshield. One painted surface: it starts just under
  // the glass, crowns slightly across the middle, slopes down towards the nose and rolls over at the
  // front. At the sides it turns down into the wings, with a shallow crease where the bonnet's shut
  // lines run, so it reads as the front of a real car and not a plank.
  {
    const back = wsBottom.y - 0.03; // starts just in front of the glass
    const front = -2.4;
    // Height of the top surface at a (-1 left .. 1 right) and v (0 back .. 1 front)
    const top = (a: number, v: number) => {
      const crown = 0.03 * (1 - a * a);
      const slope = -0.08 * Math.pow(v, 1.6);
      const wing = -0.025 * smooth(0.9, 1, Math.abs(a)); // the wing tops roll over at the edge
      const nose = -0.06 * smooth(0.9, 1, v); // and the front rolls over
      const crease = 0.006 * Math.exp(-(((Math.abs(a) - 0.74) / 0.03) ** 2)); // shut lines
      return CONFIG.interior.beltLine + crown + slope + wing + nose + crease; // level with the side windows
    };
    const halfW = (v: number) => CONFIG.interior.bodyHalfWidth * (1 - 0.05 * v); // as wide as the doors
    const zAt = (v: number) => back + (front - back) * v;
    const geo = surface((u, v, out) => {
      const a = u * 2 - 1;
      return out.set(halfW(v) * a, top(a, v), zAt(v));
    }, 40, 30);
    // The sides of the wings and the front of the car, below the bonnet edge, so there's body all
    // the way down and you can't look past the edge to the road beneath
    const drop = 0.45;
    const sideGeos = [-1, 1].map((sd) =>
      surface((u, v, out) => out.set(sd * halfW(u), top(sd, u) - drop * v, zAt(u)), 24, 6),
    );
    const noseGeo = surface((u, v, out) => {
      const a = u * 2 - 1;
      return out.set(halfW(1) * a, top(a, 1) - drop * v, front - 0.02 * Math.sin(v * Math.PI));
    }, 24, 6);
    const bonnetMat = cabinMat(c.bodyPaint);
    bonnetMat.side = THREE.DoubleSide;
    k.mesh(geo, bonnetMat, 0, 0, 0);
    for (const sg of sideGeos) k.mesh(sg, bonnetMat, 0, 0, 0);
    k.mesh(noseGeo, bonnetMat, 0, 0, 0);
    // The cowl: a dark grille strip between the bottom of the glass and the back of the bonnet,
    // where the wipers park
    // The cowl: a panel in the body colour filling the step from the bottom of the glass up to the
    // back of the bonnet, with a dark grille strip along its top where the wipers park
    const cowlTop = CONFIG.interior.beltLine;
    const cowlH = cowlTop - wsBottom.x + 0.02;
    const cowl = [-0.9, -0.45, 0, 0.45, 0.9].map((x) => new THREE.Vector3(x, (wsBottom.x - 0.02 + cowlTop) / 2, wsBottom.y - 0.035));
    k.mesh(loft(cowl, cowl.map(() => roundRect(0.05, cowlH, [0.01, 0.01, 0.004, 0.004])), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), 20), bonnetMat, 0, 0, 0);
    const grille = cowl.map((p) => new THREE.Vector3(p.x * 0.95, cowlTop + 0.004, p.z + 0.005));
    k.mesh(loft(grille, grille.map(() => roundRect(0.045, 0.012, [0.005, 0.005, 0.005, 0.005])), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1), 20), black, 0, 0, 0);
  }

  // ── Dashboard
  // Everything on the dashboard is built in its own group, lifted by dashLift, so it can be raised
  // or lowered as one.
  const dashGroup = new THREE.Group();
  dashGroup.position.y = lift;
  g.add(dashGroup);
  const kd = k.on(dashGroup);
  // One moulded piece: a sloped face towards the driver that rolls over into a soft brow,
  // then runs forward to the windshield. Drawn from the side, as [z, y] corners.
  kd.extrude(
    roundedOutline(
      [
        [-0.65, 0.47, 0.02],
        [-0.65, 0.7, 0.03],
        [-0.69, 0.775, 0.09], // the brow
        [-0.86, 0.8, 0.12], // the top rises gently as it runs forward...
        [-1.08, CONFIG.interior.beltLine - lift + 0.005, 0.02], // ...to meet the glass level with the bonnet
        [-1.08, 0.47, 0.02],
      ],
      0.03,
    ),
    1.76,
    0.025,
    dash,
    0,
  );
  // Housing for the instrument cluster: a rounded pod set into the dashboard face, tilted up at
  // the driver. Its top is buried in the dash and its bottom sticks out. The cluster's screen sits on
  // its front. It has to be seen through the top of the steering wheel: if you move one, check the other.
  const podTilt = 0.45;
  const clusterX = dx; // centred behind the steering wheel, like a real car
  const podCentre = new THREE.Vector3(clusterX, 0.65, -0.64);
  const pod = kd.rbox(0.42, 0.18, 0.1, 0.03, dash, podCentre.x, podCentre.y, podCentre.z, [-podTilt, 0, 0]);
  kd.on(pod).rbox(0.405, 0.155, 0.012, 0.014, bezelMat, 0, 0, 0.05); // gloss-black surround round the gauges
  kd.on(pod).rbox(0.42, 0.168, 0.006, 0.016, accentMat, 0, 0, 0.046); // with a thin satin edge showing round it
  // Hood over the gauges: one moulded shell in pebbled vinyl, like a cap over the cluster. Its top runs
  // forward out of the dash, rolls over into a lip that overhangs the gauges, and its sides fall away
  // steeply into the dash face. The lip sweeps back at the ends. Built as a surface: u across, v from
  // the back edge (on the dash top) over the crown to under the lip.
  {
    const halfWidth = 0.205; // narrower than the wheel, leaving bare dash between it and the radio stack
    const crown = new THREE.SplineCurve(
      [[-0.82, 0.772], [-0.72, 0.82], [-0.64, 0.838], [-0.575, 0.826], [-0.552, 0.8], [-0.566, 0.782]].map(([z, y]) => new THREE.Vector2(z, y)),
    );
    const hoodAt = (u: number, v: number, out: THREE.Vector3) => {
      const across = u * 2 - 1;
      const fullness = Math.pow(1 - Math.pow(Math.abs(across), 4), 0.25); // flat top, steep sides
      const p = crown.getPoint(v);
      const floor = 0.772 + (0.55 - 0.772) * smooth(0.05, 0.6, v); // where the sides meet the dash
      return out.set(
        clusterX + halfWidth * across,
        floor + (p.y - floor) * fullness,
        p.x + (1 - fullness) * 0.07 * smooth(0.3, 1, v), // the lip curls back at the ends
      );
    };
    const geo = surface(hoodAt, 48, 36);
    // Accent: a thin satin-silver line running along the edge of the lip, end to end
    const lip = Array.from({ length: 11 }, (_, i) => hoodAt(0.04 + (0.92 * i) / 10, 0.86, new THREE.Vector3()));
    kd.mesh(loft(lip, lip.map(() => roundRect(0.006, 0.006, [0.003, 0.003, 0.003, 0.003])), new THREE.Vector3(0, 0.4, 1).normalize(), new THREE.Vector3(0, 1, 0), 40), accentMat, 0, 0, 0);
    const hoodMat = cabinMat(c.clusterHood, "vinyl", CONFIG.interior.vinylTiles);
    hoodMat.side = THREE.DoubleSide;
    kd.mesh(geo, hoodMat, 0, 0, 0);
  }
  const toScreen = 0.058; // from the pod's centre to the screen, along the pod's front
  const clusterMount = {
    position: new THREE.Vector3(clusterX, lift + podCentre.y + Math.sin(podTilt) * toScreen, podCentre.z + Math.cos(podTilt) * toScreen),
    tilt: podTilt,
  };
  // Glovebox outline on the passenger side
  kd.box(0.42, 0.01, 0.02, trim, -dx, 0.55, -0.62);
  kd.box(0.42, 0.01, 0.02, trim, -dx, 0.71, -0.62);
  kd.box(0.08, 0.02, 0.02, cabinMat(CONFIG.interior.details.chrome), -dx, 0.69, -0.62); // latch

  // ── Steering wheel and column
  // A big, light two-spoke wheel, close to the driver and tipped back so it faces their eyes.
  const wheelTilt = 0.9;
  const wheel = new THREE.Group();
  wheel.position.set(dx, 0.78, -0.3);
  wheel.rotation.x = -wheelTilt; // top of the wheel tilts away from the driver
  const w = k.on(wheel);
  // A thick, soft rim, like the old wheels with foam under the grip
  w.mesh(new THREE.TorusGeometry(0.19, 0.021, 14, 56), wheelMat, 0, 0, 0);
  // Big padded hub: a rounded trapezoid, wider at the top, puffed out towards the driver
  const hub = new THREE.Shape();
  const hubCorners: [number, number][] = [[-0.1, 0.055], [0.1, 0.055], [0.075, -0.07], [-0.075, -0.07]];
  const hr = 0.03;
  for (let i = 0; i < 4; i++) {
    const [px, py] = hubCorners[i];
    const [nx, ny] = hubCorners[(i + 1) % 4];
    const [lx, ly] = hubCorners[(i + 3) % 4];
    const toPrev = new THREE.Vector2(lx - px, ly - py).normalize().multiplyScalar(hr);
    const toNext = new THREE.Vector2(nx - px, ny - py).normalize().multiplyScalar(hr);
    if (i === 0) hub.moveTo(px + toPrev.x, py + toPrev.y);
    else hub.lineTo(px + toPrev.x, py + toPrev.y);
    hub.quadraticCurveTo(px, py, px + toNext.x, py + toNext.y);
  }
  const hubGeo = new THREE.ExtrudeGeometry(hub, {
    depth: 0.025,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.014,
    bevelSegments: 5,
    curveSegments: 8,
  });
  w.mesh(hubGeo, wheelMat, 0, -0.005, -0.01);
  // Three spokes, swept from the hub to the rim, wide and flat at the hub and narrowing at the rim.
  // Two go down and out to about 4 and 8 o'clock, one straight down.
  const towardDriver = new THREE.Vector3(0, 0, 1);
  for (const a of [-0.55, Math.PI + 0.55, -Math.PI / 2]) {
    const dir = new THREE.Vector3(Math.cos(a), Math.sin(a), 0);
    const across = new THREE.Vector3(-dir.y, dir.x, 0);
    const path = [0.05, 0.12, 0.19].map((r, i) => dir.clone().multiplyScalar(r).add(new THREE.Vector3(0, -0.01, 0.012 - i * 0.008)));
    const prof = [0.07, 0.05, 0.034].map((wd, i) => roundRect(wd, 0.022 - i * 0.003, [0.009, 0.009, 0.009, 0.009]));
    w.mesh(loft(path, prof, towardDriver, across, 12), wheelMat, 0, 0, 0);
  }
  // Badge: a small dark plate with a lighter mark, set into the pad
  w.rbox(0.06, 0.024, 0.006, 0.004, cabinMat(0x151517), 0, -0.005, 0.034);
  w.box(0.04, 0.005, 0.002, cabinMat(0x6b6b6e), 0, -0.005, 0.0375);
  g.add(wheel);

  // Column: runs from the hub, along the wheel's axis, down under the dashboard
  const columnLength = 0.56;
  const away = new THREE.Vector2(-Math.sin(wheelTilt), -Math.cos(wheelTilt)); // (y, z), down and away from the driver
  k.mesh(
    new THREE.CylinderGeometry(0.035, 0.05, columnLength, 14),
    black,
    dx,
    0.78 + (away.x * columnLength) / 2,
    -0.3 + (away.y * columnLength) / 2,
    [Math.PI / 2 - wheelTilt, 0, 0],
  );
  // Indicator and wiper stalks either side of the column
  k.box(0.12, 0.015, 0.015, trim, dx + 0.1, 0.69, -0.37, [0, 0, -0.1]);
  k.box(0.12, 0.015, 0.015, trim, dx - 0.1, 0.69, -0.37, [0, 0, 0.1]);

  // ── Windshield surround, modelled: two A-pillars, the header above the glass, and one rubber seal
  // running round the whole opening. Nothing here is a box or a tube: every part is a cross-section
  // swept along a curve, and the cross-section changes as it goes (see loft.ts).
  // Like a Santro or a Zen, the header is the headliner rolling down over the top of the glass,
  // beige, not a black beam. The pillars are black with a lighter plastic cover clipped on.
  const slope = new THREE.Vector3(0, wsTop.x - wsBottom.x, wsTop.y - wsBottom.y).normalize(); // up the glass
  const intoCabin = new THREE.Vector3(0, -slope.z, slope.y); // off the glass, towards the driver
  // A point on the edge of the glass: side -1 or 1, s from 0 (bottom) to 1 (top). The glass is
  // narrower at the top, so the pillars lean in, and it bulges a little because it's curved in plan.
  const glassEdge = (side: number, s: number) =>
    new THREE.Vector3(
      side * (0.79 - 0.12 * s + 0.012 * Math.sin(Math.PI * s)),
      wsBottom.x + (wsTop.x - wsBottom.x) * s,
      wsBottom.y + (wsTop.y - wsBottom.y) * s,
    );
  const pillarBody = cabinMat(c.pillarBlack, "plastic");
  pillarBody.side = THREE.DoubleSide; // lighting stays right whichever way a loft's triangles wind
  const pillarCover = cabinMat(c.pillarTrim, "plastic");
  pillarCover.side = THREE.DoubleSide;
  const sealMat = cabinMat(c.seal, "plastic");
  sealMat.side = THREE.DoubleSide;

  // One A-pillar. Wide and deep at the base where it meets the dash, tapering to the roof, bowed
  // slightly in side view. `v` holds the small differences between the two sides: real cars aren't
  // mirror images, and the driver's side has a tweeter pod at its foot.
  const aPillar = (side: number, v: { widths: number[]; depths: number[]; bow: number[]; tweeter: boolean }) => {
    const inward = intoCabin.clone().add(new THREE.Vector3(-side * 0.35, 0, 0)).normalize();
    const outward = new THREE.Vector3(side, 0, 0);
    const st = [-0.06, 0.2, 0.5, 0.8, 1.12]; // stations, from buried in the dash to up inside the roof, so neither end shows
    const path = st.map((s, i) =>
      glassEdge(side, s)
        .addScaledVector(outward, v.widths[i] / 2 - 0.02)
        .addScaledVector(intoCabin, v.depths[i] / 2 - 0.006 - v.bow[i]),
    );
    // Corners: (+x,+y) towards the door and cabin, (-x,+y) the edge you see,
    // (-x,-y) against the glass, a sharp chamfer, and (+x,-y) at the door seal.
    const body = v.widths.map((w, i) => roundRect(w, v.depths[i], [0.03 - i * 0.003, 0.035 - i * 0.004, 0.006, 0.014]));
    // The cover is narrower than the body and stands proud of it, so there's a step all along each edge
    const cover = v.widths.map((w, i) =>
      roundRect(w - 0.026, v.depths[i] * 0.6, [0.022, 0.03 - i * 0.003, 0.012, 0.012], 0.004, v.depths[i] * 0.29),
    );
    k.mesh(loft(path, body, inward, outward), pillarBody, 0, 0, 0);
    k.mesh(loft(path, cover, inward, outward), pillarCover, 0, 0, 0);
    if (v.tweeter) {
      // A little round speaker grille set into the cover near the foot of the pillar
      const at = path[1].clone().addScaledVector(inward, v.depths[1] * 0.6 + 0.002);
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.012, 20), pillarBody);
      pod.position.copy(at);
      pod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), inward);
      g.add(pod);
      const grille = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.004, 20), sealMat);
      grille.position.copy(at).addScaledVector(inward, 0.007);
      grille.quaternion.copy(pod.quaternion);
      g.add(grille);
    }
  };
  aPillar(1, { widths: [0.19, 0.15, 0.115, 0.09, 0.08], depths: [0.085, 0.075, 0.062, 0.054, 0.05], bow: [0, 0.012, 0.018, 0.012, 0], tweeter: true });
  aPillar(-1, { widths: [0.185, 0.152, 0.112, 0.092, 0.078], depths: [0.083, 0.074, 0.063, 0.052, 0.05], bow: [0, 0.01, 0.016, 0.013, 0], tweeter: false });

  // Header: the headliner rolls down over the top of the glass, a soft beige lip that's deepest in
  // the middle (where the mirror and the visors clip on) and thins out into the pillar tops. It follows
  // the top of the glass, which curves forward a little in the middle.
  {
    const xs = [-0.72, -0.4, 0, 0.4, 0.72];
    const path = xs.map((x) =>
      new THREE.Vector3(x, wsTop.x, wsTop.y)
        .addScaledVector(slope, 0.035)
        .addScaledVector(intoCabin, 0.022)
        .add(new THREE.Vector3(0, 0, -0.025 * (1 - (x / 0.72) ** 2))),
    );
    // Profile: x runs up the slope (+x towards the roof), y into the cabin. Rounded on the cabin side
    // where it rolls, nearly sharp where it tucks against the glass.
    const deep = [0.03, 0.044, 0.05, 0.044, 0.03];
    const prof = deep.map((d, i) => roundRect(0.1 + (i === 2 ? 0.01 : 0), d, [0.02, d * 0.45, 0.006, 0.01]));
    const headerMat = cabinMat(c.headliner, "felt");
    headerMat.side = THREE.DoubleSide;
    k.mesh(loft(path, prof, intoCabin, slope, 40), headerMat, 0, 0, 0);
  }

  // One rubber seal round the whole glass: up the left pillar, across the top, down the right.
  // A small bead swept along the edge, with the corners rounded where it turns.
  {
    const pts: THREE.Vector3[] = [];
    for (const s of [0, 0.45, 0.9]) pts.push(glassEdge(-1, s));
    pts.push(new THREE.Vector3(-0.6, wsTop.x, wsTop.y).addScaledVector(slope, -0.008));
    pts.push(new THREE.Vector3(0, wsTop.x, wsTop.y - 0.025).addScaledVector(slope, -0.008));
    pts.push(new THREE.Vector3(0.6, wsTop.x, wsTop.y).addScaledVector(slope, -0.008));
    for (const s of [0.9, 0.45, 0]) pts.push(glassEdge(1, s));
    const path = pts.map((p) => p.addScaledVector(intoCabin, 0.008));
    const bead = path.map(() => roundRect(0.016, 0.014, [0.006, 0.006, 0.006, 0.006]));
    k.mesh(loft(path, bead, intoCabin, slope, 80), sealMat, 0, 0, 0);
  }

  // ── Roof: a shallow arch from side to side. A flat slab looked like the lid of a box.
  // Everything that hangs from the roof (mirror, visors, light) sits at roofTop minus a hair.
  const roofHalf = 0.8; // half the width, at the rails
  const roofSag = 0.08; // how much higher the middle is than the edges
  const roofTop = 1.5;
  const roofRadius = (roofHalf * roofHalf) / (2 * roofSag) + roofSag / 2;
  const roofAngle = Math.asin(roofHalf / roofRadius);
  const roofGeo = new THREE.CylinderGeometry(roofRadius, roofRadius, 1.96, 40, 1, true, Math.PI - roofAngle, roofAngle * 2);
  roofGeo.rotateX(Math.PI / 2); // lay it along the car, with the arch on top
  const roofLining = cabinMat(c.headliner, "felt");
  roofLining.side = THREE.DoubleSide; // we're looking at the inside of the curve
  k.mesh(roofGeo, roofLining, 0, roofTop - roofRadius, 0.52); // from the top of the windshield back to the rear window

  const mirrorPaint = cabinMat(c.bodyPaint);
  mirrorPaint.side = THREE.DoubleSide;
  const glass = cabinMat(c.mirrorGlass);
  const pillarSoft = cabinMat(c.headliner, "plastic"); // beige B and C pillar trims
  pillarSoft.side = THREE.DoubleSide;
  const roofEdge = cabinMat(c.headliner, "felt");
  roofEdge.side = THREE.DoubleSide;

  // ── Front and rear doors, pillars and roof rails on both sides
  for (const side of [-1, 1]) {
    const x = side * 0.88;
    // Door card below the windows, running to the back of the car: one curved piece with a shoulder
    // along the top for your elbow, not a flat slab. Drawn from the front as [x, y] points.
    // The wall is at 0.91 and the face you see at 0.85 (the outline is drawn 8 mm inside, because
    // the rounded edge adds 8 mm back).
    const card: [number, number][] = [[0.902, 0.368], [0.858, 0.368], [0.858, 0.88], [0.818, 0.93], [0.818, 0.982], [0.902, 0.982]];
    // Test: the driver's front door is the new modelled card (below), so on that side the old
    // extruded card only covers the rear door.
    const testDoor = side === 1;
    const cardStart = testDoor ? 0.51 : -1.0;
    const cardOutline = roundedOutline(card.map(([px, py]) => [side * px, py] as Corner), 0.025);
    k.along(cardOutline, 2.05 - cardStart, 0.008, door, 0, 0, cardStart);
    // Gap between the front and rear door
    k.box(0.07, 0.6, 0.02, trim, x, 0.66, 0.5);
    // Window sill, a soft cap along the top of the shoulder
    const sillStart = testDoor ? 0.52 : -1.0;
    k.rbox(0.11, 0.03, 1.85 - sillStart, 0.012, trim, x - side * 0.03, 0.985, (sillStart + 1.85) / 2);
    // Fabric strip along the middle of each door
    if (!testDoor) k.box(0.01, 0.12, 0.6, insert, x - side * 0.031, 0.85, -0.2);
    k.box(0.01, 0.12, 0.6, insert, x - side * 0.031, 0.85, 0.85);
    // Armrests, front and rear
    if (!testDoor) k.rbox(0.1, 0.05, 0.4, 0.02, trim, x - side * 0.07, 0.8, 0.05);
    k.rbox(0.1, 0.05, 0.35, 0.02, trim, x - side * 0.07, 0.8, 1.0);
    // Door pockets
    if (!testDoor) k.rbox(0.06, 0.1, 0.45, 0.015, trim, x - side * 0.06, 0.48, -0.15);
    // Pillars and roof edge, lofted like the A-pillars: flat moulded trims whose width and depth change
    // along their length, not tubes. The two sides differ by a few millimetres, like a real car.
    const v = side === 1 ? 0 : 0.004;
    const soft = (w: number, d: number) => roundRect(w, d, [0.012, 0.014, 0.004, 0.004]);
    // B-pillar: a flat panel, wide where it meets the door sills and narrowing towards the roof,
    // leaning in with the roof
    {
      const path = [[0.875, 0.96], [0.862, 1.18], [0.835, 1.34], [0.8, 1.48]].map(([px, py]) => new THREE.Vector3(side * px, py, 0.5));
      const prof = [[0.13, 0.042], [0.1 + v, 0.036], [0.085, 0.032], [0.08, 0.03]].map(([w, d]) => soft(w, d));
      k.mesh(loft(path, prof, new THREE.Vector3(-side, 0, 0), new THREE.Vector3(0, 0, 1), 20), pillarSoft, 0, 0, 0);
    }
    // C-pillar: a broad panel from the roof corner down beside the rear window to the parcel shelf,
    // narrow at the top and fanning out at the bottom
    {
      const path = [[0.8, 1.415, 1.44], [0.815, 1.3, 1.6], [0.84, 1.15, 1.79], [0.865, 0.99, 1.97]].map(
        ([px, py, pz]) => new THREE.Vector3(side * px, py, pz),
      );
      const prof = [[0.09, 0.03], [0.16, 0.04], [0.23 + v, 0.05], [0.28, 0.055]].map(([w, d]) => soft(w, d));
      k.mesh(loft(path, prof, new THREE.Vector3(-side, 0, 0), new THREE.Vector3(0, 0.78, 0.62), 24), pillarSoft, 0, 0, 0);
    }
    // Roof edge: the headliner turning down to meet the top of the side windows. A wide, flat,
    // soft strip, not a rail. It starts at the top corner of the windshield (z -0.35); any further
    // forward and it sticks out past the glass.
    {
      const zs = [-0.35, 0.05, 0.5, 0.95, 1.45];
      const path = zs.map((z, i) => new THREE.Vector3(side * (roofHalf + 0.012 - 0.004 * Math.sin(i)), roofTop - 0.088 - 0.004 * Math.sin((i / 4) * Math.PI), z));
      const prof = zs.map((_, i) => roundRect(i === 0 || i === 4 ? 0.09 : 0.12 - v, 0.026, [0.008, 0.013, 0.003, 0.003]));
      k.mesh(loft(path, prof, new THREE.Vector3(-side, -1.2, 0).normalize(), new THREE.Vector3(side, -0.8, 0).normalize(), 40), roofEdge, 0, 0, 0);
    }
    // Side mirror, outside the window
    // Side mirror, built like the real thing: a black triangular sail filling the front corner of the
    // window, a short neck, and a painted cup. The cup is a rounded trapezoid (taller at its outer end)
    // with a deep domed front facing the road and a flat back, where the glass sits recessed inside
    // a lip. It's turned a little towards the driver.
    {
      const mz = -0.66;
      const my = 1.04;
      // Sail: a triangle in the window corner, from the belt line up the front of the glass
      const sail = new THREE.Shape([new THREE.Vector2(-0.09, 0), new THREE.Vector2(0.07, 0), new THREE.Vector2(-0.09, 0.12)]);
      const sailGeo = new THREE.ExtrudeGeometry(sail, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2 });
      sailGeo.rotateY(-Math.PI / 2); // lay it in the plane of the side window
      k.mesh(sailGeo, black, side * 0.925, CONFIG.interior.beltLine + 0.01, mz + 0.02);
      // Neck from the sail out to the cup
      k.rbox(0.09, 0.028, 0.05, 0.012, mirrorPaint, side * 0.97, my - 0.02, mz + 0.005);
      // The cup
      const cup = new THREE.Group();
      k.add(cup, side * 1.1, my, mz, [0, -side * 0.18, 0]);
      const outline = (scale: number) => {
        const w = 0.085 * scale;
        const hIn = 0.04 * scale; // half height at the end near the door
        const hOut = 0.055 * scale; // half height at the outer end
        const r = 0.024 * scale;
        const pts: [number, number][] = [[-side * w, -hIn], [side * w, -hOut], [side * w, hOut], [-side * w, hIn]];
        const sh = new THREE.Shape();
        pts.forEach(([px, py], i) => {
          const [nx, ny] = pts[(i + 1) % 4];
          const [lx, ly] = pts[(i + 3) % 4];
          const toPrev = new THREE.Vector2(lx - px, ly - py).normalize().multiplyScalar(r);
          const toNext = new THREE.Vector2(nx - px, ny - py).normalize().multiplyScalar(r);
          if (i === 0) sh.moveTo(px + toPrev.x, py + toPrev.y);
          else sh.lineTo(px + toPrev.x, py + toPrev.y);
          sh.quadraticCurveTo(px, py, px + toNext.x, py + toNext.y);
        });
        return sh;
      };
      const depth = 0.03;
      const domeGeo = new THREE.ExtrudeGeometry(outline(1), {
        depth,
        bevelEnabled: true,
        bevelThickness: 0.045, // the deep domed front
        bevelSize: 0.012,
        bevelSegments: 7,
        curveSegments: 6,
      });
      domeGeo.translate(0, 0, -depth - 0.012); // back face ends up at z = -0.012 + bevel... see below
      const ck = k.on(cup);
      ck.mesh(domeGeo, mirrorPaint, 0, 0, 0);
      // Flat back: a lip round the glass, then the glass set a few millimetres inside it
      const back = 0.045 - 0.012; // where the back cap of the dome sits
      const lipGeo = new THREE.ExtrudeGeometry(outline(1.1), { depth: 0.01, bevelEnabled: false, curveSegments: 6 });
      lipGeo.translate(0, 0, back - 0.004);
      ck.mesh(lipGeo, mirrorPaint, 0, 0, 0);
      const recessGeo = new THREE.ExtrudeGeometry(outline(0.95), { depth: 0.004, bevelEnabled: false, curveSegments: 6 });
      recessGeo.translate(0, 0, back + 0.0035);
      ck.mesh(recessGeo, black, 0, 0, 0);
      // The glass: mirrors.ts finds it by this tag and shows the road behind in it
      ck.mesh(new THREE.ShapeGeometry(outline(0.88), 6), glass, 0, 0, back + 0.0078).userData.mirror = side < 0 ? "left" : "right";
    }
  }

  // ── Driver's front door card, modelled properly (test piece).
  // One continuous moulded panel, not a stack of parts: a lower card with a slight belly, a seam
  // where the upper card starts, an armrest that grows out of the panel with a cupped pull handle
  // in it, a moulded map pocket, a shoulder rolling over into the window sill, and edges that
  // curl back into the door frame. The belt line dips at the front by the mirror and rises
  // gently towards the back, so the top edge is not a straight line.
  // u runs front to back, v bottom to top. inset is how far the panel stands off the door skin.
  {
    const wall = 0.91;
    const z0 = -0.98;
    const z1 = 0.49;
    const belt = (u: number) => 0.97 + 0.018 * u - 0.025 * (1 - smooth(0, 0.18, u));
    const inset = (u: number, v: number) => {
      let d = 0.048 + 0.008 * Math.sin(Math.PI * u) * (1 - v); // lower card, a slight belly
      d += 0.006 * smooth(0.6, 0.64, v); // upper card sits a step proud of the lower
      d -= 0.007 * Math.exp(-(((v - 0.615) / 0.012) ** 2)); // the seam between them
      d += 0.045 * band(v, 0.62, 0.71, 0.025) * band(u, 0.5, 0.9, 0.05); // armrest
      d -= 0.022 * band(v, 0.665, 0.705, 0.012) * band(u, 0.6, 0.74, 0.02); // pull-handle cup
      d += 0.03 * band(v, 0.07, 0.3, 0.02) * band(u, 0.08, 0.62, 0.03); // map pocket
      d -= 0.02 * band(v, 0.26, 0.3, 0.008) * band(u, 0.1, 0.6, 0.02); // the pocket's opening
      d += 0.035 * Math.exp(-(((v - 0.9) / 0.05) ** 2)); // shoulder under the window
      d *= smooth(0, 0.035, v) * (1 - smooth(0.955, 1, v)); // rolls into the floor and the sill
      d *= smooth(0, 0.03, u) * (1 - smooth(0.97, 1, u)); // and into the door frame front and back
      return d;
    };
    const geo = surface(
      (u, v, out) => {
        const top = belt(u);
        out.set(wall - inset(u, v), 0.37 + (top - 0.37) * v, z0 + (z1 - z0) * u);
      },
      90,
      70,
    );
    const cardMat = cabinMat(c.door, "plastic");
    cardMat.side = THREE.DoubleSide;
    k.mesh(geo, cardMat, 0, 0, 0);
    // Accent: a soft, darker padded insert along the top of the armrest, in fabric, with a satin
    // line along its inner edge. The window switches sit at its front end.
    const padMat = cabinMat(c.armrestPad, "fabricInsert", 10);
    padMat.side = THREE.DoubleSide;
    const padLine = [-0.26, -0.12, 0.05, 0.2, 0.32].map((z) => new THREE.Vector3(0.818, 0.792 + 0.006 * Math.sin(((z + 0.26) / 0.58) * Math.PI), z));
    const padProf = padLine.map((_, i) => roundRect(i === 0 || i === 4 ? 0.06 : 0.072, 0.024, [0.011, 0.011, 0.004, 0.004]));
    k.mesh(loft(padLine, padProf, new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), 30), padMat, 0, 0, 0);
    const padEdge = padLine.map((p) => p.clone().add(new THREE.Vector3(-0.037, 0.004, 0)));
    k.mesh(loft(padEdge, padEdge.map(() => roundRect(0.005, 0.005, [0.0025, 0.0025, 0.0025, 0.0025])), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), 30), accentMat, 0, 0, 0);
  }

  // ── Front seats: yours, on the right, and the passenger's. Yours is right behind you, so when you
  // look back you see its backrest and headrest, and they do block part of the view, like in a real car.
  // Centre panels are a separate, ribbed fabric, like most Indian hatchbacks and sedans.
  // Each seat is one moulded piece, cushion and backrest together, drawn from the side.
  // The ribbed centre panel is the same shape, narrower, laid over it.
  const frontSeat = roundedOutline(
    [
      [-0.12, 0.41, 0.05],
      [0.4, 0.41, 0.05],
      [0.5, 1.05, 0.07],
      [0.36, 1.07, 0.07],
      [0.31, 0.55, 0.03],
      [-0.12, 0.47, 0.06],
    ],
    0.05,
  );
  const chromeMat = cabinMat(CONFIG.interior.details.chrome);
  for (const sx of [-dx, dx]) {
    k.extrude(frontSeat, 0.5, 0.03, seat, sx);
    k.extrude(frontSeat, 0.3, 0.03, insert, sx);
    for (const s of [-1, 1]) {
      k.rbox(0.07, 0.08, 0.44, 0.03, seat, sx + s * 0.22, 0.52, 0.1, [-0.18, 0, 0]); // cushion bolsters
      k.rbox(0.06, 0.4, 0.14, 0.025, seat, sx + s * 0.235, 0.8, 0.4, [0.155, 0, 0]); // backrest wings
    }
    const head = k.rbox(0.28, 0.18, 0.1, 0.045, seat, sx, 1.18, 0.45, [0.12, 0, 0]);
    for (const px of [-0.08, 0.08]) k.on(head).box(0.012, 0.06, 0.012, chromeMat, px, -0.11, 0); // headrest posts
  }

  // ── Back seat, three places
  const bench = roundedOutline(
    [
      [0.98, 0.41, 0.05],
      [1.5, 0.41, 0.05],
      [1.58, 1.0, 0.07],
      [1.48, 1.01, 0.07],
      [1.44, 0.56, 0.03],
      [0.98, 0.49, 0.06],
    ],
    0.05,
  );
  k.extrude(bench, 1.6, 0.03, seat, 0);
  for (const x of [-0.53, 0, 0.53]) k.extrude(bench, 0.36, 0.03, insert, x);
  for (const x of [-0.53, 0.53]) k.rbox(0.26, 0.17, 0.1, 0.045, seat, x, 1.1, 1.56, [0.2, 0, 0]); // headrests

  // ── Floor, rear window and boot
  k.box(1.76, 0.04, 3.1, carpet, 0, 0.36, 0.5); // floor
  k.box(1.76, 0.14 + lift, 0.04, dash, 0, 0.42 + lift / 2, -1.09); // closes the gap under the dashboard
  k.box(1.7, 0.08, 0.12, headliner, 0, 1.45, 1.48); // top of the rear window
  k.rbox(1.7, 0.04, 0.5, 0.015, trim, 0, 0.99, 1.78); // parcel shelf
  k.box(1.76, 0.6, 0.06, door, 0, 0.66, 2.03); // wall behind the back seat
  k.box(1.7, 0.06, 0.6, paint, 0, 0.97, 2.35); // boot lid, seen through the rear window
  // Demister lines, so the rear window reads as glass
  for (let i = 1; i <= 4; i++) {
    const t = i / 5;
    k.box(1.4, 0.008, 0.008, trim, 0, 1.41 - t * 0.4, 1.52 + t * 0.42);
  }

  // ── Centre stack and console: one moulded spine down the middle of the car. It grows out of the
  // dashboard top, falls as a vertical column that holds the vents, radio and climate controls (they
  // sit set into its face), curves at the bottom and runs back between the seats as the console,
  // where the gear stick, cup holders and handbrake are. It's widest where it leaves the dash and
  // narrows as it goes back, and it splits the driver's side from the passenger's.
  // Swept along its side-view line; the cross-section's front face lies on the line and the rest of
  // it runs back into the dashboard (for the stack) or down into the floor (for the console).
  {
    const R = CONFIG.interior.stackReach;
    const line: [number, number, number, number][] = [
      // z, y, width, depth. The stack is a box standing out of the dash: a flat top running forward,
      // a near-vertical face, then a rounded bottom that turns into the console.
      [-0.78, 0.792 + lift, 0.295, 0.2],
      [-0.66, 0.778 + lift, 0.295, 0.3],
      [-0.6 + R * 0.6, 0.772 + lift, 0.29, 0.3],
      [-0.618 + R, 0.74 + lift, 0.29, 0.3],
      [-0.62 + R, 0.62 + lift, 0.29, 0.3],
      [-0.616 + R, 0.5 + lift, 0.285, 0.3],
      [-0.6 + R, 0.49, 0.275, 0.25],
      [-0.52 + R, 0.503, 0.25, 0.17],
      [-0.34, 0.505, 0.245, 0.15],
      [-0.1, 0.505, 0.235, 0.15],
      [0.12, 0.508, 0.235, 0.15],
      [0.21, 0.495, 0.24, 0.14],
      [0.25, 0.43, 0.24, 0.1],
      [0.255, 0.36, 0.24, 0.08],
    ];
    const path = line.map(([z, y]) => new THREE.Vector3(0, y, z));
    // Front edges well rounded, back edges (buried) nearly square
    const prof = line.map(([, , w, d]) => roundRect(w, d, [0.045, 0.045, 0.01, 0.01], 0, -d / 2));
    const spineMat = cabinMat(c.console, "plastic");
    spineMat.side = THREE.DoubleSide;
    const faceDir = new THREE.Vector3(0, 1, 1).normalize();
    k.mesh(loft(path, prof, faceDir, new THREE.Vector3(1, 0, 0), 80), spineMat, 0, 0, 0);
    // Accent: a satin line along each top edge, from the bottom of the stack back to the end of the
    // console, so its outline stands out against the dark floor and seats
    const bead = () => roundRect(0.007, 0.007, [0.0035, 0.0035, 0.0035, 0.0035]);
    for (const s of [-1, 1]) {
      const edge = line.slice(4, 12).map(([z, y, w]) => new THREE.Vector3(s * (w / 2 - 0.012), y - 0.004, z + 0.004));
      k.mesh(loft(edge, edge.map(bead), faceDir, new THREE.Vector3(1, 0, 0), 50), accentMat, 0, 0, 0);
    }
    // A dark seam where the stack leaves the dashboard, so it reads as a separate moulding
    const seamPts = [-1, -0.5, 0, 0.5, 1].map((t) => new THREE.Vector3(t * 0.14, 0.782 + lift - 0.012 * t * t, -0.665 - 0.02 * t * t));
    k.mesh(loft(seamPts, seamPts.map(() => roundRect(0.012, 0.01, [0.004, 0.004, 0.004, 0.004])), new THREE.Vector3(0, 1, 0.3).normalize(), new THREE.Vector3(1, 0, 0), 30), bezelMat, 0, 0, 0);
  }

  const details = buildDetails(g, { dx, wsTilt, wsBottom, lift });
  return { group: g, clusterMount, update: details.update, setHazards: details.setHazards, setDome: details.setDome };
}
