// Traffic and parked cars for AZURA BAY 3D. Traffic cars drive the road grid
// in their lane, turn at intersections, and brake for the car ahead. Parked
// cars wait at the kerb to be stolen. Cop cars are built in police.js. Every
// car gets a low-poly mesh — body, cabin, dark trim and glowing lights —
// built facing +x, so the group takes rotation.y = -angle.

import { makeRng, pick, range, clamp } from './random.js';
import { AVENUES, STREETS, resolveCollision, randomRoadPoint, mergeGeometries } from './city.js';
import { yawFromAngle } from './render.js';

export const CAR_MODELS = [
  { name: 'Breeze', w: 46, h: 22, topSpeed: 300, color: '#c8b8a0' },
  { name: 'Comet GT', w: 48, h: 22, topSpeed: 560, color: '#c83a3a' },
  { name: 'Suntide', w: 44, h: 21, topSpeed: 330, color: '#3a7ac8' },
  { name: 'Vagabond', w: 50, h: 24, topSpeed: 280, color: '#7a8a6a' },
  { name: 'Marlin', w: 47, h: 22, topSpeed: 360, color: '#e8c83a' },
  { name: 'Dune Buggy', w: 42, h: 22, topSpeed: 340, color: '#c86a2a' },
  { name: 'Limo', w: 62, h: 23, topSpeed: 320, color: '#222228' },
  { name: 'Pickup', w: 50, h: 24, topSpeed: 310, color: '#4a6a4a' },
];

export const CAR_COLORS = ['#c8b8a0', '#3a7ac8', '#e8c83a', '#7a8a6a', '#c86a2a', '#8a5ac8', '#c8c8c8', '#3a3a42', '#a05a7a', '#2a8a7a'];

export function createCar(x, y, angle, model, kind) {
  return {
    x, y, angle,
    speed: 0,
    model: model.name,
    w: model.w,
    h: model.h,
    topSpeed: model.topSpeed,
    color: model.color,
    kind: kind || 'traffic',
    driver: true,
    ped: null,
    brake: false,
    honkCd: 0,
    stuckT: 0,
    condition: 100,
    mesh: null,
    lightsT: 0,
  };
}

export function spawnTraffic(state, count) {
  const rng = makeRng(state.seed + 77);
  for (let i = 0; i < count; i += 1) {
    const p = randomRoadPoint(rng);
    const vertical = Math.abs(p.x - AVENUES[0]) < 200 || rng() < 0.5;
    const model = pick(rng, CAR_MODELS);
    const car = createCar(p.x, p.y, vertical ? (rng() < 0.5 ? Math.PI / 2 : -Math.PI / 2) : (rng() < 0.5 ? 0 : Math.PI), model, 'traffic');
    car.speed = range(rng, 90, 170);
    car.color = pick(rng, CAR_COLORS);
    state.cars.push(car);
  }
}

export function spawnParked(state, count) {
  const rng = makeRng(state.seed + 99);
  for (let i = 0; i < count; i += 1) {
    const p = randomRoadPoint(rng);
    const vertical = rng() < 0.5;
    const model = pick(rng, CAR_MODELS);
    const car = createCar(
      p.x + (vertical ? (rng() < 0.5 ? -34 : 34) : 0),
      p.y + (vertical ? 0 : (rng() < 0.5 ? -34 : 34)),
      vertical ? (rng() < 0.5 ? Math.PI / 2 : -Math.PI / 2) : (rng() < 0.5 ? 0 : Math.PI),
      model, 'parked',
    );
    car.color = pick(rng, CAR_COLORS);
    car.driver = false;
    state.cars.push(car);
  }
}

// The car directly ahead of this one, in its lane.
function carAhead(state, car) {
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  let best = null;
  let bestD = 130;
  for (const o of state.cars) {
    if (o === car) continue;
    const dx = o.x - car.x;
    const dy = o.y - car.y;
    const along = dx * fx + dy * fy;
    const side = Math.abs(dx * -fy + dy * fx);
    if (along > 0 && along < bestD && side < 26) {
      bestD = along;
      best = o;
    }
  }
  return best;
}

