// Every number that changes how the drive looks or feels lives here.
// Units: metres, seconds, km/h where noted.

export const CONFIG = {
  render: {
    // Below 1 renders at a lower resolution and scales up. Lower = chunkier and faster,
    // higher = sharper but heavier, because the fog is worked out for every pixel.
    // This is the best the game will ever look: the automatic adjustment below only goes down from it.
    pixelRatio: 0.75,
    // Lowers the resolution when the game can't keep up, and raises it again when it can.
    auto: {
      enabled: true,
      min: 0.4, // never go below this
      step: 0.05, // how much to change at a time
      slowFps: 48, // below this frame rate, lower the resolution
      fastFps: 57, // above this for a while, raise it again
      checkSeconds: 1.5, // how long to watch the frame rate before deciding
      checksBeforeRaise: 3, // how many fast checks in a row before raising
      // A level that was too slow gets another try after this long running smoothly without it,
      // in case it was only a one-off hitch. If it's still too slow, it drops back again.
      retrySeconds: 45,
      warmupSeconds: 2, // ignore the start, while the game loads and shaders compile
    },
    // Scale the picture up smoothly (true) or as hard blocky pixels (false).
    smooth: true,
    fov: 70,
  },

  // The fog, once for each beam. `visibility` is the number that matters most for braking.
  fog: {
    // How many samples along each line of sight the headlight fog takes (the most expensive part of the
    // frame, for every pixel). Fewer = faster on weak graphics chips, slightly coarser light in the fog.
    steps: 10,
    low: {
      visibility: 42, // metres. Objects are gone by about here
      color: 0x22262b, // what things fade into
      glow: 1.2, // how much the headlights light up the fog
      beamTop: -0.02, // how high the beam reaches. Below 0 = stays under your line of sight
      beamAim: -0.06, // which way the beam points up or down: metres of height per metre ahead
      beamRise: 0.14, // how fast the lit fog thickens up and down with distance
      beamWidth: 0.3, // how fast each lamp's lit fog widens with distance: sideways metres per metre ahead
    },
    high: {
      visibility: 20,
      color: 0x5d6267,
      glow: 3.0,
      beamTop: 0.22, // reaches into your line of sight, hence the white wall
      beamAim: -0.01, // nearly level, aimed at the road far ahead
      beamRise: 0.22,
      beamWidth: 0.45, // one broad soft haze ahead, shared by both lamps
    },
    beamColor: 0xfff2d8,
    lampRadius: 1.2, // how wide the broad haze is at the lamps, in metres
    // A narrower lobe of light over each lamp, mixed into the broad haze. It's what lets you just tell
    // there are two headlamps. share: 0 = one blob, 1 = two clear beams.
    lobe: { radius: 0.5, width: 0.05, share: 0.7 },
    lampSpread: 0.8, // metres from the middle of the car to each headlamp
    // Lights (like tail lights) can be seen this many times further than objects.
    lightReach: 1.4,
    wisps: 0.6, // 0 = smooth fog, 1 = very patchy
    switchSpeed: 6, // how fast the fog changes when you press L
    // How fast the fog thickens or thins when you drive into a new stretch of the plan.
    // Low = a slow drift over a few seconds.
    planChangeSpeed: 0.4,
  },

  // Film grain over the whole screen, so it feels like a low-quality recording.
  filter: {
    grain: 0.035, // strength, 0 to 1. 0 turns it off
    grainFps: 24, // how often the grain changes, like film
    // Soft glow around bright things: the speedometer, tail lights, headlights in the fog.
    bloom: {
      threshold: 0.55, // how bright something has to be to glow. Lower = more things glow
      strength: 0.9, // how strong the glow is
      passes: 2, // more = wider, softer glow
    },
  },

  // How the trip plan maps onto the endless road.
  plan: {
    // Metres of sim road per km of real trip. 50 = an 8 km stretch lasts 400 m,
    // about 25 seconds at 60 km/h.
    metresPerKm: 50,
    // The plan's visibility is the low-beam visibility in the sim, capped here.
    // Above this, trucks would be visible the moment they appear (they spawn 80 m ahead).
    maxVisibility: 70,
  },

  car: {
    maxSpeedKmh: 110,
    accel: 2.8, // m/s² while holding W
    brakeDecel: 7.0, // m/s² while holding S
    coastDecel: 0.5, // m/s² when no key is held
    startSpeedKmh: 40,
    // How the body moves (see Car.moveBody)
    body: {
      dive: 0.0055, // radians of nose-down per m/s² of braking: 7 m/s² is about 2 degrees
      maxSquat: 2.5, // m/s²: speeding up tips it back only this much
      drop: 1.4, // metres the front drops per radian of dive
      lean: 1.6, // metres you're thrown forward per radian of dive
      stiffness: 45,
      damping: 6.5, // a little rebound when you let off the brake
    },
  },

  // The engine (gearbox.ts) and its sound (src/audio/engine.ts)
  engine: {
    character: "petrol" as "petrol" | "diesel", // which engine below the car has
    wheelRadius: 0.29, // metres
    ratios: [3.55, 1.95, 1.28, 0.97, 0.78], // five gears
    finalDrive: 4.1,
    shiftTime: 0.4, // seconds a gear change takes
    shiftCooldown: 0.9, // seconds before it will change again
    clutchKmh: 12, // below this in first, the clutch slips
    rpmSettle: 0.09, // seconds for the revs to follow
    loadSettle: 0.12, // seconds for the throttle to come on and off
    cruiseLoad: 0.3, // how much throttle holding a steady speed takes
    // The two engines. upshift: rpm it changes up at, gentle on the throttle then floored. downshift:
    // rpm it changes down at, coasting then floored (and when braking). loops: the revs each engine
    // loop is made at. pipeMs: the exhaust pipe's echo (longer = deeper). muffler: Hz it lets through,
    // coasting then pulling. knock: diesel clatter. drive: how hard pulling is pushed into grit.
    petrol: {
      idleRpm: 850, redline: 6000, launchRpm: 2000,
      upshift: [2500, 3800], downshift: [1250, 1900],
      loops: [850, 1500, 2300, 3200, 4300],
      pipeMs: 9, muffler: [650, 1400], knock: 0, drive: 2.2, rasp: 0.5,
    },
    diesel: {
      idleRpm: 780, redline: 4500, launchRpm: 1500,
      upshift: [1900, 3000], downshift: [1100, 1600],
      loops: [780, 1300, 1900, 2600, 3400],
      pipeMs: 13, muffler: [500, 1000], knock: 0.9, drive: 1.5, rasp: 0.2,
    },
    sound: {
      volume: 0.22,
      coastLevel: 0.7, // coasting loops against pulling ones
      cabinLow: [800, 2600], // Hz the cabin lets through: gentle and low revs, then pushed hard
      cabinEcho: 0.28, // the little reverb of being inside a car
      intake: 0.3, // the hiss of air in, when you push it
      whine: 0.01, // the gearbox
      road: 0.45, // the deep rumble of the tyres
      tyres: 0.05, // their hiss
      wind: 0.25,
      clunk: 0.12, // a gear change
      fadeIn: 0.5, // seconds the engine takes to come up when it starts being heard
    },
  },

  road: {
    width: 7, // two lanes of 3.5 m
    // India drives on the left, so the car sits in the left lane.
    laneX: -1.75,
    segmentLength: 20,
    segmentCount: 14,
    dashLength: 3,
    dashPeriod: 10,
    // Distance between the white posts at the roadside.
    postSpacing: 20,
    shoulder: 1.6, // metres of dirt shoulder each side
    milestoneEvery: 10,
  },

  // What grows beside the road (see roadside.ts). It comes in stretches, each side on its own.
  roadside: {
    zoneCells: [5, 4], // how many 20 m segments a stretch lasts: left side, right side
    matchChance: 0.45, // how often the right side copies the left (two groves make a tree tunnel)
    weights: { grove: 0.3, grass: 0.27, farm: 0.25, mixed: 0.18 }, // how common each kind is
    // How many of each thing per side per 20 m segment. A clump is 3 to 6 tufts of dry grass.
    counts: {
      grove: { trees: 15, bushes: 5, clumps: 2 },
      grass: { trees: 1, bushes: 3, clumps: 13 },
      farm: { trees: 0, bushes: 1, clumps: 4 },
      mixed: { trees: 5, bushes: 3, clumps: 5 },
    },
    max: { trees: 36, bushes: 12, grass: 170, crops: 150 }, // per segment, both sides
    lean: 2.5, // metres a grove tree's crown can lean out over the road edge
    canopyClear: 4.6, // metres up the underside of a leaning crown stays, clear of trucks
    loneTreeOut: [16, 38], // metres out from the shoulder for a lone tree in the fields...
    loneTreeChance: 0.35, // ...and how often a field segment has one
    cropRows: 14,
    rowSpacing: 1.4, // metres between crop rows
    cropHeight: [0.25, 0.5],
    grassHeight: [0.35, 0.95],
    vergeWidth: 40, // metres of coloured ground beside each shoulder
    ground: { grove: 0x16140f, grass: 0x27221a, farm: 0x1a1d15, mixed: 0x1d1a16 },
    colors: {
      leaves: [0x1c241c, 0x1a2119, 0x222a1f, 0x1f2620],
      trunk: 0x2a2520,
      bush: [0x1f271d, 0x26251a, 0x1b2219],
      grass: [0x463f2e, 0x3d3729, 0x4f4733, 0x353024], // dry, straw-coloured: it lights up in the beams
      crops: [0x1f2a19, 0x24301c, 0x3a3a1e], // young wheat, and mustard
      bund: 0x2a241c,
    },
  },

  // Wooden poles with wires down the right side of the road (see wires.ts)
  wires: {
    spacing: 36, // metres between poles...
    jitter: 8, // ...give or take this much
    out: [1.2, 2.6], // metres beyond the shoulder
    height: [6.2, 7.6],
    lean: 0.07, // radians, at most, each way: they're old and crooked
    sag: [0.5, 1.0], // metres the wires droop in the middle
    thirdWire: 0.4, // how many poles carry a lower wire too
    points: 10, // points along each wire
    wood: 0x2e2620,
    wire: 0x0c0c0c,
  },

  // The one broken stretch of potholes, put just ahead of the braking truck (see damage.ts)
  damage: {
    length: 30, // metres of bad road
    count: 9, // potholes in it
    radius: [0.5, 0.9], // metres across the road
    stretch: 2.6, // drawn this many times longer along the road than across, so they read from the seat
    seed: 4242, // the same layout every drive
    grace: 4, // seconds after the truck is through before it can brake for being close
    lead: 26, // metres ahead of the truck's front where it starts, when the truck settles in front of you
    // Bodies on springs: how stiff and how damped (a little bouncy, like an old car)
    spring: { stiffness: 70, damping: 8 },
    // How hard one wheel dropping in kicks the body: m/s down, rad/s of pitch and of roll
    kick: { heave: 0.7, pitch: 0.5, roll: 1.25 },
    slowPerHit: 0.55, // m/s your car loses hitting a deep pothole at speed
    creepKmh: 15, // trucks and cars slow to this through the broken stretch
    creepDecel: 3.5, // m/s² they slow down at
    creepAccel: 1.2, // m/s² they speed up again at
    lookAhead: 22, // metres ahead they look for it
  },

  // Bends and hills, added in the shader (see bend.ts). Each wave: [metres, length, phase].
  // A wave of height A and length L bends the road by about A / L² per metre: keep it gentle.
  bend: {
    side: [
      [14, 120, 0],
      [5, 52, 1.3],
      [1.6, 27, 2.2],
    ],
    height: [
      [3.5, 85, 0.6],
      [0.8, 31, 2.0],
    ],
  },

  // The driver sits on the right side of the car (right-hand drive).
  driver: {
    seatOffsetX: 0.35,
    eyeHeight: 1.15,
  },

  interior: {
    // Real-world surface colours. They look dark in the game because the cabin is dimly lit,
    // not because the colours are dark. Like a real car: grey plastic, beige roof lining.
    colors: {
      dashboard: 0x3a3a3d,
      clusterHood: 0x4a4a4f,
      mirrorGlass: 0x2a3038, // side mirror glass: dark, with a faint cool sheen
      phoneHolder: 0x5c5d63, // the phone holder: mid grey, so its clamps show against the black phone
      console: 0x44454b, // the centre stack and console, a cooler, lighter grey than the dash so it reads as its own part
      accent: 0x8e9098, // thin satin-silver trim lines: round the console, along the hood's lip, round the switch panel
      bezel: 0x101012, // near-black gloss surround behind the radio, the climate controls and the gauges
      armrestPad: 0x26252a, // the soft padded insert on top of the door armrests, darker than the door
 // the hood over the gauges, a shade lighter so it stands off the dash behind it
      trim: 0x48484c,
      headliner: 0x8a8274, // roof lining and pillars, a dusty beige
      door: 0x404044,
      seat: 0x4a443d,
      steeringWheel: 0x252527, // gear boot
      wheel: 0x2e2e31, // steering wheel: a soft mid grey, a little lighter than the dash
      pillarBlack: 0x151517, // windshield pillars and frame
      pillarTrim: 0x2c2c32, // the plastic cover clipped onto the A-pillar, lighter than the pillar so the step between them reads
      seal: 0x0b0b0c, // rubber seals round the glass and doors
      bodyPaint: 0x58606a, // bonnet and side mirrors, seen outside: a dusty blue-grey, light enough to read against the night
      seatInsert: 0x575047, // centre panels of the seats, a shade lighter than the bolsters
      carpet: 0x2e2c2a,
      floorMat: 0x252525,
    },
    // How many times the small surface textures repeat per metre. Higher = finer, smaller detail.
    texturesPerMetre: 5,
    // How many steps each rounded edge is made of. Higher = smoother curves, more polygons.
    vinylTiles: 22, // how many times the pebbled vinyl pattern repeats per metre on the dash: higher is finer
    beltLine: 0.955, // height of the bottom of the side windows: the back of the bonnet sits level with it
    bodyHalfWidth: 0.96, // half the car's outside width, at the doors and the front wings
    dashLift: 0.07, // how much higher the whole dashboard sits than it first did (dash, gauges, radio, windshield base)
    stackReach: 0.11, // how far the radio stack sticks out from the dash face into the cabin
    roundness: 3,
    // The small things in the cabin. Muted, so nothing competes with the tail lights outside.
    details: {
      ventFrame: 0x48484c,
      ventInside: 0x0b0b0c,
      knob: 0x2a2a2d,
      chrome: 0x7a7c80, // door handles, knob rings. Dull, it's a used car
      headUnit: 0x1e1e20,
      radioText: 0xffb070, // same amber as the speedometer
      radioBrightness: 0.55,
      mirrorGlass: 0x1b2129,
      // Metals are kept dark: the speedometer's amber glow already makes them catch the light.
      coinSilver: 0x5f605c,
      coinBrass: 0x55482a,
      gearKnob: 0x2e2c2a,
      bead: 0x3a2618, // rudraksha beads hanging from the mirror
      phone: 0x0c0c0d,
      phoneScreen: 0x080a0d,
      bottle: 0x8fa6b0, // plastic water bottle
      bottleCap: 0x2c4a6e,
      tissueBox: 0x3b4a4c,
      tissue: 0xb9b8b2,
      paper: 0x9c9a90, // toll receipt in the sun visor
      freshener: 0x3c5c58,
      seatbelt: 0x1d1d1f,
      domeLens: 0x5a5a56, // roof light, switched off
      sticker: 0x5f6e5a,
    },
    // The beads hanging from the mirror swing when you speed up or brake.
    beads: {
      stiffness: 28, // how fast they swing back. Higher = stiffer string
      damping: 1.6, // how quickly the swinging dies down
      sway: 0.03, // radians of gentle side-to-side sway from the road, at speed
    },
    // The warm roof light, switched with [I]. Lights the cabin only, not the road.
    domeLight: { color: 0xffb35a, intensity: 3.5, distance: 3.5, from: [0, 1.38, -0.15] as [number, number, number] },
    // Faint glow from the instrument cluster onto the dashboard and wheel.
    clusterGlow: { color: 0x4fffcf, intensity: 0.12, distance: 0.8 },
    // How much the inside of the car glows on its own, so it's never pitch black. 0 to 1.
    // Keep it low: the cabin lights below should do the lighting, or everything looks flat.
    selfLight: 0.07,
    // Light inside the car. It only lights the cabin, not the road.
    lighting: {
      // Cold violet-blue moonlight through the fog, coming in through the windshield.
      // It comes from high up, so it lays across the top of the dashboard.
      fogLight: { color: 0x8a8ad2, intensity: 8, from: [0.2, 3.2, -2] },
      // Fainter, bluer light through the side windows.
      sideLight: { color: 0x4b5ea8, intensity: 2.4, from: [-3, 1.6, 0.5] },
      // Shadow gathering low in the car: footwells, under seats.
      // strength 0 = none, 1 = black at the floor. Fully lit from clearY (metres) up.
      floorShadow: { strength: 0.75, floorY: 0.38, clearY: 1.05 },
    },
  },

  dashboard: {
    maxKmh: 140,
    width: 0.39, // metres. The height follows from the canvas shape
    revSettle: 0.35, // seconds for the rev needle to settle after a gear change: higher is slower
    // Canvas resolution of the cluster.
    textureWidth: 320,
    textureHeight: 112,
  },

  headlights: {
    low: {
      intensity: 140,
      distance: 45,
      angle: 0.5,
      penumbra: 0.6,
      aimDistance: 14, // where the beam hits the road
      aimHeight: 0,
    },
    high: {
      intensity: 220,
      distance: 90,
      angle: 0.32,
      penumbra: 0.4,
      aimDistance: 60,
      aimHeight: 0.8,
    },
  },

  ambientLight: 0.25,

  // The truck that brakes in front of you. Gaps are bumper to bumper, in metres.
  truck: {
    firstWait: [5, 9], // seconds of driving before the first truck
    nextWait: [7, 14], // and before each one after that
    spawnGap: 80, // how far ahead it appears, hidden in the fog
    closingSpeed: 6, // m/s you gain on it until its tail lights show
    lockGap: 48, // from here on it drives at its own speed
    brakeGap: 32, // get this close and it brakes. Smaller = harder
    followTime: [4, 7], // if you sit behind it, it brakes anyway after this many seconds
    patience: 4, // drop back for this long and it slows down until you catch up
    brakeDecel: 7, // m/s²
    leaveAccel: 3.5, // m/s² when it drives off after you've stopped
    carFront: 2.35, // distance from your car's origin to its front
    // Red, green, blue. Above 1 makes it shine through the fog.
    tailLight: {
      idle: [2.2, 0.06, 0.03],
      braking: [8, 0.35, 0.15],
    },
  },

  // Fog lamps (F): two low, wide lamps under the bumper. With low beam they let you see a bit further.
  // They don't help on high beam, which is still the worst choice.
  fogLamps: {
    visibilityBoost: 0.6, // 0.6 = see 60% further on low beam
    intensity: 220,
    distance: 42,
    angle: 1.15, // wide, to light the verges
    penumbra: 0.8,
    aimDistance: 14, // metres ahead where they hit the road
    aimOut: 2.2, // metres each lamp is aimed out to its side there
    // The low, wide wash of light they put into the fog near the road, under your line of sight
    glow: 1.0,
    glowHeight: 0.9, // metres: the wash is thickest down here and fades above
    glowReach: 11, // metres ahead it fades over
  },

  // Hazard lights (H): amber lamps at all four corners, blinking.
  hazards: {
    blinkHz: 1.5,
    colour: [5, 2.1, 0.08], // red, green, blue. Above 1 it shines through fog
  },

  // The inside of the windscreen mists up (see mist.ts). C runs the demister.
  mist: {
    riseSeconds: 75, // from clear to fully misted
    clearSeconds: 6, // with the demister on
    maxOpacity: 0.93,
  },

  // Changing lane (A and D), to overtake or to get out of the way.
  // The car steers itself towards the lane you pick: it turns, drives across at an angle, and straightens
  // up. It only moves sideways as fast as it moves forward, so at a standstill it goes nowhere.
  lane: {
    rightX: 1.75, // the other lane's centre. The oncoming traffic is in it
    steerGain: 0.2, // how hard it turns for each metre it is off its lane
    maxHeading: 0.2, // radians: the most it will angle across the road, about 11 degrees
    response: 3, // how quickly the car swings to a new heading. Higher = sharper
    fullSteerSpeed: 4, // m/s: below this it steers less, so crawling speed barely moves you sideways
  },

  // Cars coming the other way in the right lane. In fog you see their lights, then the car, late.
  traffic: {
    gap: [5, 10], // seconds between one oncoming car and the next
    flash: { beat: 0.16, times: 2, bright: 2.6 }, // a headlight flash: seconds on/off, how many, how bright
    speed: 15, // m/s
    spawnDistance: 130, // how far ahead one appears
    length: 3.8,
  },

  // A slow truck you can get stuck behind. It doesn't brake. It just won't go faster than this.
  overtake: {
    slowSpeed: 6.5, // m/s
    turnOffAfter: 26, // seconds behind it before it turns off the road, so waiting works
    behindWithin: 100, // metres: waiting this far back (a long gap is right in fog) still counts
    // Turning off into the side road: it signals and slows for `approach` metres, waits at the corner
    // until you are within `within` metres (so you see it go), swings round on an arc of `radius`,
    // then drives away down the side road. Speeds in m/s.
    turn: { approach: 30, within: 35, radius: 9, speed: 2.2, slowDecel: 1.2, awayAccel: 0.8, awaySpeed: 5, blinkHz: 1.4, goneAtX: -45 },
    length: 7.6,
  },

  // The ending: the camera stays on the road while the car drives on into the fog
  ending: {
    after: 4, // seconds after the last task before it starts
    kmh: 38, // the car's speed as it drives away
    cameraSide: 2.6, // metres to the right of the car's lane
    cameraHeight: 1.3,
    cameraBack: 7, // behind the car where it starts
    fov: 50,
    rise: 0.35, // metres the camera rises over the shot
    visibility: 150, // visibility when the shot starts: thinner than on the drive, so the town shows at once...
    clearVisibility: 240, // ...thinning to this...
    clearAfter: 0, // ...starting this many seconds in...
    clearTime: 6, // ...over these seconds
    stopBefore: 25, // metres before the town the car pulls up
    // A small town far down the road: a line of sodium street lamps leading to it, lit windows either
    // side, a few white tube lights, and a warm haze over it all. Seen through the thinning fog.
    town: {
      distance: 190, // metres ahead of the camera to its near edge
      depth: 70, // metres deep
      width: 150, // metres across
      // A village at night: only a few lights still on
      windows: 16,
      lampsAlongRoad: 4,
      tubes: 3,
      // Far brighter than white: only a little of each gets through the fog at this distance
      sodium: [34, 16, 5], // street lamps: orange
      window: [22, 15, 7], // lit windows: warm yellow
      tube: [20, 23, 23], // tube lights: cold white, a few
      glow: 0.22, // the faint haze over the village, scattered in the fog (0 for none)
      glowColor: [0.42, 0.3, 0.16],
      glowSpread: [0.16, 0.05], // how wide and how tall the haze is, roughly radians
      glowHeight: 5, // metres up its middle is
      // Lone lamp posts by the road on the way there, before the village starts
      posts: {
        from: 115, // metres before the village's near edge, the first one...
        every: 32, // ...then one every this many metres, on alternate sides
        height: 7,
        color: [17, 9, 3], // sodium, a bit tired
        tubeEvery: 3, // every third one is a cold tube light instead
        hum: 0.08, // how much the working ones waver
        dipsPerSecond: 0.25, // how often one dips out for a moment
        faulty: [1, 3], // which ones (counting from the first) are failing and stutter on and off
      },
    },
    textAfter: 6, // seconds into the shot before the words fade in
    againAfter: 10, // and before "drive again"
  },

  // The pile-up on the guided drive
  pileup: {
    spawnGap: 110, // metres ahead where it appears, beyond the fog
    blinkHz: 1.4,
    glow: 8, // brightness of the amber glow when the hazards are lit
    showWithin: 55, // metres: the warning shows once the cars are in sight, inside the 60 m fog
    stopBack: 8, // metres: stop at least this far back
    waitSeconds: 4, // seconds after the car behind has stopped before the road is cleared
    waitMax: 25, // or this long, if it never comes
  },

  // The mirrors (see mirrors.ts): picture size in pixels (small on purpose: chunky, and cheap),
  // field of view (degrees, up and down), and how near they start drawing
  mirrors: {
    rear: { size: [128, 32], fov: 13, near: 2.5, tilt: 0.07 }, // starts behind your own car; tilt: radians down
    side: { size: [56, 36], fov: 18, near: 0.3, outward: 0.12, tilt: 0.08 }, // turned out this much (radians)
    far: 160,
    brightness: 0.85, // a mirror gives back a little less than it gets
  },

  // The unlit tractor-trolley on the guided drive (see tractor.ts)
  tractor: {
    kmh: 18,
    length: 8.4, // metres, trolley and tractor
    wait: [3, 5], // seconds after the pile-up before it's out there
    spawnGap: 55, // metres ahead where it appears, beyond the fog
    showWithin: 30, // metres: the task shows once its reflectors can be seen
    // Its reflectors only light up in your headlights: dark beyond `reach` metres (low beam; high
    // beam reaches further), brightest close up.
    reflector: { dim: 0.04, bright: 2.6, reachLow: 28, reachHigh: 45 },
    followWithin: [5, 32], // metres behind it that count as following: close enough to see it
    followSlack: 10, // km/h faster than it still counts as matching its speed
    pullOverAfter: 6, // seconds of following before it pulls onto the shoulder to let you by
    waitTaskAfter: 1, // seconds of following before "don't overtake" shows
    pullX: -4.6, // where it stops: half off the road
    steer: 0.35, // radians of turn per metre it still has to go left
    maxTurn: 0.4, // radians: the sharpest it turns
    turnRate: 0.9, // radians a second it can turn the wheel
    slowWithin: 0.45, // metres from where it's heading: it starts braking
    stopDecel: 2.6,
  },

  // Buffaloes crossing the road (guided drive, src/drive/cattle.ts)
  cattle: {
    wait: [3, 5], // seconds after the pile-up before they're out there
    spawnGap: 60, // metres ahead, beyond the fog
    showWithin: 32, // metres: the task shows (about when the eyeshine shows)
    startWithin: 26, // metres: once you're this close, or stopped, they start across
    walk: 1.1, // m/s
    delays: [0, 1.6], // seconds after that each one sets off
    startX: [-1.3, -4.4], // the first in your lane, the second on the verge
    zOffset: [0, -2.2],
    offX: 5.2, // where they stop, on the far verge
    eyeshine: { dim: 0, bright: 1.4, reachLow: 30, reachHigh: 45 },
  },

  // A motorbike coming the wrong way down your lane (guided drive, src/drive/motorbike.ts)
  wrongWay: {
    wait: [4, 6], // seconds after the dhaba
    spawnGap: 130, // metres ahead: its lamp shows through the fog well before it does
    showWithin: 85, // metres: the task shows
    kmh: 28,
    startX: -2.35, // the left half of your lane
    edgeX: -3.45, // where it swerves to, on the edge
    seeAt: 22, // metres: its rider sees your lights...
    reaction: 0.4, // ...takes this long to react...
    sideSpeed: 1.1, // ...and swerves this fast (m/s). At up to about 54 km/h there's time: just over the safe speed
    slowDecel: 2.5,
  },

  // Nodding off at the wheel, and a rest at the dhaba (guided drive, src/drive/encounter.ts)
  tired: {
    wait: [4, 7], // seconds after the tractor before you start to get sleepy
    sleepyAfter: 16, // seconds from wide awake to really sleepy
    blinksFrom: 0.15, // how sleepy before the slow blinks start
    sleepsFrom: 0.55, // ...and before a blink can turn into a few seconds' sleep
    dhabaAt: 0.8, // this sleepy: the task shows, and the dhaba is placed ahead
    blink: 0.25, // seconds: a heavy blink
    sleep: [0.5, 0.8], // seconds asleep, at first...
    longerPerSecond: 0.03, // ...and this much longer for every second you push on after that
    gapFrom: 5, // seconds between blinks when you're just starting to tire...
    gapTo: 3.2, // ...and when you're really sleepy
    closeTime: 0.15, // seconds for the lids to close, or open
    droop: 0.3, // how far your lids hang between blinks, when really sleepy
    drift: 0.55, // m/s the car wanders towards the edge while you doze
    vergeX: -3.1, // past here the tyres thud on the rough edge, and it wakes you
    ditchX: -4.3, // past here you're off the road: a crash
    dhabaGap: 170, // metres ahead the dhaba is when the task shows
    showDhabaWithin: 70, // metres: the pull-in task shows here
    pullInX: -7.5, // where the car parks on the forecourt
    shoulderX: -4.4, // where it stops if you missed the dhaba
    waitSeconds: 3, // stopped with hazards on this long before the caption
  },
  dhaba: {
    length: 30, // metres of forecourt along the road
    depth: 9, // metres from the road edge back to the building
    tube: 3.2, // tube light brightness
    light: 6, // its glow
  },

  // The village road the slow truck turns into
  sideRoad: { width: 6, length: 90, flare: 3 },

  // A car that comes up behind you if you stop on the road. Hazard lights make it slow down.
  follower: {
    after: 6, // seconds stopped on the road before one comes
    speed: 13, // m/s
    spawnDistance: 110,
    seeHazardsAt: 75, // it only reacts if your hazards are on when it is this close
    flashAt: 32, // metres behind you where it flashes its high beam
    brakeDecel: 6,
    waitAfterStop: 2.5, // seconds it waits behind you before going round
    carBack: 1.95, // from your car's origin to your rear bumper
  },

  // The guided drive (words and order in src/story/guide.ts)
  guide: {
    visibility: 60, // metres on low beam for the whole guided drive, so every player gets the same fog
    startKmh: 90, // the car starts too fast, on high beam, with a clear windscreen
    startMist: 0.35, // how misted the windscreen gets before the demister task shows
    mistBuild: 7, // seconds it takes to mist up that far
    passKmh: 25, // passing the parked tractor faster than this gets a word
    introSeconds: 3, // the opening line before the first task
    gapSeconds: 1.2, // pause between one task finishing and the next appearing
    slowHold: 2.5, // seconds at or under the safe speed to finish "slow down"
    mistClear: 0.1, // windscreen mist level that counts as clear
    steadySeconds: 8, // seconds of steady driving before the truck comes
    steadyMinKmh: 25,
    patchClear: 170, // metres of visibility while the fog patch thins
    patchClearSeconds: 9,
    patchWall: 35, // metres when it closes in again
    patchWallSeconds: 5,
    pullAwayKmh: 25,
    marginKmh: 3, // how far over the safe speed still counts as at it
  },

  // The replay after a crash: the last seconds as they happened, from behind the car, in the real fog
  playback: {
    seconds: 7, // how much of the drive before the crash it shows
    slowLast: 1.2, // seconds before the crash that play in slow motion
    slowSpeed: 0.35,
    holdAtEnd: 1.6, // seconds it stays on the crash before going on
    fov: 55,
    side: 1.4, // metres to the right of your car
    height: 2.4,
    back: 7.5, // metres behind your car
    lookAhead: 18, // aim this far down the road ahead of it
  },

  // The ghost replay: the view from above, with the fog lifted.
  replay: {
    cameraHeight: 13, // metres above the road
    cameraBack: 4, // metres behind where the cars start
    lookAhead: 0.9, // aim this share of the visibility down the road
    follow: 0.45, // the camera glides forward this share of how far the cars have gone, so it ends close
    fov: 42,
    light: 2.2, // a soft light over the road so the truck and the cars can be seen from above
    tagRise: 1.3, // metres each speed label sits above the one to its left, so they don't overlap
    visibility: 400, // metres: the fog, lifted for the replay
    lanes: [-2.6, -0.87, 0.87, 2.6], // x of each ghost, left to right, slowest first
    opacity: 0.5,
  },

  // The quiet synth music on the start menus (src/audio/menuMusic.ts)
  music: {
    volume: 0.5, // 0 to 1. It's meant to be barely there
    bpm: 84,
  },

  // The night outside (src/audio/ambience.ts)
  ambience: {
    volume: 0.5,
    wind: 0.16, // the low rush of wind round the car, gusting
    hiss: 0.02, // the airy top of it
    horn: 0.05, // a truck horn far off
    hornEvery: [18, 40], // seconds between them
    drone: 0.12, // a lorry on another road, swelling and fading
    droneEvery: [22, 45],
    crickets: 0.012, // a thin, steady chirring from the fields
    dog: 0.06, // a village dog barking far off, a few barks at a time
    dogEvery: [25, 60],
    owl: 0.05, // two soft hoots
    owlEvery: [35, 80],
    train: 0.05, // a train horn a long way off, across the fields
    trainEvery: [70, 140],
  },

  // The traffic you hear going by (src/audio/passing.ts): tyre roar and engine drone, by kind
  passing: {
    volume: 0.5,
    roarHz: 750, // the middle of the tyre roar
    roarFalloff: 11, // metres: half as loud this far away
    engineFalloff: 11,
    car: { roar: 1.6, engine: 0.3, hz: 62 },
    truck: { roar: 1.1, engine: 0.4, hz: 38 },
    tractor: { roar: 0.15, engine: 0.35, hz: 24 }, // slow, and a loud old diesel
    bike: { roar: 0.25, engine: 0.3, hz: 46 }, // a small single-cylinder
  },

  crash: {
    volume: 0.5, // of the bang, 0 to 1
    messageTime: 3.5, // how long "You stopped" stays up
  },

  look: {
    sensitivity: 0.0022,
    maxYaw: 2.5, // radians, about 140 degrees each way: enough to look over your shoulder
    maxPitch: 0.6,
    // Starting view tilt. Looking down enough that the dashboard, gauges and wheel fill the lower
    // half, with the road above them.
    startPitch: -0.28,
  },
} as const;
