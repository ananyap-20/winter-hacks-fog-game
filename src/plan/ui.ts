// The planner screen: choose a trip, read the trip card, make a guess, see the ledger, start the drive.
// Plain DOM, no framework. All text goes in with textContent, never innerHTML.
import "./planner.css";
import { CORRIDORS, getCorridor } from "../../data/corridors";
import { familyTemplate } from "../../coach/family";
import { parseTripText } from "../../coach/intake";
import { buildPlan, searchDepartures, summarisePlan, toIstISO, type DepartureSearch } from "../../shared/plan";
import { stoppingBreakdown } from "../../shared/stopping";
import type { Corridor, PlanInput, RoadCondition, VehicleClass } from "../../shared/types";
import { loadForecast, type ForecastResult } from "./forecast";
import { buildLedger, countByProvenance } from "./ledger";
import { api } from "../api";
import type { Stats } from "../../backend/types";
import { getCoachLines, loadLastRun, type CoachLines } from "./lastrun";
import { GUESS_SPEED_KMH, parseGuess, parseReaction, saveSession } from "./session";
import { clockWithDay } from "./time";
import { buildTripCard } from "./tripcard";
import { fill, WORDS } from "./words";

const HOUR_MS = 3600 * 1000;
const SEARCH_HOURS = 12;
const STEP_MIN = 30;
const GAME_URL = "./sim.html"; // the simulation (the planner is the front page)

