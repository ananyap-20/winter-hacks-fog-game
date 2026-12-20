import * as THREE from "three";
import { CONFIG } from "./config";
import "./roads"; // sets the shape of the picked road in CONFIG.bend first

// Bends and hills in the road, done in the shader. The game itself stays on a straight line (lanes,
// vehicles and crashes all work in straight x and z), but every vertex in the world is shifted to the
// side and up or down by how far down the road it is from the camera. Right where you are the road is
// straight and level under you; ahead it curves away and rises and falls, and as you drive the curve
// comes towards you, the way a real bend does.
//
// The shape is a sum of slow sine waves of the distance along the road, so it never repeats in a way
// you'd notice. Imported once (from road.ts) before anything is drawn: it patches three.js's shared
// vertex code, so it reaches every material without touching any of them.
const B = CONFIG.bend;
const n = (v: number) => v.toFixed(4);

// One wave: its height and its slope at z
const wave = ([amp, length, phase]: readonly number[]) => ({
  f: `${n(amp)} * sin(z / ${n(length)} + ${n(phase)})`,
  d: `${n(amp / length)} * cos(z / ${n(length)} + ${n(phase)})`,
});
const sum = (waves: readonly (readonly number[])[], key: "f" | "d") => waves.map((w) => wave(w)[key]).join(" + ") || "0.0";

const functions = /* glsl */ `
float roadSideAt(float z) { return ${sum(B.side, "f")}; }
float roadSideSlope(float z) { return ${sum(B.side, "d")}; }
float roadHeightAt(float z) { return ${sum(B.height, "f")}; }
float roadHeightSlope(float z) { return ${sum(B.height, "d")}; }
// How far a point at world z is moved, compared with the road where the camera is: zero offset and
// zero angle at the camera, so the road under you is always straight ahead.
vec3 roadBend(float z, vec3 cam) {
  float d = z - cam.z;
  float side = roadSideAt(z) - roadSideAt(cam.z) - roadSideSlope(cam.z) * d;
  float up = roadHeightAt(z) - roadHeightAt(cam.z) - roadHeightSlope(cam.z) * d;
  return vec3(side, up, 0.0);
}
`;

// The chunk that turns a vertex into a screen position: the same, plus the bend in world space
const projectVertex = /* glsl */ `
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
	mvPosition = batchingMatrix * mvPosition;
#endif
#ifdef USE_INSTANCING
	mvPosition = instanceMatrix * mvPosition;
#endif
vec4 bentWorld = modelMatrix * mvPosition;
bentWorld.xyz += roadBend( bentWorld.z, cameraPosition );
mvPosition = viewMatrix * bentWorld;
gl_Position = projectionMatrix * mvPosition;
`;

THREE.ShaderChunk.common += functions;
THREE.ShaderChunk.project_vertex = projectVertex;

// The same bend in TypeScript, for things placed on screen by code (labels over cars and the like)
export function roadOffset(z: number, cameraZ: number) {
  const f = (w: readonly (readonly number[])[], at: number) => w.reduce((a, [amp, l, p]) => a + amp * Math.sin(at / l + p), 0);
  const d = (w: readonly (readonly number[])[], at: number) => w.reduce((a, [amp, l, p]) => a + (amp / l) * Math.cos(at / l + p), 0);
  const dz = z - cameraZ;
  return {
    x: f(B.side, z) - f(B.side, cameraZ) - d(B.side, cameraZ) * dz,
    y: f(B.height, z) - f(B.height, cameraZ) - d(B.height, cameraZ) * dz,
  };
}

// How sharply the road is bending where the camera is (1/metres, + is to the right). For the
// steering wheel, so it turns with the road.
export function roadCurvature(z: number) {
  return -B.side.reduce((a, [amp, l, p]) => a + (amp / (l * l)) * Math.sin(z / l + p), 0);
}