// One traffic step: hold the lane, brake for the car ahead, turn at a
// junction, and keep off the buildings.
export function updateTraffic(state, dt) {
  const rng = state.rng;
  for (const car of state.cars) {
    if (car.kind !== 'traffic') continue;
    const ahead = carAhead(state, car);
    const target = ahead ? 0 : car.cruise || 140;
    if (!car.cruise) car.cruise = 120 + rng() * 60;
    if (car.speed < target) car.speed += 90 * dt;
    else if (car.speed > target) car.speed -= 260 * dt;
    car.brake = !!ahead;

    const onAvenue = AVENUES.some((ax) => Math.abs(car.x - ax) < 6);
    const onStreet = STREETS.some((sy) => Math.abs(car.y - sy) < 6);
    if (onAvenue && onStreet && rng() < dt * 0.9) {
      const turns = [-Math.PI / 2, Math.PI / 2];
      car.angle += turns[Math.floor(rng() * turns.length)];
      car.angle = Math.round(car.angle / (Math.PI / 2)) * (Math.PI / 2);
    }

    car.x += Math.cos(car.angle) * car.speed * dt;
    car.y += Math.sin(car.angle) * car.speed * dt;
    if (resolveCollision(state.city, car, 20)) car.speed *= 0.5;
    if (car.x < 60 || car.x > 3540 || car.y < 60 || car.y > 2740) {
      const p = randomRoadPoint(rng);
      car.x = p.x;
      car.y = p.y;
      car.angle = rng() < 0.5 ? 0 : Math.PI / 2;
    }
    car.honkCd = Math.max(0, car.honkCd - dt);
  }
}

// Soft car-vs-car bumps: push overlapping cars apart and trade a little speed.
export function resolveCarBumps(state) {
  const cars = state.cars;
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      const min = 44;
      if (d2 < min * min && d2 > 0.01) {
        const d = Math.sqrt(d2);
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        const avg = (a.speed + b.speed) / 2;
        a.speed += (avg - a.speed) * 0.3;
        b.speed += (avg - b.speed) * 0.3;
        if (Math.abs(a.speed) > 200 || Math.abs(b.speed) > 200) {
          state.fx.push({ kind: 'spark', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, t: 0, life: 0.3 });
        }
      }
    }
  }
}

export function carCountByKind(state, kind) {
  let n = 0;
  for (const c of state.cars) if (c.kind === kind) n += 1;
  return n;
}

// ---- 3D car meshes -------------------------------------------------------
// Shared pieces: one unit box, one dark trim material, one glass material
// and one headlight material. Each car gets its own body colour; the rest is
// shared, so a whole street of cars costs little.

const _unitBox = new THREE.BoxGeometry(1, 1, 1);
const _glassMat = new THREE.MeshLambertMaterial({ color: 0x16222e });
const _darkMat = new THREE.MeshLambertMaterial({ color: 0x14141a });
const _headMat = new THREE.MeshLambertMaterial({ color: 0xfff6c0, emissive: 0xffe9a0, emissiveIntensity: 0.3 });
const _tailMat = new THREE.MeshLambertMaterial({ color: 0x881111, emissive: 0xff2a2a, emissiveIntensity: 0.4 });
const _copRed = new THREE.MeshLambertMaterial({ color: 0x881111, emissive: 0xff2222, emissiveIntensity: 1 });
const _copBlue = new THREE.MeshLambertMaterial({ color: 0x111188, emissive: 0x2244ff, emissiveIntensity: 1 });

export function setCarLights(lampGlow) {
  _headMat.emissiveIntensity = 0.25 + lampGlow * 2.2;
  _tailMat.emissiveIntensity = 0.4 + lampGlow * 1.8;
}

export function setCopLights(phase) {
  _copRed.emissiveIntensity = phase ? 2.2 : 0.15;
  _copBlue.emissiveIntensity = phase ? 0.15 : 2.2;
}

function wheelGeo(x, z) {
  const g = new THREE.CylinderGeometry(4.6, 4.6, 3.2, 10);
  g.rotateX(Math.PI / 2);
  g.translate(x, 4.6, z);
  return g;
}

