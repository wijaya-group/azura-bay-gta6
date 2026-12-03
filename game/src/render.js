// AZURA BAY in 3D: the Three.js scene, the chase camera and the day cycle.
// The world maps the 2D plan (x, y) to 3D (x, 0, z = y); a heading angle
// a means forward (cos a, 0, sin a), so a mesh built facing +x takes
// rotation.y = -a. One directional sun + one hemisphere light keep the frame
// cheap; the golden hour comes from the sun colour and the sky, not from
// extra lights.

import { clamp, lerp } from './random.js';

export function yawFromAngle(a) {
  return -a;
}

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  renderer.setSize(1280, 720, false);
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = false;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87b5e0);
  scene.fog = new THREE.Fog(0x87b5e0, 700, 2600);

  const camera = new THREE.PerspectiveCamera(62, 1280 / 720, 0.5, 4200);
  camera.position.set(1800, 120, 1500);
  camera.lookAt(1800, 0, 1400);

  const hemi = new THREE.HemisphereLight(0xbdd8ff, 0x3a2f26, 0.75);
  scene.add(hemi);

  // A faint ambient lift so nothing ever renders pitch black, even on the
  // shaded side of a car at night.
  const ambient = new THREE.AmbientLight(0xffffff, 0.22);
  scene.add(ambient);

  const sun = new THREE.DirectionalLight(0xfff2d0, 1.15);
  sun.position.set(400, 600, 200);
  scene.add(sun);
  scene.add(sun.target);

  return { renderer, scene, camera, hemi, sun };
}

// Daylight keyframes over the day: [hour, sun colour, sun strength, sky,
// fog, hemisphere sky, hemisphere ground, lamp glow]. The hour runs 6..30
// (06:00 to 06:00 next day) so golden hour lands at 17:30–18:45.
const SKY_KEYS = [
  { h: 6, sun: 0xffb070, si: 0.55, sky: 0x2c3e5e, fog: 0x2c3e5e, hs: 0x4a5a7a, hg: 0x1c1a20, lamp: 1 },
  { h: 7.5, sun: 0xffd9a0, si: 0.85, sky: 0x9fc4e8, fog: 0x9fc4e8, hs: 0xa8c8e8, hg: 0x4a4038, lamp: 0.25 },
  { h: 12, sun: 0xfff6e0, si: 1.25, sky: 0x7fb2e8, fog: 0x8ab6e0, hs: 0xbdd8ff, hg: 0x5a4a38, lamp: 0 },
  { h: 16.5, sun: 0xffe0a0, si: 1.15, sky: 0x8fb8e8, fog: 0x9ab8dc, hs: 0xb0c8e8, hg: 0x54442f, lamp: 0 },
  { h: 18, sun: 0xff9a40, si: 1.05, sky: 0xff9a50, fog: 0xe8905a, hs: 0xffb070, hg: 0x3a2c22, lamp: 0.35 },
  { h: 19.5, sun: 0xff6a30, si: 0.7, sky: 0xc65a78, fog: 0xa85a70, hs: 0x8a5a80, hg: 0x241e28, lamp: 0.8 },
  { h: 21, sun: 0x8090ff, si: 0.18, sky: 0x1a2340, fog: 0x1a2340, hs: 0x2c3a5e, hg: 0x12101a, lamp: 1 },
  { h: 24, sun: 0x8090ff, si: 0.12, sky: 0x0e1428, fog: 0x0e1428, hs: 0x223050, hg: 0x0e0c14, lamp: 1 },
  { h: 30, sun: 0xffb070, si: 0.55, sky: 0x2c3e5e, fog: 0x2c3e5e, hs: 0x4a5a7a, hg: 0x1c1a20, lamp: 1 },
];

const _c1 = new THREE.Color();
const _c2 = new THREE.Color();

function keyLerp(keys, hour, field) {
  let a = keys[0];
  let b = keys[keys.length - 1];
  for (let i = 0; i < keys.length - 1; i += 1) {
    if (hour >= keys[i].h && hour <= keys[i + 1].h) {
      a = keys[i];
      b = keys[i + 1];
      break;
    }
  }
  const span = Math.max(0.001, b.h - a.h);
  const t = clamp((hour - a.h) / span, 0, 1);
  // Only 'si' and 'lamp' are plain numbers; every other field is a hex
  // colour, so it must lerp in colour space — lerping the hex integers as
  // numbers mixes the channels and breaks the colour.
  if (field === 'si' || field === 'lamp') return lerp(a[field], b[field], t);
  _c1.setHex(a[field]);
  _c2.setHex(b[field]);
  return _c1.clone().lerp(_c2, t);
}

export function hourOf(dayT) {
  return (6 + dayT * 24) % 24;
}

