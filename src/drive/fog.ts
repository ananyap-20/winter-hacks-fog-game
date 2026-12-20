import * as THREE from "three";
import { CONFIG } from "./config";

// Things on this layer are drawn after the fog, so the inside of the car never gets foggy.
export const INTERIOR_LAYER = 1;

// Draws the world, lays fog over it, then draws the inside of the car on top.
//
// The fog does two things:
//  1. It hides things with distance. Bright lights get through further than objects do.
//  2. It lights up wherever the headlight beam passes through it. Low beam stays under
//     your line of sight. High beam goes straight into it, so you get a white wall.
export class FogRenderer {
  visibility: number = CONFIG.fog.low.visibility;

  private blend = 0; // 0 = low beam, 1 = high beam
  private outside = false; // the ending: seen from outside the car, so the inside isn't drawn
  private replay = false; // the ghost replay: fog lifted, no beam glow, no car interior
  private townWorld = new THREE.Vector3();
  private carInverse = new THREE.Matrix4();
  private lampBoost = 0; // fog lamps: how much further you see on low beam, eased
  private targetLampBoost = 0;
  // Low-beam visibility right now, and where it's drifting to. High beam scales from it.
  private lowVisibility: number = CONFIG.fog.low.visibility;
  private targetLowVisibility: number = CONFIG.fog.low.visibility;
  private lowColor = new THREE.Color(CONFIG.fog.low.color);
  private highColor = new THREE.Color(CONFIG.fog.high.color);
  private target: THREE.WebGLRenderTarget;
  private quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private size = new THREE.Vector2();

