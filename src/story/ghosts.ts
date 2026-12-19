// The words of the ghost replay: after a crash, the same moment replayed at a few speeds.
// {braces} are filled in. Change them freely.
export const GHOSTS = {
  replayButton: "watch the replay",
  // The replay of what happened, from behind your car
  playbackLabel: "REPLAY",
  playbackSpeed: "your speed: {kmh} km/h",
  playbackBrake: "the brake lights came on {m} m ahead of you",
  title: "The truck is where your lights reached: {vis} m.",
  reactionLine: "Each car takes {react} s to react, then brakes. Stopping distances from IRC 66.",
  stopsShort: "{kmh} km/h: stops {m} m short",
  stopsJustShort: "{kmh} km/h: stops just short",
  hits: "{kmh} km/h: hits it at {impact} km/h",
  safeTag: "(the safe speed for this fog)",
  pressToRetry: "click or press space to try again",

  speeds: [60, 80, 100], // km/h. The safe speed for the fog is added to these
  includeSafeSpeed: true,
  holdAfter: 2.0, // seconds after the last car stops, before the prompt
};
