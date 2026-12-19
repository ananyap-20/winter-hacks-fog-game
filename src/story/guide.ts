// The guided drive: after the rewind, the same road again, one task at a time.
// `label` is the short line in the task list (top left). `text` is the instruction in the middle of the
// screen. [X] marks a key: it's drawn in amber. {safe} is the safe speed for the fog right now.
// Change the words freely. The order and the checks are in src/drive/guide.ts.
export const GUIDE = {
  guidedFromTry: 1, // the game starts on the guided drive (2 would give an unguided drive first)

  intro: "One thing at a time.",
  listTitle: "this drive",
  doneMark: "+", // drawn before a finished task in the list
  finished: "The fog is thinning. Nearly home.",
  cleanFirstDrive: "You made it. Now the same road, done step by step.",
  pileupCleared: "Forty minutes later, the road is cleared.",
  backToCheckpoint: "Back to just before that. Try it again.", // after a crash on this drive
  dhabaWaited: "Twenty minutes later. A cup of chai, cold water on your face, and you're awake again.",
  dhabaSign: "DHABA",
  dhabaSignSmall: "24 hrs - chai",

  stages: {
    slow: { label: "slow down", text: "You're too fast to stop inside what you can see. Slow down to {safe} km/h: let go of [W], brake with [S]." },
    lowBeam: { label: "low beam", text: "High beam lights up the fog in front of you. Switch to low beam with [L]." },
    fogLamps: { label: "fog lamps", text: "Fog lamps light the road edge without glare. Turn them on with [F]." },
    demist: { label: "clear the windscreen", text: "The windscreen is misting up. Turn on the demister with [C]." },
    steady: { label: "steady speed", text: "Hold a steady speed under {safe} km/h and stay in your lane. Follow the road edge." },
    distance: { label: "keep your distance", text: "Tail lights ahead. They're closer than they look. Let go of [W] and stay well back." },
    brake: { label: "brake in time", text: "Brake lights! Press [S] to brake." },
    hazards: { label: "hazards when stopped", text: "You're stopped on the road. Press [H] for hazard lights so cars behind can see you." },
    pullAway: { label: "pull away", text: "The road is clear. Pull away gently with [W], then turn the hazards off with [H]." },
    patch: { label: "fog patch", text: "The fog is thinning. Don't speed up: it can close in again without warning." },
    patchWall: { label: "fog patch", text: "Thick fog again. Keep it under {safe} km/h." },
    pileup: { label: "pile-up: stop well back", text: "Hazard lights ahead, and they aren't moving. The road is blocked. Brake now with [S] and stop well back." },
    pileupHazards: { label: "warn the cars behind", text: "Hazards on with [H]. The cars behind you can't see the crash yet, only you." },
    pileupWait: { label: "stay back", text: "Stay where you are. Don't squeeze past it: you can't see what's beyond." },
    pileupGo: { label: "drive on", text: "The road is clear. Pull away gently with [W], then hazards off with [H]." },
    cattle: { label: "animals on the road", text: "Something dark in the road, with no lights: buffaloes. Brake now with [S] and stop well back." },
    cattleWait: { label: "let them cross", text: "Wait for them to cross. Where there's one, there are usually more." },
    tractor: { label: "unlit tractor", text: "A tractor-trolley with no lights, just reflectors. Slow down to its speed and stay back." },
    tractorWait: { label: "don't overtake", text: "Don't overtake: you can't see what's coming the other way. Stay behind it. It'll pull over to let you by." },
    tractorPass: { label: "pass it slowly", text: "It's pulled over to let you by. Pass it slowly, and stay in your lane." },
    tired: { label: "nodding off", text: "Your eyes keep closing. Don't push on: there's a dhaba ahead. Slow down and stop there for a rest." },
    pullIn: { label: "pull off the road", text: "The dhaba, on the left. Slow down and press [A] to pull off the road." },
    parkHazards: { label: "hazards on", text: "Stop off the road and put the hazards on with [H], so you can be seen." },
    dhabaWait: { label: "rest", text: "Rest here a while. The road can wait." },
    dhabaGo: { label: "back on the road", text: "Hazards off with [H], then pull back onto the road with [D]." },
    wrongWay: { label: "wrong-way motorbike", text: "One light, low down, in your lane, coming at you: a motorbike on the wrong side. Slow right down and stay in your lane." },
  },

  // Shown over the task while it applies
  tooFastWall: "Too fast for this fog. Brake with [S].",
  backInLane: "Get back in your lane with [A]. You can't see what's coming.",
  followerStopped: "The car behind saw your hazard lights in time and stopped. Stay where you are.",
  missedDhaba: "You've passed the dhaba. Pull onto the shoulder with [A] and stop there.",
  drifting: "You nodded off and you're drifting off the road. Steer back with [D].",
  cattleNotYet: "Wait. The second one hasn't crossed yet.",
  bikeSlower: "Slower. The rider can't see you until you're close.",
  notOnRoad: "Not on the road. Get off it first: press [A].",
  passSlowly: "Slowly. It could pull back out.",
  tooClosePileup: "Too close. Next time, brake the moment you see hazard lights that aren't moving.",
};
