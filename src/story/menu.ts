// All the words on the start menu and the pause screen. Change them freely.
export const MENU = {
  place: "north india · december",
  headline: "The fog came down an hour ago.\nYou just want to get home.",
  description:
    "A short game about driving at night in winter fog, and the few seconds you get when something appears in front of you. Every danger in it is real.",
  start: "start driving",
  footer: "best with headphones",

  // After "start driving": black, then these lines one at a time, then the button to drive
  briefing: [
    "Delhi to Karnal, on NH-44.",
    "Saturday, 11:10 at night. Dense fog on the highway.",
    "Visibility is under 60 metres.",
  ],
  briefingFirst: 0.8, // seconds before the first line
  briefingEach: 1.6, // seconds between lines
  briefingHold: 1.4, // after the last line, before the button to drive
  skipHint: "press S to skip",
  drive: "start the drive",
  fadeInSeconds: 2.2, // the fade up from black into the car

  paused: "paused",
  resume: "keep driving",

  controls: [
    ["W", "speed up"],
    ["S", "brake"],
    ["L", "low / high beam"],
    ["F", "fog lamps"],
    ["H", "hazard lights"],
    ["C", "demister"],
    ["A / D", "change lane"],
    ["mouse", "look around"],
    ["esc", "pause"],
  ],
};
