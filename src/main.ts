import * as THREE from "three";
import { CONFIG } from "./drive/config";
import { Road } from "./drive/road";
import { damage } from "./drive/damage";
import { Mirrors } from "./drive/mirrors";
import { Car } from "./drive/car";
import { Input } from "./drive/input";
import { FogRenderer } from "./drive/fog";
import { ScreenFilter } from "./drive/filter";
import { AutoResolution } from "./drive/autoResolution";
import { Menu } from "./ui/menu";
import { SceneRunner } from "./scenes/runner";

const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setPixelRatio(CONFIG.render.pixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
// Scale the picture up smoothly instead of as hard pixels (index.html asks for hard pixels).
renderer.domElement.style.imageRendering = CONFIG.render.smooth ? "auto" : "pixelated";
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const fog = new FogRenderer(renderer);
const filter = new ScreenFilter(renderer);
const autoResolution = new AutoResolution(renderer);

const ambient = new THREE.HemisphereLight(0x8090a0, 0x202020, CONFIG.ambientLight);
ambient.layers.enableAll();
scene.add(ambient);

const camera = new THREE.PerspectiveCamera(
  CONFIG.render.fov,
  window.innerWidth / window.innerHeight,
  0.05,
  500,
);

const road = new Road();
scene.add(road.group);

const car = new Car(camera);
scene.add(car.group);

const input = new Input(renderer.domElement, () => car.toggleBeam());
const scenes = new SceneRunner({ scene, car, fog, road });
const mirrors = new Mirrors(car.group, fog); // the road behind, in the three mirrors

const menu = new Menu(renderer.domElement);

const hudEl = document.getElementById("hud")!;
// The debug line at the bottom: only while developing, or with ?debug in the address
const showHud = import.meta.env.DEV || new URLSearchParams(window.location.search).has("debug");
if (!showHud) hudEl.remove();

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

if (import.meta.env.DEV) {
  Object.assign(window, { __car: car, __input: input, __scenes: scenes, __filter: filter, __auto: autoResolution, __menu: menu, __fog: fog, __road: road, __damage: damage, __mirrors: mirrors, __renderer: renderer });
}

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const realFrame = clock.getDelta();
  const frame = Math.min(realFrame, 0.1);
  autoResolution.update(realFrame);
  // Nothing moves while the menu is up.
  const dt = menu.playing ? frame : 0;

  car.update(dt, input);
  scenes.update(dt);
  road.update(scenes.roadZ ?? car.group.position.z);
  fog.update(frame, car.highBeam);

  if (showHud) hudEl.textContent = `${Math.round(car.speedKmh)} km/h · ${car.highBeam ? "HIGH" : "low"} beam · visibility ~${Math.round(fog.visibility)} m · ${scenes.id}: ${scenes.status()}`;

  filter.update(frame);
  filter.resize();
  if (!scenes.view) mirrors.render(scene);
  fog.render(scene, scenes.view ?? camera, car.group, filter.target);
  filter.render();
});
