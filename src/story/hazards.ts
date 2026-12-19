// The words for the new dangers: what the crash screen says, and the controls. Change them freely.
// The crash lines say what happened. The tips say what to do instead.
export const HAZARDS = {
  crash: {
    oncoming: "A car was coming the other way.",
    slowTruckSide: "You hit the slow truck while changing lanes.",
    slowTruckRear: "You came up on the truck faster than you could stop.",
    follower: "You were stopped on the road with no hazard lights.",
    pileup: "The road ahead was blocked by a crash, and you couldn't stop in time.",
    tractor: "There was a tractor-trolley ahead with no lights. By the time you saw it, it was too late.",
    truckPothole: "The truck ahead slowed down for bad road, and you were too close to stop.",
    asleep: "You fell asleep for a few seconds and drifted off the road.",
    cattle: "Buffaloes were crossing the road. Dark animals don't show up in fog until you're almost on them.",
    wrongWay: "A motorbike was coming the wrong way, in your lane. Neither of you had time to get out of the way.",
  },
  // Shown when you get past the slow truck, or it turns off the road, on a retry.
  // What the crash screen says. Lines are split with \n. {kmh}, {beam} and {stop} are filled in.
  brakeTruck: "The truck ahead braked.\nYou were doing {kmh} km/h on {beam} beam.\nAt that speed you need about {stop} m to stop.",
  // What to do instead, shown under what went wrong. Short and plain.
  tips: {
    brakeTruckHighBeam: "High beam bounces off the fog and you see less, not more. Use low beam, and turn on fog lamps (F).",
    brakeTruckSpeed: "Slow down until you can stop inside the distance you can see. Fog lamps (F) help on low beam.",
    slowTruckRear: "Ease off as soon as you see a faint glow ahead. Slow vehicles are closer than they look.",
    slowTruckSide: "Don't overtake when you can't see the road ahead. Stay behind the slow truck: it turns off the road soon.",
    oncoming: "Don't overtake in fog. You won't see a car coming until it is almost on you.",
    follower: "If you have to stop on the road, put the hazard lights on (H) so others can see you.",
    pileup: "Hazard lights that aren't moving mean the road is blocked. Brake at once, and stop well back.",
    tractor: "Not everything on the road has lights. Drive slowly enough to stop for something you only see at the last moment.",
    truckPothole: "Vehicles slow down for potholes without warning. Keep a long gap, so you have room when they do.",
    asleep: "When your eyes start closing, you can't fight it for long. Stop somewhere safe and rest.",
    cattle: "When something crosses in front of you, stop and wait. Where there's one animal, there are usually more.",
    wrongWay: "One light, low down, in your lane means someone on the wrong side. Slow right down so you both have time.",
  },
  tipLabel: "next time",
  endLine: "The road ahead is clear.",
};