export function updateDaylight(env, dayT) {
  const hour = hourOf(dayT) < 6 ? hourOf(dayT) + 24 : hourOf(dayT);
  const sunCol = keyLerp(SKY_KEYS, hour, 'sun');
  const sunI = keyLerp(SKY_KEYS, hour, 'si');
  const skyCol = keyLerp(SKY_KEYS, hour, 'sky');
  const fogCol = keyLerp(SKY_KEYS, hour, 'fog');
  const hsCol = keyLerp(SKY_KEYS, hour, 'hs');
  const hgCol = keyLerp(SKY_KEYS, hour, 'hg');
  const lamp = keyLerp(SKY_KEYS, hour, 'lamp');

  env.sun.color.copy(sunCol);
  env.sun.intensity = sunI;
  env.scene.background.copy(skyCol);
  env.scene.fog.color.copy(fogCol);
  env.hemi.color.copy(hsCol);
  env.hemi.groundColor.copy(hgCol);
  // A strong fill so shadowed faces never go pitch black — the leaders'
  // covers are bright and saturated even on the shaded side of the car.
  env.hemi.intensity = 0.65 + sunI * 0.4;

  // The sun swings east to west through the south; low at golden hour, so
  // the light rakes across the streets and the shadows stretch long.
  const elev = Math.sin(((hour - 6) / 12) * Math.PI) * 1.1 + 0.08;
  const azim = ((hour - 6) / 12) * Math.PI;
  const px = Math.cos(azim) * 900;
  const pz = 1400 - Math.sin(azim) * 900;
  const py = Math.max(60, elev * 900);
  env.sun.position.set(px, py, pz);
  env.lampGlow = lamp;
  return lamp;
}

// The chase camera: low behind the car when driving, closer over the
// shoulder on foot, smoothed so it trails the player instead of snapping.
// A cheap pull-in keeps it out of buildings: sample the line from the
// player's head to the wanted camera spot, and stop just short of the first
// building box it would pass through.
const _camTarget = { x: 0, y: 0, z: 0 };

export function updateCamera(env, state, dt) {
  const p = state.player;
  const cam = env.camera;
  const driving = !p.onFoot && p.car;
  // The chase camera sits well back so the whole car reads in frame with
  // road and city ahead — the leaders' covers all show the car small
  // against the street, not filling the lens.
  const dist = driving ? 58 : 30;
  const height = driving ? 18 : 13;
  const ahead = driving ? 55 : 30;
  const fx = Math.cos(p.angle);
  const fz = Math.sin(p.angle);
  const wantX = p.x - fx * dist;
  const wantZ = p.y - fz * dist;
  const wantY = height;

  // Pull the camera in if a building stands between the player and the spot.
  let pull = 1;
  const steps = 10;
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const sx = p.x + (wantX - p.x) * t;
    const sy = 4 + (wantY - 4) * t;
    const sz = p.y + (wantZ - p.y) * t;
    if (pointInBuilding(state.city, sx, sy, sz)) {
      pull = Math.max(0.25, t - 0.12);
      break;
    }
  }
  const tx = p.x + (wantX - p.x) * pull;
  const tz = p.y + (wantZ - p.y) * pull;
  const ty = 4 + (wantY - 4) * pull;

  const k = 1 - Math.pow(0.0001, dt);
  cam.position.x += (tx - cam.position.x) * k;
  cam.position.y += (ty - cam.position.y) * k;
  cam.position.z += (tz - cam.position.z) * k;

  _camTarget.x = p.x + fx * ahead;
  _camTarget.y = driving ? 6 : 5;
  _camTarget.z = p.y + fz * ahead;
  cam.lookAt(_camTarget.x, _camTarget.y, _camTarget.z);
  cam.updateMatrixWorld();
}

function pointInBuilding(city, x, y, z) {
  for (const b of city.buildings) {
    if (x > b.x - 4 && x < b.x + b.w + 4 && z > b.y - 4 && z < b.y + b.h + 4 && y < b.height + 2) {
      return true;
    }
  }
  return false;
}

// Where the mouse points on the ground plane (y = 0), for aiming the pistol
// on foot. Returns null when the ray never meets the ground.
const _ray = { origin: null, dir: null };

export function screenToGround(env, ndcX, ndcY) {
  const cam = env.camera;
  if (!_ray.origin) {
    _ray.origin = new THREE.Vector3();
    _ray.dir = new THREE.Vector3();
  }
  _ray.origin.setFromMatrixPosition(cam.matrixWorld);
  _ray.dir.set(ndcX, ndcY, 0.5).unproject(cam).sub(_ray.origin).normalize();
  if (Math.abs(_ray.dir.y) < 0.0001) return null;
  const t = -_ray.origin.y / _ray.dir.y;
  if (t < 0) return null;
  return { x: _ray.origin.x + _ray.dir.x * t, y: _ray.origin.z + _ray.dir.z * t };
}

export function clockText(dayT) {
  const hour = hourOf(dayT);
  const h = Math.floor(hour);
  const m = Math.floor((hour - h) * 60);
  const hh = h < 10 ? `0${h}` : `${h}`;
  const mm = m < 10 ? `0${m}` : `${m}`;
  return `${hh}:${mm}`;
}