  constructor(private renderer: THREE.WebGLRenderer) {
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    this.target.depthTexture = new THREE.DepthTexture(1, 1);

    const material = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tColor: { value: this.target.texture },
        tDepth: { value: this.target.depthTexture },
        projectionInverse: { value: new THREE.Matrix4() },
        viewToCar: { value: new THREE.Matrix4() },
        fogColor: { value: this.lowColor.clone() },
        fogColorHigh: { value: this.highColor.clone() },
        highAmount: { value: 0 },
        beamWidth: { value: CONFIG.fog.low.beamWidth },
        lampSpread: { value: CONFIG.fog.lampSpread },
        lampRadius: { value: CONFIG.fog.lampRadius },
        lobeRadius: { value: CONFIG.fog.lobe.radius },
        lobeWidth: { value: CONFIG.fog.lobe.width },
        lobeShare: { value: CONFIG.fog.lobe.share },
        beamAim: { value: CONFIG.fog.low.beamAim },
        beamRise: { value: CONFIG.fog.low.beamRise },
        beamColor: { value: new THREE.Color(CONFIG.fog.beamColor) },
        visibility: { value: CONFIG.fog.low.visibility },
        lightReach: { value: CONFIG.fog.lightReach },
        glow: { value: CONFIG.fog.low.glow },
        beamTop: { value: CONFIG.fog.low.beamTop },
        wisps: { value: CONFIG.fog.wisps },
        lampGlow: { value: 0 },
        lampGlowHeight: { value: CONFIG.fogLamps.glowHeight },
        lampGlowReach: { value: CONFIG.fogLamps.glowReach },
        townGlow: { value: 0 },
        townPos: { value: new THREE.Vector3() },
        townColor: { value: new THREE.Color() },
        townSpread: { value: new THREE.Vector2(1, 1) },
        carZ: { value: 0 },
        time: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tColor;
        uniform sampler2D tDepth;
        uniform mat4 projectionInverse;
        uniform mat4 viewToCar;
        uniform vec3 fogColor;
        uniform vec3 fogColorHigh;
        uniform float highAmount;
        uniform float beamWidth;
        uniform float lampSpread;
        uniform float lampRadius;
        uniform float lobeRadius;
        uniform float lobeWidth;
        uniform float lobeShare;
        uniform float beamAim;
        uniform float beamRise;
        uniform vec3 beamColor;
        uniform float visibility;
        uniform float lightReach;
        uniform float glow;
        uniform float beamTop;
        uniform float wisps;
        uniform float lampGlow;
        uniform float lampGlowHeight;
        uniform float lampGlowReach;
        uniform float carZ;
        uniform float townGlow;
        uniform vec3 townPos;
        uniform vec3 townColor;
        uniform vec2 townSpread;
        uniform float time;
        varying vec2 vUv;

        float hash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        float noise(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x),
                mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
                mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
            f.z);
        }

        // How much of something at distance d gets through the fog, 0 to 1.
        float through(float d, float range) {
          return exp(-3.5 * pow(d / range, 1.5));
        }

        void main() {
          vec3 scene = texture2D(tColor, vUv).rgb;
          float depth = texture2D(tDepth, vUv).r;

          // Work in car space, since that's where the headlights are.
          vec4 view = projectionInverse * vec4(vec3(vUv, depth) * 2.0 - 1.0, 1.0);
          view /= view.w;
          vec3 eye = (viewToCar * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 ray = (viewToCar * view).xyz - eye;
          float dist = length(ray);
          vec3 dir = ray / dist;

          // The high beam only turns the fog pale where the beam is pointing. Everywhere else the fog
          // stays as dark as on low beam, so the glare is a bright patch ahead of you, not a bright world.
          // Two lobes, one per lamp, judged at a point 14 m along the line of sight: close to the car the
          // two lamps give two separate pools, and further out they run together.
          vec3 probe = eye + dir * min(dist, 14.0);
          float probeAhead = -(probe.z + 2.0);
          float cone = 0.0;
          if (probeAhead > 0.0) {
            float pv = (probe.y - 0.7 - beamAim * probeAhead) / (lampRadius + beamRise * probeAhead);
            float vertical = exp(-1.6 * pv * pv);
            for (int l = 0; l < 2; l++) {
              float lampX = (l == 0 ? -1.0 : 1.0) * lampSpread;
              float ph = (probe.x - lampX) / (lampRadius + beamWidth * probeAhead);
              float pl = (probe.x - lampX) / (lobeRadius + lobeWidth * probeAhead);
              cone = max(cone, mix(exp(-1.6 * ph * ph), exp(-1.6 * pl * pl), lobeShare) * vertical);
            }
          }
          vec3 fogHere = mix(fogColor, fogColorHigh, highAmount * cone);

          // 1. Fade things into the fog. Anything brighter than white counts as a light.
          vec3 col = mix(fogHere, min(scene, 1.0), through(dist, visibility));
          col += max(scene - 1.0, 0.0) * through(dist, visibility * lightReach);

          // 2. Walk along the line of sight and add up how much lit-up fog it crosses.
          const int STEPS = ${CONFIG.fog.steps};
          float stepLen = min(dist, 40.0) / float(STEPS);
          float jitter = hash(vec3(gl_FragCoord.xy, 1.0));
          float lit = 0.0;
          for (int i = 0; i < STEPS; i++) {
            float s = (float(i) + jitter) * stepLen;
            vec3 p = eye + dir * s;
            // Two headlamps, one each side of the nose, each with its own narrow beam. Near the car you
            // see two separate pools of light; further out they overlap into one.
            float ahead = -(p.z + 2.0);
            if (ahead <= 0.0) continue;
            float vr = (p.y - 0.7 - beamAim * ahead) / (lampRadius + beamRise * ahead);
            float vert = exp(-1.6 * vr * vr);
            // A broad haze shared by both lamps, plus a narrower lobe over each lamp. The lobes only add a
            // faint dip between the lamps: enough to tell there are two, not enough to see two beams.
            float broad = 0.0;
            float lobes = 0.0;
            for (int l = 0; l < 2; l++) {
              float lampX = (l == 0 ? -1.0 : 1.0) * lampSpread;
              float hr = (p.x - lampX) / (lampRadius + beamWidth * ahead);
              float lr = (p.x - lampX) / (lobeRadius + lobeWidth * ahead);
              broad += exp(-1.6 * hr * hr);
              lobes += exp(-1.6 * lr * lr);
            }
            float beam = vert * mix(broad, lobes * 1.4, lobeShare) * 0.6;
            float patchy = mix(1.0, 2.0 * noise(vec3(p.x, p.y, p.z + carZ) * 0.3 + vec3(time * 0.15, 0.0, 0.0)), wisps);
            lit += beam * patchy * exp(-ahead / 14.0) * exp(-s / visibility) * stepLen;
            // Fog lamps: a low, wide wash close to the road, spreading out to the verges
            if (lampGlow > 0.0) {
              float lw = p.x / (1.2 + 0.7 * ahead);
              float lh = max(p.y, 0.0) / lampGlowHeight;
              lit += lampGlow * exp(-lw * lw - lh * lh) * patchy * exp(-ahead / lampGlowReach) * exp(-s / visibility) * stepLen;
            }
          }
          col += beamColor * glow * lit * 0.02;

          // 3. The ending: the glow of a town's lights, scattered in the fog towards it. Wide and low,
          // cut off faster below the horizon, and only as strong as the fog between you and it.
          if (townGlow > 0.0) {
            vec3 toTown = townPos - eye;
            float townDist = length(toTown);
            vec3 ahead = toTown / townDist;
            vec3 across = normalize(cross(ahead, vec3(0.0, 1.0, 0.0)));
            vec3 up = cross(across, ahead);
            float h = dot(dir, across) / townSpread.x;
            float v = dot(dir, up) / townSpread.y;
            if (v < 0.0) v *= 3.0;
            float facing = step(0.0, dot(dir, ahead));
            float hazeHere = 1.0 - through(min(dist, townDist), visibility);
            col += townColor * townGlow * exp(-h * h - v * v) * hazeHere * facing;
          }

          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  }

  // How far you can see on low beam, in metres. The fog drifts there over a few seconds.
  // High beam is always worse, by the same ratio as in CONFIG.fog.
  // Fog lamps on or off: pass CONFIG.fogLamps.visibilityBoost, or 0. Only helps on low beam.
  setFogLampBoost(boost: number) {
    this.targetLampBoost = boost;
  }

  // For the ghost replay, seen from above: lift the fog and drop the headlight glow and the interior.
  setOutside(on: boolean) {
    this.outside = on;
  }

  setReplay(on: boolean) {
    this.replay = on;
  }

  // The ending's town glow: how strong (0 off), where the town is (world space, bent like the road),
  // its colour, and how wide and tall the glow spreads (roughly radians)
  setTown(strength: number, at: THREE.Vector3, color: readonly number[], spread: readonly number[]) {
    const u = this.quad.material.uniforms;
    u.townGlow.value = strength;
    this.townWorld.copy(at);
    u.townColor.value.setRGB(color[0], color[1], color[2]);
    u.townSpread.value.set(spread[0], spread[1]);
  }

  setLowBeamVisibility(metres: number) {
    this.targetLowVisibility = metres;
  }

  update(dt: number, highBeam: boolean) {
    const { low, high, switchSpeed, planChangeSpeed } = CONFIG.fog;
    this.blend += ((highBeam ? 1 : 0) - this.blend) * Math.min(1, switchSpeed * dt);
    this.lowVisibility +=
      (this.targetLowVisibility - this.lowVisibility) * Math.min(1, planChangeSpeed * dt);
    const mix = (a: number, b: number) => a + (b - a) * this.blend;

    const u = this.quad.material.uniforms;
    const highVisibility = this.lowVisibility * (high.visibility / low.visibility);
    this.lampBoost += (this.targetLampBoost - this.lampBoost) * Math.min(1, 4 * dt);
    this.visibility = mix(this.lowVisibility, highVisibility) * (1 + this.lampBoost * (1 - this.blend));
    u.visibility.value = this.visibility;
    u.glow.value = mix(low.glow, high.glow);
    u.beamTop.value = mix(low.beamTop, high.beamTop);
    u.beamAim.value = mix(low.beamAim, high.beamAim);
    u.beamRise.value = mix(low.beamRise, high.beamRise);
    u.beamWidth.value = mix(low.beamWidth, high.beamWidth);
    u.highAmount.value = this.blend;
    // The fog lamps' wash, eased in and out with them (washed out on high beam anyway)
    u.lampGlow.value = (this.lampBoost / CONFIG.fogLamps.visibilityBoost) * CONFIG.fogLamps.glow;
    if (this.replay) {
      u.visibility.value = CONFIG.replay.visibility;
      u.glow.value = 0;
    }
    u.time.value += dt;
  }

  // A mirror's view: the world and the fog over it, drawn small into `output` (no car interior).
  // `scratch` is the mirror's own target for the raw scene, with a depth texture.
  renderMirror(scene: THREE.Scene, camera: THREE.Camera, car: THREE.Object3D, scratch: THREE.WebGLRenderTarget, output: THREE.WebGLRenderTarget) {
    const r = this.renderer;
    const u = this.quad.material.uniforms;
    u.viewToCar.value.copy(car.matrixWorld).invert().multiply(camera.matrixWorld);
    u.projectionInverse.value.copy(camera.projectionMatrixInverse);
    u.carZ.value = car.position.z;
    u.tColor.value = scratch.texture;
    u.tDepth.value = scratch.depthTexture;
    r.setRenderTarget(scratch);
    r.render(scene, camera);
    r.setRenderTarget(output);
    r.render(this.quad, this.quadCamera);
    u.tColor.value = this.target.texture;
    u.tDepth.value = this.target.depthTexture;
    r.setRenderTarget(null);
  }

  // Draws the finished frame into `output`, or straight to the screen if it's null.
  render(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    car: THREE.Object3D,
    output: THREE.WebGLRenderTarget | null = null,
  ) {
    const r = this.renderer;
    r.getDrawingBufferSize(this.size);
    if (this.target.width !== this.size.x || this.target.height !== this.size.y) {
      this.target.setSize(this.size.x, this.size.y);
    }

    scene.updateMatrixWorld();
    const u = this.quad.material.uniforms;
    u.viewToCar.value.copy(car.matrixWorld).invert().multiply(camera.matrixWorld);
    u.projectionInverse.value.copy(camera.projectionMatrixInverse);
    u.carZ.value = car.position.z;
    if (u.townGlow.value > 0) u.townPos.value.copy(this.townWorld).applyMatrix4(this.carInverse.copy(car.matrixWorld).invert());

    camera.layers.set(0);
    r.setRenderTarget(this.target);
    r.render(scene, camera);

    r.setRenderTarget(output);
    r.render(this.quad, this.quadCamera);

    if (this.replay || this.outside) return; // seen from outside: the inside of the car isn't drawn
    r.autoClear = false;
    r.clearDepth();
    camera.layers.set(INTERIOR_LAYER);
    r.render(scene, camera);
    r.autoClear = true;
  }
}
