// The guided drive: after the rewind, the same road again, one task at a time.
// `label` is the short line in the task list (top left). `text` is the instruction in the middle of the
// screen. [X] marks a key: it's drawn in amber. {safe} is the safe speed for the fog right now.
// Change the words freely. The order and the checks are in src/drive/guide.ts.
export const GUIDE = {
  guidedFromTry: 1, // the game starts on the guided drive (2 would give an unguided drive first)

  intro: "One thing at a time.",
  listTitle: "this drive",
  doneMark: "+", // drawn before a finished task in the list
  finished: "You got home. Low beam, slow, a long gap, and patience.",
  cleanFirstDrive: "You made it. Now the same road, done step by step.",
  pileupCleared: "Forty minutes later, the road is cleared.",
  backToCheckpoint: "Back to just before that. Try it again.", // after a crash on this drive
  dhabaWaited: "An hour later. A cup of chai, the engine has cooled, and the fog has thinned a little.",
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
    tractor: { label: "unlit tractor", text: "A tractor-trolley with no lights, just reflectors. Slow down to its speed and stay back." },
    tractorPass: { label: "pass it slowly", text: "It's pulled over to let you by. Pass it slowly, and stay in your lane." },
    trouble: { label: "engine trouble", text: "The temperature gauge is climbing. Don't stop on the road: there's a dhaba ahead. Slow down." },
    pullIn: { label: "pull off the road", text: "The dhaba, on the left. Slow down and press [A] to pull off the road." },
    parkHazards: { label: "hazards on", text: "Stop off the road and put the hazards on with [H], so you can be seen." },
    dhabaWait: { label: "wait it out", text: "Wait here until the engine has cooled." },
    dhabaGo: { label: "back on the road", text: "Hazards off with [H], then pull back onto the road with [D]." },
    slowTruck: { label: "don't overtake", text: "A slow truck. Stay behind it: never overtake in fog. It turns off soon." },
  },

  // Shown over the task while it applies
  tooFastWall: "Too fast for this fog. Brake with [S].",
  backInLane: "Get back in your lane with [A]. You can't see what's coming.",
  followerStopped: "The car behind saw your hazard lights in time and stopped. Stay where you are.",
  missedDhaba: "You've passed the dhaba. Pull onto the shoulder with [A] and stop there.",
  notOnRoad: "Not on the road. Get off it first: press [A].",
  passSlowly: "Slowly. It could pull back out.",
  tooClosePileup: "Too close. Next time, brake the moment you see hazard lights that aren't moving.",
};