interface State {
  corridor: Corridor;
  vehicle: VehicleClass;
  condition: RoadCondition;
  reactionText: string;
  nowMs: number;
  forecast: ForecastResult | null;
  search: DepartureSearch | null;
  chosenISO: string | null;
  guessM: number | null;
  guessDone: boolean; // locked in or skipped
  preferredISO: string | null; // a departure the player typed in a sentence
  intakeNote: string; // what the sentence was understood as
  hasLastRun: boolean; // the player has just finished a drive
  coach: CoachLines | null; // its debrief, once it has arrived
  stats: Stats | null | undefined; // undefined: not loaded or offline; null: nobody has played yet
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text = "",
  attrs: Record<string, string> = {},
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

export function mountPlanner(root: HTMLElement): void {
  const state: State = {
    corridor: CORRIDORS[0],
    vehicle: "car",
    condition: "dry",
    reactionText: "2.5",
    nowMs: Date.now(),
    forecast: null,
    search: null,
    chosenISO: null,
    guessM: null,
    guessDone: false,
    preferredISO: null,
    intakeNote: "",
    hasLastRun: false,
    coach: null,
    stats: undefined,
  };

  const reaction = () => parseReaction(state.reactionText) ?? 2.5;
  const baseInput = (): Omit<PlanInput, "departureISO"> => ({
    corridor: state.corridor,
    vehicle: state.vehicle,
    reactionTimeS: reaction(),
    roadCondition: state.condition,
    forecast: state.forecast!.forecast,
  });

  function render() {
    root.replaceChildren();
    const page = el("main", "planner");
    const head = el("header", "masthead");
    head.append(el("p", "kicker", WORDS.kicker), el("h1", "", WORDS.title), el("p", "intro", WORDS.intro));
    const paths = el("ol", "paths");
    paths.append(el("li", "", WORDS.paths.plan), el("li", "", WORDS.paths.drive));
    // Always there: the simulation, for anyone who wants to go straight to the drive
    head.append(paths, el("a", "button primary", WORDS.simulation, { href: GAME_URL }));
    page.append(head);
    if (state.hasLastRun) page.append(renderLastDrive());
    const trip = el("section", "panel");
    trip.append(el("p", "step", WORDS.steps.trip), renderIntake(), renderForm());
    page.append(trip);
    if (state.forecast && state.search) page.append(renderResult());
    if (state.stats !== undefined) page.append(renderStats());
    root.append(page);
  }

  // ---- The form ----

  function select(label: string, id: string, options: [string, string][], value: string, onChange: (v: string) => void) {
    const wrap = el("label", "field", label, { for: id });
    const sel = el("select", "", "", { id });
    for (const [v, text] of options) {
      const o = el("option", "", text, { value: v });
      if (v === value) o.selected = true;
      sel.append(o);
    }
    sel.addEventListener("change", () => onChange(sel.value));
    wrap.append(sel);
    return wrap;
  }

  // ---- The coach's debrief of the drive just finished ----

  function renderLastDrive() {
    const L = WORDS.lastDrive;
    const box = el("section", "lastdrive", "", { "aria-live": "polite" });
    box.append(el("h2", "", L.heading));
    if (!state.coach) {
      box.append(el("p", "hint", L.reading));
      return box;
    }
    for (const line of state.coach.lines) box.append(el("p", "", line));
    box.append(el("p", "hint", L[state.coach.source]));
    return box;
  }

  // ---- Describe the trip in a sentence ----

  function renderIntake() {
    const I = WORDS.intake;
    const box = el("div", "intake");
    const label = el("label", "field", I.label, { for: "intake" });
    const input = el("input", "", "", { id: "intake", type: "text", placeholder: I.placeholder, autocomplete: "off" });
    label.append(input);
    const button = el("button", "quiet", I.button, { type: "button" });
    const note = el("p", "hint", state.intakeNote, { "aria-live": "polite" });
    const apply = () => {
      const r = parseTripText(input.value, CORRIDORS, Date.now());
      const f = r.fields;
      if (Object.keys(f).length === 0) {
        state.intakeNote = I.nothing;
        render();
        return;
      }
      if (f.corridor) state.corridor = getCorridor(f.corridor) ?? state.corridor;
      if (f.vehicle) state.vehicle = f.vehicle;
      if (f.roadCondition) state.condition = f.roadCondition;
      if (f.reactionTimeS !== undefined) state.reactionText = String(f.reactionTimeS);
      state.preferredISO = f.departureISO ?? null;
      const got = (Object.keys(f) as (keyof typeof I.fields)[]).map((k) => I.fields[k]);
      const missing = r.missing.map((k) => I.fields[k]);
      state.intakeNote = [fill(I.understood, { list: got.join(", ") }), missing.length ? fill(I.missing, { list: missing.join(", ") }) : ""].join(" ").trim();
      state.forecast = null;
      state.search = null;
      state.guessDone = false;
      state.guessM = null;
      render();
    };
    button.addEventListener("click", apply);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        apply();
      }
    });
    const row = el("div", "row");
    row.append(label, button);
    box.append(row, note);
    return box;
  }

  function renderForm() {
    const form = el("form", "form");
    form.append(
      select(WORDS.labels.corridor, "corridor", CORRIDORS.map((c) => [c.id, `${c.name}, ${Math.round(c.lengthKm)} km`]), state.corridor.id, (v) => {
        state.corridor = getCorridor(v) ?? state.corridor;
        invalidate();
      }),
      select(WORDS.labels.vehicle, "vehicle", Object.entries(WORDS.vehicles) as [string, string][], state.vehicle, (v) => {
        state.vehicle = v as VehicleClass;
        recompute();
      }),
      select(WORDS.labels.condition, "condition", Object.entries(WORDS.conditions) as [string, string][], state.condition, (v) => {
        state.condition = v as RoadCondition;
        recompute();
      }),
    );
    const rt = el("label", "field", WORDS.labels.reaction, { for: "reaction" });
    const input = el("input", "", "", { id: "reaction", inputmode: "decimal", value: state.reactionText, autocomplete: "off" });
    input.addEventListener("input", () => {
      state.reactionText = input.value;
      error.textContent = parseReaction(input.value) === null ? WORDS.badReaction : "";
    });
    input.addEventListener("change", () => recompute());
    rt.append(input);
    const error = el("p", "error", "", { role: "alert" });
    const button = el("button", "", WORDS.check, { type: "submit" });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (parseReaction(state.reactionText) === null) {
        error.textContent = WORDS.badReaction;
        return;
      }
      void check(button);
    });
    form.append(rt, el("p", "hint", WORDS.reactionHint), error, button);
    return form;
  }

  function invalidate() {
    state.forecast = null;
    state.search = null;
    state.chosenISO = null;
    state.guessDone = false;
    state.guessM = null;
    render();
  }

  async function check(button: HTMLButtonElement) {
    button.disabled = true;
    button.textContent = WORDS.checking;
    state.nowMs = Date.now();
    state.forecast = await loadForecast(state.corridor, state.nowMs);
    state.guessDone = false;
    state.guessM = null;
    recompute(true);
  }

  // Search again with the current choices. `pickBest` moves the chosen time to the best one.
  function recompute(pickBest = false) {
    if (!state.forecast) return;
    const from = Math.ceil(state.nowMs / (STEP_MIN * 60000)) * STEP_MIN * 60000;
    state.search = searchDepartures(baseInput(), {
      fromISO: toIstISO(from),
      toISO: toIstISO(from + SEARCH_HOURS * HOUR_MS),
      stepMin: STEP_MIN,
    });
    const known = state.search.options.some((o) => o.departureISO === state.chosenISO);
    if (pickBest || !known) state.chosenISO = state.search.window?.bestISO ?? state.search.options[0].departureISO;
    if (pickBest && state.preferredISO) {
      // The time typed in a sentence: the closest option, if it is inside the searched range
      const want = Date.parse(state.preferredISO);
      const nearest = state.search.options.reduce((a, b) => (Math.abs(Date.parse(b.departureISO) - want) < Math.abs(Date.parse(a.departureISO) - want) ? b : a));
      if (Math.abs(Date.parse(nearest.departureISO) - want) <= STEP_MIN * 60000) state.chosenISO = nearest.departureISO;
      else state.intakeNote = fill(WORDS.intake.timeOutOfRange, { hours: SEARCH_HOURS });
      state.preferredISO = null;
    }
    render();
    root.querySelector<HTMLElement>("#result")?.scrollIntoView({ block: "start" });
  }

  // ---- The result ----

  function renderResult() {
    const forecast = state.forecast!;
    const search = state.search!;
    const nowISO = toIstISO(state.nowMs);
    const plan = buildPlan({ ...baseInput(), departureISO: state.chosenISO! });
    const summary = summarisePlan(plan);
    const opts = { reactionTimeS: plan.reactionTimeS, condition: plan.roadCondition, vehicle: plan.vehicle };
    const card = buildTripCard({
      corridor: state.corridor,
      summary,
      search,
      nowISO,
      stoppingAtLimitM: (s) => Math.round(stoppingBreakdown(s.limitKmh, opts).totalM),
    });

    const section = el("section", "result panel", "", { id: "result", "aria-live": "polite" });
    section.append(el("p", "step", WORDS.steps.result), el("h2", "", WORDS.card.heading));
    section.append(el("p", `lead ${card.windowKind}`, card.window));
    section.append(el("p", "", card.speed), el("p", "", card.arrival));
    section.append(renderRoute(plan));

    section.append(el("h3", "", fill(WORDS.card.problemsHeading + " ({time})", { time: clockWithDay(plan.departureISO, nowISO) })));
    if (card.problems.length === 0) section.append(el("p", "", WORDS.card.noProblems));
    else {
      const list = el("ul", "problems");
      for (const p of card.problems) list.append(el("li", "", p));
      if (card.moreProblems) list.append(el("li", "", card.moreProblems));
      section.append(list);
    }

    section.append(renderOptions(search, plan.departureISO, nowISO), el("p", "hint", card.caveat));
    section.append(renderFamily(plan, forecast), renderGuess(plan.departureISO), renderLedger(plan, forecast), renderStart(plan.departureISO));
    return section;
  }

  function renderOptions(search: DepartureSearch, chosenISO: string, nowISO: string) {
    const box = el("div", "options");
    box.append(el("h3", "", WORDS.card.optionsHeading));
    const longest = Math.max(1, ...search.options.map((o) => o.problemKm));
    const list = el("ul", "option-list");
    // Every second option (hourly) keeps the list short; the chosen one is always shown
    search.options.forEach((o, i) => {
      if (i % 2 !== 0 && o.departureISO !== chosenISO) return;
      const li = el("li");
      const b = el("button", o.departureISO === chosenISO ? "option chosen" : "option", "", {
        type: "button",
        "aria-pressed": String(o.departureISO === chosenISO),
        title: WORDS.card.pick,
      });
      b.append(el("span", "time", clockWithDay(o.departureISO, nowISO)));
      const bar = el("span", "bar");
      const fillBar = el("span", "barfill");
      fillBar.style.width = `${Math.round((o.problemKm / longest) * 100)}%`;
      bar.append(fillBar);
      b.append(
        bar,
        el(
          "span",
          "note",
          !o.covered ? WORDS.card.optionNoForecast : o.problemKm === 0 ? WORDS.card.optionClear : fill(WORDS.card.optionProblem, { km: Math.round(o.problemKm) }),
        ),
      );
      b.addEventListener("click", () => {
        state.chosenISO = o.departureISO;
        render();
        root.querySelector<HTMLElement>("#result")?.scrollIntoView({ block: "start" });
      });
      li.append(b);
      list.append(li);
    });
    box.append(list);
    return box;
  }

  // ---- The road as a strip: one block per stretch, as wide as it is long ----

  function renderRoute(plan: ReturnType<typeof buildPlan>) {
    const R = WORDS.route;
    const box = el("div", "route");
    box.append(el("h3", "", R.heading));
    const total = Math.max(1, state.corridor.lengthKm);
    const strip = el("div", "strip", "", { role: "img", "aria-label": R.heading });
    for (const s of plan.segments) {
      const bad = s.gapM > 0;
      const block = el("span", bad ? "seg bad" : "seg", "", {
        title: fill(R.title, { a: Math.round(s.km), b: Math.round(s.endKm), vis: Math.round(s.visibilityM), safe: Math.round(s.safeSpeedKmh), limit: s.limitKmh }),
      });
      block.style.width = `${((s.endKm - s.km) / total) * 100}%`;
      // Clearer air is lighter: 50 m of visibility is near black, 1 km or more is the lightest grey
      const t = Math.min(1, Math.max(0, Math.log10(Math.max(s.visibilityM, 30) / 30) / Math.log10(1000 / 30)));
      if (!bad) block.style.opacity = String(0.35 + 0.65 * t);
      strip.append(block);
    }
    box.append(strip);
    const marks = el("div", "marks");
    const places = [{ name: state.corridor.name.split(" to ")[0], km: 0 }, ...(state.corridor.places ?? []).filter((p) => p.km > total * 0.08 && p.km < total * 0.8)];
    let lastPct = -100;
    for (const p of places) {
      const pct = (p.km / total) * 100;
      if (pct - lastPct < 16) continue; // keep the names from overlapping
      lastPct = pct;
      const m = el("span", "mark", p.name);
      m.style.left = `${pct}%`;
      marks.append(m);
    }
    const end = el("span", "mark end", `${Math.round(total)} km`);
    marks.append(end);
    box.append(marks);
    const legend = el("p", "hint legend");
    legend.append(el("span", "key ok"), document.createTextNode(" " + R.legendOk + "   "), el("span", "key bad"), document.createTextNode(" " + R.legendBad));
    box.append(legend);
    return box;
  }

  // ---- What everyone else did (the end-of-game counter, from the backend's /stats) ----

  function renderStats() {
    const S = WORDS.stats;
    const box = el("section", "stats panel");
    box.append(el("h2", "", S.heading));
    const s = state.stats;
    if (!s) box.append(el("p", "", S.none));
    else {
      box.append(el("p", "lead", s.runs === 1 ? S.one : fill(S.runs, { runs: s.runs })));
      if (s.shareTooShort !== null) box.append(el("p", "", fill(S.tooShort, { pct: Math.round(s.shareTooShort * 100) })));
      if (s.avgGuessErrorM !== null) box.append(el("p", "", fill(S.error, { err: Math.round(s.avgGuessErrorM) })));
    }
    box.append(el("p", "hint", S.via));
    return box;
  }

  // ---- The message for home ----

  function renderFamily(plan: ReturnType<typeof buildPlan>, forecast: ForecastResult) {
    const F = WORDS.family;
    const box = el("div", "family");
    const message = familyTemplate({ plan, corridor: state.corridor, forecastIsReal: forecast.via !== "illustrative" }).join(" ");
    box.append(el("h3", "", F.heading), el("p", "message", message));
    const copy = el("button", "quiet", F.copy, { type: "button" });
    copy.addEventListener("click", () => {
      void navigator.clipboard?.writeText(message).then(
        () => (copy.textContent = F.copied),
        () => {},
      );
    });
    box.append(copy);
    return box;
  }

  // ---- The guess ----

  function renderGuess(departureISO: string) {
    const G = WORDS.guess;
    const box = el("div", "guess");
    box.append(el("h3", "", G.heading));
    const truth = stoppingBreakdown(GUESS_SPEED_KMH, { reactionTimeS: reaction(), condition: "dry" });
    box.append(el("p", "", fill(G.prompt, { speed: GUESS_SPEED_KMH })));

    if (state.guessDone) {
      if (state.guessM === null) {
        box.append(el("p", "", G.skipped));
      } else {
        const diff = Math.round(state.guessM - truth.totalM);
        box.append(
          el("p", "", fill(G.locked, { guess: state.guessM })),
          el("p", "", fill(G.reveal, { total: Math.round(truth.totalM), reaction: Math.round(truth.reactionM), braking: Math.round(truth.brakingM) })),
          el("p", "", Math.abs(diff) <= 5 ? G.close : diff > 0 ? fill(G.over, { diff }) : fill(G.under, { diff: -diff })),
          el("p", "hint", G.keep),
        );
      }
      return box;
    }

    const error = el("p", "error", "", { role: "alert" });
    const input = el("input", "", "", { type: "text", inputmode: "numeric", placeholder: G.placeholder, "aria-label": G.placeholder, autocomplete: "off" });
    const lock = el("button", "", G.lock, { type: "button" });
    const skip = el("button", "quiet", G.skip, { type: "button" });
    const lockIn = () => {
      const g = parseGuess(input.value);
      if (g === null) {
        error.textContent = G.bad;
        return;
      }
      state.guessM = g;
      state.guessDone = true;
      persist(departureISO);
      render();
    };
    lock.addEventListener("click", lockIn);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        lockIn();
      }
    });
    skip.addEventListener("click", () => {
      state.guessM = null;
      state.guessDone = true;
      persist(departureISO);
      render();
    });
    const row = el("div", "row");
    row.append(input, lock, skip);
    box.append(row, error);
    return box;
  }

  // ---- The ledger ----

  function renderLedger(plan: ReturnType<typeof buildPlan>, forecast: ForecastResult) {
    const L = WORDS.ledger;
    const rows = buildLedger(plan, forecast.via);
    const counts = countByProvenance(rows);
    const details = el("details", "ledger");
    details.open = true;
    details.append(el("summary", "", L.heading));
    details.append(el("p", "hint", fill(WORDS.forecastVia[forecast.via], {})));
    details.append(el("p", "hint", fill(L.summary, counts)));
    const list = el("ul");
    for (const r of rows) {
      const li = el("li", `prov-${r.provenance}`);
      li.append(el("span", "tag", L.provenance[r.provenance]), document.createTextNode(" " + r.text));
      list.append(li);
    }
    details.append(list, el("p", "hint", L.notClaims));
    return details;
  }

  // ---- Start the drive ----

  function persist(departureISO: string) {
    const truth = stoppingBreakdown(GUESS_SPEED_KMH, { reactionTimeS: reaction(), condition: "dry" });
    saveSession({
      version: 1,
      corridor: state.corridor.id,
      departureISO,
      vehicle: state.vehicle,
      roadCondition: state.condition,
      reactionTimeS: reaction(),
      guessSpeedKmh: GUESS_SPEED_KMH,
      guessM: state.guessM,
      calculatedM: Math.round(truth.totalM),
    });
  }

  function renderStart(departureISO: string) {
    const box = el("div", "start");
    const go = el("a", "button", WORDS.start, { href: GAME_URL });
    go.addEventListener("click", () => persist(departureISO));
    box.append(go, el("p", "hint", WORDS.startHint));
    return box;
  }

  // The counter. Offline or failing, the section just stays hidden.
  void api.getStats().then(
    (res) => {
      if (res.offline) return;
      state.stats = res.data.stats;
      render();
    },
    () => {},
  );

  const lastRun = loadLastRun();
  if (lastRun) {
    state.hasLastRun = true;
    void getCoachLines(lastRun).then((c) => {
      state.coach = c;
      render();
    });
  }
  render();
}
