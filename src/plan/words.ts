// Every word the planner shows, as plain data with {blanks}. Edit here, not in the code.
// Tone: small, plain, honest about what is calculated and what is assumed. No claims about accidents.
export const WORDS = {
  kicker: "fogbound · north india · winter fog · at night",
  title: "Plan the drive",
  paths: {
    plan: "1. Plan a real trip. Tonight's forecast, stretch by stretch.",
    drive: "2. Then drive it in the simulation, and see what the fog does to your stopping distance.",
  },
  steps: { trip: "the trip", result: "the road tonight" },
  route: {
    heading: "The road, stretch by stretch",
    legendOk: "you can stop inside what you can see",
    legendBad: "you can't, at the limit",
    legendNone: "no forecast",
    title: "km {a} to {b}: see {vis} m, safe {safe} km/h, limit {limit} km/h",
  },
  stats: {
    heading: "Everyone who has driven it",
    runs: "{runs} drives finished so far.",
    one: "One drive finished so far.",
    tooShort: "{pct}% of them guessed a stopping distance shorter than they needed.",
    error: "On average a guess was {err} m off.",
    byDrive: "First drives: {first}. Second drives: {second}.",
    none: "Nobody has finished a drive yet. You could be the first.",
    via: "Counted by our AWS backend (Lambda and DynamoDB). Only the numbers are kept, nothing about you.",
  },
  intro: "Pick a road and a vehicle. We turn the visibility forecast into one question for each stretch: at the speed limit, could you stop within the distance you can see?",
  labels: {
    corridor: "road",
    vehicle: "vehicle",
    condition: "road surface",
    reaction: "reaction time (seconds)",
  },
  vehicles: { car: "car", truck: "truck", twoWheeler: "two-wheeler" },
  conditions: { dry: "dry", wet: "wet" },
  reactionHint: "2.5 s is the figure the Indian Roads Congress uses. Use your own if you know it.",
  check: "check the road",
  checking: "reading tonight's forecast...",
  badReaction: "Reaction time must be a number between 0.5 and 5 seconds.",

  forecastVia: {
    aws: "Forecast: Open-Meteo, via our AWS backend. Weather data by Open-Meteo.com",
    "open-meteo": "Forecast: Open-Meteo, fetched directly (the backend could not be reached). Weather data by Open-Meteo.com",
    illustrative: "No real forecast could be fetched. These visibility numbers are made up, thickest around dawn. They are not weather.",
  },

  card: {
    heading: "Your trip",
    windowFound: "Leave between {start} and {end}. Best: {best}.",
    windowClear: "Every stretch can be stopped for at the limit.",
    windowProblem: "{km} km of it can't be stopped for at the limit, even at the best time.",
    windowNone: "The forecast doesn't reach these times, so there is no window to suggest.",
    speed: "Keep to {slow} to {fast} km/h. The low end is for the foggiest stretch.",
    speedClear: "The limits are fine all the way: {slow} to {fast} km/h.",
    arrival: "About {duration}, arriving around {arrive}.",
    noProblems: "No stretch is a problem at this time.",
    problemsHeading: "Stretches to slow down for",
    problem: "{where}: you can see {vis} m. Stopping from {limit} km/h takes {stop} m. Safe speed there: {safe} km/h.",
    more: "and {n} more",
    near: "near {place}, km {a} to {b}",
    kmOnly: "km {a} to {b}",
    optionsHeading: "Other times to leave",
    optionProblem: "{km} km",
    optionClear: "clear",
    optionNoForecast: "no forecast",
    pick: "show this time",
    caveat: "This is a calculation from a forecast, not a prediction. Real fog is patchier than a forecast.",
  },

  guess: {
    heading: "Before you drive: a guess",
    prompt: "You are in a car on a dry road at {speed} km/h and something appears. From the moment you see it to standing still, how many metres do you need?",
    placeholder: "metres",
    lock: "lock in my guess",
    skip: "skip the guess",
    bad: "Type a number of metres, from 1 to 500.",
    locked: "You guessed {guess} m.",
    reveal: "The calculation says {total} m: {reaction} m before the brakes go on, then {braking} m braking.",
    over: "You guessed {diff} m too far. That is the safe side.",
    under: "You guessed {diff} m too short.",
    close: "That is within a few metres.",
    skipped: "No guess. That's fine.",
    keep: "We keep your guess and compare it with how you stop in the drive.",
  },

  ledger: {
    heading: "What is real and what is assumed",
    summary: "{standard} from a standard, {data} from data, {player} yours, {illustrative} our own simplification",
    provenance: {
      standard: "standard",
      data: "data",
      player: "you",
      illustrative: "illustrative",
    },
    forecastData: "Visibility comes from a weather forecast model with a coarse grid, one number per hour. Real fog can be thicker in patches and in low ground.",
    forecastMade: "The visibility numbers are made up, because no forecast could be fetched. They say nothing about tonight.",
    routeData: "The route and the towns on it come from OpenStreetMap (route line from OSRM). Km marks are along that line.",
    roadTypes: "Whether a stretch is town, village or highway is our own guess from how close it is to a town or village centre.",
    limits: "Each stretch is checked against the speed limit for your vehicle on that kind of road. Posted limits can be lower, and an expressway can allow more.",
    limitsCar: "Car limits are the 2018 MoRTH maximums (100 on a national highway, 70 on an urban road). The village figure and the figures for other vehicles are our own round numbers.",
    limitsOther: "We have no checked national limits for this vehicle, so the limits used are our own round numbers.",
    gap: "The stopping check is done at the speed limit. The safe speed is the fastest that stops inside what you can see.",
    foggiest: "Each stretch of 10 km or less uses the foggiest of its start, middle and end.",
    arrival: "The arrival time assumes you drive the safe speed, never above the limit and never under 20 km/h.",
    notClaims: "This does not predict the weather, teach driving skill or reduce accidents. It makes one calculation visible.",
  },

  lastDrive: {
    heading: "Your last drive",
    reading: "reading your drive...",
    ai: "Written by an AI model. Every number in it was checked against the stopping-distance calculation before it was shown.",
    template: "Written from the calculation by a fixed template. No AI model was used.",
    local: "The coach service could not be reached, so this was written on your device from the calculation. No AI model was used.",
  },
  intake: {
    label: "or describe the trip in a sentence",
    placeholder: "Delhi to Karnal at 11pm in my car, it's drizzling",
    button: "fill in the form",
    understood: "Read from that: {list}.",
    missing: "Not said, so left as it is: {list}.",
    nothing: "Couldn't read anything from that. Pick from the lists instead.",
    fields: { corridor: "road", vehicle: "vehicle", roadCondition: "road surface", departureISO: "time", reactionTimeS: "reaction time" },
    timeOutOfRange: "That time is outside the next {hours} hours the forecast is searched for, so the best time is shown.",
  },
  family: {
    heading: "A message for home",
    copy: "copy the message",
    copied: "copied",
  },

  start: "start the drive",
  simulation: "go to the simulation", // the button at the top of the page, for going straight to the drive
  startHint: "Your road, vehicle and guess are kept for the drive.",
  back: "back",
} as const;

// Replace {name} in a template. A missing name is left as it is, so a typo shows up on screen.
export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}