export function buildCarMesh(car) {
  const g = new THREE.Group();
  const L = car.w;
  const W = car.h;

  const body = new THREE.Mesh(_unitBox, new THREE.MeshLambertMaterial({ color: car.color }));
  body.scale.set(L, 5.5, W);
  body.position.y = 4.2;
  g.add(body);

  const cabin = new THREE.Mesh(_unitBox, _glassMat);
  cabin.scale.set(L * 0.46, 4.4, W * 0.82);
  cabin.position.set(-L * 0.04, 9.2, 0);
  g.add(cabin);

  // Wheels + windshield + tail lights in one dark piece.
  const shield = new THREE.BoxGeometry(1.2, 4.6, W * 0.8);
  shield.rotateZ(-0.38);
  shield.translate(L * 0.2, 9.4, 0);
  const tail = new THREE.BoxGeometry(1.4, 1.8, W * 0.7);
  tail.translate(-L / 2 - 0.2, 4.6, 0);
  const dark = mergeGeometries([
    wheelGeo(L * 0.32, W / 2 - 1.2),
    wheelGeo(L * 0.32, -W / 2 + 1.2),
    wheelGeo(-L * 0.32, W / 2 - 1.2),
    wheelGeo(-L * 0.32, -W / 2 + 1.2),
    shield,
    tail,
  ]);
  g.add(new THREE.Mesh(dark, _darkMat));

  // Headlights, glowing at dusk and night.
  const hl = new THREE.BoxGeometry(1.6, 1.8, 4.5);
  hl.translate(L / 2 + 0.2, 4.4, W * 0.28);
  const hr = new THREE.BoxGeometry(1.6, 1.8, 4.5);
  hr.translate(L / 2 + 0.2, 4.4, -W * 0.28);
  g.add(new THREE.Mesh(mergeGeometries([hl, hr]), _headMat));

  // Tail lights, glowing red at dusk and night so the car reads from
  // behind — the chase camera always sees the rear.
  const tl = new THREE.BoxGeometry(1.4, 1.8, 4.5);
  tl.translate(-L / 2 - 0.2, 4.6, W * 0.28);
  const tr = new THREE.BoxGeometry(1.4, 1.8, 4.5);
  tr.translate(-L / 2 - 0.2, 4.6, -W * 0.28);
  g.add(new THREE.Mesh(mergeGeometries([tl, tr]), _tailMat));

  // A cop's light bar: red and blue blocks on the roof, flashing by phase.
  const bar = new THREE.Group();
  const red = new THREE.Mesh(_unitBox, _copRed);
  red.scale.set(7, 2.4, W * 0.32);
  red.position.set(-L * 0.04, 12.4, W * 0.2);
  bar.add(red);
  const blue = new THREE.Mesh(_unitBox, _copBlue);
  blue.scale.set(7, 2.4, W * 0.32);
  blue.position.set(-L * 0.04, 12.4, -W * 0.2);
  bar.add(blue);
  bar.visible = false;
  g.add(bar);
  g.userData.bar = bar;
  g.userData.car = car;

  car.mesh = g;
  return g;
}

export function ensureCarMeshes(scene, state) {
  for (const car of state.cars) {
    if (!car.mesh) {
      scene.add(buildCarMesh(car));
    }
  }
}

// Remove meshes of cars that left the array (cops cleared on respawn).
export function pruneCarMeshes(scene, state) {
  const alive = new Set(state.cars);
  for (const child of scene.children.slice()) {
    if (child.userData && child.userData.car && !alive.has(child.userData.car)) {
      scene.remove(child);
    }
  }
}

export function syncCarMeshes(state, time) {
  setCopLights(Math.floor(time * 4) % 2 === 0);
  for (const car of state.cars) {
    if (!car.mesh) continue;
    car.mesh.position.set(car.x, 0, car.y);
    car.mesh.rotation.y = yawFromAngle(car.angle);
    // A whisper of body roll at speed, and a bump when the brakes bite.
    const lean = car.brake ? 0.02 : 0;
    car.mesh.rotation.z = lean + Math.sin(time * 24 + car.x) * 0.004 * Math.min(1, Math.abs(car.speed) / 300);
    car.mesh.userData.bar.visible = car.kind === 'cop';
  }
}
