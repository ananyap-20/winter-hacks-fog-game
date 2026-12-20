// All the words on the start menu and the pause screen. Change them freely.
export const MENU = {
  // Shown instead of the game on a phone or tablet: it needs a keyboard and a mouse
  needsLaptop: {
    headline: "This one needs a laptop.",
    text: "The drive uses the keyboard (W, S, L, F, H, C, A, D) and the mouse, and sounds best with headphones. Open this page on a laptop to drive it.",
    planner: "plan a trip here instead",
  },

  // The first screen: what this is and why it exists, before the title
  about: {
    label: "about this simulation",
    paragraphs: [
      "Every winter, dense fog settles over the highways of north India for weeks, and people still have to drive home through it at night.",
      "This is a short driving simulation of that drive. On one foggy highway you meet what really happens on these roads in winter: a truck braking ahead, a pile-up, buffaloes crossing, an unlit tractor, a motorbike coming the wrong way, and your own tiredness.",
      "Each time something goes wrong, the tape rewinds to just before it and you try again, until you've felt how far ahead you need to see to stop in time.",
    ],
    // Only facts about things the drive covers. From Road Accidents in India 2022 (MoRTH); the fog
    // deaths figure as reported from the same data by the Times of India, 28 Dec 2023.
    facts: [
      ["14,583", "people were killed in road crashes in fog and mist in India in 2022. About 40 a day."],
      ["71.2%", "of all road deaths in India that year were put down to speeding."],
      ["5.4%", "were put down to driving on the wrong side of the road."],
    ],
    source: "source: Road Accidents in India 2022, Ministry of Road Transport and Highways",
    next: "continue",
  },

  name: "fogbound",
  place: "north india · december",
  headline: "The fog came down an hour ago.\nYou just want to get home.",
  description:
    "A short game about driving at night in winter fog, and the few seconds you get when something appears in front of you. Every danger in it is real.",
  // The roads you can pick on the title screen. id matches data/corridors and src/drive/roads.ts, which
  // gives each road its own bends, hills and roadside. `note` is the line on the card.
  roadsLabel: "choose your road",
  roads: [
    { id: "delhi-karnal", name: "Delhi to Karnal", road: "NH-44", note: "Grand Trunk Road: towns into villages" },
    { id: "ambala-ludhiana", name: "Ambala to Ludhiana", road: "NH-44", note: "Punjab wheat fields, fog on open ground" },
    { id: "delhi-agra", name: "Delhi to Agra", road: "the Yamuna Expressway", note: "wide sweeping curves, easy to speed" },
    { id: "delhi-hisar", name: "Delhi to Hisar", road: "NH-9", note: "mustard fields, tractors, village bends" },
    { id: "delhi-dehradun", name: "Delhi to Dehradun", road: "the Delhi-Meerut Expressway and NH-334", note: "forest and foothill climbs" },
    { id: "agra-lucknow", name: "Agra to Lucknow", road: "the Agra-Lucknow Expressway", note: "empty expressway, stopped trucks" },
    { id: "amritsar-jalandhar", name: "Amritsar to Jalandhar", road: "the GT Road, NH-3", note: "tree avenue, a bend every few hundred metres" },
    { id: "chandigarh-shimla", name: "Chandigarh to Shimla", road: "NH-5", note: "steep hill road, pine and a drop" },
    { id: "pathankot-jammu", name: "Pathankot to Jammu", road: "NH-44", note: "dry hills and river bridges" },
    { id: "bathinda-sirsa", name: "Bathinda to Sirsa", road: "a state road", note: "quiet cotton country, no lamps" },
  ],
  start: "start driving",
  plan: "back to the planner", // the front page: a trip, a departure time, a guess of your stopping distance
  // Shown on the title screen when the player has planned a trip. {route} and {time} are filled in.
  yourPlan: "your plan: {route}, leaving {time}",
  yourGuess: "you guessed {m} m to stop from {kmh} km/h",
  changePlan: "change plan",
  footer: "best with headphones",

  // After "start driving": black, then these lines one at a time, then the button to drive
  // The middle line is the forecast: see `forecast` below. It is filled in when it fades in, so a slow
  // network never holds the briefing up.
  briefing: [
    "{route}",
    "{feature}",
    "{forecast}",
    "Saturday, 11:10 at night.",
  ],
  forecast: {
    lead: "Forecast tonight: visibility", // + "150 m near Panipat, 80 m near Karnal."
    part: "{m} m near {place}",
    clearFromM: 1000, // at or above this the night counts as clear
    clear: "Clear tonight. This is what a foggy night on this road looks like.",
    fallback: "A typical December night: visibility under 60 metres.", // no real forecast: don't call it tonight's
    source: "Weather data by Open-Meteo.com, via our AWS backend",
  },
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
    ["I", "cabin light"],
    ["C", "demister"],
    ["A / D", "change lane"],
    ["mouse", "look around"],
    ["esc", "pause"],
  ],
};
